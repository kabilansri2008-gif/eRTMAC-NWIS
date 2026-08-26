import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num } from "@/lib/api-helpers";
import { rankOffsets, PRIMARY_BY_FIELD_CODE, type WellFeatures } from "@/lib/engines/similarity";

/** AI-powered offset finder around an arbitrary planned location. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const lat = num(sp.get("lat"), null);
    const lng = num(sp.get("lng"), null);
    const radiusKm = Math.min(50, Math.max(0.5, num(sp.get("radiusKm"), 10)!));
    const targetDepthM = num(sp.get("targetDepthM"), null);
    const formationName = sp.get("formation") ?? undefined;
    const wellType = sp.get("deviationType") ?? undefined;
    const topN = Math.min(20, Math.max(1, num(sp.get("topN"), 10)!));

    if (lat == null || lng == null) {
      return NextResponse.json({ error: "lat and lng are required." }, { status: 400 });
    }

    const wells = await db.well.findMany({
      where: { status: "DRILLED", type: { not: "PLANNED" } },
      include: {
        field: true,
        formations: { include: { formation: true }, orderBy: { topMdM: "asc" } },
        samples: { select: { ropMph: true, wobKlb: true, rpm: true, mudWeightPpg: true } },
        pressureData: { select: { porePpg: true } },
        events: { select: { eventType: true } },
      },
    });

    const toFeatures = (w: (typeof wells)[number]): WellFeatures => ({
      code: w.code,
      latitude: w.latitude,
      longitude: w.longitude,
      tdM: w.tdM,
      deviationType: w.deviationType,
      primaryFormationName: PRIMARY_BY_FIELD_CODE[w.field.code] ?? w.formations.at(-1)?.formation.name ?? null,
      formationSet: new Set(w.formations.map((f) => f.formation.name)),
      avgMudWeightPpg: avg(w.samples.map((s) => s.mudWeightPpg)),
      maxPorePpg: w.pressureData.length ? Math.max(...w.pressureData.map((p) => p.porePpg)) : null,
      avgRopMph: avg(w.samples.map((s) => s.ropMph)),
      avgWobKlb: avg(w.samples.map((s) => s.wobKlb)),
      avgRpm: avg(w.samples.map((s) => s.rpm)),
      eventTypes: new Set(w.events.map((e) => e.eventType)),
      spudYear: w.year,
    });

    function avg(vals: Array<number | null>): number | null {
      const v = vals.filter((x): x is number => x != null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    }

    const plannedVirtual: WellFeatures = {
      code: "VIRTUAL",
      latitude: lat,
      longitude: lng,
      tdM: targetDepthM ?? 3200,
      deviationType: wellType && wellType !== "ALL" ? wellType : "J",
      primaryFormationName: formationName && formationName !== "ALL" ? formationName : "Zubair Sandstone",
      formationSet: formationName && formationName !== "ALL" ? new Set([formationName]) : new Set(["Zubair Sandstone", "Kurra Dolomite", "Yamama Carbonate"]),
      avgMudWeightPpg: 12.2,
      maxPorePpg: 11.6,
      avgRopMph: 21,
      avgWobKlb: 26,
      avgRpm: 140,
      eventTypes: new Set(),
      spudYear: 2025,
    };

    const fmt = new Map((await db.formation.findMany()).map((f) => [f.id, f.name]));
    // For our scoring we use names directly; build meta by name for shared list labels
    const nameMeta = new Map([...fmt.values()].map((n) => [n, n]));

    const allOffsets = wells.map(toFeatures);
    const inRadius = allOffsets.filter((o) => {
      const d = haversine(lat, lng, o.latitude, o.longitude);
      return d <= radiusKm * 1.6; // slightly generous then rank & cut
    });
    const ranked = rankOffsets(plannedVirtual, inRadius.length >= 5 ? inRadius : allOffsets, nameMeta);

    return NextResponse.json({
      query: { lat, lng, radiusKm, targetDepthM, formation: formationName, topN },
      results: ranked.slice(0, topN).map((r, i) => ({
        rank: i + 1,
        wellCode: r.offsetCode,
        overall: r.overall,
        distanceKm: r.distanceKm,
        scoresPercent: r.factors.percents,
        explanation: r.explanation,
        sharedFormations: r.sharedFormations,
        tdM: allOffsets.find((o) => o.code === r.offsetCode)?.tdM ?? null,
        deviationType: allOffsets.find((o) => o.code === r.offsetCode)?.deviationType ?? null,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
