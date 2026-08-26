import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit, num } from "@/lib/api-helpers";

export async function POST(req: NextRequest) {
  try {
    const admin = await requireUser("ADMIN");
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    if (!name) throw new ApiError(400, "Field name required.");
    const code = String(body.code ?? `FIELD_${name.toUpperCase().replace(/[^A-Z]/g, "_")}`);

    const exists = await db.field.findFirst({ where: { OR: [{ name }, { code }] } });
    if (exists) throw new ApiError(409, "A field with this name/code already exists.");

    const field = await db.field.create({
      data: {
        code,
        name,
        centerLat: num(body.centerLat, 24.6)!,
        centerLng: num(body.centerLng, 54.7)!,
        areaKm2: num(body.areaKm2, 300)!,
        basin: body.basin ?? "Synthetic Basin",
        country: body.country ?? "Demo Region",
        description: body.description ?? "Created via NWIS admin panel.",
      },
    });
    await audit(admin, "FIELD_CREATED", `field:${code}`, name, req);
    return NextResponse.json({ ok: true, field }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
