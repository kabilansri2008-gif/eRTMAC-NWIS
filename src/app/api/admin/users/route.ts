import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit } from "@/lib/api-helpers";
import { hashPassword } from "@/lib/auth";

export async function GET() {
  try {
    await requireUser("ADMIN");
    const users = await db.user.findMany({
      select: { id: true, email: true, name: true, role: true, status: true, organization: true, jobTitle: true, lastLoginAt: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ items: users });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireUser("ADMIN");
    const body = await req.json();
    const email = String(body.email ?? "").toLowerCase().trim();
    const role = ["ADMIN", "DRILLING_ENGINEER", "GEOLOGIST", "VIEWER"].includes(body.role) ? body.role : "VIEWER";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Invalid email.");
    const exists = await db.user.findUnique({ where: { email } });
    if (exists) throw new ApiError(409, "Email already registered.");

    const user = await db.user.create({
      data: {
        email,
        name: String(body.name ?? "New User"),
        role,
        passwordHash: hashPassword(String(body.password ?? "changeme1234")),
        organization: body.organization ?? "eRTMAC Energy",
        jobTitle: body.jobTitle ?? null,
      },
    });
    await audit(admin, "USER_CREATED", `user:${email}`, `role=${role}`, req);
    return NextResponse.json({ ok: true, id: user.id }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
