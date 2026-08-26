import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const fieldId = req.nextUrl.searchParams.get("fieldId");
    const field = fieldId ? await db.field.findUnique({ where: { id: fieldId }, select: { code: true } }) : null;

    const formations = await db.formation.findMany({ orderBy: { typicalTopM: "asc" } });

    const enrich = await Promise.all(
      formations.map(async (f) => {
        const wfCount = await db.wellFormation.count({
          where: { formationId: f.id, ...(fieldId && field ? { well: { field: { code: field.code } } } : {}) },
        });
        const events = await db.drillingEvent.findMany({
          where: {
            formationId: f.id,
            ...(fieldId && field ? { well: { field: { code: field.code } } } : {}),
          },
          select: { eventType: true, severity: true },
        });
        const nptRows = await db.nptEvent.findMany({
          where: { formationId: f.id, ...(fieldId && field ? { well: { field: { code: field.code } } } : {}) },
          select: { hoursLost: true },
        });
        const samples = await db.wellFormation.findMany({
          where: { formationId: f.id, ...(fieldId && field ? { well: { field: { code: field.code } } } : {}) },
          select: { avgRopMph: true },
        });
        const ropVals = samples.map((s) => s.avgRopMph).filter((v): v is number => v != null);

        const sevWeight = events.reduce((s, e) => s + (e.severity === "CRITICAL" ? 0.3 : e.severity === "HIGH" ? 0.18 : e.severity === "MEDIUM" ? 0.08 : 0.03), 0);
        const riskScore = Math.min(0.97, 0.06 + sevWeight * 0.9 + Math.min(0.15, nptRows.reduce((s, n) => s + n.hoursLost, 0) / 3000));
        const byType = new Map<string, number>();
        for (const e of events) byType.set(e.eventType, (byType.get(e.eventType) ?? 0) + 1);

        return {
          id: f.id,
          name: f.name,
          lithology: f.lithology,
          colorHex: f.colorHex,
          description: f.description,
          typicalTopM: f.typicalTopM,
          typicalBottomM: f.typicalBottomM,
          wellsEncountered: wfCount,
          totalEvents: events.length,
          problemsByType: Object.fromEntries(byType),
          nptHours: Math.round(nptRows.reduce((s, n) => s + n.hoursLost, 0)),
          avgRop: ropVals.length ? Math.round((ropVals.reduce((s, v) => s + v, 0) / ropVals.length) * 10) / 10 : null,
          riskScore: Math.round(riskScore * 100) / 100,
          severity: riskScore >= 0.6 ? "HIGH" : riskScore >= 0.32 ? "MEDIUM" : "LOW",
        };
      }),
    );

    enrich.sort((a, b) => b.riskScore - a.riskScore);
    return NextResponse.json({ formations: enrich });
  } catch (err) {
    return handleError(err);
  }
}
