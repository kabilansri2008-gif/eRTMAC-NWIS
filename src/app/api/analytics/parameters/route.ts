import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

const METRIC_MAP: Record<string, string> = {
  ROP: "ropMph",
  WOB: "wobKlb",
  RPM: "rpm",
  TORQUE: "torqueKlbFt",
  MUD_WEIGHT: "mudWeightPpg",
  PRESSURE: "sppPsi",
  TEMP: "tempC",
  FLOW: "flowRateGpm",
};

/** Per-well parameter-vs-depth series for analytics overlays. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const metric = sp.get("metric") ?? "ROP";
    const fieldId = sp.get("fieldId") ?? undefined;
    const wellCodes = (sp.get("wellCodes") ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    const limitWells = Math.min(8, numParse(sp.get("maxWells") ?? "6", 6)!);

    const key = METRIC_MAP[metric] ?? "ropMph";
    const wells = await db.well.findMany({
      where: {
        status: "DRILLED",
        ...(fieldId ? { fieldId } : {}),
        ...(wellCodes.length > 0 ? { code: { in: wellCodes } } : {}),
      },
      include: { samples: { orderBy: { mdM: "asc" }, select: { mdM: true, [key]: true } as never } },
      take: limitWells,
      orderBy: { code: "asc" },
    });

    // Downsampling for chart perf
    const STEP = Math.ceil(75 / 1); // max ~75 points per well

    return NextResponse.json({
      metric,
      unit: METRIC_UNITS[metric] ?? "",
      series: wells.map((w) => {
        let pts = (w.samples as Array<{ mdM: number } & Record<string, unknown>>)
          .map((s) => ({ mdM: s.mdM, value: (s as Record<string, unknown>)[key] as number | null }))
          .filter((p) => p.value != null) as Array<{ mdM: number; value: number }>;
        if (pts.length > STEP) {
          pts = pts.filter((_, i) => i % Math.ceil(pts.length / STEP) === 0);
        }
        const vals = pts.map((p) => p.value);
        return {
          wellCode: w.code,
          points: pts,
          stats: {
            min: vals.length ? Math.min(...vals) : null,
            max: vals.length ? Math.max(...vals) : null,
            avg: vals.length ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100 : null,
            trend:
              vals.length > 10
                ? ((vals.slice(-10).reduce((s, v) => s + v, 0)) / 10 - (vals.slice(0, 10).reduce((s, v) => s + v, 0)) / 10) >= 0
                  ? "UP"
                  : "DOWN"
                : "STABLE",
          },
        };
      }),
    });
  } catch (err) {
    return handleError(err);
  }
}

function numParse(v: string | undefined | null, fb: number): number | null {
  if (!v) return fb;
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

const METRIC_UNITS: Record<string, string> = {
  ROP: "m/h",
  WOB: "klbs",
  RPM: "rpm",
  TORQUE: "kft-lb",
  MUD_WEIGHT: "ppg",
  PRESSURE: "psi",
  TEMP: "°C",
  FLOW: "gpm",
};
