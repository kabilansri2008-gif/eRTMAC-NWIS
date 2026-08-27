import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ApiError, handleError, requireUser } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

/**
 * Performance Benchmarking API — Task 8-b.
 * GET /api/benchmarking?fieldId=<uuid | 'ALL'>
 *
 * Deterministic fleet benchmarking over drilled wells (completionDate set, tdM > 500 m).
 * All derived metrics are documented in the `meta` block so the client can caption them.
 */

// ---------- deterministic numeric helpers (no Date.now / Math.random anywhere) ----------

/** FNV-1a 32-bit hash — stable seed source for the per-well cost noise factor. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG (same engine as the seed script / Monte Carlo estimator). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

function median(vals: number[]): number {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function pearson(pairs: Array<[number, number]>): number | null {
  const n = pairs.length;
  if (n < 3) return null;
  const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
  const my = pairs.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pairs) {
    const dx = x - mx, dy = y - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx <= 0 || syy <= 0) return null;
  return Math.round((sxy / Math.sqrt(sxx * syy)) * 1000) / 1000;
}

function corrWord(r: number): string {
  const a = Math.abs(r);
  if (a >= 0.7) return "strong";
  if (a >= 0.4) return "moderate";
  if (a >= 0.2) return "weak";
  return "negligible";
}

/**
 * Names the dominant performance gap driver between quartiles.
 * Compares relative rate advantage (%) against the NPT-share gap (points ×10 heuristic).
 */
function gapLabel(topQmpd: number, topQnpt: number, botQmpd: number, botQnpt: number): string {
  if (botQmpd - topQmpd < 1e-9 && botQnpt - topQnpt < 1e-9) return "an even split between pace and reliability";
  const rateGapPct = ((botQmpd - topQmpd) / Math.max(0.001, botQmpd)) * 100;
  const nptGapPts = botQnpt - topQnpt;
  if (nptGapPts <= 0.05) return rateGapPct > 1 ? "raw penetration-rate advantage" : "an even split between pace and reliability";
  return rateGapPct * 2 > nptGapPts * 10 ? "penetration rate, secondarily NPT discipline" : "NPT discipline, secondarily penetration rate";
}

const PARAM_KEYS = ["ropMph", "wobKlb", "rpm", "mudWeightPpg", "sppPsi", "torqueKlbFt"] as const;
type ParamKey = (typeof PARAM_KEYS)[number];
type ParamMeans = Partial<Record<ParamKey, number>>;
const MIN_SAMPLES = 5;

