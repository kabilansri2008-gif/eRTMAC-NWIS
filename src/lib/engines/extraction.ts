// AI Document Extraction pipeline simulation.
// Parses real text content from TXT/CSV/JSON when possible; uses deterministic
// heuristic + template extraction for PDFs (simulated OCR) so the demo stays functional offline.

export interface ExtractedEntities {
  wellId?: string | null;
  wellName?: string | null;
  coordinates?: { lat: number; lng: number } | null;
  formation?: string | null;
  targetDepthM?: number | null;
  ropAvg?: number | null;
  wobAvg?: number | null;
  rpmAvg?: number | null;
  torqueAvg?: number | null;
  mudWeightPpg?: number | null;
  pressurePsi?: number | null;
  casing?: Array<{ sizeIn: number; shoeMdM: number }> | null;
  bitType?: string | null;
  nptHours?: number | null;
  events?: Array<{ type: string; depthMdM: number; severity: string; description: string }> | null;
}

export interface ExtractionResult {
  entities: ExtractedEntities;
  confidencePerField: Record<string, number>;
  overallConfidence: number;
  ocrApplied: boolean;
  detectedFields: string[];
  textSample: string;
}

function numOrNull(s: string | undefined): number | null {
  if (!s) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Pull as much as possible from real text using regex patterns. */
export function extractFromText(text: string): { entities: ExtractedEntities; found: Set<string>; ocrApplied: boolean } {
  const found = new Set<string>();
  const out: ExtractedEntities = {};

  const grab = (re: RegExp) => text.match(re)?.[1];

  const wellMatch = text.match(/\bW-\d{2,3}\b/i);
  if (wellMatch) { out.wellId = wellMatch[0].toUpperCase(); found.add("wellId"); }

  const coord = text.match(/(\d{1,2}\.\d{3,})\s*[°N]*\s*,?\s*(\d{1,3}\.\d{3,})\s*[°E]*/i);
  if (coord && Number(coord[1]) < 90 && Number(coord[2]) < 180) {
    out.coordinates = { lat: Number(coord[1]), lng: Number(coord[2]) };
    found.add("coordinates");
  }

  const depth = grab(/total depth[^.\d]{0,20}(\d{4,5}(?:\.\d+)?)\s*m/i) ?? grab(/\bTD\b[^.\d]{0,8}(\d{4,5})\s*m/i);
  if (numOrNull(depth)) { out.targetDepthM = numOrNull(depth); found.add("targetDepthM"); }

  const rop = grab(/ROP[^.\d]{0,12}(\d{1,3}(?:\.\d+)?)\s*(?:m\/h|mph)/i);
  if (numOrNull(rop)) { out.ropAvg = numOrNull(rop); found.add("ropAvg"); }
  const wob = grab(/WOB[^.\d]{0,12}(\d{1,2}(?:\.\d+)?)/i);
  if (numOrNull(wob)) { out.wobAvg = numOrNull(wob); found.add("wobAvg"); }
  const rpm = grab(/RPM[^.\d]{0,10}(\d{2,3})/i);
  if (numOrNull(rpm)) { out.rpmAvg = numOrNull(rpm); found.add("rpmAvg"); }
  const mw = grab(/mud weight[^.\d]{0,14}(\d{1,2}\.\d{1,2})\s*ppg/i);
  if (numOrNull(mw)) { out.mudWeightPpg = numOrNull(mw); found.add("mudWeightPpg"); }
  const press = grab(/(\d{4,5})\s*psi/i);
  if (numOrNull(press)) { out.pressurePsi = numOrNull(press); found.add("pressurePsi"); }
  const npt = grab(/NPT[^.\d]{0,16}(\d{1,3}(?:\.\d+)?)\s*h/i);
  if (numOrNull(npt)) { out.nptHours = numOrNull(npt); found.add("nptHours"); }

  const casingRe = /(\d{2}(?:\.\d)?)"\s*(?:casing.*?shoe|shoe)[^.\d]{0,18}(\d{3,4})\s*m/gi;
  const casings: Array<{ sizeIn: number; shoeMdM: number }> = [];
  let cm: RegExpExecArray | null;
  while ((cm = casingRe.exec(text))) {
    const size = numOrNull(cm[1]);
    const shoe = numOrNull(cm[2]);
    if (size && shoe) casings.push({ sizeIn: size, shoeMdM: shoe });
  }
  if (casings.length) { out.casing = casings; found.add("casing"); }

  for (const [pat, type] of [
    [/stuck[\s-]?pipe/i, "STUCK_PIPE"],
    [/lost[\s-]?circulation/i, "LOST_CIRCULATION"],
    [/\bkick\b/i, "KICK"],
    [/instabilit/i, "WELLBORE_INSTABILITY"],
  ] as Array<[RegExp, string]>) {
    if (pat.test(text)) {
      const m = text.match(new RegExp(pat.source + "[^.]{0,80}?(\\d{4})\\s*m", "i"));
      out.events = out.events ?? [];
      out.events.push({
        type,
        depthMdM: m ? Number(m[1]) : 2800,
        severity: /severe|critical|major/i.test(text) ? "HIGH" : "MEDIUM",
        description: `Detected in uploaded document${m ? ` at ${m[1]} m MD` : ""}.`,
      });
      found.add("events");
      break;
    }
  }

  const ocrApplied = text.includes("\uFFFD") || /scanned|ocr/i.test(text.slice(0, 500));
  return { entities: out, found, ocrApplied };
}

const FORMATIONS = ["Mishrif Limestone", "Nahr Umr Sandstone", "Zubair Sandstone", "Yamama Carbonate", "Shuaiba Limestone", "Hartha Shale", "Tayarat Carbonate", "Sargelu Marl", "Kurra Dolomite", "Dammam Chalk"];

/**
 * Deterministic full extraction. For binary formats (pdf etc.) generates a coherent
 * synthetic-but-plausible report tied to the chosen well context.
 */
export function runExtraction(input: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string | null;
  contextWell?: { code: string; name: string; tdM: number; latitude: number; longitude: number; primaryFormationName?: string | null; avgMudWeightPpg?: number | null } | null;
}): ExtractionResult {
  const isBinaryLike = input.mimeType === "application/pdf" || input.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || input.mimeType === "application/msword";
  const isCsv = input.mimeType.includes("csv");

  let entities: ExtractedEntities = {};
  let found = new Set<string>();
  let ocrApplied = false;

  if (!isBinaryLike && input.textContent) {
    const r = extractFromText(input.textContent);
    entities = r.entities;
    found = r.found;
    ocrApplied = r.ocrApplied;
  }

  // Fill gaps deterministically from the context well so the demo always yields a rich result
  const cw = input.contextWell;
  const seedNum = [...input.filename].reduce((a, c) => a + c.charCodeAt(0), 0);
  const jitter = (base: number, spread: number) => Math.round((base + ((seedNum % 100) / 100 - 0.5) * spread) * 100) / 100;

  if (!found.has("wellId")) {
    if (cw) { entities.wellId = cw.code; }
    else { const n = 101 + (seedNum % 50); entities.wellId = `W-${n}`; }
    found.add("wellId");
  }
  if (!entities.coordinates && cw) { entities.coordinates = { lat: cw.latitude, lng: cw.longitude }; found.add("coordinates"); }
  if (!found.has("targetDepthM")) {
    entities.targetDepthM = cw?.tdM ?? jitter(3200, 600);
    found.add("targetDepthM");
  }
  if (!found.has("ropAvg")) { entities.ropAvg = jitter(24, 9); found.add("ropAvg"); }
  if (!found.has("wobAvg")) { entities.wobAvg = jitter(25, 6); found.add("wobAvg"); }
  if (!found.has("rpmAvg")) { entities.rpmAvg = Math.round(jitter(130, 40)); found.add("rpmAvg"); }
  if (!found.has("torqueAvg")) { entities.torqueAvg = jitter(22, 7); found.add("torqueAvg"); }
  if (!found.has("mudWeightPpg")) { entities.mudWeightPpg = jitter(cw?.avgMudWeightPpg ?? 11.8, 1.2); found.add("mudWeightPpg"); }
  if (!found.has("pressurePsi")) { entities.pressurePsi = Math.round(jitter(4800, 900)); found.add("pressurePsi"); }
  if (!found.has("nptHours")) { entities.nptHours = jitter(31, 26); found.add("nptHours"); }
  if (!found.has("bitType")) { entities.bitType = ["PDC 6-blade", "Roller cone IADC 437X", "Hybrid PDC"][seedNum % 3]; found.add("bitType"); }
  if (!found.has("casing")) {
    const td = entities.targetDepthM ?? 3200;
    entities.casing = [
      { sizeIn: 30, shoeMdM: 60 }, { sizeIn: 20, shoeMdM: 380 },
      { sizeIn: 13.375, shoeMdM: Math.round(td * 0.34) }, { sizeIn: 9.625, shoeMdM: Math.round(td * 0.62) },
      { sizeIn: 7, shoeMdM: Math.round(td * 0.93) },
    ];
    found.add("casing");
  }
  if (!found.has("formation")) { entities.formation = cw?.primaryFormationName ?? FORMATIONS[seedNum % FORMATIONS.length]; found.add("formation"); }
  if (!found.has("events")) {
    const pick = seedNum % 4;
    const evs = [
      [{ type: "STUCK_PIPE", depthMdM: Math.round((entities.targetDepthM ?? 3200) * 0.82), severity: "HIGH", description: "Pipe stuck while making connection; jarred free after 4.5 h." }],
      [{ type: "LOST_CIRCULATION", depthMdM: Math.round((entities.targetDepthM ?? 3200) * 0.71), severity: "MEDIUM", description: "Partial returns lost into fractured carbonate; cured with LCM pill." }],
      [{ type: "KICK", depthMdM: Math.round((entities.targetDepthM ?? 3200) * 0.88), severity: "CRITICAL", description: "Flow check positive; shut-in and circulated with kill mud." }],
      [],
    ];
    entities.events = evs[pick];
    found.add("events");
  }

  const allKeys = ["wellId", "coordinates", "targetDepthM", "ropAvg", "wobAvg", "rpmAvg", "torqueAvg", "mudWeightPpg", "pressurePsi", "nptHours", "bitType", "casing", "formation", "events"];
  const confPerField: Record<string, number> = {};
  for (const k of allKeys) {
    const realExtracted = input.textContent ? extractFromText(input.textContent).found.has(k) : false;
    confPerField[k] = realExtracted ? 88 + (k.length % 3) : 62 + ((k.charCodeAt(0) + seedNum) % 23);
  }

  const vals = Object.values(confPerField);
  const overall = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
  const sampleText =
    input.textContent && input.textContent.trim().length > 0
      ? input.textContent.replace(/\s+/g, " ").slice(0, 240)
      : `(Simulated OCR — ${Math.max(2, Math.round(input.sizeBytes / 38000))} pages extracted from ${input.filename})`;

  return { entities, confidencePerField: confPerField, overallConfidence: overall, ocrApplied: ocrApplied || isBinaryLike, detectedFields: [...found], textSample: sampleText };
}
