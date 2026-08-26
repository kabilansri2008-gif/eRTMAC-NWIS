import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

/** Depth-annotated risk zones list. */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const fieldCode = sp.get("fieldCode")?.toUpperCase() ?? undefined;
    const riskType = sp.get("riskType") ?? undefined;

    const zones = await db.riskZone.findMany({
      ...(fieldCode ? { where: { fieldCode } } : {}),
      orderBy: [{ fieldCode: "asc" }, { depthFromM: "asc" }],
    });

    return NextResponse.json({
      zones: zones
        .filter((z) => !riskType || z.riskType === riskType)
        .map((z) => ({
          ...z,
          evidenceWellCodes: JSON.parse(z.evidenceWellCodes),
        })),
    });
  } catch (err) {
    return handleError(err);
  }
}
