// RAG retrieval engine — hybrid keyword + local-vector scoring over DocumentChunks,
// wells, formations and lessons. Answers are synthesized deterministically with citations.

import { db } from "@/lib/db";
import { embed, tokenize, serializeEmbedding, parseEmbedding, hybridScore } from "@/lib/engines/embeddings";

export interface RagSource {
  kind: "EVENT" | "LESSON" | "DOCUMENT" | "NPT" | "PARAMETER" | "ZONE";
  label: string;
  wellCode: string | null;
  documentLabel: string | null;
  depthRefM: number | null;
  excerpt: string;
  confidence: number; // 0-100
  meta?: Record<string, unknown>;
}

export interface RagAnswer {
  answerText: string;
  classification: "HISTORICAL_DATA" | "AI_ANALYSIS" | "PREDICTION" | "RECOMMENDATION";
  sources: RagSource[];
  confidence: number;
}

const EVENT_PATTERNS: Array<{ re: RegExp; type: string }> = [
  { re: /stuck[\s-]?pipe|sticking/i, type: "STUCK_PIPE" },
  { re: /lost[\s-]?circulation|mud loss|circulation was lost|full returns/i, type: "LOST_CIRCULATION" },
  { re: /\bkick\b|flow check|shut[- ]?in/i, type: "KICK" },
  { re: /instabilit|breakout|pack.?off|collapse|shale/i, type: "WELLBORE_INSTABILITY" },
  { re: /high pressure|overpressur|abnormal pressure/i, type: "HIGH_PRESSURE" },
  { re: /hole clean|cuttings carry|accumulat/i, type: "HOLE_CLEANING" },
  { re: /torque|drag/i, type: "TORQUE_DRAG" },
  { re: /differential|diff stick/i, type: "DIFFERENTIAL_STUCK" },
];

function detectEventType(q: string): string | null {
  for (const p of EVENT_PATTERNS) if (p.re.test(q)) return p.type;
  return null;
}

function detectDepth(q: string): { from: number | null; to: number | null; center: number | null } {
  const m = q.match(/(\d{3,4}(?:\.\d+)?)\s*(?:m|meter|metre)/i);
  const range = q.match(/(\d{3,4})\s*[-–]\s*(\d{3,4})/);
  if (range) return { from: Number(range[1]), to: Number(range[2]), center: (Number(range[1]) + Number(range[2])) / 2 };
  if (m) {
    const v = Number(m[1]);
    return { from: null, to: null, center: v };
  }
  return { from: null, to: null, center: null };
}

function detectFormation(q: string, formationNames: string[]): string | null {
  const lower = q.toLowerCase();
  for (const f of formationNames) if (lower.includes(f.toLowerCase())) return f;
  return null;
}

interface EventRow {
  eventType: string; severity: string; depthMdM: number; durationHr: number; description: string;
  dateOccurred: Date; wellCode: string; formationName?: string | null;
}
interface ChunkRow {
  id: string; content: string; sourceLabel: string; wellCode: string | null; documentLabel: string;
  depthRefM: number | null; eventType: string | null; embedding: string | null;
}

