import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const fields = await db.field.findMany({
      select: { id: true, code: true, name: true, centerLat: true, centerLng: true, areaKm2: true, basin: true, operator: true },
      orderBy: { name: "asc" },
    });
    const counts = await db.well.groupBy({ by: ["fieldId"], _count: true });
    return NextResponse.json({
      fields: fields.map((f) => ({
        ...f,
        wellCount: counts.find((c) => c.fieldId === f.id)?._count ?? 0,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}
