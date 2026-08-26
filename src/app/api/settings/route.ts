import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit } from "@/lib/api-helpers";

/** Per-user profile + preferences (units, notifications, AI, theme). */
export async function GET() {
  try {
    const session = await requireUser();
    const user = await db.user.findUnique({
      where: { email: session.email },
      select: { id: true, name: true, email: true, role: true, organization: true, jobTitle: true, preferencesJson: true, createdAt: true, lastLoginAt: true },
    });
    if (!user) throw new ApiError(404, "User not found.");
    return NextResponse.json({ profile: { ...user, preferences: JSON.parse(user.preferencesJson || "{}") } });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireUser();
    const body = await req.json();
    const current = await db.user.findUnique({ where: { email: session.email } });
    if (!current) throw new ApiError(404, "User not found.");

    const prefs = { ...JSON.parse(current.preferencesJson || "{}"), ...(body.preferences ?? {}) };
    if (body.preferences?.units && !["METRIC", "IMPERIAL"].includes(body.preferences.units)) delete prefs.units;

    const user = await db.user.update({
      where: { id: current.id },
      data: {
        ...(body.name ? { name: String(body.name).slice(0, 120) } : {}),
        ...(body.organization ? { organization: String(body.organization).slice(0, 160) } : {}),
        ...(body.jobTitle !== undefined ? { jobTitle: String(body.jobTitle).slice(0, 120) } : {}),
        preferencesJson: JSON.stringify(prefs),
      },
      select: { id: true, name: true, organization: true, jobTitle: true, preferencesJson: true },
    });
    await audit(session, "SETTINGS_UPDATED", `user:${session.email}`, Object.keys(body).join(","), req);
    return NextResponse.json({ ok: true, profile: { ...user, preferences: JSON.parse(user.preferencesJson) } });
  } catch (err) {
    return handleError(err);
  }
}
