import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { handleError, ApiError, audit } from "@/lib/api-helpers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const token = String(body?.token ?? "").trim();
    const newPassword = String(body?.newPassword ?? "");
    if (!token) throw new ApiError(400, "Reset token is required.");
    if (newPassword.length < 8) throw new ApiError(400, "New password must be at least 8 characters.");

    const user = await db.user.findFirst({ where: { resetToken: token, resetTokenExp: { gt: new Date() } } });
    if (!user) throw new ApiError(400, "Invalid or expired reset token. Please request a new one.");

    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(newPassword), resetToken: null, resetTokenExp: null },
    });
    await audit(user, "PASSWORD_RESET_COMPLETED", `user:${user.email}`, undefined, req);
    return NextResponse.json({ ok: true, message: "Password updated. You can now sign in." });
  } catch (err) {
    return handleError(err);
  }
}
