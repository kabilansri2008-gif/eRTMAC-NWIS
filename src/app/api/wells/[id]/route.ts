import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit, distanceKm } from "@/lib/api-helpers";

/** Resolve a well by code (W-103) or id, returning the full intelligence profile. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await ctx.params;

    const well = await db.well.findFirst({
      where: isNaN(Number(id)) && !id.startsWith("cuid") ? { OR: [{ code: id.toUpperCase() }, { id }] } : { id },
      include: { field: true },
    });
    if (!well) throw new ApiError(404, `Well ${id} not found.`);

    const [trajectory, samples, mudRecords, pressureData, casing, bits, formations, events, nptEvents, documents] =
      await Promise.all([
        db.trajectoryPoint.findMany({ where: { wellId: well.id }, orderBy: { seq: "asc" } }),
        db.parameterSample.findMany({ where: { wellId: well.id }, orderBy: { mdM: "asc" } }),
        db.mudRecord.findMany({ where: { wellId: well.id }, orderBy: { mdFromM: "asc" } }),
        db.pressurePoint.findMany({ where: { wellId: well.id }, orderBy: { mdM: "asc" } }),
        db.casingSection.findMany({ where: { wellId: well.id }, orderBy: { shoeMdM: "asc" } }),
        db.bitRun.findMany({ where: { wellId: well.id }, orderBy: { number: "asc" } }),
        db.wellFormation.findMany({ where: { wellId: well.id }, include: { formation: true }, orderBy: { topMdM: "asc" } }),
        db.drillingEvent.findMany({ where: { wellId: well.id }, include: { formation: { select: { name: true } } }, orderBy: { depthMdM: "asc" } }),
        db.nptEvent.findMany({ where: { wellId: well.id }, orderBy: { depthMdM: "asc" } }),
        db.documentMeta.findMany({ where: { wellId: well.id }, orderBy: { createdAt: "desc" } }),
      ]);

    // Distances to planned well when this isn't it
    let distanceToPlannedKm: number | null = null;
    const planned = await db.well.findFirst({ where: { OR: [{ isPlanned: true }, { type: "PLANNED" }] } });
    if (planned && planned.id !== well.id) {
      distanceToPlannedKm = Math.round(distanceKm(planned.latitude, planned.longitude, well.latitude, well.longitude) * 100) / 100;
    }

    // Lessons referencing this well
    const allLessons = await db.lesson.findMany();
    const lessons = allLessons.filter((l) => {
      try {
        return (JSON.parse(l.evidenceWellCodes) as string[]).includes(well.code);
      } catch {
        return false;
      }
    });

    const avgOf = <T>(arr: T[], f: (x: T) => number | null): number | null => {
      const vals = arr.map(f).filter((v): v is number => v != null);
      return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    };

    return NextResponse.json({
      profile: {
        id: well.id,
        code: well.code,
        name: well.name,
        fieldName: well.field.name,
        fieldCode: well.field.code,
        type: well.type,
        status: well.status,
        latitude: well.latitude,
        longitude: well.longitude,
        spudDate: well.spudDate,
        completionDate: well.completionDate,
        tdM: well.tdM,
        rigName: well.rigName,
        operator: well.operator,
        year: well.year,
        deviationType: well.deviationType,
        riskScore: well.riskScore,
        riskLevel: well.riskLevel,
        isPlanned: well.isPlanned,
        plannedDepthM: well.plannedDepthM,
        plannedFormation: well.plannedFormation,
        notes: well.notes,
        distanceToPlannedKm,
        primaryFormation: formations.at(-1)?.formation?.name ?? null,
        totals: {
          events: events.length,
          criticalEvents: events.filter((e) => e.severity === "CRITICAL").length,
          highEvents: events.filter((e) => e.severity === "HIGH").length,
          nptHours: Math.round(nptEvents.reduce((s, n) => s + n.hoursLost, 0) * 10) / 10,
          documents: documents.length,
          avgRop: avgOf(samples, (s) => s.ropMph),
          avgWob: avgOf(samples, (s) => s.wobKlb),
          avgRpm: avgOf(samples, (s) => s.rpm),
          maxPorePpg: pressureData.length ? Math.max(...pressureData.map((p) => p.porePpg)) : null,
        },
      },
      trajectory,
      samples,
      mudRecords,
      pressureData,
      casing,
      bits,
      formations: formations.map((f) => ({
        id: f.id, formationId: f.formationId, name: f.formation.name, lithology: f.formation.lithology,
        colorHex: f.formation.colorHex, topMdM: f.topMdM, bottomMdM: f.bottomMdM, avgRopMph: f.avgRopMph,
      })),
      events,
      nptEvents,
      documents: documents.map((d) => ({
        id: d.id, filename: d.originalName, docType: d.docType, status: d.status,
        pageCount: d.pageCount, sizeBytes: d.sizeBytes, reviewState: d.reviewState, createdAt: d.createdAt,
      })),
      lessons,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await db.well.findFirst({ where: { OR: [{ code: id.toUpperCase() }, { id }] } });
    if (!existing) throw new ApiError(404, "Well not found.");

    const updated = await db.well.update({
      where: { id: existing.id },
      data: {
        name: body.name ?? existing.name,
        type: body.type ?? existing.type,
        status: body.status ?? existing.status,
        latitude: body.latitude ?? existing.latitude,
        longitude: body.longitude ?? existing.longitude,
        tdM: body.tdM ?? existing.tdM,
        deviationType: body.deviationType ?? existing.deviationType,
        plannedFormation: body.plannedFormation ?? existing.plannedFormation,
        notes: body.notes ?? existing.notes,
      },
    });
    await audit(user, "UPDATE_WELL", `well:${existing.code}`, JSON.stringify(Object.keys(body)), req);
    return NextResponse.json({ well: updated });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("ADMIN");
    const { id } = await ctx.params;
    const existing = await db.well.findFirst({ where: { OR: [{ code: id.toUpperCase() }, { id }] } });
    if (!existing) throw new ApiError(404, "Well not found.");
    if (existing.isPlanned || existing.type === "PLANNED") throw new ApiError(400, "The demo planned well cannot be deleted.");
    await db.well.delete({ where: { id: existing.id } });
    await audit(user, "DELETE_WELL", `well:${existing.code}`, undefined, req);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
