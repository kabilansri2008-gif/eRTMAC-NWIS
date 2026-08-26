import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, audit } from "@/lib/api-helpers";

export async function GET() {
  try {
    await requireUser();
    const versions = await db.modelVersion.findMany({ orderBy: { releasedAt: "desc" } });
    const active = versions.find((v) => v.isActive);
    return NextResponse.json({ versions, active });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser("ADMIN");
    const body = await req.json();
    const version = String(body.version ?? "");
    if (!version) return NextResponse.json({ error: "version is required." }, { status: 400 });

    await db.modelVersion.updateMany({ data: { isActive: false } });
    const updated = await db.modelVersion.update({ where: { version }, data: { isActive: true } });

    // simulate drift recalculation on activation
    await db.modelVersion.update({ where: { version }, data: { driftScore: Math.max(0.03, updated.driftScore * 0.8) } });

    await audit(user, "MODEL_ACTIVATED", `model:${version}`, undefined, req);
    return NextResponse.json({ ok: true, active: updated.version });
  } catch (err) {
    return handleError(err);
  }
}
