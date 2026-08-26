"use client";

/** Shared types + small utilities for the well views (Task 7-a only). */

import { CHART_COLORS } from "@/lib/constants";

// ---------------------------------------------------------------- API shapes

export interface WellListItem {
  id: string;
  code: string;
  name: string;
  fieldName: string;
  fieldCode: string;
  type: string;
  status: string;
  latitude: number;
  longitude: number;
  tdM: number;
  year: number | null;
  spudDate: string | null;
  deviationType: string;
  riskScore: number;
  riskLevel: string;
  plannedFormation: string | null;
  eventCount: number;
  criticalEventCount: number;
  nptHours: number;
}

export interface WellTotals {
  events: number;
  criticalEvents: number;
  highEvents: number;
  nptHours: number;
  documents: number;
  avgRop: number | null;
  avgWob: number | null;
  avgRpm: number | null;
  maxPorePpg: number | null;
}

export interface WellProfileData {
  id: string;
  code: string;
  name: string;
  fieldName: string;
  fieldCode: string;
  type: string;
  status: string;
  latitude: number;
  longitude: number;
  spudDate: string | null;
  completionDate: string | null;
  tdM: number;
  rigName: string | null;
  operator: string | null;
  year: number | null;
  deviationType: string;
  riskScore: number;
  riskLevel: string;
  isPlanned: boolean;
  plannedDepthM: number | null;
  plannedFormation: string | null;
  notes: string | null;
  distanceToPlannedKm: number | null;
  primaryFormation: string | null;
  totals: WellTotals;
}

export interface TrajectoryPoint {
  seq: number;
  mdM: number;
  tvdM: number;
  inclDeg: number;
  azimDeg: number;
  nsOffsetM: number;
  ewOffsetM: number;
}

export interface ParameterSample {
  mdM: number;
  tvdM: number;
  ropMph: number | null;
  wobKlb: number | null;
  rpm: number | null;
  torqueKlbFt: number | null;
  mudWeightPpg: number | null;
  sppPsi: number | null;
  flowRateGpm: number | null;
  tempC: number | null;
}

export interface MudRecordItem {
  mdFromM: number;
  mdToM: number;
  system: string;
  weightPpg: number;
  pvCp: number | null;
  ypLb100ft2: number | null;
  ph: number | null;
  fluidLossCc: number | null;
}

export interface PressurePointItem {
  mdM: number;
  porePpg: number;
  fracPpg: number;
  tempDegC: number | null;
  testType: string;
}

export interface CasingSectionItem {
  sizeIn: number;
  weightLbFt: string;
  grade: string;
  shoeMdM: number;
  shoeTvdM: number;
  cementTopM: number | null;
}

export interface BitRunItem {
  number: number;
  type: string;
  sizeIn: number;
  mdInM: number;
  mdOutM: number;
  footageM: number;
  avgRopMph: number;
  dullGrade: string | null;
}

export interface FormationTopItem {
  name: string;
  lithology: string;
  colorHex: string;
  topMdM: number;
  bottomMdM: number;
  avgRopMph: number | null;
}

export interface DrillingEventItem {
  id: string;
  eventType: string;
  severity: string;
  depthMdM: number;
  durationHr: number;
  dateOccurred: string;
  description: string;
  rootCause: string | null;
  resolution: string | null;
  costImpactUsd: number | null;
  /** /api/events list shape */
  formationName?: string | null;
  /** well-detail shape nests the relation */
  formation?: { name: string } | null;
}

export interface NptEventItem {
  id: string;
  category: string;
  causeCode: string | null;
  depthMdM: number;
  hoursLost: number;
  dateOccurred: string;
  description: string;
}

export interface ProfileDocumentItem {
  id: string;
  filename: string;
  docType: string;
  status: string;
  pageCount: number | null;
  sizeBytes: number;
  reviewState: string;
  createdAt: string;
}

export interface LessonItem {
  id: string;
  title: string;
  category: string;
  fieldCode: string | null;
  formationName: string | null;
  depthFromM: number | null;
  depthToM: number | null;
  observation: string;
  lessonText: string;
  historicalResponse: string;
  evidenceWellCodes: string; // JSON array string
  evidenceCount: number;
  confidence: number;
  tags: string | null; // JSON array string
  createdAt: string;
}

export interface WellProfileResponse {
  profile: WellProfileData;
  trajectory: TrajectoryPoint[];
  samples: ParameterSample[];
  mudRecords: MudRecordItem[];
  pressureData: PressurePointItem[];
  casing: CasingSectionItem[];
  bits: BitRunItem[];
  formations: FormationTopItem[];
  events: DrillingEventItem[];
  nptEvents: NptEventItem[];
  documents: ProfileDocumentItem[];
  lessons: LessonItem[];
}

// ------------------------------------------------------- finder / risk shapes

export interface NearbyResultItem {
  rank: number;
  wellCode: string;
  overall: number;
  distanceKm: number;
  scoresPercent: Record<string, number>;
  explanation: string;
  sharedFormations: string[];
  tdM: number | null;
  deviationType: string | null;
}

