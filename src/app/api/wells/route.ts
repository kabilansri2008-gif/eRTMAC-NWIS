import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit, num } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const fieldId = sp.get("fieldId") ?? undefined;
    const q = sp.get("q") ?? undefined;
    const type = sp.get("type") ?? undefined;
    const risk = sp.get("risk") ?? undefined;
    const includePlanned = sp.get("includePlanned") !== "false";

    const where: Record<string, unknown> = {};
    if (fieldId) where.fieldId = fieldId;
    if (type && type !== "ALL") where.type = type;
    if (risk && risk !== "ALL") where.riskLevel = risk;
    if (!includePlanned) where.isPlanned = false;

    const all = await db.well.findMany({
      where,
      include: {
        field: { select: { name: true, code: true } },
        events: { select: { eventType: true, severity: true, depthMdM: true } },
        nptEvents: { select: { hoursLost: true } },
        formations: { select: { formationId: true } },
      },
      orderBy: { code: "asc" },
    });

    let items = all;
    if (q) {
      const lq = q.toLowerCase();
      items = items.filter(
        (w) =>
          w.code.toLowerCase().includes(lq) ||
          w.name.toLowerCase().includes(lq) ||
          w.field.code.toLowerCase().includes(lq) ||
          w.type.toLowerCase().includes(lq),
      );
    }

    return NextResponse.json({
      total: items.length,
      items: items.map((w) => ({
        id: w.id,
        code: w.code,
        name: w.name,
        fieldName: w.field.name,
        fieldCode: w.field.code,
        type: w.type,
        status: w.status,
        latitude: w.latitude,
        longitude: w.longitude,
        tdM: w.tdM,
        year: w.year,
        spudDate: w.spudDate,
        deviationType: w.deviationType,
        riskScore: w.riskScore,
        riskLevel: w.riskLevel,
        plannedFormation: w.plannedFormation,
        eventCount: w.events.length,
        criticalEventCount: w.events.filter((e) => e.severity === "CRITICAL" || e.severity === "HIGH").length,
        nptHours: Math.round(w.nptEvents.reduce((s, e) => s + e.hoursLost, 0) * 10) / 10,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const body = await req.json();
    const code = String(body.code ?? "").trim().toUpperCase();
    if (!/^W-\d{3}$/.test(code)) throw new Error("Well code must match pattern W-### (e.g., W-601).");

    const exists = await db.well.findUnique({ where: { code } });
    if (exists) throw new Error(`Well ${code} already exists.`);

    const field = await db.field.findUnique({ where: { id: String(body.fieldId) } });
    if (!field) throw new Error("Unknown field.");

    const well = await db.well.create({
      data: {
        code,
        name: String(body.name ?? `New Well ${code}`),
        fieldId: field.id,
        type: ["PLANNED", "EXPLORATION", "DEVELOPMENT", "APPRAISAL", "INJECTION"].includes(body.type) ? body.type : "PLANNED",
        status: body.status === "DRILLED" ? "DRILLED" : "PLANNED",
        latitude: num(body.latitude, field.centerLat)!,
        longitude: num(body.longitude, field.centerLng)!,
        tdM: num(body.tdM, 3000)!,
        plannedDepthM: num(body.tdM, 3000),
        plannedFormation: body.plannedFormation ?? null,
        deviationType: ["VERTICAL", "J", "S", "HORIZONTAL"].includes(body.deviationType) ? body.deviationType : "VERTICAL",
        isPlanned: body.isPlanned ?? body.status !== "DRILLED",
        notes: body.notes ?? null,
        year: new Date().getFullYear(),
      },
    });
    await audit(user, "CREATE_WELL", `well:${code}`, `field=${field.name}`, req);
    return NextResponse.json({ well }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
