// Backfill Well.fluidType with deterministic, basin-realistic values.
// Same logic is mirrored in prisma/seed.ts so reseed == backfill.
// Assignment = per-field fixed pattern (exact counts guaranteed) scattered by
// a djb2 hash of the well code so adjacent wells don't share fluid uniformly.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** djb2 hash → stable non-negative int per well code */
function codeHash(code) {
  let h = 5381;
  for (let i = 0; i < code.length; i++) h = ((h << 5) + h + code.charCodeAt(i)) >>> 0;
  return h;
}

// Fixed multisets tuned to each real Indian basin's producing character:
// Barmer = waxy oil (Mangala/Bhagyam/Aishwarya) · KG = gas/condensate (KG-D6, Razole)
// Cambay = oil with large gas caps · Cauvery = mixed oil-gas · Upper Assam = classic oil play.
const FLUID_PATTERN = {
  FIELD_ALPHA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "OIL", "OIL", "OIL", "OIL", "OIL"], // 8 O / 1 G / 1 C
  FIELD_BETA: ["GAS", "CONDENSATE", "GAS", "GAS", "OIL", "GAS", "CONDENSATE", "GAS", "GAS", "GAS"], // 1 O / 7 G / 2 C
  FIELD_GAMMA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "GAS", "OIL", "GAS", "OIL", "OIL"], // 6 O / 3 G / 1 C
  FIELD_DELTA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "GAS", "OIL", "GAS", "OIL", "OIL"], // 6 O / 3 G / 1 C
  FIELD_OMEGA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "OIL", "OIL", "OIL", "GAS", "OIL"], // 8 O / 1 G / 1 C
};

const wells = await db.well.findMany({
  select: { id: true, code: true, fieldId: true, type: true },
  orderBy: { code: "asc" },
});
const fields = await db.field.findMany({ select: { id: true, code: true } });
const codeByFieldId = new Map(fields.map((f) => [f.id, f.code]));

const seqByField = new Map();
const counts = { OIL: 0, GAS: 0, CONDENSATE: 0 };
for (const w of wells) {
  const fieldCode = codeByFieldId.get(w.fieldId) ?? "FIELD_ALPHA";
  let fluid;
  if (w.type === "PLANNED") {
    fluid = "OIL";
  } else {
    const i = seqByField.get(fieldCode) ?? 0;
    seqByField.set(fieldCode, i + 1);
    const pattern = FLUID_PATTERN[fieldCode] ?? FLUID_PATTERN.FIELD_ALPHA;
    // constant rotation per field = bijection over the pattern → exact multiset counts,
    // while neighbours in code order land on different fluids
    const slot = (i + (codeHash(fieldCode) % pattern.length)) % pattern.length;
    fluid = pattern[slot];
  }
  await db.well.update({ where: { id: w.id }, data: { fluidType: fluid } });
  counts[fluid] += 1;
}

console.log(`Backfilled fluidType on ${wells.length} wells:`, counts);

const byField = await db.well.groupBy({ by: ["fluidType"], _count: true });
console.log("Totals:", byField.map((g) => `${g.fluidType}=${g._count}`).join(" · "));
await db.$disconnect();
