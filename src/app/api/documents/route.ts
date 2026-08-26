import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status");
    const wellId = sp.get("wellId");
    const q = sp.get("q");

    let docs = await db.documentMeta.findMany({
      ...(wellId ? { where: { wellId } } : {}),
      include: { well: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
    });

    if (status && status !== "ALL") docs = docs.filter((d) => d.status === status);
    if (q) {
      const lq = q.toLowerCase();
      docs = docs.filter((d) => d.originalName.toLowerCase().includes(lq) || (d.well?.code ?? "").toLowerCase().includes(lq));
    }

    return NextResponse.json({
      total: docs.length,
      items: docs.map((d) => ({
        id: d.id,
        filename: d.originalName,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        docType: d.docType,
        status: d.status,
        progress: d.progress,
        ocrApplied: d.ocrApplied,
        pageCount: d.pageCount,
        reviewState: d.reviewState,
        error: d.error,
        wellCode: d.well?.code ?? null,
        uploadedByName: d.uploadedByName,
        createdAt: d.createdAt,
        processedAt: d.processedAt,
        hasExtraction: !!d.extractedJson,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser("DRILLING_ENGINEER");
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "No file provided." }, { status: 400 });
    if (file.size > 40 * 1024 * 1024) return NextResponse.json({ error: "File exceeds 40 MB limit." }, { status: 413 });

    const allowedTypes = [
      "application/pdf", "text/csv", "text/plain", "application/json",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "application/vnd.oasis.opendocument.spreadsheet",
    ];
    const extOk = /\.(pdf|csv|txt|json|xlsx?|docx?)$/i.test(file.name);
    if (!extOk || !allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: `Unsupported file type "${file.type}". Allowed: PDF, CSV, Excel, TXT, JSON.` }, { status: 415 });
    }

    const docTypeHint = String(form.get("docType") ?? "FINAL_REPORT");
    const wellCodeRaw = String(form.get("wellCode") ?? "").toUpperCase();
    const well = wellCodeRaw ? await db.well.findUnique({ where: { code: wellCodeRaw } }) : null;
    // filename-derived code fallback
    let linkedWell = well;
    if (!linkedWell) {
      const m = file.name.match(/W[-_]?(\d{3})/i);
      if (m) linkedWell = await db.well.findUnique({ where: { code: `W-${m[1]}` } });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const isTextLike = /text|json/.test(file.type);
    const textContent = isTextLike
      ? new TextDecoder().decode(bytes).slice(0, 400000)
      : null;

    const doc = await db.documentMeta.create({
      data: {
        filename: `up_${Date.now()}_${file.name.replace(/[^\w.\-]/g, "_")}`,
        originalName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        docType: ["FINAL_REPORT", "DAILY_DRILLING", "WELL_LOG", "SURVEY", "PORE_PRESSURE", "COMPLETION", "OTHER"].includes(docTypeHint) ? docTypeHint : "OTHER",
        status: "PROCESSING",
        progress: 8,
        uploadedById: user.id,
        uploadedByName: user.name,
        wellId: linkedWell?.id ?? null,
        stagesLog: JSON.stringify([{ stage: "RECEIVED", at: new Date().toISOString() }]),
      },
    });

    // Stash raw text for the processor
    if (textContent) {
      await db.documentChunk.create({
        data: {
          documentId: doc.id,
          documentLabel: file.name,
          wellCode: linkedWell?.code ?? null,
          idx: -1,
          content: `[RAW TEXT SAMPLE] ${textContent.slice(0, 2000)}`,
          sourceLabel: `${file.name} · raw text`,
        },
      });
    }

    return NextResponse.json({ documentId: doc.id }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
