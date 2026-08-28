import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num, distanceKm } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

// ---------------------------------------------------------------- types

type Status = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

interface TvdPt {
  tvdM: number;
  nsM: number;
  ewM: number;
}

interface TrajPt extends TvdPt {
  mdM: number;
}

interface Approach {
  wellCode: string;
  fieldName: string;
  distanceSurfaceKm: number;
  deviationType: string;
  tdM: number;
  closestApproachMdM: number;
  closestApproachTvdM: number;
  lateralDistanceM: number;
  travelAngleDeg: number;
  separationFactor: number;
  status: Status;
  parallelRiskMeters: number;
  recommendation: string;
  path: TvdPt[];
}

// ---------------------------------------------------------------- helpers

const DEG = Math.PI / 180;

/** Local-meter displacement relative to (lat0,lng0): north/east via equirectangular approximation. */
function localOffsetM(lat0: number, lng0: number, lat: number, lng: number): { ns: number; ew: number } {
  return {
    ns: (lat - lat0) * 111_320,
    ew: (lng - lng0) * 111_320 * Math.cos(lat0 * DEG),
  };
}

function bearingDeg(dNs: number, dEw: number): number {
  const b = (Math.atan2(dEw, dNs) / DEG + 360) % 360;
  return b;
}

/**
 * Deterministic J-profile synthesis for a planned well without survey rows:
 * vertical to KOP 500 m, build at 2.5 deg/30 m up to maxIncl, then hold to TD.
 */
function synthJPath(tdM: number, azimDeg: number, kop = 500, buildRate = 2.5, maxIncl = 20): TrajPt[] {
  const buildLen = maxIncl / buildRate * 30; // MD consumed by the build section
  const pts: TrajPt[] = [];
  let md = 0, tvd = 0, ns = 0, ew = 0, incl = 0;
  pts.push({ mdM: md, tvdM: tvd, nsM: ns, ewM: ew });
  const azRad = azimDeg * DEG;
  while (md < tdM) {
    const step = Math.min(10, tdM - md);
    md += step;
    if (md <= kop) incl = 0;
    else if (md <= kop + buildLen) incl = ((md - kop) / 30) * buildRate;
    else incl = maxIncl;
    const r = incl * DEG;
    tvd += Math.cos(r) * step;
    ns += Math.sin(r) * Math.cos(azRad) * step;
    ew += Math.sin(r) * Math.sin(azRad) * step;
    pts.push({ mdM: md, tvdM: Math.round(tvd * 10) / 10, nsM: Math.round(ns * 10) / 10, ewM: Math.round(ew * 10) / 10 });
  }
  return pts;
}

/** Sort trajectory points by TVD (seeded surveys contain small non-monotonic dips). */
function byTvd(pts: TrajPt[]): TrajPt[] {
  return [...pts].sort((a, b) => a.tvdM - b.tvdM);
}

