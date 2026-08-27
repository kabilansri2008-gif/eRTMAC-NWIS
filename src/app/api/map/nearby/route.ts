import { NextRequest } from "next/server";
import { ok, requireUser, handleError, num, distanceKm } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { AI_DISCLAIMER } from "@/lib/constants";

/**
 * GET /api/map/nearby?lat=&lng=&radiusKm=&fluid=ALL|OIL|GAS|CONDENSATE
 *
 * GeoScout proximity scan — returns every registered well (oil, gas, condensate)
 * within `radiusKm` of an arbitrary surface location, sorted nearest-first with
 * great-circle distances. Distances are computed from historical well surface
 * coordinates (Haversine formula) — deterministic geometry, not an AI output.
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
      select: {
        code: true, name: true, type: true, status: true, fluidType: true,
        latitude: true, longitude: true, tdM: true, year: true,
        riskLevel: true, riskScore: true, deviationType: true, isPlanned: true,
        field: { select: { code: true, name: true, basin: true } },
      },
      orderBy: { code: "asc" },
    });

    const withDistance = wells
      .map((w) => ({
        code: w.code,
        name: w.name,
        fieldCode: w.field.code,
        fieldName: w.field.name,
        basin: w.field.basin,
        type: w.type,
        status: w.status,
        isPlanned: w.isPlanned,
        fluidType: w.fluidType,
        latitude: w.latitude,
        longitude: w.longitude,
        tdM: w.tdM,
        year: w.year,
        riskLevel: w.riskLevel,
        riskScore: w.riskScore,
        deviationType: w.deviationType,
        distanceKm: Math.round(distanceKm(lat, lng, w.latitude, w.longitude) * 100) / 100,
      }))
      .filter((w) => w.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    const results = fluid === "ALL" ? withDistance : withDistance.filter((w) => w.fluidType === fluid);
    const counts = {
      total: withDistance.length,
      oil: withDistance.filter((w) => w.fluidType === "OIL").length,
      gas: withDistance.filter((w) => w.fluidType === "GAS").length,
      condensate: withDistance.filter((w) => w.fluidType === "CONDENSATE").length,
      planned: withDistance.filter((w) => w.isPlanned).length,
    };

    return ok({
      query: { lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000, radiusKm, fluid },
      counts,
      nearest: withDistance[0] ?? null,
      results,
      classification: "HISTORICAL_DATA",
      note: "Proximity scan uses great-circle (Haversine) distance between surface coordinates of the picked location and each registered wellbore.",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
