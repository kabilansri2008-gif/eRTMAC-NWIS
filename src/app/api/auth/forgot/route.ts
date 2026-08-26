import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { makeResetToken } from "@/lib/auth";
import { handleError, audit } from "@/lib/api-helpers";

/**
 * Demo implementation of "forgot password".
 * In production this would email a signed link; in this offline prototype the
 * reset token is returned directly and flagged as DEMO behaviour.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const email = String(body?.email ?? "").toLowerCase().trim();

    const user = await db.user.findUnique({ where: { email } });
    let resetToken: string | null = null;
    if (user) {
      resetToken = makeResetToken();
      await db.user.update({
        where: { id: user.id },
        data: { resetToken, resetTokenExp: new Date(Date.now() + 30 * 60 * 1000) },
      });
      await audit(null, "PASSWORD_RESET_REQUESTED", `user:${email}`, "demo token issued", req);
    }
    return NextResponse.json({
      message: "If an account exists for this email, a reset token has been generated.",
      resetToken,
      demoMode: true,
    });
  } catch (err) {
    return handleError(err);
  }
}