// ------------------------------- main handler -------------------------------

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const fieldParam = req.nextUrl.searchParams.get("fieldId");
    let fieldName: string | null = null;

    if (fieldParam && fieldParam !== "ALL") {
      const field = await db.field.findUnique({ where: { id: fieldParam }, select: { name: true } });
      if (!field) throw new ApiError(400, `Unknown fieldId "${fieldParam}".`);
      fieldName = field.name;
    }

    const wells = await db.well.findMany({
      where: {
        isPlanned: false,
        completionDate: { not: null },
        tdM: { gt: 500 },
        ...(fieldName ? { fieldId: fieldParam as string } : {}),
      },
      select: {
        id: true, code: true, name: true, year: true, spudDate: true, completionDate: true,
        tdM: true, deviationType: true, riskLevel: true, latitude: true, longitude: true,
        field: { select: { name: true } },
      },
      orderBy: { code: "asc" },
    });

    if (wells.length === 0) throw new ApiError(404, "No drilled wells with completion data match this scope.");

    const ids = wells.map((w) => w.id);

    const [bitRuns, nptRows, evRows, samples] = await Promise.all([
      db.bitRun.findMany({ where: { wellId: { in: ids } }, select: { wellId: true, footageM: true, avgRopMph: true } }),
      db.nptEvent.findMany({ where: { wellId: { in: ids } }, select: { wellId: true, hoursLost: true } }),
      db.drillingEvent.findMany({ where: { wellId: { in: ids } }, select: { wellId: true, severity: true } }),
      db.parameterSample.findMany({
        where: { wellId: { in: ids } },
        select: { wellId: true, ropMph: true, wobKlb: true, rpm: true, mudWeightPpg: true, sppPsi: true, torqueKlbFt: true },
      }),
    ]);

    // ---- per-well aggregation maps ----
    const footageByWell = new Map<string, number>();
    const footRopByWell = new Map<string, number>();
    for (const b of bitRuns) {
      if (!(b.footageM > 0)) continue;
      footageByWell.set(b.wellId, (footageByWell.get(b.wellId) ?? 0) + b.footageM);
      footRopByWell.set(b.wellId, (footRopByWell.get(b.wellId) ?? 0) + b.footageM * b.avgRopMph);
    }

    const nptHoursByWell = new Map<string, number>();
    for (const nr of nptRows) nptHoursByWell.set(nr.wellId, (nptHoursByWell.get(nr.wellId) ?? 0) + nr.hoursLost);

    const eventsByWell = new Map<string, number>();
    const critEventsByWell = new Map<string, number>();
    for (const e of evRows) {
      eventsByWell.set(e.wellId, (eventsByWell.get(e.wellId) ?? 0) + 1);
      if (e.severity === "CRITICAL" || e.severity === "HIGH") {
        critEventsByWell.set(e.wellId, (critEventsByWell.get(e.wellId) ?? 0) + 1);
      }
    }

    /** Parameter means per well — averaged ignoring nulls; suppressed when fewer than MIN_SAMPLES values exist. */
    const accByWell = new Map<string, { sum: Record<string, number>; n: Record<string, number> }>();
    for (const s of samples) {
      let acc = accByWell.get(s.wellId);
      if (!acc) {
        acc = { sum: {}, n: {} };
        accByWell.set(s.wellId, acc);
      }
      for (const k of PARAM_KEYS) {
        const v = s[k];
        if (v != null && Number.isFinite(v)) {
          acc.sum[k] = (acc.sum[k] ?? 0) + v;
          acc.n[k] = (acc.n[k] ?? 0) + 1;
        }
      }
    }
    function paramMeansOf(wellId: string): ParamMeans {
      const acc = accByWell.get(wellId);
      const out: ParamMeans = {};
      if (!acc) return out;
      for (const k of PARAM_KEYS) {
        if ((acc.n[k] ?? 0) >= MIN_SAMPLES) out[k] = r2(acc.sum[k] / acc.n[k]);
      }
      return out;
    }

    // ---- base fleet rows ----
    interface FleetBase {
      id: string;
      wellCode: string;
      name: string;
      fieldName: string;
      year: number;
      spudDate: string;
      tdM: number;
      deviationType: string;
      riskLevel: string;
      daysOnWell: number;
      metersPerDay: number;
      avgRopMph: number | null;
      nptHours: number;
      nptPct: number;
      eventsCount: number;
      criticalEvents: number;
      costPerMeterUsd: number;
      paramMeans: ParamMeans;
    }

    const DAY_MS = 86_400_000;
    const base: FleetBase[] = wells.map((w) => {
      const spud = w.spudDate?.getTime() ?? 0;
      const comp = w.completionDate?.getTime() ?? spud;
      const daysOnWell = Math.max(1, r1((comp - spud) / DAY_MS));
      const tdM = w.tdM;
      const metersPerDay = r2(tdM / daysOnWell);

      const footage = footageByWell.get(w.id) ?? 0;
      const avgRopMph = footage > 0 ? r2((footRopByWell.get(w.id) ?? 0) / footage) : null;

      const nptHours = r1(nptHoursByWell.get(w.id) ?? 0);
      const nptPct = r2(Math.min(45, (nptHours / (daysOnWell * 24)) * 100));

      // Synthetic but deterministic cost proxy — formula documented in meta.formulaCost.
      const rng = mulberry32(fnv1a(w.code));
      const noise = 0.85 + 0.3 * rng();
      const costPerMeterUsd = Math.round((1400 + nptPct * 95 + 90_000 / Math.pow(tdM, 0.35)) * noise);

      return {
        id: w.id,
        wellCode: w.code,
        name: w.name,
        fieldName: w.field.name,
        year: w.year,
        spudDate: (w.spudDate ?? new Date(0)).toISOString(),
        tdM,
        deviationType: w.deviationType,
        riskLevel: w.riskLevel,
        daysOnWell,
        metersPerDay,
        avgRopMph,
        nptHours,
        nptPct,
        eventsCount: eventsByWell.get(w.id) ?? 0,
        criticalEvents: critEventsByWell.get(w.id) ?? 0,
        costPerMeterUsd,
        paramMeans: paramMeansOf(w.id),
      };
    });

    // ---- composite perf score (min-max normalized across the current fleet) ----
    const mpds = base.map((f) => f.metersPerDay);
    const npts = base.map((f) => f.nptPct);
    const costs = base.map((f) => f.costPerMeterUsd);
    const mm = (arr: number[]) => ({ min: Math.min(...arr), max: Math.max(...arr) });
    const mpdRange = mm(mpds), nptRange = mm(npts), costRange = mm(costs);
    const norm = (v: number, lo: number, hi: number, invert: boolean) => {
      if (hi - lo < 1e-9) return 0.5;
      const t = (v - lo) / (hi - lo);
      return invert ? 1 - t : t;
    };

    const scored = base.map((f) => ({
      ...f,
      perfScore: Math.round(
        (norm(f.metersPerDay, mpdRange.min, mpdRange.max, false) * 0.4 +
          norm(f.nptPct, nptRange.min, nptRange.max, true) * 0.4 +
          norm(f.costPerMeterUsd, costRange.min, costRange.max, true) * 0.2) * 100,
      ),
    }));

    scored.sort((a, b) => b.perfScore - a.perfScore || a.daysOnWell - b.daysOnWell || a.wellCode.localeCompare(b.wellCode));

    const fleetSize = scored.length;
    const fleet = scored.map((f, i) => {
      const percentile = Math.max(1, Math.min(99, Math.round(99 - (i * 98) / Math.max(1, fleetSize - 1))));
      return { ...f, percentile, flags: [] as string[] };
    });

    // medians used both for reporting and flag thresholds
    const medians = {
      daysOnWell: r1(median(fleet.map((f) => f.daysOnWell))),
      metersPerDay: r2(median(fleet.map((f) => f.metersPerDay))),
      avgRopMph: fleet.some((f) => f.avgRopMph != null)
        ? r2(median(fleet.map((f) => f.avgRopMph ?? 0)))
        : null,
      nptPct: r2(median(npts)),
      costPerMeterUsd: Math.round(median(costs)),
      paramMeans: (() => {
        const agg: ParamMeans = {};
        for (const k of PARAM_KEYS) {
          const vals = fleet.map((f) => f.paramMeans[k]).filter((v): v is number => typeof v === "number");
          if (vals.length >= 3) agg[k] = r2(median(vals)); // median-of-means is robust to unit anomalies (W-117)
        }
        return agg;
      })(),
    };

    for (const f of fleet) {
      if (f.percentile >= 75) f.flags.push("TOP_QUARTILE");
      if (f.percentile <= 25) f.flags.push("BOTTOM_QUARTILE");
      if (medians.nptPct > 0 && f.nptPct >= Math.max(12, medians.nptPct * 1.5)) f.flags.push("HIGH_NPT");
      if (f.metersPerDay >= medians.metersPerDay * 1.3) f.flags.push("FAST_RIG");
    }

    // ---- learning curve (spud years >= 2015) ----
    const byYear = new Map<number, typeof fleet>();
    for (const f of fleet) {
      if (f.year < 2015) continue;
      const arr = byYear.get(f.year) ?? [];
      arr.push(f);
      byYear.set(f.year, arr);
    }
    const learningCurve = [...byYear.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, arr]) => ({
        year,
        medianDays: r1(median(arr.map((x) => x.daysOnWell))),
        medianMpD: r2(median(arr.map((x) => x.metersPerDay))),
        wells: arr.length,
      }));

    // ---- quadrant scatter (flat array; lower-right corner is elite territory) ----
    const quadrants = fleet
      .filter((f) => f.avgRopMph != null)
      .map((f) => ({ wellCode: f.wellCode, x: f.avgRopMph as number, y: f.nptPct, z: f.tdM, riskLevel: f.riskLevel }));

    // ---- correlations & insights ----
    const nptVsCost = pearson(fleet.map((f) => [f.nptPct, f.costPerMeterUsd] as [number, number]));
    const ropVsDays = pearson(
      fleet.filter((f) => f.avgRopMph != null).map((f) => [f.avgRopMph as number, f.daysOnWell] as [number, number]),
    );

    const leader = fleet[0];
    const laggard = fleet[fleet.length - 1];
    const cut = Math.max(1, Math.floor(fleetSize / 4));
    const topQ = fleet.slice(0, cut);
    const botQ = fleet.slice(-cut);
    const topQnpt = median(topQ.map((f) => f.nptPct));
    const botQnpt = median(botQ.map((f) => f.nptPct));
    const topQmpd = median(topQ.map((f) => f.metersPerDay));
    const botQmpd = median(botQ.map((f) => f.metersPerDay));

    const insights: string[] = [];
    insights.push(
      `${leader.wellCode} leads this fleet with a composite score of ${leader.perfScore}/100 (${r2(leader.metersPerDay)} m/day at ${leader.nptPct}% NPT); ${laggard.wellCode} trails at ${laggard.perfScore}/100 with ${r2(laggard.metersPerDay)} m/day and ${laggard.nptPct}% NPT.`,
    );
    insights.push(
      `Top-quartile wells average ${r1(topQmpd)} m/day vs ${r1(botQmpd)} m/day in the bottom quartile (${Math.round(((topQmpd - botQmpd) / Math.max(0.001, botQmpd)) * 100)}% faster) while their median NPT share drops from ${r1(botQnpt)}% to ${r1(topQnpt)}% — the biggest gap driver is ${gapLabel(topQmpd, topQnpt, botQmpd, botQnpt)}.`,
    );

    const byField = new Map<string, number[]>();
    for (const f of fleet) {
      const arr = byField.get(f.fieldName) ?? [];
      arr.push(f.metersPerDay);
      byField.set(f.fieldName, arr);
    }
    if (byField.size > 1) {
      const fieldRank = [...byField.entries()].map(([fn, arr]) => ({ fn, med: median(arr) })).sort((a, b) => b.med - a.med);
      insights.push(
        `${fieldRank[0].fn} outpaces the group with a median ${r1(fieldRank[0].med)} m/day versus ${r1(fieldRank[fieldRank.length - 1].med)} m/day in ${fieldRank[fieldRank.length - 1].fn} — an asset-level benchmark worth repeating during pre-spud planning.`,
      );
    }
    if (typeof nptVsCost === "number") {
      insights.push(
        Math.abs(nptVsCost) >= 0.2 && nptVsCost > 0
          ? `NPT share and modeled cost per meter show a ${corrWord(nptVsCost)} positive correlation (Pearson r = ${r2(nptVsCost)}): every hour of downtime flows straight into the deterministic cost proxy.`
          : `NPT share vs cost-per-meter correlation is ${corrWord(nptVsCost)} (Pearson r = ${r2(nptVsCost)}) — offset fixed depth-cost terms dominate the model more than downtime does.`,
      );
    }
    if (typeof ropVsDays === "number" && Math.abs(ropVsDays) >= 0.2) {
      insights.push(
        `Bit-run weighted ROP vs days-on-well correlates at Pearson r = ${r2(ropVsDays)} — faster drilling ${ropVsDays < 0 ? "does" : "does not"} translate into shorter well durations at this scope.`,
      );
    }
    if (learningCurve.length >= 2) {
      const first = learningCurve[0];
      const last = learningCurve[learningCurve.length - 1];
      insights.push(
        `Learning effect since ${first.year}: median days per well moved from ${first.medianDays} d (${first.medianMpD} m/day) to ${last.medianDays} d (${last.medianMpD} m/day); the most recent cohort has ${last.wells} wells.`,
      );
    }

    return NextResponse.json({
      scope: {
        fieldId: fieldParam && fieldParam !== "ALL" ? fieldParam : "ALL",
        fieldName: fieldName ?? "All Fields",
        wellsRanked: fleet.length,
      },
      fleet,
      medians,
      fleetMedians: medians, // contract alias — same object as `medians`
      learningCurve,
      quadrants,
      correlations: { nptVsCost, ropVsDays },
      insights: insights.slice(0, 6),
      meta: {
        formulaCost:
          "costPerMeterUsd = round((1400 + nptPct*95 + 90000/tdM^0.35) x noise), noise seeded deterministically from wellCode within [0.85, 1.15]; synthetic demo metric, not invoiced cost.",
        formulaScore:
          "perfScore = round((0.4*minmax(metersPerDay) + 0.4*(1-minmax(nptPct)) + 0.2*(1-minmax(costPerMeter))) * 100) computed across the current fleet scope only.",
        percentile: "Integer 1..99 scaled linearly from composite rank within scope (higher is better).",
        flags:
          "TOP_QUARTILE percentile>=75 | BOTTOM_QUARTILE percentile<=25 | HIGH_NPT nptPct>=max(12, 1.5x fleet median) | FAST_RIG metersPerDay>=1.3x fleet median.",
        paramMeans: "Mean of ParameterSample values per well ignoring nulls; suppressed when a parameter has fewer than 5 recorded samples. Fleet figure uses the median-of-means.",
        criticalEvents: "Drilling events with severity HIGH or CRITICAL (platform-wide convention).",
        clamps: "daysOnWell floored at 1 day; nptPct clamped to 45.",
      },
      classification: "AI_ANALYSIS",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
