import { NextRequest } from "next/server";
import { ok, requireUser, handleError, num, distanceKm } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { AI_DISCLAIMER } from "@/lib/constants";
import { rankOffsets, computeSimilarity, type WellFeatures } from "@/lib/engines/similarity";

export type SimilarityBand = "HIGH" | "MEDIUM" | "LOW";

/** Color banding for the map indicator: 🟢 high · 🟡 medium · 🔴 low similarity. */
export function bandOf(overall: number): SimilarityBand {
  if (overall >= 70) return "HIGH";
  if (overall >= 45) return "MEDIUM";
  return "LOW";
}

function avg(vals: Array<number | null>): number | null {
  const v = vals.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

function median(vals: number[]): number {
  if (vals.length === 0) return 3200;
  const s = [...vals].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function mode(vals: string[]): string {
  const m = new Map<string, number>();
  for (const v of vals) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * GET /api/map/nearby?lat=&lng=&radiusKm=&fluid=ALL|OIL|GAS|CONDENSATE
 *
 * GeoScout proximity scan — drops a virtual scout well at the picked location and
 * returns every registered well (oil, gas, condensate) within `radiusKm`, each with:
 *  - great-circle distance from the pin (geometric, from historical surface coordinates)
 *  - AI similarity vs. the scout location (multi-factor offset-ranking engine)
 *  - similarity band HIGH/MEDIUM/LOW driving the red/yellow/green map indicator
 *  - the single best-matching (most comparable) well highlighted as `bestMatch`
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const lat = num(sp.get("lat"), null);
    const lng = num(sp.get("lng"), null);
    const radiusKm = Math.min(500, Math.max(2, num(sp.get("radiusKm"), 100)!));
    const fluid = (sp.get("fluid") ?? "ALL").toUpperCase();

    if (lat == null || lng == null) {
      return ok({ error: "lat and lng are required." }, { status: 400 });
    }
    if (!["ALL", "OIL", "GAS", "CONDENSATE"].includes(fluid)) {
      return ok({ error: "fluid must be ALL, OIL, GAS or CONDENSATE." }, { status: 400 });
    }

    const wells = await db.well.findMany({
      include: {
        field: { select: { code: true, name: true, basin: true } },
        formations: { include: { formation: true }, orderBy: { topMdM: "asc" } },
        samples: { select: { ropMph: true, wobKlb: true, rpm: true, mudWeightPpg: true } },
        pressureData: { select: { porePpg: true } },
        events: { select: { eventType: true } },
      },
      orderBy: { code: "asc" },
    });
    const formationsMeta = new Map((await db.formation.findMany()).map((f) => [f.id, f.name]));

    const enriched = wells.map((w) => {
      const distance = Math.round(distanceKm(lat, lng, w.latitude, w.longitude) * 100) / 100;
      const features: WellFeatures = {
        code: w.code,
        latitude: w.latitude,
        longitude: w.longitude,
        tdM: w.tdM,
        deviationType: w.deviationType,
        primaryFormationName: w.formations.at(-1)?.formation.name ?? null,
        formationSet: new Set(w.formations.map((f) => f.formation.name)),
        avgMudWeightPpg: avg(w.samples.map((s) => s.mudWeightPpg)),
        maxPorePpg: w.pressureData.length ? Math.max(...w.pressureData.map((p) => p.porePpg)) : null,
        avgRopMph: avg(w.samples.map((s) => s.ropMph)),
        avgWobKlb: avg(w.samples.map((s) => s.wobKlb)),
        avgRpm: avg(w.samples.map((s) => s.rpm)),
        eventTypes: new Set(w.events.map((e) => e.eventType)),
        spudYear: w.year,
      };
      return { w, distance, features };
    });

    const inRadius = enriched.filter((e) => e.distance <= radiusKm);

    // Virtual scout well at the pinned location, characterised by the local cohort
    // so similarity reflects "how representative is this well of the area I picked".
    const virtualScout: WellFeatures = {
      code: "SCOUT",
      latitude: lat,
      longitude: lng,
      tdM: inRadius.length ? median(inRadius.map((e) => e.features.tdM)) : 3200,
      deviationType: inRadius.length ? mode(inRadius.map((e) => e.features.deviationType)) : "J",
      primaryFormationName: inRadius.length
        ? mode(inRadius.map((e) => e.features.primaryFormationName).filter((f): f is string => !!f))
        : null,
      formationSet: new Set(inRadius.flatMap((e) => [...e.features.formationSet]).slice(0, 6)),
      avgMudWeightPpg: avg(inRadius.flatMap((e) => (e.features.avgMudWeightPpg != null ? [e.features.avgMudWeightPpg] : []))),
      maxPorePpg: avg(inRadius.flatMap((e) => (e.features.maxPorePpg != null ? [e.features.maxPorePpg] : []))),
      avgRopMph: avg(inRadius.flatMap((e) => (e.features.avgRopMph != null ? [e.features.avgRopMph] : []))),
      avgWobKlb: avg(inRadius.flatMap((e) => (e.features.avgWobKlb != null ? [e.features.avgWobKlb] : []))),
      avgRpm: avg(inRadius.flatMap((e) => (e.features.avgRpm != null ? [e.features.avgRpm] : []))),
      eventTypes: new Set(),
      spudYear: inRadius.length ? Math.max(...inRadius.map((e) => e.features.spudYear ?? 2024)) : 2025,
    };

    // Similarity per nearby well (AI offset-ranking engine, distance-aware).
    const similarityByCode = new Map(
      inRadius.map((e) => {
        const outcome = computeSimilarity(virtualScout, e.features, e.distance, formationsMeta);
        return [e.w.code, outcome];
      }),
    );

    const rows = enriched
      .filter((e) => e.distance <= radiusKm)
      .map((e) => {
        const sim = similarityByCode.get(e.w.code)!;
        return {
          code: e.w.code,
          name: e.w.name,
          fieldCode: e.w.field.code,
          fieldName: e.w.field.name,
          basin: e.w.field.basin,
          type: e.w.type,
          status: e.w.status,
          isPlanned: e.w.isPlanned,
          fluidType: e.w.fluidType,
          latitude: e.w.latitude,
          longitude: e.w.longitude,
          tdM: e.w.tdM,
          year: e.w.year,
          riskLevel: e.w.riskLevel,
          riskScore: e.w.riskScore,
          deviationType: e.w.deviationType,
          primaryFormation: e.features.primaryFormationName,
          distanceKm: e.distance,
          similarity: sim.overall,
          band: bandOf(sim.overall),
          factorPercents: sim.factors.percents,
          explanation: sim.explanation,
          sharedFormations: sim.sharedFormations,
        };
      })
      .sort((a, b) => b.similarity - a.similarity || a.distanceKm - b.distanceKm);

    // Counts always describe the full radius (independent of the fluid filter)
    // so the filter pills keep showing how many oil/gas/condensate wells exist.
    const counts = {
      total: rows.length,
      oil: rows.filter((w) => w.fluidType === "OIL").length,
      gas: rows.filter((w) => w.fluidType === "GAS").length,
      condensate: rows.filter((w) => w.fluidType === "CONDENSATE").length,
      planned: rows.filter((w) => w.isPlanned).length,
      high: rows.filter((w) => w.band === "HIGH").length,
      medium: rows.filter((w) => w.band === "MEDIUM").length,
      low: rows.filter((w) => w.band === "LOW").length,
    };

    const withDistance = fluid === "ALL" ? rows : rows.filter((r) => r.fluidType === fluid);

    const bestMatch = withDistance[0] ?? null;
    const nearest = [...rows].sort((a, b) => a.distanceKm - b.distanceKm)[0] ?? null;

    return ok({
      query: { lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000, radiusKm, fluid },
      counts,
      bestMatch,
      nearest,
      results: withDistance,
      classification: "AI_ANALYSIS",
      note: "Distances are great-circle geometry between surface coordinates. Similarity is produced by the NWIS multi-factor offset-ranking engine (geology, formation, depth, trajectory, pressure, drilling parameters) against a virtual scout well characterised from the local well cohort.",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
