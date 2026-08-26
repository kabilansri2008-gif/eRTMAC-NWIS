// ML Risk Engine — evidence-driven risk prediction for planned wells.
// Aggregates historical events from similar offset wells within depth windows,
// producing probability, confidence, severity and explainable contributing factors.

import { EVENT_LABELS, severityFromScore } from "@/lib/constants";

export interface HistoricalEventLite {
  wellCode: string;
  eventType: string;
  severity: string;
  depthMdM: number;
  durationHr: number;
  formationName?: string | null;
}

export interface OffsetContext {
  code: string;
  similarity: number; // 0..100
  distanceKm: number;
  sameFormation: boolean;
}

export interface RiskPredictionResult {
  riskType: string;
  riskLabel: string;
  probability: number; // 0..1
  confidence: number; // 0..100
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  depthFromM: number;
  depthToM: number;
  evidenceWellCodes: string[];
  evidenceEvents: Array<{ wellCode: string; depthMdM: number; severity: string; durationHr: number }>;
  factors: Array<{ name: string; weightPct: number; detail: string }>;
  recommendation: string;
}

/**
 * Predict a single risk type for a planned well given its top-K similar offsets.
 * Evidence weighting: events on wells with higher similarity count more; deeper-in-window events dominate depth band.
 */
export function predictRisk(
  riskType: string,
  plannedCode: string,
  plannedTd: number,
  offsets: OffsetContext[],
  allEvents: HistoricalEventLite[],
): RiskPredictionResult | null {
  const simByCode = new Map(offsets.map((o) => [o.code, o]));
  const relevant = allEvents.filter((e) => e.eventType === riskType && simByCode.has(e.wellCode));
  if (relevant.length === 0) return null;

  // Weighted evidence score
  let weighted = 0;
  let totalWeight = 0;
  for (const e of relevant) {
    const off = simByCode.get(e.wellCode)!;
    const sevW = e.severity === "CRITICAL" ? 1 : e.severity === "HIGH" ? 0.75 : e.severity === "MEDIUM" ? 0.5 : 0.3;
    const w = (off.similarity / 100) * (off.sameFormation ? 1.15 : 0.85);
    weighted += w * sevW;
    totalWeight += w;
  }
  const eventBasis = totalWeight > 0 ? weighted / Math.max(totalWeight, 2.2) : 0;

  // Depth concentration: cluster of events defines the expected window
  const depths = relevant.map((e) => e.depthMdM).sort((a, b) => a - b);
  const q = (p: number) => depths[Math.min(depths.length - 1, Math.floor(p * depths.length))];
  const p25 = q(0.15), p75 = q(0.85);
  const pad = Math.max(60, (p75 - p25) * 0.35);
  const depthFromM = Math.max(0, Math.round(p25 - pad));
  const depthToM = Math.round(p75 + pad);

  const distinctWells = [...new Set(relevant.map((e) => e.wellCode))];

  // Confidence grows with #independent wells, avg similarity and formation agreement
  const avgSim = distinctWells.reduce((s, c) => s + (simByCode.get(c)?.similarity ?? 50), 0) / distinctWells.length;
  const formAgree = distinctWells.filter((c) => simByCode.get(c)?.sameFormation).length / distinctWells.length;
  const confidence = Math.min(96, Math.round(38 + distinctWells.length * 7 + avgSim * 0.32 + formAgree * 16));

  const probability = Math.min(0.96, eventBasis + distinctWells.length * 0.06);
  const severity = severityFromScore(probability);

  const formationHint = relevant.find((e) => e.formationName)?.formationName;
  const nearOffset = [...offsets].sort((a, b) => b.similarity - a.similarity)[0];

  const factors: Array<{ name: string; weightPct: number; detail: string }> = [
    {
      name: "Historical frequency",
      weightPct: 34,
      detail: `${relevant.length} histor${relevant.length === 1 ? "ical event" : "ical events"} across ${distinctWells.length} similar offset well${distinctWells.length === 1 ? "" : "s"}.`,
    },
    {
      name: "Offset-well similarity",
      weightPct: 27,
      detail: `Strongest analog ${nearOffset.code} at ${Math.round(nearOffset.similarity)}% overall similarity (${nearOffset.distanceKm.toFixed(1)} km).`,
    },
    {
      name: "Depth-band overlap",
      weightPct: 22,
      detail: `Historical occurrences concentrate between ${depthFromM}\u2013${depthToM} m MD.`,
    },
    {
      name: "Formation agreement",
      weightPct: 17,
      detail: formationHint
        ? `${Math.round(formAgree * 100)}% of evidence wells penetrated the same sequence${formationHint ? ` (${formationHint})` : ""}.`
        : "Partial formation correlation between evidence wells.",
    },
  ];

  const recommendation = buildRecommendation(riskType, severity);

  return {
    riskType,
    riskLabel: EVENT_LABELS[riskType] ?? riskType,
    probability: Math.round(probability * 100) / 100,
    confidence,
    severity,
    depthFromM,
    depthToM,
    evidenceWellCodes: distinctWells.sort((a, b) => (simByCode.get(b)?.similarity ?? 0) - (simByCode.get(a)?.similarity ?? 0)),
    evidenceEvents: relevant.map((e) => ({ wellCode: e.wellCode, depthMdM: e.depthMdM, severity: e.severity, durationHr: e.durationHr })),
    factors,
    recommendation,
  };
}

