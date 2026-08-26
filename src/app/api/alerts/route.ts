import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const unreadOnly = req.nextUrl.searchParams.get("unread") === "1";
    const alerts = await db.alertItem.findMany({
      where: unreadOnly ? { isDismissed: false } : {},
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
    });
    const order: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    alerts.sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9));
    return NextResponse.json({
      total: alerts.length,
      unread: alerts.filter((a) => !a.isRead && !a.isDismissed).length,
      items: alerts.map((a) => ({ ...a, metaJson: a.metaJson ? JSON.parse(a.metaJson) : null })),
    });
  } catch (err) {
    return handleError(err);
  }
}
