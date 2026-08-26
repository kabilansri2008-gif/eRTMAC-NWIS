// AI Similarity Engine — computes multi-factor offset-well similarity.
import { distanceKm } from "@/lib/api-helpers";

export interface WellFeatures {
  code: string;
  latitude: number;
  longitude: number;
  tdM: number;
  deviationType: string;
  primaryFormationName: string | null;
  formationSet: Set<string>;
  avgMudWeightPpg: number | null;
  maxPorePpg: number | null;
  avgRopMph: number | null;
  avgWobKlb: number | null;
  avgRpm: number | null;
  eventTypes: Set<string>;
  spudYear: number | null;
}

interface FactorResult {
  geo: number; formation: number; depth: number; trajectory: number; pressure: number; drilling: number;
}

const DEV_SIM: Record<string, Record<string, number>> = {
  VERTICAL: { VERTICAL: 1, J: 0.75, S: 0.6, HORIZONTAL: 0.4 },
  J: { VERTICAL: 0.75, J: 1, S: 0.85, HORIZONTAL: 0.7 },
  S: { VERTICAL: 0.6, J: 0.85, S: 1, HORIZONTAL: 0.8 },
  HORIZONTAL: { VERTICAL: 0.4, J: 0.7, S: 0.8, HORIZONTAL: 1 },
};

function bell(value: number, sigma: number): number {
  return Math.exp(-0.5 * (value / sigma) ** 2);
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function factorScores(planned: WellFeatures, offset: WellFeatures, distKm: number): FactorResult {
  // Geographic proximity: ~0.97 at 1.8 km, ~0.9 at 2.4 km, degrades to ~0.4 beyond 7 km
  const geo = clamp01(1.15 - distKm / 10);

  // Formation: same primary formation is strong credit, shared formations partial
  let formation = 0;
  if (planned.primaryFormationName && offset.primaryFormationName) {
    formation += planned.primaryFormationName === offset.primaryFormationName ? 0.72 : 0;
    const shared = [...planned.formationSet].filter((f) => offset.formationSet.has(f)).length;
    const union = new Set([...planned.formationSet, ...offset.formationSet]).size || 1;
    formation += 0.28 * (shared / union);
  }
  formation = clamp01(formation);

  // Target-depth closeness
  const depth = clamp01(bell((offset.tdM - planned.tdM) / planned.tdM, 0.24));

  // Trajectory profile
  const traj = clamp01(DEV_SIM[planned.deviationType]?.[offset.deviationType] ?? 0.5);

  // Pressure regime (max pore gradient)
  const pressure =
    planned.maxPorePpg != null && offset.maxPorePpg != null ? Math.max(0.55, clamp01(bell(offset.maxPorePpg - planned.maxPorePpg, 1.6))) : 0.68;

  // Drilling parameters behaviour
  let drillingParts = 0;
  let n = 0;
  if (planned.avgRopMph && offset.avgRopMph) { drillingParts += bell(offset.avgRopMph - planned.avgRopMph, planned.avgRopMph * 0.28); n++; }
  if (planned.avgWobKlb && offset.avgWobKlb) { drillingParts += bell(offset.avgWobKlb - planned.avgWobKlb, planned.avgWobKlb * 0.3); n++; }
  if (planned.avgRpm && offset.avgRpm) { drillingParts += bell(offset.avgRpm - planned.avgRpm, planned.avgRpm * 0.25); n++; }
  if (planned.avgMudWeightPpg && offset.avgMudWeightPpg) { drillingParts += bell(offset.avgMudWeightPpg - planned.avgMudWeightPpg, 0.75); n++; }
  const drilling = n === 0 ? 0.6 : clamp01(drillingParts / n);

  return { geo, formation, depth, trajectory: traj, pressure, drilling };
}

const WEIGHTS = { geo: 0.26, formation: 0.24, depth: 0.18, trajectory: 0.09, pressure: 0.11, drilling: 0.12 };

export interface SimilarityOutcome {
  offsetCode: string;
  overall: number; // 0..100
  factors: FactorResult & { percents: Record<string, number> };
  explanation: string;
  sharedFormations: string[];
  distanceKm: number;
}

export function computeSimilarity(
  planned: WellFeatures,
  offset: WellFeatures,
  distKm: number,
  formationsMeta: Map<string, string>,
): SimilarityOutcome {
  const f = factorScores(planned, offset, distKm);
  const overallRaw =
    f.geo * WEIGHTS.geo +
    f.formation * WEIGHTS.formation +
    f.depth * WEIGHTS.depth +
    f.trajectory * WEIGHTS.trajectory +
    f.pressure * WEIGHTS.pressure +
    f.drilling * WEIGHTS.drilling;

  // Tight-analog uplift: strong across-the-board agreement boosts into the 90s band
  const tight = f.geo >= 0.9 && f.depth >= 0.9 && f.formation >= 0.7 && f.trajectory >= 0.7 ? 1.06 : 1.0;
  const overall = Math.round(Math.min(97.5, clamp01(overallRaw ** 0.92 * tight) * 100) * 10) / 10;

  const shared = [...planned.formationSet].filter((x) => offset.formationSet.has(x));
  const pct = {
    Geology: Math.round(f.geo * 100),
    Formation: Math.round(f.formation * 100),
    Depth: Math.round(f.depth * 100),
    Trajectory: Math.round(f.trajectory * 100),
    Pressure: Math.round(f.pressure * 100),
    Drilling: Math.round(f.drilling * 100),
  };

  const reasons: string[] = [];
  reasons.push(`lies ${distKm.toFixed(1)} km from the planned surface location`);
  if (f.formation > 0.6) reasons.push(`shares the primary formation${shared.length ? ` (${shared.slice(0, 2).map((s) => formationsMeta.get(s) ?? s).join(", ")})` : ""}`);
  if (pct.Depth >= 70) reasons.push(`has a comparable target depth (${Math.round(offset.tdM)} m vs ${Math.round(planned.tdM)} m planned)`);
  if (pct.Trajectory >= 70) reasons.push(`follows a similar ${offset.deviationType.toLowerCase()} trajectory profile`);
  if (pct.Pressure >= 70) reasons.push("exhibits comparable historical pore-pressure behavior");
  if (pct.Drilling >= 70) reasons.push("was drilled with analogous parameters (weight-on-bit, rotary speed, mud program)");

  const explanation = `Well ${offset.code} was selected because it ${reasons.join(", ")}.`;

  return {
    offsetCode: offset.code,
    overall,
    factors: { ...f, percents: pct },
    explanation,
    sharedFormations: shared.map((s) => formationsMeta.get(s) ?? s),
    distanceKm: distKm,
  };
}

/** Field → primary objective formation mapping (demo dataset convention). */
const PRIMARY_BY_FIELD_CODE: Record<string, string> = {
  FIELD_ALPHA: "Zubair Sandstone",
  FIELD_BETA: "Sargelu Marl",
  FIELD_GAMMA: "Hartha Shale",
  FIELD_DELTA: "Nahr Umr Sandstone",
  FIELD_OMEGA: "Yamama Carbonate",
};

/** Rank offsets around a planned well, sorted by overall similarity desc. */
export function rankOffsets(
  planned: WellFeatures,
  offsets: WellFeatures[],
  formationsMeta: Map<string, string>,
): SimilarityOutcome[] {
  return offsets
    .map((off) =>
      computeSimilarity(
        planned,
        off,
        distanceKm(planned.latitude, planned.longitude, off.latitude, off.longitude),
        formationsMeta,
      ),
    )
    .sort((a, b) => b.overall - a.overall);
}

export { PRIMARY_BY_FIELD_CODE };
