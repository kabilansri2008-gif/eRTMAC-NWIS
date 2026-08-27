// Migration #2: insert real-geography landmarks + re-home 4 demo field clusters onto
// the districts the user listed (rigid cluster shift => narrative distances preserved).
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

// New field centers (only fields that move; ALPHA stays on the Barmer trend it already occupies)
const MOVE = {
  FIELD_GAMMA: { lat: 23.2, lng: 72.55 },  // Kalol / Mehsana / Sanand / Cambay / Ankleshwar fairway
  FIELD_OMEGA: { lat: 27.2, lng: 95.05 },  // Digboi / Naharkatiya / Moran / Rudrasagar belt
  FIELD_DELTA: { lat: 10.82, lng: 79.45 }, // Narimanam / Kamalapuram
  FIELD_BETA: { lat: 16.9, lng: 81.9 },    // Razole / Tatipaka (KG-D6 offshore to the SE)
};

const DESCS = {
  FIELD_ALPHA: "Barmer graben, Rajasthan — development drilling across the Mangala / Bhagyam / Aishwarya trend near planned W-501",
  FIELD_BETA: "KG onshore gas-prone fairway around Razole & Tatipaka, East Godavari — high-pressure exploration, KG-D6 deepwater trend offshore",
  FIELD_GAMMA: "Cambay basin fields of Gujarat — Kalol, Mehsana, Sanand, Cambay/Khambhat & Ankleshwar fairway; shale-prone instability windows",
  FIELD_DELTA: "Cauvery basin development drilling around Narimanam (Nagapattinam) & Kamalapuram (Tiruvarur); deviated wells, hole-cleaning sensitive",
  FIELD_OMEGA: "Upper Assam shelf — the historic Digboi / Naharkatiya / Moran / Rudrasagar belt; long-reach horizontal campaign field",
};

const r6 = (n) => +Number(n).toFixed(6);

async function main() {
  // 1) shift field clusters
  for (const [code, tgt] of Object.entries(MOVE)) {
    const f = await db.field.findFirst({ where: { code }, select: { id: true, centerLat: true, centerLng: true } });
    if (!f) { console.log(`skip ${code}`); continue; }
    const dLat = r6(tgt.lat - f.centerLat);
    const dLng = r6(tgt.lng - f.centerLng);
    await db.field.update({ where: { id: f.id }, data: { centerLat: tgt.lat, centerLng: tgt.lng, description: DESCS[code] } });
    const wells = await db.well.findMany({ where: { fieldId: f.id }, select: { id: true, latitude: true, longitude: true } });
    for (const w of wells) {
      await db.well.update({ where: { id: w.id }, data: { latitude: r6(w.latitude + dLat), longitude: r6(w.longitude + dLng) } });
    }
    console.log(`${code}: delta(${dLat},${dLng}) wells=${wells.length}`);
  }
  // Alpha description refresh only (no move)
  const alpha = await db.field.findFirst({ where: { code: "FIELD_ALPHA" }, select: { id: true } });
  if (alpha) await db.field.update({ where: { id: alpha.id }, data: { description: DESCS.FIELD_ALPHA } });

  // 2) landmarks
  await db.mapLandmark.deleteMany();
  await db.mapLandmark.createMany({ data: LANDMARKS });
  console.log(`Landmarks inserted: ${LANDMARKS.length} (India ${LANDMARKS.filter((l) => l.scope === "INDIA").length} / Global ${LANDMARKS.filter((l) => l.scope === "GLOBAL").length})`);

  // 3) sanity
  const w501 = await db.well.findFirst({ where: { isPlanned: true }, select: { code: true, latitude: true, longitude: true } });
  const omegaSample = await db.well.findFirst({ where: { field: { code: "FIELD_OMEGA" } }, select: { code: true, latitude: true, longitude: true } });
  console.log("W-501:", JSON.stringify(w501), "| Omega sample:", JSON.stringify(omegaSample));
}

