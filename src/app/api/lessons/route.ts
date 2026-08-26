import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const category = req.nextUrl.searchParams.get("category");
    const lessons = await db.lesson.findMany({
      ...(category && category !== "ALL" ? { where: { category } } : {}),
      orderBy: { confidence: "desc" },
    });
    return NextResponse.json({
      total: lessons.length,
      lessons: lessons.map((l) => ({
        ...l,
        evidenceWellCodes: JSON.parse(l.evidenceWellCodes),
        tags: l.tags ? JSON.parse(l.tags) : [],
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}
