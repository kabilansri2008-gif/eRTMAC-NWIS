import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

/**
 * Simulated real-time drilling feed (Live Mode prototype).
 * Produces a random-walk sensor snapshot anchored to the planned well context,
 * then pattern-matches against historical analogs to raise advisory flags.
 * The UI must present this as SIMULATION — never as equipment control.
 */
const state: Record<string, { depth: number; lastTick: number }> = {};

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const wellCode = (sp.get("plannedWellCode") ?? "W-501").toUpperCase();
    const depthOverride = num(sp.get("depth"), null);
    const reset = sp.get("reset") === "1";

    const well = await db.well.findUnique({ where: { code: wellCode } });
    if (!well) return NextResponse.json({ error: `Well ${wellCode} not found` }, { status: 404 });

    const s =
      state[wellCode] && !reset
        ? state[wellCode]
        : (state[wellCode] = { depth: Math.max(2000, depthOverride ?? 2450), lastTick: Date.now() });

    // advance random walk
    const dt = Math.min(4, Math.max(1, (Date.now() - s.lastTick) / 1000));
    s.lastTick = Date.now();
    const seed = s.depth;
    const noise = ((Math.sin(seed * 12.9898) * 43758.5453) % 1) * 2 - 1;

    s.depth = Math.min((well.plannedDepthM ?? 3450), s.depth + 2.4 * dt * (1 + noise * 0.35));

    const wob = 24 + Math.sin(s.depth / 90) * 6 + noise * 2.5;
    const rop = 19 + Math.cos(s.depth / 60) * 7 + noise * 3.2;
    const rpm = 120 + Math.sin(s.depth / 110) * 28 + noise * 8;
    const torque = 18 + Math.sin(s.depth / 70) * 6 + (s.depth > 2700 ? Math.abs(noise) * 5 : 0);
    const mudWeight = 11.4 + (s.depth > 2760 ? 0.9 : 0) + (s.depth > 3260 ? 0.6 : 0);
    const spp = 3200 + Math.sin(s.depth / 85) * 420 + noise * 140;

    const sensors = {
      depthM: Math.round(s.depth),
      ropMph: Math.round(rop * 10) / 10,
      wobKlb: Math.round(wob * 10) / 10,
      rpm: Math.round(rpm),
      torqueKlbFt: Math.round(torque * 10) / 10,
      mudWeightPpg: Math.round(mudWeight * 100) / 100,
      sppPsi: Math.round(spp),
    };

    // ---- Pattern match against historical analogs near current depth
    const sims = await db.similarityCache.findMany({ where: { targetCode: wellCode }, orderBy: { overall: "desc" }, take: 6 });
    const codes = sims.map((x) => x.offsetCode);

    const zoneHits = await db.riskZone.findMany({
      where: { fieldCode: "FIELD_ALPHA", depthFromM: { lte: s.depth + 80 }, depthToM: { gte: s.depth } },
    });

    const nearbyEvents = await db.drillingEvent.findMany({
      where: { well: { code: { in: codes } }, depthMdM: { lte: s.depth + 150, gte: s.depth - 260 } },
      include: { well: { select: { code: true } }, formation: { select: { name: true } } },
      orderBy: { severity: "desc" },
      take: 8,
    });
    const criticalNearby = nearbyEvents.filter((e) => e.severity === "CRITICAL" || e.severity === "HIGH");

    const inStuckWindow = s.depth >= 2650 && s.depth <= 3050;
    const advisory: Array<{ type: string; message: string; probability: number; confidence: number; evidence: string[]; evidenceEvents: Array<{ wellCode: string; depthMdM: number; description: string }> }> = [];

    if (inStuckWindow && criticalNearby.length >= 2 && codes.length > 0) {
      advisory.push({
        type: "STUCK_PIPE",
        message: `Current conditions resemble ${criticalNearby.length} historical stuck-pipe event(s) among ${codes.slice(0, 3).join(", ")} at comparable depths.`,
        probability: Math.min(0.92, 0.62 + criticalNearby.length * 0.06),
        confidence: 88,
        evidence: [...new Set(criticalNearby.map((e) => e.well.code))].slice(0, 4),
        evidenceEvents: criticalNearby.slice(0, 4).map((e) => ({ wellCode: e.well.code, depthMdM: e.depthMdM, description: e.description.slice(0, 160) })),
      });
    }
    for (const z of zoneHits.slice(0, 2)) {
      advisory.push({
        type: z.riskType,
        message: `Entering registered risk zone ${z.depthFromM}\u2013${z.depthToM} m (${z.description})`,
        probability: z.probability,
        confidence: z.confidence,
        evidence: JSON.parse(z.evidenceWellCodes).slice(0, 4),
        evidenceEvents: [],
      });
    }

    return NextResponse.json({
      simulated: true,
      sensors,
      trendHint: torque > 30 ? "TORQUE_RISING" : rop < 13 ? "ROP_DEGRADING" : "NOMINAL",
      analogWells: codes.slice(0, 6),
      advisory,
      advisoryNote:
        advisory.length > 0
          ? "Advisories compare simulated surface readings with historical offset patterns only."
          : null,
      disclaimer: AI_DISCLAIMER,
      controlNotice: "NWIS provides decision support only — it never issues commands to drilling equipment.",
    });
  } catch (err) {
    return handleError(err);
  }
}
