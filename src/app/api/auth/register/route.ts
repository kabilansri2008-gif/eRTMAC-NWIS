import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword, signToken, SESSION_COOKIE } from "@/lib/auth";
import { handleError, ApiError, audit } from "@/lib/api-helpers";

const ALLOWED_ROLES = ["DRILLING_ENGINEER", "GEOLOGIST", "VIEWER"];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").toLowerCase().trim();
    const password = String(body?.password ?? "");
    const role = ALLOWED_ROLES.includes(body?.role) ? body.role : "VIEWER";

    if (name.length < 2) throw new ApiError(400, "Please provide your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Please provide a valid email address.");
    if (password.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) throw new ApiError(409, "An account with this email already exists.");

    const user = await db.user.create({
      data: { name, email, passwordHash: hashPassword(password), role, organization: String(body?.organization ?? "eRTMAC Energy").slice(0, 120) },
    });

    const token = signToken({ sub: user.id, email: user.email, role: user.role, name: user.name });
    await audit(user, "REGISTER", `user:${user.email}`, `role=${role}`, req);

    const res = NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, organization: user.organization, jobTitle: user.jobTitle },
    }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
    return res;
  } catch (err) {
    return handleError(err);
  }
}
