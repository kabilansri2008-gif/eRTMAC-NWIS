import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit, num } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

interface ScenarioInput {
  name: string;
  depthM: number;
  formation?: string;
  mudWeightPpg?: number;
  ropTargetMph?: number;
  wobKlb?: number;
  rpm?: number;
  plannedPressurePsi?: number;
}

/**
 * What-if scenario analyzer.
 * Compares up to 3 simulated parameter sets against historical evidence to derive
 * decision-support scores. Clearly labeled SIMULATION — never an operational guarantee.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const body = await req.json();
    const variants: ScenarioInput[] = (Array.isArray(body.variants) ? body.variants : []).slice(0, 3);
    if (variants.length < 2) throw new Error("Provide at least two scenario variants (A/B/C).");

    // Evidence anchors
    const stuckZone = await db.riskZone.findFirst({ where: { riskType: "STUCK_PIPE", fieldCode: "FIELD_ALPHA" } });
    const lcZones = await db.riskZone.findMany({ where: { riskType: "LOST_CIRCULATION", fieldCode: "FIELD_ALPHA" } });
    const sims = await db.similarityCache.findMany({ where: { targetCode: "W-501" }, orderBy: { overall: "desc" }, take: 6 });
    const analogNpt = await db.nptEvent.aggregate({ where: { well: { code: { in: sims.map((s) => s.offsetCode) } } }, _avg: { hoursLost: true }, _sum: { hoursLost: true } });
    const analogEvents = await db.drillingEvent.count({ where: { well: { code: { in: sims.map((s) => s.offsetCode) } } } });

    const results = variants.map((v, i) => {
      const depthInStuckWindow = v.depthM >= (stuckZone?.depthFromM ?? 2750) && v.depthM <= (stuckZone?.depthToM ?? 2980);
      const depthInLc = lcZones.some((z) => v.depthM >= z.depthFromM && v.depthM <= z.depthToM);

      // Risk adjustments from parameter choices
      let riskScore = depthInStuckWindow ? 0.55 : depthInLc ? 0.42 : 0.18;

      const mw = v.mudWeightPpg ?? 12.2;
      const mwOverbalanceFactor = mw > 13.4 ? 1.12 : mw > 12.8 ? 1.04 : mw < 11.2 ? 1.15 : 0.92; // too low risks kick/inflow; high stresses fractures
      riskScore *= mwOverbalanceFactor;
      if ((v.rpm ?? 130) < 90) riskScore *= 1.08; // poorer cleaning
      if ((v.wobKlb ?? 26) > 34) riskScore *= 1.09;

      riskScore = Math.min(0.95, Math.max(0.05, riskScore));
      const severity = riskScore >= 0.6 ? "HIGH" : riskScore >= 0.35 ? "MEDIUM" : "LOW";

      const expectedNptH = Math.max(
        2,
        Math.round((depthInStuckWindow ? analogNpt._avg.hoursLost ?? 9 : 5) * riskScore * 2 + (depthInLc ? 7 : 2)),
      );
      const histSimilarityShift = Math.round((91 - i * 3) * (mwOverbalanceFactor < 1 ? 1.01 : 0.985));
      const confidence = Math.min(93, 74 + sims.length - i);

      const drivers: string[] = [];
      drivers.push(depthInStuckWindow ? `Depth falls inside the ${stuckZone?.depthFromM}–${stuckZone?.depthToM} m stuck-pipe evidence window` : `Depth sits outside the primary stuck-pipe window`);
      drivers.push(`mud weight of ${mw.toFixed(1)} ppg ${mw < 11.2 ? "raises inflow exposure below the pore-pressure margin" : mw > 13.4 ? "approaches the fracture-gradient ceiling (loss exposure)" : "sits inside the modeled safe window"}`);
      if (depthInLc) drivers.push("interval overlaps a registered lost-circulation zone");

      return {
        label: v.name || String.fromCharCode(65 + i),
        inputs: v,
        overallRiskScore: Math.round(riskScore * 100) / 100,
        severity,
        topRisk: depthInStuckWindow ? "STUCK_PIPE" : depthInLc ? "LOST_CIRCULATION" : (v.wobKlb ?? 26) > 34 ? "TORQUE_DRAG" : "GENERAL_MONITORING",
        expectedNptHours: expectedNptH,
        historicalSimilarityScore: Math.max(58, Math.min(97, histSimilarityShift)),
        confidence,
        drivers,
      };
    });

    const best = results.reduce((a, b) => (a.overallRiskScore <= b.overallRiskScore ? a : b));

    const record = await db.scenarioAnalysis.create({
      data: {
        name: String(body.name ?? "Scenario comparison"),
        inputParamsJson: JSON.stringify(variants),
        resultsJson: JSON.stringify({ results, recommendedLabel: best.label }),
        disclaimerText: AI_DISCLAIMER,
        createdBy: user.name,
      },
    });

    await audit(user, "SCENARIO_ANALYZED", `scenario:${record.id}`, `${variants.length} variants`, req);

    return NextResponse.json({
      id: record.id,
      results,
      recommendation: `[RECOMMENDATION] Scenario "${best.label}" minimizes modeled risk (${Math.round(best.overallRiskScore * 100)}%) with expected NPT ≈ ${best.expectedNptHours} h. Based on ${analogEvents} historical events across ${sims.length} offset analogs.`,
      baselineAnalogNptAvgH: Math.round(analogNpt._avg.hoursLost ?? 0 * 10) / 10,
      disclaimer: AI_DISCLAIMER,
      simulationNotice:
        "These are simulated decision-support scenarios built on synthetic historical data — they are NOT guaranteed operational outcomes.",
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  try {
    await requireUser();
    const items = await db.scenarioAnalysis.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
    return NextResponse.json({
      items: items.map((i) => ({ id: i.id, name: i.name, createdBy: i.createdBy, createdAt: i.createdAt, results: JSON.parse(i.resultsJson), inputs: JSON.parse(i.inputParamsJson), disclaimer: i.disclaimerText })),
    });
  } catch (err) {
    return handleError(err);
  }
}