const LANDMARKS = [
  ["Digboi", "India", "Tinsukia district, Assam", "INDIA", false, 27.39, 95.42, "Oil India Ltd · IOCL refinery", "Asia's oldest operating refinery (1901); birthplace of Indian oil."],
  ["Naharkatiya", "India", "Dibrugarh district, Assam", "INDIA", false, 27.3, 95.06, "Oil India Ltd", "OIL's flagship Dibrugarh-area production belt."],
  ["Moran", "India", "Dibrugarh district, Assam", "INDIA", false, 27.28, 94.95, "Oil India Ltd", "Historic OIL field adjacent to Naharkatiya complex."],
  ["Rudrasagar", "India", "Sivasagar district, Assam", "INDIA", false, 26.99, 94.73, "Oil India Ltd", "Upper Assam shelf producer, Sivasagar district."],
  ["Ankleshwar", "India", "Bharuch district, Gujarat", "INDIA", false, 21.67, 73.0, "ONGC", "Giant Cambay-basin oil field, producing since 1960."],
  ["Kalol", "India", "Gandhinagar district, Gujarat", "INDIA", false, 23.3, 72.5, "ONGC", "Mature Cambay basin field in the Ahmedabad–Mehsana trench."],
  ["Mehsana", "India", "Mehsana district, Gujarat", "INDIA", false, 23.59, 72.37, "ONGC", "North Gujarat asset hub (Sanand–Mehsana cluster)."],
  ["Cambay / Khambhat", "India", "Anand district, Gujarat", "INDIA", false, 22.32, 72.65, "ONGC", "Namesake field of the Cambay basin; Gulf of Khambhat head."],
  ["Sanand", "India", "Ahmedabad district, Gujarat", "INDIA", false, 22.98, 72.38, "ONGC", "Recent onshore discovery in the Ahmedabad block."],
  ["Barmer", "India", "Barmer district, Rajasthan", "INDIA", false, 25.0, 71.38, "Cairn Oil & Gas (Vedanta)", "Home to the massive Mangala, Bhagyam and Aishwarya fields."],
  ["Narimanam", "India", "Nagapattinam district, Tamil Nadu", "INDIA", false, 10.75, 79.55, "ONGC", "Cauvery basin onshore field & ONGC asset node."],
  ["Kamalapuram", "India", "Tiruvarur district, Tamil Nadu", "INDIA", false, 10.77, 79.35, "ONGC", "Cauvery basin development area near Narimanam."],
  ["Razole", "India", "East Godavari district, Andhra Pradesh", "INDIA", false, 16.77, 81.85, "ONGC", "Primarily natural gas — KG onshore gas hub."],
  ["Tatipaka", "India", "East Godavari district, Andhra Pradesh", "INDIA", false, 16.9, 81.95, "ONGC", "Gas field with ONGC processing facility, East Godavari."],
  ["Mumbai High", "India", "Arabian Sea — 160 km off Mumbai", "INDIA", true, 19.4, 71.3, "ONGC", "India's largest offshore oilfield."],
  ["Bassein / Vasai Field", "India", "Arabian Sea — north of Mumbai High", "INDIA", true, 19.75, 71.9, "ONGC", "Major gas-condensate complex north of Mumbai High."],
  ["Aliabet Island", "India", "Gulf of Khambhat, Gujarat", "INDIA", true, 22.0, 72.3, "ONGC", "Heavy-oil field on the estuarine island, Gulf of Khambhat."],
  ["KG-D6 Block", "India", "Bay of Bengal — deepwater off Kakinada, AP", "INDIA", true, 15.9, 82.45, "Reliance Industries + bp", "Flagship deepwater gas development (Dhirubhai-1&3, R-Cluster, MJ)."],
  ["Ravva Field", "India", "Bay of Bengal — shallow water off Surasani Yanam, AP", "INDIA", true, 16.3, 82.35, "ONGC / Cairn JV", "Shallow-water oil & gas field, Krishna-Godavari PML."],
  ["Ghawar · Safaniya", "Saudi Arabia", "Eastern Province / Persian Gulf", "GLOBAL", false, 25.4, 49.3, "Saudi Aramco", "Ghawar: world's largest onshore field; Safaniya: largest offshore."],
  ["Permian Basin", "United States", "West Texas / New Mexico", "GLOBAL", false, 31.9, -102.1, "ExxonMobil · Chevron · Occidental", "Largest US shale play (Midland & Delaware basins)."],
  ["West Siberian Basin", "Russia", "Khanty-Mansi — Surgut area", "GLOBAL", false, 61.25, 73.4, "Rosneft · Gazprom Neft", "Samotlor & the giant West Siberian oil province."],
  ["Rumaila", "Iraq", "Basra Governorate", "GLOBAL", false, 30.35, 47.2, "BP · PetroChina · SOMO", "One of the world's largest producing fields (Super-Giant)."],
  ["Burgan", "Kuwait", "Southeast Kuwait", "GLOBAL", false, 29.07, 47.85, "Kuwait Oil Company", "Second-largest conventional oilfield ever discovered."],
  ["Upper Zakum", "United Arab Emirates", "Offshore Abu Dhabi", "GLOBAL", true, 24.7, 53.6, "ADNOC", "Among the largest offshore fields globally."],
  ["Ahvaz–Marun", "Iran", "Khuzestan", "GLOBAL", false, 31.3, 48.7, "NIOC", "Core of Iran's onshore Zagros production."],
  ["Daqing", "China", "Heilongjiang Province", "GLOBAL", false, 46.6, 125.1, "PetroChina (CNPC)", "China's largest onshore field for six decades."],
  ["Tupi / Búzios pre-salt", "Brazil", "Santos Basin — offshore Rio", "GLOBAL", true, -26.0, -48.5, "Petrobras", "World's deepest production — pre-salt carbonate reservoirs."],
  ["Johan Sverdrup", "Norway", "North Sea (Utsira High)", "GLOBAL", true, 58.8, 2.3, "Equinor", "One of the largest North Sea discoveries; near-zero emissions power."],
  ["Forties / UK North Sea", "United Kingdom", "North Sea — east of Aberdeen", "GLOBAL", true, 57.7, 1.0, "Apache (FPSO system)", "Iconic UKCS hub, producing since 1975."],
  ["Niger Delta", "Nigeria", "Bonny / Port Harcourt offshore-onshore", "GLOBAL", true, 4.4, 7.15, "Shell · TotalEnergies · NNPC", "Africa's largest oil province, swamp & offshore belts."],
  ["Orinoco Belt", "Venezuela", "Faja — José Antonio Anzoátegui", "GLOBAL", false, 10.0, -64.0, "PDVSA", "Largest extra-heavy oil accumulation on Earth."],
  ["Tengiz · Kashagan", "Kazakhstan", "Caspian region", "GLOBAL", false, 44.5, 52.6, "TCO (Chevron) · NCOC", "Giant onshore Tengiz + Caspian offshore Kashagan."],
  ["North Field", "Qatar", "Persian Gulf — offshore Qatar", "GLOBAL", true, 25.9, 52.0, "QatarEnergy", "Largest non-associated gas field in the world (LNG powerhouse)."],
  ["Athabasca Oil Sands", "Canada", "Fort McMurray, Alberta", "GLOBAL", false, 57.0, -111.6, "Suncor · CNRL · Cenovus", "Largest bitumen reserves; mined & in-situ SAGD."],
  ["Cantarell", "Mexico", "Bay of Campeche — offshore", "GLOBAL", true, 19.3, -92.3, "PEMEX", "Once the world's fastest-declining giant, now nitrogen-assisted."],
  ["Hassi Messaoud", "Algeria", "Northern Sahara", "GLOBAL", false, 31.67, 6.07, "Sonatrach", "Algeria's largest onshore oilfield."],
].map(([name, country, region, scope, isOffshore, lat, lng, operator, note]) => ({
  name, country, region, scope, isOffshore, lat, lng, operator, note,
}));

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
