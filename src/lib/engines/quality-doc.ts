import { db } from "@/lib/db";
import type { ExtractedEntities } from "@/lib/engines/extraction";

export interface DocQualityIssue {
  severity: "LOW" | "MEDIUM" | "HIGH";
  code: string;
  field: string;
  message: string;
}

/** Document-scoped validation: runs at pipeline completion and on manual review. */
export async function scanDataQualityForDocument(
  documentId: string,
  entities: ExtractedEntities | null,
): Promise<DocQualityIssue[]> {
  const issues: DocQualityIssue[] = [];
  const doc = await db.documentMeta.findUnique({ where: { id: documentId }, include: { well: true } });

  if (!entities) {
    issues.push({ severity: "MEDIUM", code: "NO_EXTRACTION", field: "-", message: "No structured extraction available for this document." });
    return issues;
  }

  if (!entities.wellId) {
    issues.push({ severity: "MEDIUM", code: "MISSING_WELL_LINK", field: "wellId", message: "Well ID could not be confidently linked to this report." });
  } else if (doc?.well && doc.well.code !== entities.wellId) {
    issues.push({ severity: "HIGH", code: "WELL_MISMATCH", field: "wellId", message: `Extracted well (${entities.wellId}) differs from linked well (${doc.well.code}).` });
  }

  if (entities.coordinates) {
    const { lat, lng } = entities.coordinates;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      issues.push({ severity: "HIGH", code: "INVALID_COORDS", field: "coordinates", message: `Coordinates (${lat}, ${lng}) are outside valid domain.` });
    }
  }
  if (entities.targetDepthM != null && (entities.targetDepthM <= 0 || entities.targetDepthM > 12000)) {
    issues.push({ severity: "HIGH", code: "IMPOSSIBLE_DEPTH", field: "targetDepthM", message: `Total depth ${entities.targetDepthM} m is not plausible.` });
  }
  if (entities.mudWeightPpg != null && (entities.mudWeightPpg < 7.5 || entities.mudWeightPpg > 22)) {
    issues.push({ severity: "MEDIUM", code: "INCONSISTENT_UNITS", field: "mudWeightPpg", message: `Mud weight ${entities.mudWeightPpg} looks like a kg/l ↔ ppg unit mix-up.` });
  }
  for (const [k, v] of Object.entries(entities)) {
    if (v == null) issues.push({ severity: "LOW", code: "MISSING_VALUE", field: k, message: `Field "${k}" was not found in the source document.` });
  }

  return issues.slice(0, 12);
}
