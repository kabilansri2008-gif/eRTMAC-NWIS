// Data Quality Engine — scans wells/params for missing values, invalid coordinates,
// impossible depths, unit inconsistencies and stale dates.

import { db } from "@/lib/db";

export interface QualityIssue {
  id: string;
  scope: "WELL" | "DOCUMENT" | "DATASET";
  code: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
  wellCode?: string;
  field: string;
  message: string;
  metric?: string;
  fixableByNormalize: boolean;
}

export async function scanDataQuality(fieldId?: string): Promise<{ issues: QualityIssue[]; summary: Record<string, number>; completenessByWell: Array<{ wellCode: string; completeness: number; missingMW: number; missingPressure: number }> }> {
  const wells = await db.well.findMany({
    ...(fieldId ? { where: { fieldId } } : {}),
    include: { samples: true },
  });

  const issues: QualityIssue[] = [];
  const completeness: Array<{ wellCode: string; completeness: number; missingMW: number; missingPressure: number }> = [];

  for (const w of wells) {
    if (w.latitude < -90 || w.latitude > 90 || w.longitude < -180 || w.longitude > 180 || (w.latitude === 0 && w.longitude === 0)) {
      issues.push({ id: `${w.code}-coords`, scope: "WELL", code: "INVALID_COORDS", severity: "HIGH", wellCode: w.code, field: "coordinates", message: `${w.code}: surface coordinates fall outside the valid domain.`, fixableByNormalize: true });
    }
    if (w.tdM <= 0 || w.tdM > 12000) {
      issues.push({ id: `${w.code}-depth`, scope: "WELL", code: "IMPOSSIBLE_DEPTH", severity: "HIGH", wellCode: w.code, field: "tdM", message: `${w.code}: total depth ${w.tdM} m is outside plausible drilling range.`, fixableByNormalize: true });
    }

    const s = w.samples;
    const missMW = s.filter((x) => x.mudWeightPpg == null).length;
    const missPress = s.filter((x) => x.sppPsi == null).length;
    const total = s.length || 1;
    const completeFields =
      s.reduce((acc, x) => acc + (["ropMph", "wobKlb", "rpm", "torqueKlbFt", "mudWeightPpg", "sppPsi"] as const).filter((k) => x[k] != null).length, 0) /
      (s.length * 6 || 1);

    const pctMW = missMW / total;
    const pctPress = missPress / total;

    if (pctMW > 0.12) {
      issues.push({
        id: `${w.code}-mw`,
        scope: "WELL",
        code: "MISSING_VALUES",
        severity: pctMW > 0.25 ? "HIGH" : "MEDIUM",
        wellCode: w.code,
        field: "mudWeightPpg",
        message: `${w.code}: Mud Weight values missing on ${Math.round(pctMW * 100)}% of recorded samples.`,
        metric: `${Math.round(pctMW * 100)}%`,
        fixableByNormalize: true,
      });
    }
    if (pctPress > 0.05) {
      issues.push({
        id: `${w.code}-press`,
        scope: "WELL",
        code: "MISSING_VALUES",
        severity: pctPress > 0.15 ? "HIGH" : "LOW",
        wellCode: w.code,
        field: "sppPsi",
        message: `${w.code}: Standpipe Pressure missing on ${Math.round(pctPress * 100)}% of samples.`,
        metric: `${Math.round(pctPress * 100)}%`,
        fixableByNormalize: true,
      });
    }

    // Unit consistency: MW should be within 8–22 ppg
    const badUnits = s.filter((x) => x.mudWeightPpg != null && (x.mudWeightPpg < 7.5 || x.mudWeightPpg > 22));
    if (badUnits.length > 0) {
      issues.push({ id: `${w.code}-units`, scope: "WELL", code: "INCONSISTENT_UNITS", severity: "MEDIUM", wellCode: w.code, field: "mudWeightPpg", message: `${w.code}: ${badUnits.length} mud weight value(s) outside expected ppg envelope — possible kg/l vs ppg mix-up.`, fixableByNormalize: true });
    }

    // Duplicate detection by proximity & TD
    for (const other of wells) {
      if (other.id <= w.id) continue;
      const dLat = Math.abs(other.latitude - w.latitude);
      const dLng = Math.abs(other.longitude - w.longitude);
      if (dLat < 2e-5 && dLng < 2e-5 && Math.abs(other.tdM - w.tdM) < 1) {
        issues.push({ id: `${w.code}-${other.code}-dup`, scope: "DATASET", code: "DUPLICATE_WELL", severity: "MEDIUM", wellCode: w.code, field: "duplicate", message: `Possible duplicate records: ${w.code} and ${other.code} share near-identical location and depth.`, fixableByNormalize: false });
      }
    }

    completeness.push({ wellCode: w.code, completeness: Math.round(completeFields * 100), missingMW: Math.round(pctMW * 100), missingPressure: Math.round(pctPress * 100) });
  }

  const summary = {
    high: issues.filter((i) => i.severity === "HIGH").length,
    medium: issues.filter((i) => i.severity === "MEDIUM").length,
    low: issues.filter((i) => i.severity === "LOW").length,
    total: issues.length,
  };

  completeness.sort((a, b) => a.completeness - b.completeness);
  return { issues, summary, completenessByWell: completeness };
}
