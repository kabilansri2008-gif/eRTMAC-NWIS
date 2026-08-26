// Shared domain constants & label maps

export const ROLES = ["ADMIN", "DRILLING_ENGINEER", "GEOLOGIST", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export const EVENT_TYPES = [
  "STUCK_PIPE",
  "LOST_CIRCULATION",
  "KICK",
  "WELLBORE_INSTABILITY",
  "HIGH_PRESSURE",
  "HOLE_CLEANING",
  "TORQUE_DRAG",
  "DIFFERENTIAL_STUCK",
  "EQUIPMENT_FAILURE",
  "OTHER",
] as const;

export const EVENT_LABELS: Record<string, string> = {
  STUCK_PIPE: "Stuck Pipe",
  LOST_CIRCULATION: "Lost Circulation",
  KICK: "Kick",
  WELLBORE_INSTABILITY: "Wellbore Instability",
  HIGH_PRESSURE: "High Formation Pressure",
  HOLE_CLEANING: "Hole Cleaning",
  TORQUE_DRAG: "Torque & Drag",
  DIFFERENTIAL_STUCK: "Differential Sticking",
  EQUIPMENT_FAILURE: "Equipment Failure",
  WAITING_ON_WEATHER: "Waiting on Weather",
  OTHER: "Other",
};

export const RISK_TYPES = [
  "STUCK_PIPE",
  "LOST_CIRCULATION",
  "KICK",
  "WELLBORE_INSTABILITY",
  "HIGH_PRESSURE",
  "HOLE_CLEANING",
  "TORQUE_DRAG",
  "DIFFERENTIAL_STUCK",
] as const;

export const NPT_CATEGORIES = [
  "STUCK_PIPE",
  "LOST_CIRCULATION",
  "EQUIPMENT",
  "WAITING",
  "FORMATION",
  "CEMENTING",
  "LOGGING",
  "OTHER",
] as const;

export const NPT_LABELS: Record<string, string> = {
  STUCK_PIPE: "Stuck Pipe",
  LOST_CIRCULATION: "Lost Circulation",
  EQUIPMENT: "Equipment",
  WAITING: "Waiting on Weather/Permits",
  FORMATION: "Formation Related",
  CEMENTING: "Cementing",
  LOGGING: "Logging & Evaluation",
  OTHER: "Other",
};

export const SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const CHART_COLORS = ["#22d3ee", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#38bdf8", "#f97316", "#e879f9"];

export const AI_DISCLAIMER =
  "AI-generated insights are decision-support information and must be reviewed by qualified drilling professionals. Predictions are not guarantees.";

export const DEMO_DATA_NOTICE = "Demo / Synthetic Dataset — not real field data.";

export function severityFromScore(score: number): Severity {
  if (score >= 0.75) return "CRITICAL";
  if (score >= 0.5) return "HIGH";
  if (score >= 0.25) return "MEDIUM";
  return "LOW";
}

export function eventSeverityToScore(sev: string): number {
  return sev === "CRITICAL" ? 0.9 : sev === "HIGH" ? 0.65 : sev === "MEDIUM" ? 0.4 : 0.15;
}
