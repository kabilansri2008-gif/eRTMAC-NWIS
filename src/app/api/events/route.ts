import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const eventType = sp.get("eventType") ?? undefined;
    const severity = sp.get("severity") ?? undefined;
    const fieldId = sp.get("fieldId") ?? undefined;
    const depthMin = num(sp.get("depthMin"), null);
    const depthMax = num(sp.get("depthMax"), null);
    const q = sp.get("q") ?? undefined;
    const limit = Math.min(500, num(sp.get("limit"), 200)!);

    const where: Record<string, unknown> = {};
    if (eventType && eventType !== "ALL") where.eventType = eventType;
    if (severity && severity !== "ALL") where.severity = severity;
    if (depthMin != null || depthMax != null) {
      where.depthMdM = { ...(depthMin != null ? { gte: depthMin } : {}), ...(depthMax != null ? { lte: depthMax } : {}) };
    }
    if (fieldId) where.well = { fieldId };

    let events = await db.drillingEvent.findMany({
      where,
      include: { well: { select: { code: true, fieldId: true } }, formation: { select: { name: true } } },
      orderBy: [{ dateOccurred: "desc" }],
      take: limit,
    });

    // refine select workaround (fieldName rel doesn't exist on well relation; fetch fields separately)
    const fieldIds = [...new Set(events.map((e) => e.well.fieldId))];
    const fieldNames = await db.field.findMany({ where: { id: { in: fieldIds } }, select: { id: true, name: true, code: true } });
    const fnameById = new Map(fieldNames.map((f) => [f.id, f]));

    let items = events.map((e) => ({
      id: e.id,
      wellCode: e.well.code,
      fieldName: fnameById.get(e.well.fieldId)?.name ?? "",
      eventType: e.eventType,
      severity: e.severity,
      depthMdM: e.depthMdM,
      durationHr: e.durationHr,
      dateOccurred: e.dateOccurred,
      description: e.description,
      rootCause: e.rootCause,
      resolution: e.resolution,
      costImpactUsd: e.costImpactUsd,
      formationName: e.formation?.name ?? null,
    }));

    if (q) {
      const lq = q.toLowerCase();
      items = items.filter(
        (i) =>
          i.description.toLowerCase().includes(lq) ||
          i.wellCode.toLowerCase().includes(lq) ||
          i.eventType.toLowerCase().includes(lq) ||
          (i.rootCause ?? "").toLowerCase().includes(lq),
      );
    }

    return NextResponse.json({ total: items.length, items });
  } catch (err) {
    return handleError(err);
  }
}