function buildRecommendation(riskType: string, severity: string): string {
  const high = severity === "HIGH" || severity === "CRITICAL";
  switch (riskType) {
    case "STUCK_PIPE":
      return high
        ? "Plan contingency: maintain active circulation above the identified interval, minimize connection time, consider controlled ROP through 2750\u20132950 m and pre-stage free-point/back-off procedures."
        : "Monitor torque/drag trends while drilling the flagged interval; standard stuck-pipe drills recommended.";
    case "LOST_CIRCULATION":
      return high
        ? "Stage LCM (fine/medium) ahead of the carbonate interval; keep precise pit-volume monitoring and be prepared for cement or settable-pill contingency."
        : "Increase mud-loss monitoring frequency through the flagged interval; keep LCM blending capacity on location.";
    case "KICK":
      return high
        ? "Verify BOP function and low-surgery shut-in drills before entering the overpressured zone; update pore-pressure model in real time."
        : "Continue standard flow checks and shallow safety-valve readiness across the flagged interval.";
    case "WELLBORE_INSTABILITY":
      return high
        ? "Design mud salinity/chloride balance for reactive shales; reduce open-hole exposure time and monitor caliper/gas peaks."
        : "Watch mechanical-specific energy signatures and cuttings shape for early instability indicators.";
    case "HIGH_PRESSURE":
      return high
        ? "Plan an extra casing/liner seat or increase mud weight incrementally with choke-manifold verification before the HP zone."
        : "Maintain PWD monitoring and regular pressure integrity tests approaching the flagged zone.";
    case "HOLE_CLEANING":
      return high
        ? "For deviated sections exceeding 35 deg, schedule periodic reaming/tours, boost flow rate and evaluate high-RPM rotating-time windows."
        : "Optimize hydraulic program (annular velocity vs ECD limit) through the flagged interval.";
    default:
      return high
        ? "Engineer review of the identified historical pattern is recommended before drilling the flagged interval."
        : "Standard monitoring is expected to suffice; review the evidence if conditions change.";
  }
}

/** Full prediction pass across all supported risk types. */
export function predictAllRisks(plannedCode: string, plannedTd: number, offsets: OffsetContext[], events: HistoricalEventLite[]): RiskPredictionResult[] {
  const types = new Set(events.map((e) => e.eventType));
  const results: RiskPredictionResult[] = [];
  for (const t of types) {
    const r = predictRisk(t, plannedCode, plannedTd, offsets, events);
    if (r) results.push(r);
  }
  return results.sort((a, b) => b.probability - a.probability);
}

export { EVENT_LABELS };