export interface NearbyWellsResponse {
  query: { lat: number; lng: number; radiusKm: number; targetDepthM: number | null; formation: string | null; topN: number };
  results: NearbyResultItem[];
}

export interface PredictionFactor {
  name: string;
  weightPct: number;
  detail: string;
}

export interface RiskPredictionItem {
  id: string;
  riskType: string;
  severity: string;
  probability: number;
  confidence: number;
  depthFromM: number;
  depthToM: number;
  factors: PredictionFactor[];
  evidenceWells: string[];
  evidenceEvents: string[];
  recommendation: string;
  updatedAt: string;
}

export interface RisksResponse {
  plannedWellCode: string;
  disclaimer: string;
  predictions: RiskPredictionItem[];
}

export interface ParamPoint {
  mdM: number;
  value: number;
}
export interface ParamSeries {
  wellCode: string;
  points: ParamPoint[];
  stats: { min: number | null; max: number | null; avg: number | null; trend: string };
}
export interface ParamResponse {
  metric: string;
  unit: string;
  series: ParamSeries[];
}

// ---------------------------------------------------------------- constants

export const WI_TAB_ORDER = [
  "overview",
  "trajectory",
  "params",
  "mud",
  "casing",
  "events",
  "npt",
  "documents",
  "lessons",
  "risk",
] as const;

export const WI_TAB_LABELS: Record<string, string> = {
  overview: "Overview",
  trajectory: "Trajectory",
  params: "Drilling Params",
  mud: "Mud & Pressure",
  casing: "Casing & Bits",
  events: "Events",
  npt: "NPT",
  documents: "Documents",
  lessons: "Lessons",
  risk: "Risk",
};

export function sanitizeTab(raw: string | null): string {
  return raw && (WI_TAB_ORDER as readonly string[]).includes(raw) ? raw : "overview";
}

export const TOOLTIP_STYLE = {
  background: "oklch(0.2 0.03 253 / 97%)",
  border: "1px solid oklch(1 0 0 / 12%)",
  borderRadius: 10,
  fontSize: 12,
} as const;

/** Ranking factor names shown as bars (per spec: the five primary factors). */
export const FINDER_FACTOR_LABELS: Array<[string, string]> = [
  ["Geology", "Geo"],
  ["Formation", "Form"],
  ["Depth", "Depth"],
  ["Trajectory", "Traj"],
  ["Pressure", "Press"],
];

export const RANKING_WEIGHTS_NOTE =
  "Ranking weights — Geology 26% · Formation 24% · Depth 18% · Drilling 12% · Pressure 11% · Trajectory 9%. The drilling-parameter fit also feeds the overall score alongside the five factor bars shown.";

export const COMPARE_METRICS = [
  { key: "ROP", label: "ROP", unit: "m/h" },
  { key: "WOB", label: "WOB", unit: "klbs" },
  { key: "RPM", label: "RPM", unit: "rpm" },
  { key: "TORQUE", label: "Torque", unit: "kft·lb" },
  { key: "MUD_WEIGHT", label: "MW", unit: "ppg" },
  { key: "PRESSURE", label: "SPP", unit: "psi" },
] as const;

export type CompareMetricKey = (typeof COMPARE_METRICS)[number]["key"];

// ---------------------------------------------------------------- utilities

export function downsample<T>(rows: T[], maxPoints = 140): T[] {
  if (rows.length <= maxPoints) return rows;
  const step = Math.ceil(rows.length / maxPoints);
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 10);
}

export function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export const SEVERITY_RANK: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

export function worstSeverity(sevs: string[]): string {
  return sevs.reduce<string>(
    (worst, s) => ((SEVERITY_RANK[s] ?? 0) > (SEVERITY_RANK[worst] ?? 0) ? s : worst),
    "LOW",
  );
}

/** Normalize values to 0..100 across a selection; `invert` rewards lower raw values. */
export function normalizeScores(values: number[], invert = false): number[] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return values.map(() => 0);
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (max - min < 1e-9) return values.map((v) => (Number.isFinite(v) ? 75 : 0));
  return values.map((v) => {
    if (!Number.isFinite(v)) return 0;
    const pct = ((invert ? max - v : v - min) / (max - min)) * 100;
    return Math.round(Math.max(4, Math.min(100, pct)));
  });
}

export function eventFormationName(e: DrillingEventItem): string | null {
  return e.formationName ?? e.formation?.name ?? null;
}

/** Small colored dot tone for rail rows / pickers. */
export function riskDotTone(level: string): string {
  switch (level?.toUpperCase()) {
    case "CRITICAL": return "#ef4444";
    case "HIGH": return "#fb7185";
    case "MEDIUM": return "#fbbf24";
    default: return "#34d399";
  }
}

/**
 * Robust planned-well test. NOTE: seeded rows keep `isPlanned=false` even for
 * W-501 (type=PLANNED/status=PLANNED), so never trust that flag alone.
 */
export function isPlannedWell(p: { type?: string | null; status?: string | null; isPlanned?: boolean }): boolean {
  return p.isPlanned === true || p.type === "PLANNED" || (p.status != null && p.status !== "DRILLED");
}
