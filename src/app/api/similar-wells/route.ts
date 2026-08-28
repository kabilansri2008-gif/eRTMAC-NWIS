import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";
import { rankOffsets, PRIMARY_BY_FIELD_CODE, type WellFeatures } from "@/lib/engines/similarity";

/**
 * Similarity ranking against a stored planned well (default W-501).
 * Results are recomputed live with the similarity engine and cached for dashboard reuse.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const targetCode = (sp.get("plannedWellCode") ?? "").toUpperCase();
    const topN = Math.min(25, Math.max(1, Number(sp.get("topN") ?? 10)));
    const explainOffset = sp.get("offsetWellCode")?.toUpperCase() ?? undefined;

    let target = targetCode ? await db.well.findUnique({ where: { code: targetCode } }) : null;
    if (!target) {
      target = await db.well.findFirst({ where: { OR: [{ isPlanned: true }, { type: "PLANNED" }] } });
    }
    if (!target) throw new ApiError(404, `Planned well not found.`);

    const offsets = await db.well.findMany({
      where: { status: "DRILLED" },
      include: {
        field: true,
        formations: { include: { formation: true }, orderBy: { topMdM: "asc" } },
        samples: { select: { ropMph: true, wobKlb: true, rpm: true, mudWeightPpg: true } },
        pressureData: { select: { porePpg: true } },
        events: { select: { eventType: true, severity: true } },
        nptEvents: { select: { hoursLost: true } },
      },
    });

    const toFeatures = (w: (typeof offsets)[number], isTarget = false): WellFeatures => ({
      code: isTarget ? target.code : w.code,
      latitude: isTarget ? target.latitude : w.latitude,
      longitude: isTarget ? target.longitude : w.longitude,
      tdM: isTarget ? (target.plannedDepthM ?? target.tdM) : w.tdM,
      deviationType: isTarget ? target.deviationType : w.deviationType,
      primaryFormationName: isTarget
        ? target.plannedFormation ?? "Zubair Sandstone"
        : PRIMARY_BY_FIELD_CODE[w.field.code] ?? w.formations.at(-1)?.formation.name ?? null,
      formationSet: isTarget
        ? new Set([target.plannedFormation ?? "Zubair Sandstone"])
        : new Set(w.formations.map((f) => f.formation.name)),
      avgMudWeightPpg: avgOf(isTarget ? [12.4] : w.samples.map((s) => s.mudWeightPpg)),
      maxPorePpg: isTarget ? 11.8 : w.pressureData.length ? Math.max(...w.pressureData.map((p) => p.porePpg)) : null,
      avgRopMph: avgOf(isTarget ? [22] : w.samples.map((s) => s.ropMph)),
      avgWobKlb: avgOf(isTarget ? [27] : w.samples.map((s) => s.wobKlb)),
      avgRpm: avgOf(isTarget ? [135] : w.samples.map((s) => s.rpm)),
      eventTypes: new Set([]),
      spudYear: isTarget ? 2025 : w.year,
    });

    function avgOf(vals: Array<number | null | undefined>): number | null {
      const v = vals.filter((x): x is number => x != null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    }

    const plannedF = toFeatures(offsets[0]!, true);
    const offsF = offsets.map((o) => toFeatures(o));

    const nameMeta = new Map(
      [...new Set(await db.formation.findMany().then((fs) => fs.map((f) => f.name)))].map((n) => [n, n]),
    );

    const scored = rankOffsets(plannedF, offsF, nameMeta);
    const metaById = new Map<string, (typeof offsets)[number]>();
    for (const o of offsets) metaById.set(o.code, o);

    const results = scored.slice(0, topN).map((r, i) => {
      const off = metaById.get(r.offsetCode)!;
      return {
        rank: i + 1,
        wellCode: r.offsetCode,
        overall: r.overall,
        distanceKm: r.distanceKm,
        scoresPercent: r.factors.percents,
        explanation: r.explanation,
        sharedFormations: r.sharedFormations,
        fieldName: off.field.name,
        tdM: off.tdM,
        deviationType: off.deviationType,
        year: off.year,
        riskLevel: off.riskLevel,
        nptHours: Math.round(off.nptEvents.reduce((s, n) => s + n.hoursLost, 0)),
        criticalEvents: off.events.filter((e) => e.severity === "CRITICAL").length,
      };
    });

    // Persist cache for dashboard reuse
    const now = new Date();
    for (const [i, r] of results.entries()) {
      await db.similarityCache.upsert({
        where: { targetCode_offsetCode: { targetCode, offsetCode: r.wellCode } },
        create: {
          targetCode, offsetCode: r.wellCode, overall: r.overall,
          geo: r.scoresPercent.Geology / 100, formation: r.scoresPercent.Formation / 100,
          depth: r.scoresPercent.Depth / 100, trajectory: r.scoresPercent.Trajectory / 100,
          pressure: r.scoresPercent.Pressure / 100, drilling: r.scoresPercent.Drilling / 100,
          explanation: r.explanation, rank: i + 1, computedAt: now,
        },
        update: {
          overall: r.overall,
          geo: r.scoresPercent.Geology / 100, formation: r.scoresPercent.Formation / 100,
          depth: r.scoresPercent.Depth / 100, trajectory: r.scoresPercent.Trajectory / 100,
          pressure: r.scoresPercent.Pressure / 100, drilling: r.scoresPercent.Drilling / 100,
          explanation: r.explanation, rank: i + 1, computedAt: now,
        },
      });
    }

    let explanationDetail: unknown = null;
    if (explainOffset) {
      const found = results.find((r) => r.wellCode === explainOffset);
      if (found) {
        explanationDetail = {
          ...found,
          narrative:
            found.explanation +
            ` The factor-level breakdown shows ${Object.entries(found.scoresPercent)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([k, v]) => `${k} at ${v}%`)
              .join(", ")}, which anchors its #${found.rank} analog position for ${targetCode}.`,
        };
      }
    }

    return NextResponse.json({
      target: { code: target.code, name: target.name, tdM: target.plannedDepthM ?? target.tdM, formation: target.plannedFormation, latitude: target.latitude, longitude: target.longitude },
      engineVersion: "nwis-similarity-v1.2.0",
      results,
      explanationDetail,
    });
  } catch (err) {
    return handleError(err);
  }
}