/** Linear interpolation of a TVD-sorted polyline; clamps outside its range. */
function interpAt(pts: TrajPt[], tvd: number): TrajPt {
  if (tvd <= pts[0].tvdM) return pts[0];
  const last = pts[pts.length - 1];
  if (tvd >= last.tvdM) return last;
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].tvdM <= tvd) lo = mid;
    else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const f = b.tvdM === a.tvdM ? 0 : (tvd - a.tvdM) / (b.tvdM - a.tvdM);
  return {
    tvdM: tvd,
    mdM: a.mdM + f * (b.mdM - a.mdM),
    nsM: a.nsM + f * (b.nsM - a.nsM),
    ewM: a.ewM + f * (b.ewM - a.ewM),
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function statusFor(sf: number): Status {
  if (sf < 1) return "CRITICAL";
  if (sf < 1.5) return "HIGH";
  if (sf < 2.5) return "MEDIUM";
  return "LOW";
}

function recommendationFor(status: Status, wellCode: string, distM: number, tvdM: number): string {
  switch (status) {
    case "CRITICAL":
      return `Hazard: ${wellCode} closes to ${Math.round(distM)} m at ${Math.round(tvdM)} m TVD. Hold anti-collision watch — continuous gyro ranging is mandatory before drilling ahead and magnetic interference mitigation must be active within this window.`;
    case "HIGH":
      return `Maintain survey interval ≤30 m below ${Math.round(tvdM)} m TVD and monitor continuously while drilling ${wellCode}; reconcile well centers every stand through the ${Math.round(tvdM)} m TVD window.`;
    case "MEDIUM":
      return `Increase survey frequency near ${Math.round(tvdM)} m TVD when intersecting the ${wellCode} approach corridor; recalculate separations after each survey and brief crews on the shut-in/proximity procedure.`;
    default:
      return `Standard survey cadence is sufficient — log ${wellCode} well centers at each wiper trip and re-run this scan if the planned trajectory or the ${wellCode} interpretation changes.`;
  }
}

// ---------------------------------------------------------------- handler

/** GET /api/anti-collision?plannedWellCode=W-501&radiusKm=5 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const plannedWellCode = (sp.get("plannedWellCode") ?? "").trim().toUpperCase();
    const radiusKm = Math.min(50, Math.max(1, num(sp.get("radiusKm"), 5)!));

    let planned = plannedWellCode
      ? await db.well.findUnique({
          where: { code: plannedWellCode },
          include: { field: true, trajectory: { orderBy: { seq: "asc" } } },
        })
      : null;

    if (!planned) {
      planned = await db.well.findFirst({
        where: { OR: [{ isPlanned: true }, { type: "PLANNED" }] },
        include: { field: true, trajectory: { orderBy: { seq: "asc" } } },
      });
    }
    if (!planned) {
      return NextResponse.json({ error: `Planned well not found.` }, { status: 404 });
    }

    const plannedTd = planned.tdM || planned.plannedDepthM || 3450;

    // Drilled offsets everywhere in DB (wellsScanned counts them all); radius filter applied next.
    const drilled = await db.well.findMany({
      where: { status: "DRILLED", type: { not: "PLANNED" }, code: { not: planned.code } },
      include: { field: true, trajectory: { orderBy: { seq: "asc" } } },
    });

    const candidates = drilled
      .map((w) => ({ well: w, surfaceKm: distanceKm(planned.latitude, planned.longitude, w.latitude, w.longitude) }))
      .filter((c) => c.surfaceKm <= radiusKm)
      .sort((a, b) => a.surfaceKm - b.surfaceKm);

    // Cluster azimuth of the nearest three candidate surfaces drives the synthesized plan direction.
    let clusterEw = 0;
    let clusterNs = 0;
    for (const c of candidates.slice(0, 3)) {
      const o = localOffsetM(planned.latitude, planned.longitude, c.well.latitude, c.well.longitude);
      clusterNs += o.ns;
      clusterEw += o.ew;
    }
    const clusterAz = candidates.length ? bearingDeg(clusterNs, clusterEw) : 45;

    // Planned path: real surveys when available, otherwise deterministic J-profile (clearly labeled).
    const hasPlanSurvey = planned.trajectory.length >= 3;
    const planPts = hasPlanSurvey
      ? byTvd(planned.trajectory.map((p) => ({ mdM: p.mdM, tvdM: p.tvdM, nsM: p.nsOffsetM, ewM: p.ewOffsetM })))
      : synthJPath(plannedTd, clusterAz);
    const plannedSynthesized = !hasPlanSurvey;
    const surveyConfidenceNote = plannedSynthesized
      ? `Planned trajectory synthesized from design assumptions (KOP 500 m · build 2.5°/30 m to 20° hold toward azimuth ${Math.round(clusterAz)}° of the nearest offset cluster). Treat geometries as indicative until the first sidewall/gyro survey is available.`
      : "Planned path uses imported survey data; offset surveys are final gyro-verified single-shots reconciled against daily reports as filed.";

    const approaches: Approach[] = [];
    for (const c of candidates) {
      const offPts = byTvd(c.well.trajectory.map((p) => ({ mdM: p.mdM, tvdM: p.tvdM, nsM: p.nsOffsetM, ewM: p.ewOffsetM })));
      if (offPts.length < 3) continue; // guard: unusable survey
      const surf = localOffsetM(planned.latitude, planned.longitude, c.well.latitude, c.well.longitude);
      const gridMax = Math.min(planPts[planPts.length - 1].tvdM, offPts[offPts.length - 1].tvdM);
      if (!Number.isFinite(gridMax) || gridMax < 200) continue;

      const step = 50;
      let minD = Infinity;
      let minTvd = 0;
      const dists: Array<{ tvd: number; d: number }> = [];
      for (let tvd = 0; tvd <= gridMax; tvd += step) {
        const o = interpAt(offPts, tvd);
        const p = interpAt(planPts, tvd);
        const dx = surf.ns + o.nsM - p.nsM;
        const dy = surf.ew + o.ewM - p.ewM;
        const d = Math.hypot(dx, dy);
        dists.push({ tvd, d });
        if (d < minD) {
          minD = d;
          minTvd = tvd;
        }
      }
      if (!Number.isFinite(minD)) continue;

      // Longest contiguous TVD stretch where separation stays within 2x the closest approach.
      const threshold = 2 * minD;
      let runLen = 0;
      let bestRun = 0;
      for (const x of dists) {
        if (x.d <= threshold) {
          runLen += step;
          if (runLen > bestRun) bestRun = runLen;
        } else {
          runLen = 0;
        }
      }

      const oMin = interpAt(offPts, minTvd);
      const pMin = interpAt(planPts, minTvd);
      const sf = minD / Math.max(10, 0.02 * c.well.tdM);
      const status = statusFor(sf);

      // Sparse ~8-point absolute plot polyline.
      const nPlot = 8;
      const plotPath: TvdPt[] = [];
      for (let k = 0; k < nPlot; k++) {
        const tvd = (gridMax * k) / (nPlot - 1);
        const q = interpAt(offPts, tvd);
        plotPath.push({ tvdM: Math.round(tvd), nsM: Math.round(surf.ns + q.nsM), ewM: Math.round(surf.ew + q.ewM) });
      }

      approaches.push({
        wellCode: c.well.code,
        fieldName: c.well.field.name,
        distanceSurfaceKm: Math.round(c.surfaceKm * 100) / 100,
        deviationType: c.well.deviationType,
        tdM: c.well.tdM,
        closestApproachMdM: Math.round(oMin.mdM),
        closestApproachTvdM: Math.round(minTvd),
        lateralDistanceM: round1(minD),
        travelAngleDeg: Math.round(bearingDeg(surf.ns + oMin.nsM - pMin.nsM, surf.ew + oMin.ewM - pMin.ewM)),
        separationFactor: Math.round(sf * 100) / 100,
        status,
        parallelRiskMeters: bestRun,
        recommendation: recommendationFor(status, c.well.code, minD, minTvd),
        path: plotPath,
      });
    }

    // Hazard-first ordering: minimum lateral separation wins.
    approaches.sort((a, b) => a.lateralDistanceM - b.lateralDistanceM);

    // Sparse planned polyline for client plotting (~28 points).
    const plannedPath: TvdPt[] = [];
    const nPlan = Math.min(28, Math.max(8, planPts.length));
    for (let k = 0; k < nPlan; k++) {
      const tvd = (planPts[planPts.length - 1].tvdM * k) / (nPlan - 1);
      const q = interpAt(planPts, tvd);
      plannedPath.push({ tvdM: Math.round(tvd), nsM: Math.round(q.nsM), ewM: Math.round(q.ewM) });
    }

    // ---- deterministic NLG summary ----
    const critical = approaches.filter((a) => a.status === "CRITICAL");
    const high = approaches.filter((a) => a.status === "HIGH");
    const medium = approaches.filter((a) => a.status === "MEDIUM");
    let summaryText: string;
    if (approaches.length === 0) {
      summaryText = `No offset wells found within ${radiusKm} km of ${planned.code}'s surface location — no collision hazards identified.`;
    } else if (critical.length || high.length) {
      const worst = approaches[0];
      summaryText = `${worst.wellCode} closes to ${Math.round(worst.lateralDistanceM)} m at ${worst.closestApproachTvdM} m TVD within ${radiusKm} km of the planned path — ${critical.length + high.length} hazard-rated approach(es) require enhanced surveying (${critical.length} critical · ${high.length} high).`;
    } else if (medium.length) {
      const worst = approaches[0];
      summaryText = `${medium.length} medium-risk approach(es); closest is ${worst.wellCode} at ${Math.round(worst.lateralDistanceM)} m (${worst.closestApproachTvdM} m TVD). Separation factors remain above the 1.5 hazard threshold — no collision hazards identified requiring immediate action.`;
    } else {
      const worst = approaches[0];
      summaryText = `No collision hazards identified within ${radiusKm} km — closest approach is ${worst.wellCode} at ${Math.round(worst.lateralDistanceM)} m (${worst.closestApproachTvdM} m TVD, separation factor ${worst.separationFactor.toFixed(1)}x).`;
    }

    return NextResponse.json({
      plannedWell: {
        code: planned.code,
        plannedDepthM: planned.plannedDepthM ?? planned.tdM,
        fieldCode: planned.field.code,
        lat: planned.latitude,
        lng: planned.longitude,
      },
      surveyConfidenceNote,
      scan: {
        radiusKm,
        wellsScanned: drilled.length,
        candidatesConsidered: approaches.length,
      },
      plannedSynthesized,
      plannedPath,
      approaches,
      summaryText,
      classification: "AI_ANALYSIS",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