export async function retrieve(query: string, opts: { fieldId?: string; contextWell?: string | null; topK?: number }): Promise<RagAnswer> {
  const topK = opts.topK ?? 8;
  const qVec = embed(query);
  const eventType = detectEventType(query);
  const depth = detectDepth(query);

  const fields = await db.field.findMany({ select: { id: true, name: true, code: true } });
  const formations = await db.formation.findMany({ select: { name: true } });
  const fieldFilterName = opts.fieldId ? fields.find((f) => f.id === opts.fieldId)?.name : null;

  const wellInclude = {
    select: {
      code: true,
      fieldId: true,
      events: {
        where: eventType ? { eventType } : undefined,
        include: { formation: { select: { name: true } } },
        orderBy: { depthMdM: "asc" as const },
      },
    },
  };

  const wells = await db.well.findMany({
    ...(fieldFilterName ? { where: { fieldId: opts.fieldId } } : {}),
    ...wellInclude,
  });

  const allowed = new Set(wells.map((w) => w.code));
  let candidates: EventRow[] = wells.flatMap((w) =>
    w.events.map((e) => ({
      eventType: e.eventType,
      severity: e.severity,
      depthMdM: e.depthMdM,
      durationHr: e.durationHr,
      description: e.description,
      dateOccurred: e.dateOccurred,
      wellCode: w.code,
      formationName: e.formation?.name ?? null,
    })),
  );

  // ---- Score events
  const scored: Array<{ row: EventRow; score: number }> = [];
  for (const ev of candidates) {
    let s = 0;
    if (eventType && ev.eventType === eventType) s += 0.55;
    const text = `${ev.eventType} ${ev.description}`;
    s += hybridScore(query, text) * 0.4;
    if (depth.center != null) {
      const d = Math.abs(ev.depthMdM - depth.center);
      s += d <= 60 ? 0.28 : d <= 150 ? 0.16 : d <= 400 ? 0.07 : 0;
    } else if (depth.from != null && depth.to != null && ev.depthMdM >= depth.from && ev.depthMdM <= depth.to) {
      s += 0.3;
    }
    if (ev.severity === "CRITICAL") s += 0.05;
    else if (ev.severity === "HIGH") s += 0.03;
    if (opts.contextWell && ev.wellCode === opts.contextWell) s += 0.12;
    if (s > 0.08) scored.push({ row: ev, score: Math.min(1, s) });
  }
  scored.sort((a, b) => b.score - a.score);

  // ---- Chunks (documents knowledge)
  const chunks: ChunkRow[] = await db.documentChunk.findMany({
    ...(eventType ? { where: { OR: [{ eventType }, {}] } } : {}),
    take: 600,
  });
  const chunkScored: Array<{ row: ChunkRow; score: number }> = [];
  for (const c of chunks) {
    if (c.wellCode && !allowed.has(c.wellCode)) continue;
    let s = hybridScore(query, c.content, qVec, parseEmbedding(c.embedding) ?? undefined) * 0.6;
    if (c.eventType && eventType && c.eventType === eventType) s += 0.25;
    if (depth.center != null && c.depthRefM != null) {
      const d = Math.abs(c.depthRefM - depth.center);
      s += d <= 80 ? 0.22 : d <= 250 ? 0.1 : 0;
    }
    if (opts.contextWell && c.wellCode === opts.contextWell) s += 0.15;
    if (s > 0.14) chunkScored.push({ row: c, score: Math.min(1, s) });
  }
  chunkScored.sort((a, b) => b.score - a.score);

  // ---- Lessons
  const lessons = await db.lesson.findMany();
  const lessonScored = lessons
    .map((l) => ({
      row: l,
      score:
        hybridScore(query, `${l.title} ${l.observation} ${l.lessonText}`) * 0.5 +
        (l.category === eventType ? 0.3 : 0),
    }))
    .filter((x) => x.score > 0.18)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  // ---- Compose sources
  const sources: RagSource[] = [];
  for (const { row, score } of scored.slice(0, Math.min(topK - 1, 6))) {
    sources.push({
      kind: "EVENT",
      label: `${row.wellCode} · ${row.dateOccurred.toISOString().slice(0, 10)} · ${row.depthMdM.toFixed(0)} m MD`,
      wellCode: row.wellCode,
      documentLabel: `${row.wellCode} Daily Drilling Report`,
      depthRefM: row.depthMdM,
      excerpt: row.description,
      confidence: Math.round(Math.min(97, 58 + score * 45)),
      meta: { eventType: row.eventType, severity: row.severity, durationHr: row.durationHr, formation: row.formationName },
    });
  }
  for (const { row, score } of chunkScored.slice(0, 3)) {
    sources.push({
      kind: "DOCUMENT",
      label: row.sourceLabel,
      wellCode: row.wellCode,
      documentLabel: row.documentLabel,
      depthRefM: row.depthRefM,
      excerpt: row.content.length > 320 ? row.content.slice(0, 320) + "…" : row.content,
      confidence: Math.round(Math.min(95, 52 + score * 48)),
    });
  }
  for (const { row, score } of lessonScored) {
    sources.push({
      kind: "LESSON",
      label: `Lesson · ${row.title}`,
      wellCode: null,
      documentLabel: "Knowledge Base — Lessons Learned",
      depthRefM: row.depthFromM ?? null,
      excerpt: `${row.observation} → ${row.lessonText}`,
      confidence: Math.round(row.confidence * score),
    });
  }

  // ---- Compose deterministic narrative answer
  const confidenceTop = sources[0]?.confidence ?? 40;
  const grouped = new Map<string, EventRow[]>();
  for (const { row } of scored.slice(0, 10)) {
    const arr = grouped.get(row.eventType) ?? [];
    arr.push(row);
    grouped.set(row.eventType, arr);
  }

  const parts: string[] = [];
  parts.push(`Searched ${wells.length} wells, ${chunks.length.toLocaleString()} indexed document segments and ${lessons.length} lessons in this workspace.`);
  if (grouped.size === 0) {
    parts.push("No directly matching historical evidence was found in the current dataset. Try widening the depth range or rephrasing the search (e.g., \u201clost circulation around 2800 m\u201d).");
    return { answerText: parts.join(" "), classification: "AI_ANALYSIS", sources, confidence: 20 };
  }

  let first = true;
  for (const [etype, evs] of grouped) {
    const codes = [...new Set(evs.map((e) => e.wellCode))];
    const dMin = Math.min(...evs.map((e) => e.depthMdM));
    const dMax = Math.max(...evs.map((e) => e.depthMdM));
    if (first) {
      parts.push(
        `[HISTORICAL DATA] ${evs.length} matching ${etype.replace(/_/g, " ").toLowerCase()} record(s) were found in ${codes.length} well${codes.length === 1 ? "" : "s"} (${codes.slice(0, 5).join(", ")}${codes.length > 5 ? ", …" : ""}), occurring between ${Math.round(dMin)} m and ${Math.round(dMax)} m MD.`,
      );
      first = false;
    } else {
      parts.push(`Additionally, ${evs.length} related ${etype.replace(/_/g, " ").toLowerCase()} occurrence(s) exist at ${Math.round(dMin)}\u2013${Math.round(dMax)} m.`);
    }
  }

  if (lessonScored.length > 0) {
    parts.push(`[AI ANALYSIS] The knowledge base links this pattern to ${lessonScored.length} documented lesson(s): ${lessonScored.map((l) => `"${l.row.title}"`).join(", ")}.`);
  }
  parts.push("[AI ANALYSIS] All statements above are derived exclusively from this project's demo/synthetic dataset. Sources are listed below with per-source confidence.");

  return {
    answerText: parts.join("\n\n"),
    classification: eventType ? "HISTORICAL_DATA" : "AI_ANALYSIS",
    sources: sources.slice(0, topK),
    confidence: confidenceTop,
  };
}
