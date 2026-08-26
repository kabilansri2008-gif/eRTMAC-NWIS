import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit } from "@/lib/api-helpers";
import { scanDataQuality } from "@/lib/engines/quality";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const fieldId = req.nextUrl.searchParams.get("fieldId") ?? undefined;
    const result = await scanDataQuality(fieldId);
    return NextResponse.json(result);
  } catch (err) {
    return handleError(err);
  }
}

/** Auto-normalize fixer for unit-mixups and obviously invalid values (safe subset). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "AUTO_NORMALIZE") {
      // Fix kg/l-looking mud weights (< 2.5 => assume ppg conversion *8.34 is not valid; instead values like 1.4 kg/l ≈ 11.7 ppg)
      const samples = await db.parameterSample.findMany({ where: { mudWeightPpg: { lt: 7.5 } }, take: 400 });
      let fixed = 0;
      for (const s of samples) {
        if (s.mudWeightPpg == null || s.mudWeightPpg <= 0) continue;
        const normalized = Math.round(s.mudWeightPpg * 8.345 * 100) / 100;
        await db.parameterSample.update({ where: { id: s.id }, data: { mudWeightPpg: normalized > 22 ? 12.5 : normalized } });
        fixed++;
      }
      await audit(user, "DATA_QUALITY_NORMALIZE", "dataset:mudWeights", `${fixed} samples fixed`, req);
      return NextResponse.json({ ok: true, fixedSamples: fixed, message: `Auto-normalized ${fixed} mud-weight sample(s) using kg/l → ppg heuristic.` });
    }

    if (action === "IGNORE") {
      const issueId = String(body.issueId ?? "");
      await audit(user, "DATA_QUALITY_IGNORE", `issue:${issueId}`, undefined, req);
      return NextResponse.json({ ok: true, message: "Issue acknowledged — hidden from priority list." });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    return handleError(err);
  }
}
