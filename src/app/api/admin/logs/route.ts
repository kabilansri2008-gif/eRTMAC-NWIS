import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, num } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser("ADMIN");
    const limit = Math.min(300, num(req.nextUrl.searchParams.get("limit"), 120)!);
    const logs = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: limit });
    return NextResponse.json({ items: logs });
  } catch (err) {
    return handleError(err);
  }
}
