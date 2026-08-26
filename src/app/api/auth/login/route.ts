import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword, signToken, SESSION_COOKIE } from "@/lib/auth";
import { handleError, ApiError, audit } from "@/lib/api-helpers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body?.email || !body?.password) throw new ApiError(400, "Email and password are required.");

    const user = await db.user.findUnique({ where: { email: String(body.email).toLowerCase().trim() } });
    if (!user || !verifyPassword(String(body.password), user.passwordHash)) {
      throw new ApiError(401, "Invalid email or password.");
    }
    if (user.status !== "ACTIVE") throw new ApiError(403, "This account is suspended. Contact your administrator.");

    const token = signToken({ sub: user.id, email: user.email, role: user.role, name: user.name });
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await audit(user, "LOGIN", `user:${user.email}`, undefined, req);

    const res = NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, organization: user.organization, jobTitle: user.jobTitle },
      demoNotice: user.email.endsWith("@nwis.demo") ? "Demo / Synthetic environment" : null,
    });
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
    return res;
  } catch (err) {
    return handleError(err);
  }
}
