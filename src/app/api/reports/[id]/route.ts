import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await ctx.params;
    const report = await db.reportDoc.findUnique({ where: { id } });
    if (!report) throw new ApiError(404, "Report not found.");

    return NextResponse.json({
      report: {
        ...report,
        sections: JSON.parse(report.sectionsJson),
        wellCodes: JSON.parse(report.wellCodesJson),
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser("DRILLING_ENGINEER");
    const { id } = await ctx.params;
    const existing = await db.reportDoc.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "Report not found.");
    await db.reportDoc.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
