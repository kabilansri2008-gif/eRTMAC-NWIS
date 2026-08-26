import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit } from "@/lib/api-helpers";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireUser("ADMIN");
    const { id } = await ctx.params;
    const body = await req.json();

    if (id === admin.id && (body.role === "VIEWER" || body.status === "SUSPENDED")) {
      throw new ApiError(400, "Admins cannot demote or suspend their own account.");
    }

    const user = await db.user.update({
      where: { id },
      data: {
        ...(body.role ? { role: body.role } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.name ? { name: body.name } : {}),
        ...(body.jobTitle !== undefined ? { jobTitle: body.jobTitle } : {}),
      },
      select: { id: true, email: true, name: true, role: true, status: true },
    });
    await audit(admin, "USER_UPDATED", `user:${user.email}`, JSON.stringify(body), req);
    return NextResponse.json({ ok: true, user });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireUser("ADMIN");
    const { id } = await ctx.params;
    if (id === admin.id) throw new ApiError(400, "You cannot delete your own account.");
    const u = await db.user.delete({ where: { id }, select: { email: true } });
    await audit(admin, "USER_DELETED", `user:${u.email}`, undefined, req);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
