import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";
import { predictAllRisks, type OffsetContext, type HistoricalEventLite } from "@/lib/engines/risk";
import { AI_DISCLAIMER } from "@/lib/constants";

/** Explainable risk predictions for a planned well. POST triggers recompute; GET returns cached/latest. */
async function computeFor(plannedCode: string) {
  const target = await db.well.findUnique({ where: { code: plannedCode } });
  if (!target) throw new ApiError(404, `Well ${plannedCode} not found.`);

  // top offsets by cached similarity
  const sims = await db.similarityCache.findMany({ where: { targetCode: plannedCode }, orderBy: { overall: "desc" }, take: 8 });

  let offsCtx: OffsetContext[];
  if (sims.length >= 3) {
    offsCtx = sims.map((s) => ({
      code: s.offsetCode,
      similarity: s.overall,
      distanceKm: 0,
      sameFormation: true,
    }));
  } else {
    // Recompute minimal via distance
    const drilled = await db.well.findMany({ where: { status: "DRILLED" }, select: { code: true, latitude: true, longitude: true, formations: { select: { formationId: true } } } });
    const R = 6371;
    const dist = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const dLat = ((lat2 - lat1) * Math.PI) / 180, dLng = ((lng2 - lng1) * Math.PI) / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };
    offsCtx = drilled
      .map((o) => ({ code: o.code, distanceKm: dist(target.latitude, target.longitude, o.latitude, o.longitude), similarity: 90 - dist(target.latitude, target.longitude, o.latitude, o.longitude) * 3.2, sameFormation: true }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 6);
  }

  const events = await db.drillingEvent.findMany({
    where: { well: { code: { in: offsCtx.map((o) => o.code) } } },
    include: { formation: { select: { name: true } }, well: { select: { code: true } } },
  });
  const lit: HistoricalEventLite[] = events.map((e) => ({
    wellCode: e.well.code,
    eventType: e.eventType,
    severity: e.severity,
    depthMdM: e.depthMdM,
    durationHr: e.durationHr,
    formationName: e.formation?.name ?? null,
  }));

  const preds = predictAllRisks(plannedCode, target.plannedDepthM ?? target.tdM, offsCtx, lit);

  // persist
  for (const p of preds) {
    await db.riskPrediction.upsert({
      where: { plannedWellCode_riskType: { plannedWellCode: plannedCode, riskType: p.riskType } },
      create: {
        plannedWellCode: plannedCode,
        riskType: p.riskType,
        severity: p.severity,
        probability: p.probability,
        confidence: p.confidence,
        depthFromM: p.depthFromM,
        depthToM: p.depthToM,
        factorsJson: JSON.stringify(p.factors),
        evidenceJson: JSON.stringify({ wells: p.evidenceWellCodes, events: p.evidenceEvents }),
        recommendation: p.recommendation,
      },
      update: {
        severity: p.severity,
        probability: p.probability,
        confidence: p.confidence,
        depthFromM: p.depthFromM,
        depthToM: p.depthToM,
        factorsJson: JSON.stringify(p.factors),
        evidenceJson: JSON.stringify({ wells: p.evidenceWellCodes, events: p.evidenceEvents }),
        recommendation: p.recommendation,
      },
    });
  }
  return preds;
}

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const plannedCode = (req.nextUrl.searchParams.get("plannedWellCode") ?? "BARMER-P501").toUpperCase();

    let stored = await db.riskPrediction.findMany({
      where: { plannedWellCode: plannedCode },
      orderBy: { probability: "desc" },
    });
    if (stored.length === 0 || req.nextUrl.searchParams.get("refresh") === "1") {
      await computeFor(plannedCode);
      stored = await db.riskPrediction.findMany({ where: { plannedWellCode: plannedCode }, orderBy: { probability: "desc" } });
    }

    return NextResponse.json({
      plannedWellCode: plannedCode,
      disclaimer: AI_DISCLAIMER,
      predictions: stored.map((p) => ({
        id: p.id,
        riskType: p.riskType,
        severity: p.severity,
        probability: p.probability,
        confidence: p.confidence,
        depthFromM: p.depthFromM,
        depthToM: p.depthToM,
        factors: JSON.parse(p.factorsJson),
        evidenceWells: JSON.parse(p.evidenceJson)?.wells ?? [],
        evidenceEvents: JSON.parse(p.evidenceJson)?.events ?? [],
        recommendation: p.recommendation,
        updatedAt: p.updatedAt,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const body = await req.json().catch(() => ({}));
    const plannedCode = String(body?.plannedWellCode ?? "BARMER-P501").toUpperCase();
    const preds = await computeFor(plannedCode);
    await requireUser(); // noop keeps flow uniform
    return NextResponse.json({ ok: true, count: preds.length });
  } catch (err) {
    return handleError(err);
  }
}
