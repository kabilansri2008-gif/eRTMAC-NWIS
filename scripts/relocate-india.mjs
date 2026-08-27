// One-off migration: relocate demo dataset from UAE placeholder coords to Indian basins.
// Strategy: rigid cluster shift per field => all relative distances / storyline geometry preserved.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const TARGET = {
  FIELD_ALPHA: { country: "India", basin: "Barmer Basin", lat: 25.05, lng: 71.45 },
  FIELD_BETA: { country: "India", basin: "Krishna-Godavari Basin", lat: 16.82, lng: 81.3 },
  FIELD_GAMMA: { country: "India", basin: "Cambay Basin", lat: 22.65, lng: 72.9 },
  FIELD_DELTA: { country: "India", basin: "Cauvery Basin", lat: 10.95, lng: 78.75 },
  FIELD_OMEGA: { country: "India", basin: "Upper Assam Basin", lat: 26.85, lng: 94.3 },
};

const r6 = (n) => +Number(n).toFixed(6);

async function main() {
  const fields = await db.field.findMany({ select: { id: true, code: true, centerLat: true, centerLng: true } });
  console.log("Fields found:", fields.map((f) => f.code).join(", "));

  for (const f of fields) {
    const tgt = TARGET[f.code];
    if (!tgt) { console.log(`skip ${f.code} (no target)`); continue; }
    const dLat = r6(tgt.lat - f.centerLat);
    const dLng = r6(tgt.lng - f.centerLng);

    await db.field.update({
      where: { id: f.id },
      data: { country: tgt.country, basin: tgt.basin, centerLat: tgt.lat, centerLng: tgt.lng },
    });

    const wells = await db.well.findMany({
      where: { fieldId: f.id },
      select: { id: true, latitude: true, longitude: true },
    });
    for (const w of wells) {
      await db.well.update({
        where: { id: w.id },
        data: { latitude: r6(w.latitude + dLat), longitude: r6(w.longitude + dLng) },
      });
    }

    // risk-zone rows may hold null coords; shift any that are set
    const zones = await db.riskZone.findMany({
      where: { fieldCode: f.code, lat: { not: null }, lng: { not: null } },
      select: { id: true, lat: true, lng: true },
    });
    for (const z of zones) {
      await db.riskZone.update({
        where: { id: z.id },
        data: { lat: r6(z.lat + dLat), lng: r6(z.lng + dLng) },
      });
    }

    console.log(`${f.code}: delta(${dLat}, ${dLng}) -> wells=${wells.length} zonesShifted=${zones.length}`);
  }

  // Verification snapshot
  const sample = await db.well.findMany({
    take: 4,
    orderBy: { code: "asc" },
    select: { code: true, latitude: true, longitude: true, field: { select: { code: true, basin: true } } },
  });
  const planned = await db.well.findFirst({ where: { isPlanned: true }, select: { code: true, latitude: true, longitude: true } });
  console.log("Sample:", JSON.stringify(sample));
  console.log("Planned:", JSON.stringify(planned));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
