import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num, distanceKm } from "@/lib/api-helpers";

/** Map markers + risk zone bubbles with full filter support. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const fieldId = sp.get("fieldId") ?? undefined;
    const risk = sp.get("risk") ?? undefined;
    const wellType = sp.get("type") ?? undefined;
    const formationName = sp.get("formation") ?? undefined;
    const depthMin = num(sp.get("depthMin"), null);
    const depthMax = num(sp.get("depthMax"), null);
    const yearMin = num(sp.get("yearMin"), null);
    // Optional radius search
    const centerLat = num(sp.get("centerLat"), null);
    const centerLng = num(sp.get("centerLng"), null);
    const radiusKm = num(sp.get("radiusKm"), null);

    const wells = await db.well.findMany({
      ...(fieldId ? { where: { fieldId } } : {}),
      include: {
        field: { select: { name: true } },
        formations: { include: { formation: true }, orderBy: { topMdM: "asc" } },
        events: { select: { severity: true } },
        nptEvents: { select: { hoursLost: true } },
      },
      orderBy: { code: "asc" },
    });

    interface MapRow {
      code: string; name: string; fieldName: string; type: string; status: string; fluidType: string;
      latitude: number; longitude: number; tdM: number; year: number;
      riskScore: number; riskLevel: string; deviationType: string;
      primaryFormation: string | null; eventCount: number; nptHours: number;
      distanceToPlannedKm?: number | null;
    }
    let markers: MapRow[] = wells.map((w) => ({
      code: w.code,
      name: w.name,
      fieldName: w.field.name,
      type: w.type,
      status: w.status,
      fluidType: w.fluidType,
      latitude: w.latitude,
      longitude: w.longitude,
      tdM: w.tdM,
      year: w.year,
      riskScore: w.riskScore,
      riskLevel: w.riskLevel,
      deviationType: w.deviationType,
      primaryFormation: w.formations.at(-1)?.formation.name ?? null,
      eventCount: w.events.length,
      nptHours: Math.round(w.nptEvents.reduce((s, n) => s + n.hoursLost, 0)),
    }));

    if (formationName && formationName !== "ALL") markers = markers.filter((m) => m.primaryFormation === formationName);
    if (risk && risk !== "ALL") markers = markers.filter((m) => m.riskLevel === risk || (m.type === "PLANNED" && risk === "ALL"));
    if (wellType && wellType !== "ALL") markers = markers.filter((m) => (wellType === "PLANNED" ? m.type === "PLANNED" : m.type !== "PLANNED"));
    if (depthMin != null) markers = markers.filter((m) => m.tdM >= depthMin);
    if (depthMax != null) markers = markers.filter((m) => m.tdM <= depthMax);
    if (yearMin != null) markers = markers.filter((m) => (m.year ?? 0) >= yearMin);

    // compute distance to planned well for context when present
    const planned = wells.find((w) => w.isPlanned || w.type === "PLANNED");
    if (planned && centerLat == null) {
      markers = markers.map((m) =>
        m.code === planned.code
          ? m
          : { ...m, distanceToPlannedKm: Math.round(distanceKm(planned.latitude, planned.longitude, m.latitude, m.longitude) * 100) / 100 },
      );
    }
    markers.sort((a, b) => (a.distanceToPlannedKm ?? 1e9) - (b.distanceToPlannedKm ?? 1e9));

    if (radiusKm != null && centerLat != null && centerLng != null) {
      markers = markers.filter((m) => {
        const d = distanceKm(centerLat, centerLng, m.latitude, m.longitude);
        return d <= radiusKm;
      });
    }

    const zones = await db.riskZone.findMany({
      ...(fieldId ? { where: {} as never } : {}),
    });
    const fieldById = fieldId ? await db.field.findUnique({ where: { id: fieldId }, select: { code: true } }) : null;

    return NextResponse.json({
      markers: markers.map((m) => ("distanceToPlannedKm" in m ? m : { ...m, distanceToPlannedKm: null })),
      zones: zones
        .filter((z) => !fieldId || z.fieldCode === fieldById?.code)
        .map((z) => ({ ...z, evidenceWellCodes: JSON.parse(z.evidenceWellCodes) })),
      plannedWell: planned ? { code: planned.code, latitude: planned.latitude, longitude: planned.longitude } : null,
    });
  } catch (err) {
    return handleError(err);
  }
}
