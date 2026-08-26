import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

/**
 * Depth-vs-Risk heatmap matrix.
 * Rows: risk types · Cols: depth bands · value: weighted historical intensity 0..100.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const fieldCode = sp.get("fieldCode")?.toUpperCase() ?? undefined;
    const wellCodes = (sp.get("wellCodes") ?? "").split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);

    const events = await db.drillingEvent.findMany({
      ...(wellCodes.length ? { where: { well: { code: { in: wellCodes } } } } : {}),
      include: { well: { select: { code: true, field: { select: { code: true } } } } },
    });

    const filtered = events.filter((e) => !fieldCode || e.well.field.code === fieldCode);

    const BANDS = [[0, 400], [400, 800], [800, 1200], [1200, 1600], [1600, 2000], [2000, 2400], [2400, 2800], [2800, 3200], [3200, 3600], [3600, 4000], [4000, 4400]];
    const TYPES = ["STUCK_PIPE", "LOST_CIRCULATION", "KICK", "HIGH_PRESSURE", "WELLBORE_INSTABILITY", "HOLE_CLEANING", "TORQUE_DRAG", "DIFFERENTIAL_STUCK"];
    const SEV_W: Record<string, number> = { CRITICAL: 1, HIGH: 0.72, MEDIUM: 0.45, LOW: 0.22 };

    const matrix = TYPES.map((t) => ({
      riskType: t,
      cells: BANDS.map(([a, b]) => {
        const evs = filtered.filter((e) => e.eventType === t && e.depthMdM >= a && e.depthMdM < b);
        const raw = evs.reduce((s, e) => s + (SEV_W[e.severity] ?? 0.3), 0);
        // normalize to a friendly 0..100 visual scale
        const intensity = Math.min(100, Math.round(raw * 26));
        return { band: `${a}-${b}`, from: a, to: b, intensity, events: evs.length };
      }),
    })).filter((row) => row.cells.some((c) => c.intensity > 0));

    const maxDepth = Math.max(...filtered.map((e) => e.depthMdM), 3600);

    return NextResponse.json({
      bands: BANDS.map(([a, b]) => `${a}-${b}`),
      matrix,
      totalsByType: Object.fromEntries(
        TYPES.map((t) => [t, filtered.filter((e) => e.eventType === t).length]),
      ),
      eventCount: filtered.length,
      maxDepthBand: maxDepth,
    });
  } catch (err) {
    return handleError(err);
  }
}
