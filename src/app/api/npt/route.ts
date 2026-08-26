import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num } from "@/lib/api-helpers";

/** NPT deep-dive bundle. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const fieldId = req.nextUrl.searchParams.get("fieldId") ?? undefined;

    const rows = await db.nptEvent.findMany({
      ...(fieldId ? { where: { well: { fieldId } } } : {}),
      include: { well: { select: { code: true, field: { select: { name: true } } } }, formation: { select: { name: true } } },
    });

    const totalHours = rows.reduce((s, r) => s + r.hoursLost, 0);
    const byCategoryMap = new Map<string, number>();
    const byWellMap = new Map<string, number>();
    const byFormationMap = new Map<string, number>();

    for (const r of rows) {
      byCategoryMap.set(r.category, (byCategoryMap.get(r.category) ?? 0) + r.hoursLost);
      byWellMap.set(r.well.code, (byWellMap.get(r.well.code) ?? 0) + r.hoursLost);
      if (r.formation?.name) byFormationMap.set(r.formation.name, (byFormationMap.get(r.formation.name) ?? 0) + r.hoursLost);
    }

    // Depth bands
    const bands = [[0, 600], [600, 1200], [1200, 1800], [1800, 2400], [2400, 3000], [3000, 3600], [3600, 4400]];
    const byDepth = bands.map(([a, b]) => ({
      band: `${a}-${b}`,
      mid: (a + b) / 2,
      hours: Math.round(rows.filter((r) => r.depthMdM >= a && r.depthMdM < b).reduce((s, r) => s + r.hoursLost, 0)),
    }));

    // Top individual causes
    const byCause = new Map<string, number>();
    for (const r of rows) {
      const key = `${r.category}|${(r.causeCode ?? "GENERAL")}`;
      byCause.set(key, (byCause.get(key) ?? 0) + r.hoursLost);
    }
    const topCauses = [...byCause.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 10)
      .map(([k, h]) => ({ category: k.split("|")[0], causeCode: k.split("|")[1], hours: Math.round(h * 10) / 10 }));

    // anomalies: wells with NPT > mean+2σ
    const perWell = [...byWellMap.values()];
    const mean = perWell.reduce((s, v) => s + v, 0) / (perWell.length || 1);
    const sd = Math.sqrt(perWell.reduce((s, v) => s + (v - mean) ** 2, 0) / (perWell.length || 1));
    const outlierWells = [...byWellMap.entries()]
      .filter(([, h]) => h > mean + 2 * sd)
      .map(([code]) => code);

    return NextResponse.json({
      totals: {
        eventsCount: rows.length,
        totalHours: Math.round(totalHours * 10) / 10,
        avgPerWell: Math.round((totalHours / (byWellMap.size || 1)) * 10) / 10,
        worstDepthBand: byDepth.sort((a, b) => b.hours - a.hours)[0]?.band ?? "n/a",
        outliers: outlierWells,
        anomalyThresholdHours: Math.round(mean + 2 * sd),
      },
      byCategory: [...byCategoryMap.entries()].map(([c, h]) => ({ category: c, hours: Math.round(h * 10) / 10 })).sort((a, b) => b.hours - a.hours),
      byWell: [...byWellMap.entries()].map(([c, h]) => ({ wellCode: c, hours: Math.round(h * 10) / 10 })).sort((a, b) => b.hours - a.hours).slice(0, 15),
      byFormation: [...byFormationMap.entries()].map(([f, h]) => ({ formation: f, hours: Math.round(h * 10) / 10 })).sort((a, b) => b.hours - a.hours),
      byDepth: byDepth.sort((a, b) => a.mid - b.mid),
      topCauses,
      recent: rows
        .sort((a, b) => b.dateOccurred.getTime() - a.dateOccurred.getTime())
        .slice(0, 12)
        .map((r) => ({
          wellCode: r.well.code, category: r.category, hoursLost: r.hoursLost, depthMdM: r.depthMdM,
          dateOccurred: r.dateOccurred, description: r.description, formationName: r.formation?.name ?? null,
        })),
    });
  } catch (err) {
    return handleError(err);
  }
}
