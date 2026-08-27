import { NextRequest } from "next/server";
import { ok, requireUser, handleError } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { AI_DISCLAIMER } from "@/lib/constants";

/**
 * GET /api/landmarks?scope=INDIA|GLOBAL|ALL&country=<optional filter>
 * Real-world oil & gas reference locations rendered as a map landmark layer.
 * Coordinates are approximate reference positions for geography context only —
 * the demo wells themselves remain a synthetic overlay.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const scope = (req.nextUrl.searchParams.get("scope") ?? "ALL").toUpperCase();
    const country = req.nextUrl.searchParams.get("country");

    const items = await db.mapLandmark.findMany({
      where: {
        ...(scope !== "ALL" ? { scope } : {}),
        ...(country ? { country } : {}),
      },
      orderBy: [{ scope: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, country: true, region: true, scope: true,
        isOffshore: true, lat: true, lng: true, operator: true, note: true,
      },
    });

    return ok({
      items,
      total: items.length,
      indiaCount: items.filter((i) => i.scope === "INDIA").length,
      globalCount: items.filter((i) => i.scope === "GLOBAL").length,
      offshoreCount: items.filter((i) => i.isOffshore).length,
      note: "Real-world reference geography (approximate coordinates). Synthetic demo wells are overlaid for demonstration.",
      classification: "HISTORICAL_DATA",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
