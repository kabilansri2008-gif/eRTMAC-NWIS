import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit } from "@/lib/api-helpers";

/**
 * Alert detector pass — derives fresh operational alerts from live data state
 * (risk zones, predictions freshness, data quality, document processing).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const created: Array<{ type: string; priority: string; title: string; message: string; wellCode?: null | string }> = [];

    // 1. Data quality high issues
    const quality = await scanQuality();
    if (quality.worstWell) {
      created.push({ type: "DATA_QUALITY", priority: quality.highCount > 3 ? "HIGH" : "MEDIUM", title: `Data Quality Warning — ${quality.worstWell}`, message: `${quality.mwPct}% mud-weight samples missing on ${quality.worstWell}; prediction confidence reduced for analogs referencing it.` });
    }

    // 2. Risk zones near current simulated depth of W-501 (static demo anchor)
    const stuckZone = await db.riskZone.findFirst({ where: { riskType: "STUCK_PIPE", fieldCode: "FIELD_ALPHA" } });
    if (stuckZone) {
      created.push({ type: "RISK_APPROACHING", priority: "HIGH", title: "Historical Risk Zone Approaching — Stuck Pipe", message: `W-501 path enters ${stuckZone.depthFromM}–${stuckZone.depthToM} m in ${stuckZone.formationName}; evidenced by ${(JSON.parse(stuckZone.evidenceWellCodes) as string[]).length} similar wells.` });
    }

    // 3. Prediction staleness
    const latest = await db.riskPrediction.findFirst({ orderBy: { updatedAt: "desc" } });
    if (!latest || Date.now() - latest.updatedAt.getTime() > 1000 * 60 * 60 * 24 * 7) {
      created.push({ type: "CONFIDENCE_DROP", priority: "LOW", title: "Predictions Due for Refresh", message: "Risk predictions have not been recomputed recently — run 'Refresh Predictions' on the Risk Intelligence page." });
    }

    let added = 0;
    for (const c of created) {
      const dupe = await db.alertItem.findFirst({ where: { title: c.title, isDismissed: false }, orderBy: { createdAt: "desc" } });
      if (dupe && Date.now() - dupe.createdAt.getTime() < 1000 * 60 * 60) continue;
      await db.alertItem.create({ data: { ...c } });
      added++;
    }
    await audit(user, "ALERTS_GENERATED", "alerts", `+${added}`, req);
    return NextResponse.json({ ok: true, generated: added });
  } catch (err) {
    return handleError(err);
  }
}

async function scanQuality() {
  const wells = await db.well.findMany({ include: { samples: true } });
  let worstWell: string | null = null;
  let worstPct = 0;
  let mwPct = 0;
  let highCount = 0;
  for (const w of wells) {
    if (w.samples.length === 0) continue;
    const miss = w.samples.filter((s) => s.mudWeightPpg == null).length / w.samples.length;
    if (miss > worstPct) {
      worstPct = miss;
      worstWell = w.code;
      mwPct = Math.round(miss * 100);
    }
    if (miss > 0.25) highCount++;
  }
  return { worstWell, mwPct, worstPct, highCount };
}
