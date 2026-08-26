import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit, num } from "@/lib/api-helpers";
import type { ExtractedEntities } from "@/lib/engines/extraction";
import { EVENT_LABELS } from "@/lib/constants";

/**
 * Engineer review: ACCEPT / EDIT / REJECT the extracted entities.
 * Accepting persists corrected facts into the operational tables (well update + drilling events).
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const { id } = await ctx.params;
    const body = await req.json();
    const decision = String(body.decision ?? "").toUpperCase(); // ACCEPTED | EDITED | REJECTED

    const doc = await db.documentMeta.findUnique({ where: { id }, include: { well: true } });
    if (!doc) throw new ApiError(404, "Document not found.");
    if (!doc.extractedJson) throw new ApiError(400, "Document has not been processed yet.");

    const extraction = JSON.parse(doc.extractedJson) as { entities: ExtractedEntities; overallConfidence: number };
    let entities = extraction.entities;

    if (decision === "REJECTED") {
      await db.documentMeta.update({
        where: { id },
        data: { reviewState: "REJECTED", extractedJson: doc.extractedJson },
      });
      await audit(user, "DOCUMENT_REVIEW_REJECT", `document:${doc.originalName}`, undefined, req);
      return NextResponse.json({ ok: true, reviewState: "REJECTED" });
    }

    // apply engineer edits
    const edits = body.edits ?? {};
    entities = {
      ...entities,
      ...(edits.wellId !== undefined ? { wellId: String(edits.wellId).toUpperCase() } : {}),
      ...(edits.formation !== undefined ? { formation: edits.formation } : {}),
      ...(edits.targetDepthM !== undefined ? { targetDepthM: num(edits.targetDepthM, null) ?? null } : {}),
      ...(edits.ropAvg !== undefined ? { ropAvg: num(edits.ropAvg, null) } : {}),
      ...(edits.mudWeightPpg !== undefined ? { mudWeightPpg: num(edits.mudWeightPpg, null) } : {}),
      ...(edits.nptHours !== undefined ? { nptHours: num(edits.nptHours, null) } : {}),
      ...(edits.pressurePsi !== undefined ? { pressurePsi: num(edits.pressurePsi, null) } : {}),
      ...(Array.isArray(edits.events)
        ? {
            events: edits.events.map((e: { type: string; depthMdM: string | number; severity?: string; description?: string }) => ({
              type: e.type,
              depthMdM: num(String(e.depthMdM ?? ""), 2800)!,
              severity: e.severity ?? "MEDIUM",
              description: e.description ?? `Engineer-confirmed ${EVENT_LABELS[e.type] ?? e.type} event.`,
            })),
          }
        : {}),
      ...(edits.coordinates ? { coordinates: edits.coordinates } : {}),
    };

    if (decision === "ACCEPTED" || decision === "EDITED") {
      // resolve target well (prefer edited code)
      const targetCode = entities.wellId;
      let targetWell = targetCode ? await db.well.findUnique({ where: { code: targetCode } }) : null;

      // create well when engineer accepts an unknown new code
      if (!targetWell && targetCode && /^W-\d{3}$/.test(targetCode)) {
        const fallbackField = await db.field.findFirst({ where: { code: "FIELD_ALPHA" } });
        if (fallbackField) {
          targetWell = await db.well.create({
            data: {
              code: targetCode,
              name: `Imported Well ${targetCode}`,
              fieldId: fallbackField.id,
              type: "EXPLORATION",
              status: "DRILLED",
              latitude: entities.coordinates?.lat ?? fallbackField.centerLat + 0.01,
              longitude: entities.coordinates?.lng ?? fallbackField.centerLng - 0.01,
              tdM: entities.targetDepthM ?? 3000,
              year: new Date().getFullYear(),
            },
          });
        }
      }

      if (targetWell) {
        // link document + patch well basic facts
        await db.documentMeta.update({ where: { id }, data: { wellId: targetWell.id } });
        await db.well.update({
          where: { id: targetWell.id },
          data: {
            tdM: entities.targetDepthM ?? targetWell.tdM,
            plannedFormation: entities.formation ?? targetWell.plannedFormation,
          },
        });

        // persist events
        for (const ev of entities.events ?? []) {
          const formationId =
            ev.depthMdM >= 2760 && ev.depthMdM < 3260
              ? (await db.formation.findFirst({ where: { name: "Zubair Sandstone" } }))?.id
              : ev.depthMdM >= 2500 && ev.depthMdM < 2760
                ? (await db.formation.findFirst({ where: { name: "Kurra Dolomite" } }))?.id
                : undefined;

          const dup = await db.drillingEvent.findFirst({
            where: { wellId: targetWell.id, eventType: ev.type, depthMdM: { gte: ev.depthMdM - 30, lte: ev.depthMdM + 30 } },
          });
          if (!dup) {
            await db.drillingEvent.create({
              data: {
                wellId: targetWell.id,
                formationId,
                eventType: ev.type,
                severity: ev.severity ?? "MEDIUM",
                depthMdM: Math.round(ev.depthMdM),
                durationHr: 4,
                dateOccurred: new Date(),
                description: ev.description ?? `Imported from ${doc.originalName}`,
                resolution: "Reviewed & accepted via NWIS ingestion pipeline.",
              },
            });
          }
        }
      }
    }

    await db.documentMeta.update({
      where: { id },
      data: {
        reviewState: decision === "ACCEPTED" ? "ACCEPTED" : decision === "EDITED" ? "EDITED" : doc.reviewState,
        extractedJson: JSON.stringify({ ...extraction, entities }),
      },
    });

    await audit(user, `DOCUMENT_REVIEW_${decision}`, `document:${doc.originalName}`, JSON.stringify(Object.keys(body.edits ?? {})), req);
    return NextResponse.json({ ok: true, reviewState: decision });
  } catch (err) {
    return handleError(err);
  }
}
