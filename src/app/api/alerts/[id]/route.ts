import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError } from "@/lib/api-helpers";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await ctx.params;
    const body = await req.json();
    const alert = await db.alertItem.update({
      where: { id },
      data: {
        ...(typeof body.isRead === "boolean" ? { isRead: body.isRead } : {}),
        ...(typeof body.isDismissed === "boolean" ? { isDismissed: body.isDismissed } : {}),
      },
    });
    return NextResponse.json({ ok: true, alert });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("ADMIN");
    void user;
    const { id } = await ctx.params;
    await db.alertItem.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
