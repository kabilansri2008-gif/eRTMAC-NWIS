import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser, ApiError, audit } from "@/lib/api-helpers";
import { runExtraction } from "@/lib/engines/extraction";
import { embed, serializeEmbedding } from "@/lib/engines/embeddings";

/**
 * Runs (or re-runs) the full ingestion pipeline:
 * PROCESSING → OCR → EXTRACTING → STRUCTURING → INDEXED → COMPLETE
 * Deterministic simulated latencies keep the progress UI realistic without background workers.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const { id } = await ctx.params;

    const doc = await db.documentMeta.findUnique({ where: { id }, include: { well: true } });
    if (!doc) throw new ApiError(404, "Document not found.");

    const stages: Array<{ stage: string; at: string }> = [];
    const push = async (stage: string, progress: number, delayMs: number) => {
      stages.push({ stage, at: new Date().toISOString() });
      await db.documentMeta.update({
        where: { id },
        data: { status: stage === "PROCESSING" ? "PROCESSING" : stage === "OCR" ? "OCR" : stage === "EXTRACTING" ? "EXTRACTING" : stage === "STRUCTURING" ? "STRUCTURING" : stage === "INDEXED" ? "INDEXED" : "COMPLETE", progress },
      });
      await new Promise((r) => setTimeout(r, delayMs));
    };

    await push("PROCESSING", 15, 350);

    // OCR stage
    const needsOcr = doc.mimeType.includes("pdf") || doc.mimeType.includes("word") || doc.ocrApplied;
    if (needsOcr) await push("OCR", 38, 700);
    else await push("OCR", 38, 120);

    // EXTRACTING — run extraction engine over stored raw text (if any)
    let textContent: string | null = null;
    if (!needsOcr) {
      const rawChunk = await db.documentChunk.findFirst({ where: { documentId: id, idx: -1 } });
      textContent = rawChunk?.content.replace(/^\[RAW TEXT SAMPLE\]\s*/, "") ?? null;
    }
    const extraction = runExtraction({
      filename: doc.originalName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      textContent,
      contextWell: doc.well
        ? {
            code: doc.well.code,
            name: doc.well.name,
            tdM: doc.well.tdM,
            latitude: doc.well.latitude,
            longitude: doc.well.longitude,
            primaryFormationName: doc.well.plannedFormation,
            avgMudWeightPpg: null,
          }
        : null,
    });
    await push("EXTRACTING", 62, needsOcr ? 750 : 300);

    await push("STRUCTURING", 78, 450);

    // INDEXED — write knowledge chunks from extraction (events + summary)
    const chunksToIndex: Array<{ content: string; depthRefM?: number; eventType?: string }> = [
      {
        content: `${doc.originalName} (uploaded by ${user.name}): Well ${extraction.entities.wellId} final depth ${extraction.entities.targetDepthM} m in ${extraction.entities.formation}. Avg ROP ${extraction.entities.ropAvg} m/h, mud weight ${extraction.entities.mudWeightPpg} ppg, NPT ${extraction.entities.nptHours} h.`,
      },
      ...(extraction.entities.events ?? []).map((ev) => ({
        content: `Documented event extracted from ${doc.originalName}: ${ev.type.replace(/_/g, " ")} on well ${extraction.entities.wellId} at ${ev.depthMdM} m MD (${ev.severity}). ${ev.description}`,
        depthRefM: ev.depthMdM,
        eventType: ev.type,
      })),
    ];
    await db.documentChunk.deleteMany({ where: { documentId: id, idx: { gte: 0 } } });
    await db.documentChunk.createMany({
      data: chunksToIndex.map((c, i) => ({
        documentId: id,
        documentLabel: doc.originalName,
        wellCode: extraction.entities.wellId ?? doc.well?.code ?? null,
        idx: i,
        content: c.content,
        sourceLabel: `${doc.originalName}${c.depthRefM != null ? ` · ${Math.round(c.depthRefM)} m` : ""}`,
        depthRefM: c.depthRefM ?? null,
        eventType: c.eventType ?? null,
        embedding: serializeEmbedding(embed(c.content)),
      })),
    });
    await push("INDEXED", 92, 500);

    // Quality scan + COMPLETE
    const qualityIssues = await import("@/lib/engines/quality-doc").then((m) => m.scanDataQualityForDocument(id, extraction.entities));

    await db.documentMeta.update({
      where: { id },
      data: {
        status: "COMPLETE",
        progress: 100,
        ocrApplied: extraction.ocrApplied,
        pageCount: Math.max(1, Math.round(doc.sizeBytes / 38000)),
        extractedJson: JSON.stringify(extraction),
        qualityIssuesJson: JSON.stringify(qualityIssues),
        stagesLog: JSON.stringify([...JSON.parse(doc.stagesLog || "[]"), ...stages.map((s) => ({ ...s }))].slice(-8)),
        processedAt: new Date(),
      },
    });

    await audit(user, "DOCUMENT_PROCESSED", `document:${doc.originalName}`, `confidence=${extraction.overallConfidence}`, req);

    return NextResponse.json({ ok: true, confidence: extraction.overallConfidence, qualityIssueCount: qualityIssues.length });
  } catch (err) {
    return handleError(err);
  }
}
