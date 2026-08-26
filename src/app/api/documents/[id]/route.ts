import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";

/** Document detail incl. live processing status/progress (poll while PROCESSING…). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await ctx.params;
    const doc = await db.documentMeta.findUnique({ where: { id }, include: { well: { select: { code: true, name: true } } } });
    if (!doc) throw new ApiError(404, "Document not found.");

    return NextResponse.json({
      document: {
        ...doc,
        extractedJson: doc.extractedJson ? JSON.parse(doc.extractedJson) : null,
        stagesLog: JSON.parse(doc.stagesLog || "[]"),
        qualityIssues: doc.qualityIssuesJson ? JSON.parse(doc.qualityIssuesJson) : [],
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const { id } = await ctx.params;
    const doc = await db.documentMeta.findUnique({ where: { id } });
    if (!doc) throw new ApiError(404, "Document not found.");
    await db.documentChunk.deleteMany({ where: { documentId: id } });
    await db.documentMeta.delete({ where: { id } });
    void user;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
