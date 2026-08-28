/**
 * eRTMAC-NWIS synthetic dataset seeder.
 * Global multi-field oil & gas dataset spanning India, USA (Permian), Saudi Arabia (Ghawar),
 * Norway (North Sea), and Brazil (Santos Pre-Salt).
 *
 * Each well has a proper unique name and code.
 *
 * Run: bun prisma/seed.ts
 */
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const db = new PrismaClient();

// ---------- deterministic RNG ----------
function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20240521);
const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const range = (min: number, max: number) => min + rnd() * (max - min);
const irange = (min: number, max: number) => Math.floor(range(min, max + 1));

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

// ---------- embedding (same algorithm as lib/engines/embeddings.ts) ----------
const DIM = 96;
function hashToken(tok: string): number {
  let h = 2166136261;
  for (let i = 0; i < tok.length; i++) {
    h ^= tok.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}
const STOP = new Set(["the", "a", "an", "of", "in", "at", "on", "and", "or", "to", "was", "were", "is", "are", "for", "with", "by"]);
function embedText(text: string): string {
  const vec = new Array(DIM).fill(0);
  const toks = text.toLowerCase().replace(/[^a-z0-9\s.\-]/g, " ").split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t));
  for (let i = 0; i < toks.length; i++) {
    vec[hashToken(toks[i]) % DIM] += 1;
    if (i > 0) vec[hashToken(toks[i - 1] + "_" + toks[i]) % DIM] += 0.6;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return JSON.stringify(vec.map((v) => Math.round((v / norm) * 10000) / 10000));
}

// ---------- fluid type assignment ----------
function codeHash(code: string): number {
  let h = 5381;
  for (let i = 0; i < code.length; i++) h = ((h << 5) + h + code.charCodeAt(i)) >>> 0;
  return h;
}
const FLUID_PATTERN: Record<string, string[]> = {
  FIELD_ALPHA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "OIL", "OIL", "OIL", "OIL", "OIL"],
  FIELD_BETA: ["GAS", "CONDENSATE", "GAS", "GAS", "OIL", "GAS", "CONDENSATE", "GAS", "GAS", "GAS"],
  FIELD_GAMMA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "GAS", "OIL", "GAS", "OIL", "OIL"],
  FIELD_DELTA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "GAS", "OIL", "GAS", "OIL", "OIL"],
  FIELD_OMEGA: ["OIL", "GAS", "OIL", "CONDENSATE", "OIL", "OIL", "OIL", "OIL", "GAS", "OIL"],
};
const fluidSeqByField = new Map<string, number>();
function fluidFor(fieldCode: string, code: string): string {
  if (code === "BARMER-P501" || code === "W-501") return "OIL";
  const pattern = FLUID_PATTERN[fieldCode] ?? FLUID_PATTERN.FIELD_ALPHA;
  const i = fluidSeqByField.get(fieldCode) ?? 0;
  fluidSeqByField.set(fieldCode, i + 1);
  return pattern[(i + (codeHash(fieldCode) % pattern.length)) % pattern.length];
}

// ---------- geo helper ----------
const KM_PER_DEG_LAT = 111.32;
function placeAt(centerLat: number, centerLng: number, km: number, bearingDeg: number): { lat: number; lng: number } {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (km * Math.cos(rad)) / KM_PER_DEG_LAT;
  const dLng = (km * Math.sin(rad)) / (KM_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180));
  return { lat: +(centerLat + dLat).toFixed(6), lng: +(centerLng + dLng).toFixed(6) };
}

// ---------- stratigraphy ----------
const FORMATIONS = [
  { name: "Dammam Chalk", lithology: "Chalk", top: 0, bottom: 420, colorHex: "#94a3b8", desc: "Soft chalky limestone, fast ROP, risk of fluid losses" },
  { name: "Hartha Shale", lithology: "Shale", top: 420, bottom: 1020, colorHex: "#a78bfa", desc: "Reactive shale section requiring inhibition control" },
  { name: "Tayarat Carbonate", lithology: "Limestone", top: 1020, bottom: 1600, colorHex: "#38bdf8", desc: "Medium-hard carbonate, occasional vuggy porosity" },
  { name: "Shuaiba Limestone", lithology: "Limestone", top: 1600, bottom: 2050, colorHex: "#22d3ee", desc: "Reservoir-quality carbonate, good ROP window" },
  { name: "Nahr Umr Sandstone", lithology: "Sandstone", top: 2050, bottom: 2500, colorHex: "#facc15", desc: "Clean sandstone, moderate abrasiveness" },
  { name: "Kurra Dolomite", lithology: "Dolomite", top: 2500, bottom: 2760, colorHex: "#34d399", desc: "Fractured dolomite, natural-loss streaks observed" },
  { name: "Zubair Sandstone", lithology: "Sandstone", top: 2760, bottom: 3260, colorHex: "#f97316", desc: "Primary reservoir; reactive interbedded shale streaks — stuck-pipe history" },
  { name: "Yamama Carbonate", lithology: "Limestone", top: 3260, bottom: 3640, colorHex: "#fb7185", desc: "Vuggy fractured carbonate, severe mud-loss zone near crest" },
  { name: "Sargelu Marl", lithology: "Marl", top: 3640, bottom: 4000, colorHex: "#ef4444", desc: "Overpressured marl transition — abnormal pressure regime" },
  { name: "Mishrif Limestone", lithology: "Limestone", top: 4000, bottom: 4450, colorHex: "#e879f9", desc: "Deep carbonate reservoir, tight upper section" },
];

// ---------- global fields ----------
const FIELDS = [
  { code: "FIELD_ALPHA", name: "Barmer Field", country: "India", basin: "Barmer Basin", centerLat: 25.05, centerLng: 71.45, areaKm2: 420, desc: "Barmer graben, Rajasthan — development drilling across the Mangala / Bhagyam / Aishwarya trend near planned well BARMER-P501" },
  { code: "FIELD_BETA", name: "Permian Basin Field", country: "United States", basin: "Permian Basin", centerLat: 31.90, centerLng: -102.10, areaKm2: 850, desc: "Midland & Delaware basins, West Texas & New Mexico — unconventional & deep play horizontal development" },
  { code: "FIELD_GAMMA", name: "Ghawar Field", country: "Saudi Arabia", basin: "Arabian Gulf Basin", centerLat: 25.40, centerLng: 49.30, areaKm2: 1200, desc: "Eastern Province, Saudi Arabia — world's largest conventional onshore production complex" },
  { code: "FIELD_DELTA", name: "North Sea Field", country: "Norway", basin: "North Sea Basin", centerLat: 58.80, centerLng: 2.30, areaKm2: 600, desc: "Utsira High & UKCS fairway — high-latitude offshore deviated and extended reach development" },
  { code: "FIELD_OMEGA", name: "Santos Pre-Salt Field", country: "Brazil", basin: "Santos Basin", centerLat: -26.00, centerLng: -48.50, areaKm2: 750, desc: "Offshore Santos basin, Brazil — deepwater pre-salt carbonate reservoirs (Tupi & Búzios trends)" },
];

const PRIMARY_BY_FIELD: Record<string, string> = {
  FIELD_ALPHA: "Zubair Sandstone",
  FIELD_BETA: "Sargelu Marl",
  FIELD_GAMMA: "Hartha Shale",
  FIELD_DELTA: "Nahr Umr Sandstone",
  FIELD_OMEGA: "Yamama Carbonate",
};

// Unique proper well definitions
const WELL_DEFINITIONS: Array<{ code: string; name: string; fieldCode: string; distanceKm?: number; bearing?: number; devType?: string }> = [
  // Field Alpha (India - Barmer Basin)
  { code: "MNGL-101", name: "Mangala Deep 101", fieldCode: "FIELD_ALPHA", distanceKm: 2.4, bearing: 305 },
  { code: "BHGY-102", name: "Bhagyam West 102", fieldCode: "FIELD_ALPHA", distanceKm: 5.6, bearing: 210 },
  { code: "AISH-103", name: "Aishwarya Crest 103", fieldCode: "FIELD_ALPHA", distanceKm: 1.8, bearing: 25 },
  { code: "RGSH-104", name: "Raageshwari Shallow 104", fieldCode: "FIELD_ALPHA", distanceKm: 4.2, bearing: 170 },
  { code: "KMSG-105", name: "Kameshwari North 105", fieldCode: "FIELD_ALPHA", distanceKm: 6.9, bearing: 30 },
  { code: "MNGL-106", name: "Mangala South 106", fieldCode: "FIELD_ALPHA", distanceKm: 3.6, bearing: 245 },
  { code: "BHGY-107", name: "Bhagyam East 107", fieldCode: "FIELD_ALPHA", distanceKm: 6.1, bearing: 130 },
  { code: "AISH-108", name: "Aishwarya Flank 108", fieldCode: "FIELD_ALPHA", distanceKm: 3.1, bearing: 150 },
  { code: "RGSH-109", name: "Raageshwari Deep 109", fieldCode: "FIELD_ALPHA", distanceKm: 7.4, bearing: 285 },
  { code: "KMSG-110", name: "Kameshwari Core 110", fieldCode: "FIELD_ALPHA", distanceKm: 3.4, bearing: 80 },

  // Field Beta (USA - Permian Basin)
  { code: "PRMN-111", name: "Permian Titan 111", fieldCode: "FIELD_BETA" },
  { code: "DLWR-112", name: "Delaware Eagle 112", fieldCode: "FIELD_BETA" },
  { code: "WLFK-113", name: "Wolfcamp Horizontal 113", fieldCode: "FIELD_BETA", devType: "HORIZONTAL" },
  { code: "MDLD-114", name: "Midland Crest 114", fieldCode: "FIELD_BETA" },
  { code: "SPBY-115", name: "Spraberry Deep 115", fieldCode: "FIELD_BETA" },
  { code: "BNSG-116", name: "Bone Spring 116", fieldCode: "FIELD_BETA" },
  { code: "PRMN-117", name: "Permian Frontier 117", fieldCode: "FIELD_BETA" },
  { code: "DLWR-118", name: "Delaware Basin 118", fieldCode: "FIELD_BETA" },
  { code: "WLFK-119", name: "Wolfcamp South 119", fieldCode: "FIELD_BETA" },
  { code: "MDLD-120", name: "Midland Extended 120", fieldCode: "FIELD_BETA" },

  // Field Gamma (Saudi Arabia - Ghawar Field)
  { code: "GHWR-121", name: "Ghawar Supergiant 121", fieldCode: "FIELD_GAMMA" },
  { code: "SFNY-122", name: "Safaniya Offshore 122", fieldCode: "FIELD_GAMMA" },
  { code: "SHYB-123", name: "Shaybah Dunes 123", fieldCode: "FIELD_GAMMA" },
  { code: "ABQQ-124", name: "Abqaiq Carbonate 124", fieldCode: "FIELD_GAMMA" },
  { code: "MNFA-125", name: "Manifa Deepwater 125", fieldCode: "FIELD_GAMMA" },
  { code: "KHRS-126", name: "Khurais Central 126", fieldCode: "FIELD_GAMMA" },
  { code: "GHWR-127", name: "Ghawar North 127", fieldCode: "FIELD_GAMMA" },
  { code: "SFNY-128", name: "Safaniya Crest 128", fieldCode: "FIELD_GAMMA" },
  { code: "SHYB-129", name: "Shaybah East 129", fieldCode: "FIELD_GAMMA" },
  { code: "ABQQ-130", name: "Abqaiq Lateral 130", fieldCode: "FIELD_GAMMA" },

  // Field Delta (Norway - North Sea Field)
  { code: "SVRD-131", name: "Johan Sverdrup Alpha 131", fieldCode: "FIELD_DELTA", devType: "J" },
  { code: "BRNT-132", name: "Brent Bravo 132", fieldCode: "FIELD_DELTA", devType: "S" },
  { code: "EKFK-133", name: "Ekofisk Deep 133", fieldCode: "FIELD_DELTA" },
  { code: "FRTS-134", name: "Forties Offshore 134", fieldCode: "FIELD_DELTA", devType: "J" },
  { code: "OVSB-135", name: "Oseberg Horizontal 135", fieldCode: "FIELD_DELTA", devType: "HORIZONTAL" },
  { code: "GULL-136", name: "Gullfaks Platform 136", fieldCode: "FIELD_DELTA", devType: "S" },
  { code: "SVRD-137", name: "Johan Sverdrup Beta 137", fieldCode: "FIELD_DELTA" },
  { code: "BRNT-138", name: "Brent Charlie 138", fieldCode: "FIELD_DELTA", devType: "J" },
  { code: "EKFK-139", name: "Ekofisk Crest 139", fieldCode: "FIELD_DELTA" },
  { code: "FRTS-140", name: "Forties Extended 140", fieldCode: "FIELD_DELTA", devType: "S" },

  // Field Omega (Brazil - Santos Pre-Salt Field)
  { code: "TUPI-141", name: "Tupi Presalt 141", fieldCode: "FIELD_OMEGA", devType: "HORIZONTAL" },
  { code: "BZOS-142", name: "Búzios Deep 142", fieldCode: "FIELD_OMEGA" },
  { code: "MRLM-143", name: "Marlim Offshore 143", fieldCode: "FIELD_OMEGA", devType: "HORIZONTAL" },
  { code: "SPAP-144", name: "Sapinhoá Ultra 144", fieldCode: "FIELD_OMEGA" },
  { code: "JUBA-145", name: "Jubarte Subsea 145", fieldCode: "FIELD_OMEGA" },
  { code: "RONC-146", name: "Roncador Deepwater 146", fieldCode: "FIELD_OMEGA", devType: "HORIZONTAL" },
  { code: "TUPI-147", name: "Tupi Crest 147", fieldCode: "FIELD_OMEGA" },
  { code: "BZOS-148", name: "Búzios Horizontal 148", fieldCode: "FIELD_OMEGA", devType: "HORIZONTAL" },
  { code: "MRLM-149", name: "Marlim Deep 149", fieldCode: "FIELD_OMEGA" },
  { code: "SPAP-150", name: "Sapinhoá Central 150", fieldCode: "FIELD_OMEGA" },
];

// engineered clusters
const STUCK_WELLS = ["MNGL-101", "AISH-103", "AISH-108", "KMSG-110"];
const EXTRA_STUCK = ["SPBY-115"];
const LC_SHALLOW = ["BHGY-102", "MNGL-106", "WLFK-113"];
const LC_DEEP = ["RGSH-104", "BHGY-107", "DLWR-112"];
const UNSTABLE_GAMMA = ["GHWR-121", "SFNY-122", "SHYB-123", "MNFA-125", "GHWR-127"];
const HOLE_CLEAN_DELTA = ["SVRD-131", "EKFK-133", "FRTS-134", "GULL-136", "BRNT-138"];
const TORQUE_OMEGA = ["TUPI-141", "MRLM-143", "RONC-146"];
const DIFF_STUCK_OMEGA = ["BZOS-142", "TUPI-147", "MRLM-149"];
const HIGH_PRESSURE_BETA = ["BNSG-116", "DLWR-118", "WLFK-119", "MDLD-120"];

const EVENT_TEXT: Record<string, (code: string, d: number) => { description: string; rootCause: string; resolution: string }> = {
  STUCK_PIPE: (c, d) => ({
    description: `${c}: Drill string stuck at ${Math.round(d)} m MD while making a connection — overpull ${irange(90, 220)} klbs above free rotating weight.`,
    rootCause: "Reactive shale streak packing off annulus; insufficient hole cleaning at low circulation rate.",
    resolution: pick([
      "Jar activation freed string after 3.5 h backoff/deactivation cycle.",
      "Circulation squeeze + stepped working of string freed after back-reaming pass.",
      "Back-off required; fished with overshot over 2 days.",
    ]),
  }),
  LOST_CIRCULATION: (c, d) => ({
    description: `${c}: Partial-to-total returns lost at ${Math.round(d)} m MD — ${pick(["18 bbl/h", "42 bbl/h", "full losses"])} into ${pick(["open fractures", "vuggy streak", "fault-related corridor"])}.`,
    rootCause: pick(["Natural fracture network intersected.", "Vuggy porosity column open to wellbore.", "Induced losses from exceeding fracture gradient."]),
    resolution: pick(["LCM pill (fine-medium) restored full returns in 6 h.", "GCMT + cement plug staged overnight.", "Reduced flow + hemlock pills managed to seepage limit."]),
  }),
  KICK: (c, d) => ({
    description: `${c}: Positive flow check at ${Math.round(d)} m MD during connection — shut-in, SICP ${irange(450, 780)} psi recorded.`,
    rootCause: "Higher-than-modeled pore pressure in overpressured marl interval.",
    resolution: "Kill mud circulated per Driller's method; well stable post-circulation.",
  }),
  WELLBORE_INSTABILITY: (c, d) => ({
    description: `${c}: Torque spikes and hole fill tagged at ${Math.round(d)} m MD — caliper indicates breakout elongation NE-SW.`,
    rootCause: "Reactive shale + stress-induced breakout due to suboptimal mud weight.",
    resolution: pick(["Mud weight raised 0.6 ppg; salinity balanced; hole reamed to bottom.", "Open-hole exposure time reduced; casing point pulled higher."]),
  }),
  HIGH_PRESSURE: (c, d) => ({
    description: `${c}: PWD step and gas peaks indicate abnormal pressure onset at ${Math.round(d)} m MD — pore pressure updated to ${range(12.6, 15.2).toFixed(1)} ppg EMW.`,
    rootCause: "Undercompartmentalized overpressure below seal transition.",
    resolution: "Mud weight incrementally increased; flow checks extended; safe penetration continued.",
  }),
  HOLE_CLEANING: (c, d) => ({
    description: `${c}: Elevated standpipe pressure trends and cuttings accumulation noted at ${Math.round(d)} m MD in ${irange(32, 74)} deg section.`,
    rootCause: "Marginal annular velocity in deviated section; RPM pauses allowed settling.",
    resolution: pick(["Rotating/reaming tours + swept pills reinstated; pressures normalized.", "Flow rate boosted to cleaning envelope; reaming pass run."]),
  }),
  TORQUE_DRAG: (c, d) => ({
    description: `${c}: Off-bottom torque reaching ${irange(22, 41)} kft-lb and drag ${irange(60, 130)} klbs observed near ${Math.round(d)} m MD.`,
    rootCause: "Extended lateral exposure + cutting bed agglomeration on low side.",
    resolution: "Dowel placed, lubricant pill + rotation schedule optimized; friction factors modeled to 0.19.",
  }),
  DIFFERENTIAL_STUCK: (c, d) => ({
    description: `${c}: Differential sticking tendency against permeable streak at ${Math.round(d)} m MD — differential ${irange(1400, 2900)} psi.`,
    rootCause: "Large overbalance vs permeable sand interval; filter cake thickening.",
    resolution: pick(["Pipe freed via u-tube/spotting pill after 90 min.", "Reduced overbalance plan adopted for subsequent runs."]),
  }),
  EQUIPMENT_FAILURE: (c, d) => ({
    description: `${c}: ${pick(["Mud pump liner failure", "Top-drive stalling", "BOP ram seal leak detected during test", "Drawworks brake issue"])} recorded near ${Math.round(d)} m MD.`,
    rootCause: "Mechanical fatigue in sustained-duty component.",
    resolution: `${irange(4, 22)} h repair with standby parts from the equipment pool.`,
  }),
};

const SEV_FOR = { STUCK_PIPE: ["HIGH", "CRITICAL"], LOST_CIRCULATION: ["MEDIUM", "HIGH"], KICK: ["HIGH", "CRITICAL"], WELLBORE_INSTABILITY: ["MEDIUM", "HIGH"], HIGH_PRESSURE: ["HIGH", "CRITICAL"], HOLE_CLEANING: ["LOW", "MEDIUM", "HIGH"], TORQUE_DRAG: ["MEDIUM", "HIGH"], DIFFERENTIAL_STUCK: ["MEDIUM", "HIGH"], EQUIPMENT_FAILURE: ["MEDIUM", "HIGH"] } as Record<string, string[]>;

function formationForDepth(md: number): string {
  const f = FORMATIONS.find((x) => md >= x.top && md < x.bottom);
  return f ? f.name : "Zubair Sandstone";
}

async function main() {
  console.log("Seeding eRTMAC-NWIS demo dataset with global wells…");

  // wipe in FK order
  await db.auditLog.deleteMany();
  await db.similarityCache.deleteMany();
  await db.riskPrediction.deleteMany();
  await db.riskZone.deleteMany();
  await db.documentChunk.deleteMany();
  await db.documentMeta.deleteMany();
  await db.lesson.deleteMany();
  await db.scenarioAnalysis.deleteMany();
  await db.reportDoc.deleteMany();
  await db.alertItem.deleteMany();
  await db.modelVersion.deleteMany();
  await db.systemConfig.deleteMany();
  await db.mapLandmark.deleteMany();
  await db.nptEvent.deleteMany();
  await db.drillingEvent.deleteMany();
  await db.bitRun.deleteMany();
  await db.casingSection.deleteMany();
  await db.pressurePoint.deleteMany();
  await db.mudRecord.deleteMany();
  await db.parameterSample.deleteMany();
  await db.wellFormation.deleteMany();
  await db.trajectoryPoint.deleteMany();
  await db.well.deleteMany();
  await db.formation.deleteMany();
  await db.field.deleteMany();
  await db.user.deleteMany();

  // ---------------- USERS ----------------
  const pwHash = hashPassword("demo1234");
  await db.user.createMany({
    data: [
      { email: "admin@nwis.demo", name: "Amina Rahman", role: "ADMIN", passwordHash: pwHash, jobTitle: "Platform Administrator", organization: "eRTMAC Energy" },
      { email: "engineer@nwis.demo", name: "Daniel Okafor", role: "DRILLING_ENGINEER", passwordHash: pwHash, jobTitle: "Senior Drilling Engineer", organization: "eRTMAC Energy" },
      { email: "geologist@nwis.demo", name: "Sara Haddad", role: "GEOLOGIST", passwordHash: pwHash, jobTitle: "Operations Geologist", organization: "eRTMAC Energy" },
      { email: "viewer@nwis.demo", name: "Tom Becker", role: "VIEWER", passwordHash: pwHash, jobTitle: "Analyst", organization: "eRTMAC Partners" },
    ],
  });

  // ---------------- FIELDS & FORMATIONS ----------------
  const fieldRows = await Promise.all(
    FIELDS.map((f) =>
      db.field.create({
        data: { code: f.code, name: f.name, country: f.country, basin: f.basin, centerLat: f.centerLat, centerLng: f.centerLng, areaKm2: f.areaKm2, description: f.desc },
      }),
    ),
  );
  const fieldByCode = new Map(fieldRows.map((f) => [f.code, f]));

  const formRows = await Promise.all(
    FORMATIONS.map((f) =>
      db.formation.create({ data: { name: f.name, lithology: f.lithology, typicalTopM: f.top, typicalBottomM: f.bottom, description: f.desc, colorHex: f.colorHex } }),
    ),
  );
  const formByName = new Map(formRows.map((f) => [f.name, f]));
  const formId = (name: string | undefined | null) => (name ? formByName.get(name)?.id : undefined);

  // ---------------- WELLS ----------------
  // Planned well
  const planned = {
    code: "BARMER-P501",
    name: "Barmer Pioneer 501",
    centerLat: 25.05,
    centerLng: 71.45,
    tdM: 3450,
    type: "PLANNED",
    deviationType: "J",
  };

  // planned well record first
  await db.well.create({
    data: {
      code: planned.code,
      name: planned.name,
      fieldId: fieldByCode.get("FIELD_ALPHA")!.id,
      type: "PLANNED",
      status: "PLANNED",
      latitude: planned.centerLat,
      longitude: planned.centerLng,
      tdM: planned.tdM,
      plannedDepthM: planned.tdM,
      plannedFormation: "Zubair Sandstone",
      deviationType: "J",
      fluidType: "OIL",
      year: 2025,
      isPlanned: true,
      notes: "Planned exploratory appraisal well — flagship demo well.",
      riskScore: 0.62,
      riskLevel: "HIGH",
    },
  });

  const createdWells: Array<{ id: string; code: string; name: string; fieldCode: string; tdM: number }> = [];

  let idx = 0;
  for (const def of WELL_DEFINITIONS) {
    idx++;
    const field = fieldByCode.get(def.fieldCode)!;
    const isAlpha = def.fieldCode === "FIELD_ALPHA";
    const center = FIELDS.find((f) => f.code === def.fieldCode)!;

    let lat: number, lng: number;
    if (isAlpha && def.distanceKm != null && def.bearing != null) {
      const p = placeAt(planned.centerLat, planned.centerLng, def.distanceKm, def.bearing);
      lat = p.lat; lng = p.lng;
    } else {
      const pos = placeAt(center.centerLat, center.centerLng, range(1.2, 8.5), range(0, 360));
      lat = pos.lat; lng = pos.lng;
    }

    let tdM: number;
    if (STUCK_WELLS.includes(def.code)) tdM = range(3320, 3520);
    else if (LC_DEEP.includes(def.code) && isAlpha) tdM = range(3550, 3720);
    else if (def.fieldCode === "FIELD_ALPHA") tdM = range(2950, 3650);
    else if (def.fieldCode === "FIELD_BETA") tdM = range(3400, 4250);
    else if (def.fieldCode === "FIELD_GAMMA") tdM = range(2800, 3650);
    else if (def.fieldCode === "FIELD_DELTA") tdM = range(2550, 3400);
    else tdM = range(3150, 4300);

    const devType =
      def.devType ??
      (STUCK_WELLS.includes(def.code) ? "J" : pick(["VERTICAL", "VERTICAL", "J", "S"]));

    const spudYear = 2014 + (idx % 10);
    const spud = new Date(Date.UTC(spudYear, irange(0, 11), irange(1, 27)));
    const completion = new Date(spud.getTime() + irange(38, 92) * 86400000);

    const well = await db.well.create({
      data: {
        code: def.code,
        name: def.name,
        fieldId: field.id,
        type: def.fieldCode === "FIELD_OMEGA" ? "DEVELOPMENT" : pick(["DEVELOPMENT", "EXPLORATION", "APPRAISAL"]),
        status: "DRILLED",
        fluidType: fluidFor(def.fieldCode, def.code),
        latitude: lat,
        longitude: lng,
        spudDate: spud,
        completionDate: completion,
        tdM: Math.round(tdM),
        rigName: `Rig ${String.fromCharCode(65 + (idx % 6))}-${100 + (idx % 20)}`,
        year: spudYear,
        deviationType: devType,
      },
    });
    createdWells.push({ id: well.id, code: def.code, name: def.name, fieldCode: def.fieldCode, tdM: well.tdM });
  }

  console.log(`Created ${createdWells.length + 1} wells.`);

  // ---- series data ----
  const trajectoryRows: any[] = [];
  const sampleRows: any[] = [];
  const mudRows: any[] = [];
  const pressRows: any[] = [];
  const casingRows: any[] = [];
  const bitRows: any[] = [];
  const wfRows: any[] = [];

  const GAPS_MW_HEAVY = ["AISH-103", "RGSH-109"];
  const GAPS_PRESS_LIGHT = ["AISH-103", "DLWR-112", "PRMN-117"];

  for (const w of createdWells) {
    // Trajectory
    const dev = (await db.well.findUnique({ where: { code: w.code } }))!.deviationType;
    const pts = dev === "HORIZONTAL" ? 22 : 18;
    for (let i = 0; i <= pts; i++) {
      const frac = i / pts;
      const md = Math.round(frac * w.tdM);
      let incl = 0, ns = 0, ew = 0;
      if (dev !== "VERTICAL") {
        const kick = dev === "HORIZONTAL" ? 0.45 : 0.62;
        incl = frac < kick ? frac * frac * (dev === "HORIZONTAL" ? 91 : range(34, 58)) : dev === "HORIZONTAL" ? 90 + range(-1, 1) : range(38, 56);
        const azim = pick([30, 135, 215, 300]);
        const hd = dev === "HORIZONTAL" ? Math.max(0, md - w.tdM * kick) : (incl / 90) * md * 0.35;
        ns = hd * Math.cos((azim * Math.PI) / 180);
        ew = hd * Math.sin((azim * Math.PI) / 180);
      }
      trajectoryRows.push({
        wellId: w.id, seq: i, mdM: md, tvdM: Math.round(md * (dev === "VERTICAL" || incl < 5 ? 1 : Math.cos(((incl || 40) * Math.PI) / 180))),
        inclDeg: Math.round(incl * 10) / 10, azimDeg: dev === "VERTICAL" ? 0 : pick([30, 135, 215, 300]),
        nsOffsetM: Math.round(ns), ewOffsetM: Math.round(ew),
      });
    }

    // Parameter samples
    for (let md = 120; md <= w.tdM; md += 45) {
      const depFactor = md / w.tdM;
      const missMW = GAPS_MW_HEAVY.includes(w.code) && ((md / 45) % 11 === 0 || (md / 45) % 17 === 0);
      const missPress = GAPS_PRESS_LIGHT.includes(w.code) && (md / 45) % 14 === 0;
      const unitIssue = w.code === "PRMN-117" && (md / 45) % 23 === 0;
      sampleRows.push({
        wellId: w.id, mdM: md, tvdM: Math.round(md * (w.tdM > 3600 ? 0.97 : 1)),
        ropMph: Math.round(range(34, 14) * (1 - depFactor * 0.72) * 10) / 10 + (rnd() > 0.98 ? null as never : 0) as unknown as number,
        wobKlb: Math.round(range(18, 33) * 10) / 10,
        rpm: Math.round(range(220, 90)),
        torqueKlbFt: Math.round(range(12, 34) * 10) / 10,
        mudWeightPpg: missMW ? null : unitIssue ? range(14, 17.5) : Math.round(range(9.2, 13.4 + depFactor * 2.4) * 100) / 100,
        sppPsi: missPress ? null : Math.round(range(1900, 4300)),
        flowRateGpm: Math.round(range(480, 850)),
        tempC: Math.round(range(38, 138) * depFactor + 14),
      });
    }

    // Mud records
    const systems = ["WBM", "SBM", "OBM"];
    let cur = 0;
    const breaks = [w.tdM * 0.18, w.tdM * 0.44, w.tdM * 0.71, w.tdM];
    for (const brk of breaks) {
      mudRows.push({
        wellId: w.id, mdFromM: Math.round(cur), mdToM: Math.round(brk),
        system: brk > w.tdM * 0.5 ? pick(systems) : "WBM",
        weightPpg: Math.round((range(9.2, 10) + (brk / w.tdM) * range(1.8, 3.4)) * 100) / 100,
        pvCp: Math.round(range(12, 34)), ypLb100ft2: Math.round(range(8, 26)), ph: Math.round(range(8.6, 10.4) * 10) / 10,
        fluidLossCc: Math.round(range(2.4, 9.8) * 10) / 10,
      });
      cur = brk;
    }

    // Pressure points
    for (let i = 0; i < irange(4, 7); i++) {
      const md = Math.round(w.tdM * (i + 1) / 8);
      pressRows.push({
        wellId: w.id, mdM: md,
        porePpg: Math.round((9.4 + (md / w.tdM) * 2.1 + (md > w.tdM * 0.8 ? range(0.8, 2.4) : 0)) * 100) / 100,
        fracPpg: Math.round((14.2 + (md / w.tdM) * 2.6) * 100) / 100,
        tempDegC: Math.round(range(60, 148)),
        testType: pick(["XPT", "LOT", "FIT", "MODEL", "DST"]),
      });
    }

    // Casing
    const casProgram = [
      { sizeIn: 30, weightLbFt: "L80 87.5", grade: "K55", shoeMdM: 65 },
      { sizeIn: 20, weightLbFt: "J55 94", grade: "K55", shoeMdM: 420 },
      { sizeIn: 13.375, weightLbFt: "N80 61", grade: "N80", shoeMdM: Math.round(w.tdM * 0.36) },
      { sizeIn: 9.625, weightLbFt: "N80 47", grade: "N80", shoeMdM: Math.round(w.tdM * 0.64) },
      { sizeIn: 7, weightLbFt: "P110 29", grade: "P110", shoeMdM: Math.round(w.tdM * 0.95) },
    ];
    for (const c of casProgram) {
      casingRows.push({ wellId: w.id, sizeIn: c.sizeIn, weightLbFt: c.weightLbFt.split(" ")[1], grade: c.grade, shoeMdM: c.shoeMdM, shoeTvdM: c.shoeMdM, cementTopM: Math.max(0, c.shoeMdM - irange(240, 480)) });
    }

    // Bits
    let bitMd = 80;
    let bitNo = 1;
    while (bitMd < w.tdM * 0.97) {
      const seg = Math.min(w.tdM * 0.97 - bitMd, irange(340, 720));
      bitRows.push({
        wellId: w.id, number: bitNo, type: bitNo === 1 ? "ROLLER_CONE" : pick(["PDC", "PDC", "HYBRID", "BI_CENTER"]),
        sizeIn: bitNo === 1 ? 26 : bitNo === 2 ? 17.5 : bitNo === 3 ? 12.25 : 8.5,
        mdInM: bitMd, mdOutM: bitMd + seg, footageM: seg, avgRopMph: Math.round(range(12, 46) * 10) / 10,
        dullGrade: pick(["1-1-WT-A-X-I-NO-TD", "2-2-BT-S-X-I-NO-TD", "0-1-RO-G-X-I-NO-TD"]),
      });
      bitMd += seg;
      bitNo++;
    }

    // WellFormations
    for (const f of FORMATIONS) {
      if (f.top < w.tdM) {
        wfRows.push({
          wellId: w.id, formationId: formByName.get(f.name)!.id,
          topMdM: f.top, bottomMdM: Math.min(f.bottom, w.tdM),
          avgRopMph: Math.round(range(14, 42) * 10) / 10,
        });
      }
    }
  }

  await db.trajectoryPoint.createMany({ data: trajectoryRows });
  for (let i = 0; i < sampleRows.length; i += 400) await db.parameterSample.createMany({ data: sampleRows.slice(i, i + 400) as never });
  await db.mudRecord.createMany({ data: mudRows as never });
  await db.pressurePoint.createMany({ data: pressRows as never });
  await db.casingSection.createMany({ data: casingRows as never });
  await db.bitRun.createMany({ data: bitRows as never });
  for (let i = 0; i < wfRows.length; i += 300) await db.wellFormation.createMany({ data: wfRows.slice(i, i + 300) as never });

  // ---------------- EVENTS + NPT ----------------
  const drillEventRows: any[] = [];
  const nptRows: any[] = [];

  const getWell = (code: string) => createdWells.find((w) => w.code === code)!;

  function pushStoryEvents(code: string, etype: string, count: number, dFrom: number, dTo: number) {
    const w = getWell(code);
    if (!w) return;
    for (let i = 0; i < count; i++) {
      const depth = Math.round(range(dFrom, dTo));
      const sev = pick(SEV_FOR[etype]);
      const dur = range(2, 19);
      const text = EVENT_TEXT[etype](code, depth);
      drillEventRows.push({
        wellId: w.id, formationId: formId(formationForDepth(depth)), eventType: etype, severity: sev,
        depthMdM: depth, durationHr: Math.round(dur * 10) / 10,
        dateOccurred: new Date(Date.UTC(2015 + irange(0, 9), irange(0, 11), irange(1, 27))),
        description: text.description, rootCause: text.rootCause, resolution: text.resolution,
        costImpactUsd: Math.round(range(80_000, 1_400_000)),
      });
      if (etype !== "TORQUE_DRAG" || rnd() > 0.5) {
        nptRows.push({
          wellId: w.id, formationId: formId(formationForDepth(depth)),
          category: etype === "EQUIPMENT_FAILURE" ? "EQUIPMENT" : etype,
          causeCode: `${etype.slice(0, 3)}-${irange(10, 99)}`,
          depthMdM: depth, hoursLost: Math.round(dur * 10) / 10,
          dateOccurred: new Date(Date.UTC(2015 + irange(0, 9), irange(0, 11), irange(1, 27))),
          description: `${text.description.split("—")[0]} — ${dur.toFixed(1)} h NPT`,
        });
      }
    }
  }

  // Story clusters
  STUCK_WELLS.forEach((c) => pushStoryEvents(c, "STUCK_PIPE", 2, 2780, 2960));
  EXTRA_STUCK.forEach((c) => pushStoryEvents(c, "STUCK_PIPE", 1, 2790, 2910));
  LC_SHALLOW.forEach((c) => pushStoryEvents(c, "LOST_CIRCULATION", 2, 2600, 2860));
  LC_DEEP.forEach((c) => pushStoryEvents(c, "LOST_CIRCULATION", 2, 3260, 3520));
  UNSTABLE_GAMMA.forEach((c) => pushStoryEvents(c, "WELLBORE_INSTABILITY", irange(1, 2), 520, 1010));
  HOLE_CLEAN_DELTA.forEach((c) => pushStoryEvents(c, "HOLE_CLEANING", irange(1, 2), 2150, 3250));
  TORQUE_OMEGA.forEach((c) => pushStoryEvents(c, "TORQUE_DRAG", irange(1, 2), 2600, 3800));
  DIFF_STUCK_OMEGA.forEach((c) => pushStoryEvents(c, "DIFFERENTIAL_STUCK", irange(1, 2), 2700, 3600));
  HIGH_PRESSURE_BETA.forEach((c) => pushStoryEvents(c, "HIGH_PRESSURE", irange(1, 2), 3620, 3960));
  ["MDLD-114", "PRMN-117", "MDLD-120"].forEach((c) => pushStoryEvents(c, "KICK", irange(1, 2), 3650, 3980));

  for (const w of createdWells) {
    const extraCount = irange(2, 5);
    for (let i = 0; i < extraCount; i++) {
      const etype = pick(["EQUIPMENT_FAILURE", "EQUIPMENT_FAILURE", "HOLE_CLEANING", "TORQUE_DRAG"]);
      const depth = Math.round(range(400, w.tdM - 100));
      const dur = range(2, 15);
      const text = EVENT_TEXT[etype](w.code, depth);
      drillEventRows.push({
        wellId: w.id, formationId: formId(formationForDepth(depth)), eventType: etype,
        severity: pick(SEV_FOR[etype]), depthMdM: depth, durationHr: Math.round(dur * 10) / 10,
        dateOccurred: new Date(Date.UTC(2015 + irange(0, 9), irange(0, 11), irange(1, 27))),
        description: text.description, rootCause: text.rootCause, resolution: text.resolution,
        costImpactUsd: Math.round(range(40_000, 700_000)),
      });
    }
    const nptExtra = irange(2, 5);
    for (let i = 0; i < nptExtra; i++) {
      const cat = pick(["EQUIPMENT", "WAITING", "CEMENTING", "LOGGING", "FORMATION", "OTHER"]);
      const depth = Math.round(range(300, w.tdM));
      const hrs = Math.round(range(1.5, 28) * 10) / 10;
      nptRows.push({
        wellId: w.id, formationId: formId(formationForDepth(depth)), category: cat,
        causeCode: `${cat.slice(0, 2)}-${irange(10, 99)}`, depthMdM: depth, hoursLost: hrs,
        dateOccurred: new Date(Date.UTC(2015 + irange(0, 9), irange(0, 11), irange(1, 27))),
        description: `${cat.replace(/_/g, " ").toLowerCase()} related delay (${hrs} h) recorded at ${depth} m MD on ${w.code}.`,
      });
    }
  }

  for (let i = 0; i < drillEventRows.length; i += 400) await db.drillingEvent.createMany({ data: drillEventRows.slice(i, i + 400) as never });
  for (let i = 0; i < nptRows.length; i += 400) await db.nptEvent.createMany({ data: nptRows.slice(i, i + 400) as never });
  console.log(`Events: ${drillEventRows.length}, NPT: ${nptRows.length}`);

  for (const w of createdWells) {
    const evs = await db.drillingEvent.findMany({ where: { wellId: w.id }, select: { severity: true } });
    const score = evs.reduce((s, e) => s + (e.severity === "CRITICAL" ? 0.22 : e.severity === "HIGH" ? 0.13 : e.severity === "MEDIUM" ? 0.06 : 0.02), 0);
    await db.well.update({ where: { id: w.id }, data: { riskScore: Math.min(0.96, score), riskLevel: score >= 0.5 ? "CRITICAL" : score >= 0.3 ? "HIGH" : score >= 0.12 ? "MEDIUM" : "LOW" } });
  }

  // ---------------- LESSONS ----------------
  const lessonsData = [
    {
      title: "Zubair stuck-pipe window requires controlled connections",
      category: "STUCK_PIPE", fieldCode: "FIELD_ALPHA", formationName: "Zubair Sandstone", depthFromM: 2750, depthToM: 2980,
      observation: "4 offset wells (MNGL-101, AISH-103, AISH-108, KMSG-110) experienced stuck-pipe events between 2750–2950 m associated with reactive interbeds.",
      lessonText: "Minimize connection time and maintain turbulence-flow circulation while penetrating 2750–2950 m; schedule a dedicated reaming tour.",
      historicalResponse: "Wells applying pre-emptive circulation schedules avoided further incidents in 4 of 5 later cases.", evidenceWellCodes: JSON.stringify(["MNGL-101", "AISH-103", "AISH-108", "KMSG-110"]), evidenceCount: 4, confidence: 88, tags: JSON.stringify(["stuck-pipe", "zubair", "connections"]),
    },
    {
      title: "Kurra Dolomite natural-loss streaks near 2700 m",
      category: "LOST_CIRCULATION", fieldCode: "FIELD_ALPHA", formationName: "Kurra Dolomite", depthFromM: 2600, depthToM: 2870,
      observation: "Three offset wells (BHGY-102, MNGL-106, WLFK-113) recorded partial/full losses entering fractured dolomite near 2700–2860 m.",
      lessonText: "Stage LCM capacity and treat the top of Kurra Dolomite as a loss-risk marker; verify frac gradient before raising MW.",
      historicalResponse: "Proactive LCM staging reduced loss-severity from 'total' to 'seepage' in subsequent wells.", evidenceWellCodes: JSON.stringify(["BHGY-102", "MNGL-106", "WLFK-113"]), evidenceCount: 3, confidence: 82, tags: JSON.stringify(["lost-circulation", "kurra", "lcm"]),
    },
    {
      title: "Yamama carbonate tolerates controlled losses only above design margin",
      category: "LOST_CIRCULATION", fieldCode: "FIELD_ALPHA", formationName: "Yamama Carbonate", depthFromM: 3260, depthToM: 3520,
      observation: "Deep losses (RGSH-104, BHGY-107, DLWR-112) coincided with MW > frac-gradient margin inside vuggy columns.",
      lessonText: "Hold MW at lower-safe bound through Yamama; prepare GCMT/cement contingency and case-off strategy for >40 bbl/h losses.",
      historicalResponse: "Two of three offsets ended with unplanned liners after prolonged losses.", evidenceWellCodes: JSON.stringify(["RGSH-104", "BHGY-107", "DLWR-112"]), evidenceCount: 3, confidence: 79, tags: JSON.stringify(["lost-circulation", "yamama"]),
    },
    {
      title: "Permian overpressure onset requires incremental MW policy",
      category: "HIGH_PRESSURE", fieldCode: "FIELD_BETA", formationName: "Sargelu Marl", depthFromM: 3620, depthToM: 3980,
      observation: "PWD steps + background-gas peaks across four Permian wells flag abnormal-pressure onset near 3650–3900 m.",
      lessonText: "Apply 0.3–0.5 ppg incremental MW approach with XPT calibration when Sargelu transition is prognosed.",
      historicalResponse: "Controlled penetrations avoided kicks in later campaigns.", evidenceWellCodes: JSON.stringify(["BNSG-116", "DLWR-118", "WLFK-119", "MDLD-120"]), evidenceCount: 4, confidence: 85, tags: JSON.stringify(["overpressure", "sargelu"]),
    },
    {
      title: "Ghawar shales respond to salinity-balanced inhibition",
      category: "WELLBORE_INSTABILITY", fieldCode: "FIELD_GAMMA", formationName: "Hartha Shale", depthFromM: 450, depthToM: 1020,
      observation: "Breakouts and hole-fill reported in five Ghawar wells drilled with unbalanced WBM programs.",
      lessonText: "Balance chlorides for activity-matched inhibition and cap open-hole exposure at 9 days through Hartha Shale.",
      historicalResponse: "Later wells showed 60% reduction in reaming time in the same section.", evidenceWellCodes: JSON.stringify(["GHWR-121", "SFNY-122", "SHYB-123", "MNFA-125", "GHWR-127"]), evidenceCount: 5, confidence: 86, tags: JSON.stringify(["instability", "hartha", "inhibition"]),
    },
    {
      title: "North Sea deviated sections demand active cuttings management",
      category: "HOLE_CLEANING", fieldCode: "FIELD_DELTA", formationName: "Nahr Umr Sandstone", depthFromM: 2150, depthToM: 3250,
      observation: "Five deviated wells displayed packing indicators when flow fell below the annular-velocity cleaning envelope past 35 deg inclination.",
      lessonText: "Enforce rotating-time tours plus sweeps whenever incline exceeds 35 deg and AMS < cleaning threshold.",
      historicalResponse: "Incidents dropped from 5 in 9 to 1 in 7 wells after enforcement.", evidenceWellCodes: JSON.stringify(["SVRD-131", "EKFK-133", "FRTS-134", "GULL-136", "BRNT-138"]), evidenceCount: 5, confidence: 84, tags: JSON.stringify(["hole-cleaning", "deviated"]),
    },
    {
      title: "Santos long-reach laterals: friction management beats brute force",
      category: "TORQUE_DRAG", fieldCode: "FIELD_OMEGA", formationName: "Yamama Carbonate", depthFromM: 2600, depthToM: 3900,
      observation: "Torque/drag exceedances concentrated in three longest laterals (TUPI-141, MRLM-143, RONC-146).",
      lessonText: "Plan lubricant spotted pills at defined footage milestones rather than reactive treatment.",
      historicalResponse: "Torque stabilized within modeled friction factor 0.21 afterwards.", evidenceWellCodes: JSON.stringify(["TUPI-141", "MRLM-143", "RONC-146"]), evidenceCount: 3, confidence: 77, tags: JSON.stringify(["torque-drag", "omega"]),
    },
    {
      title: "Differential sticking risk tracks overbalance windows",
      category: "DIFFERENTIAL_STUCK", fieldCode: "FIELD_OMEGA", formationName: "Nahr Umr Sandstone", depthFromM: 2700, depthToM: 3400,
      observation: "Permeable streak crossings with >1800 psi overbalance triggered sticking tendencies in 3 Santos wells.",
      lessonText: "Keep overbalance < 1600 psi across identified streaks; shorten static time prior to connections.",
      historicalResponse: "No recurrence in subsequent 5 laterals with revised targets.", evidenceWellCodes: JSON.stringify(["BZOS-142", "TUPI-147", "MRLM-149"]), evidenceCount: 3, confidence: 81, tags: JSON.stringify(["diff-stuck", "overbalance"]),
    },
    {
      title: "ROP degradation correlates with bit age beyond 60 h in carbonate transitions",
      category: "PERFORMANCE", fieldCode: "FIELD_ALPHA", formationName: "Yamama Carbonate", depthFromM: 3260, depthToM: 3640,
      observation: "Bit-run cross-analysis shows 28% mean ROP loss after 60 rotating hours entering Yamama.",
      lessonText: "Schedule tripping before 60 bh in transition runs targeting Yamama unless MSE signals stay flat.",
      historicalResponse: "Follow-up runs preserved ROP at 26–33 m/h average.", evidenceWellCodes: JSON.stringify(["RGSH-104", "MNGL-106", "AISH-108"]), evidenceCount: 3, confidence: 74, tags: JSON.stringify(["rop", "bits"]),
    },
    {
      title: "Well AISH-103 remains strongest analog for Barmer Pioneer 501",
      category: "OFFSET_ANALOG", fieldCode: "FIELD_ALPHA", formationName: "Zubair Sandstone", depthFromM: 2760, depthToM: 3260,
      observation: "Same formation completion target, comparable J-type profile and pressure regime within 1.8 km of the planned surface location.",
      lessonText: "Use AISH-103 daily reports as reference for the 2800–3000 m interval planning review.",
      historicalResponse: "Analog ranking maintained across similarity engine recomputation runs.", evidenceWellCodes: JSON.stringify(["AISH-103", "MNGL-101", "AISH-108"]), evidenceCount: 3, confidence: 91, tags: JSON.stringify(["analog", "pioneer-501"]),
    },
  ];
  for (const l of lessonsData) await db.lesson.create({ data: l });

  // ---------------- DOCUMENTS + CHUNKS ----------------
  const chunkQueue: Array<{ documentLabel: string; wellCode: string | null; content: string; sourceLabel: string; depthRefM?: number; eventType?: string }> = [];

  for (const w of createdWells) {
    const pdfName = `Well_${w.code}_Final_Report.pdf`;
    const pages = irange(24, 68);
    await db.documentMeta.create({
      data: {
        filename: pdfName, originalName: pdfName, mimeType: "application/pdf", sizeBytes: irange(2_400_000, 9_800_000),
        docType: "FINAL_REPORT", status: "COMPLETE", ocrApplied: true, progress: 100, pageCount: pages,
        stagesLog: JSON.stringify([{ stage: "OCR", at: "seed" }, { stage: "EXTRACTING", at: "seed" }, { stage: "INDEXED", at: "seed" }, { stage: "COMPLETE", at: "seed" }]),
        extractedJson: JSON.stringify({ note: "Seeded historical final report", wellId: w.code, pageCoeff: pages }),
        reviewState: "ACCEPTED", wellId: w.id, uploadedByName: "Historical Import",
        createdAt: new Date(Date.UTC(w.code.endsWith("110") ? 2022 : 2015 + irange(0, 9), irange(0, 11), 15)),
        processedAt: new Date(),
      },
    });
    chunkQueue.push({
      documentLabel: pdfName, wellCode: w.code,
      content: `End-of-well summary for ${w.code} (${w.name}): TD reached ${w.tdM} m MD in ${FORMATION_TYPE(w.tdM)}. Primary target ${PRIMARY_BY_FIELD[w.fieldCode]} was logged and evaluated. Overall NPT accumulated ${irange(6, 84)} h.`,
      sourceLabel: `${w.code} · ${w.name} · Final Report · Executive Summary`,
    });
    if (["MNGL-101", "BHGY-102", "AISH-103", "MNGL-106", "AISH-108", "KMSG-110", "WLFK-113", "MDLD-120"].includes(w.code)) {
      const ddn = `Daily_Drilling_${w.code}_Day_${irange(30, 60)}.pdf`;
      await db.documentMeta.create({
        data: { filename: ddn, originalName: ddn, mimeType: "application/pdf", sizeBytes: irange(180_000, 900_000), docType: "DAILY_DRILLING", status: "COMPLETE", ocrApplied: true, progress: 100, pageCount: irange(2, 4), extractedJson: JSON.stringify({ wellId: w.code }), reviewState: "ACCEPTED", wellId: w.id, uploadedByName: "Historical Import", processedAt: new Date() },
      });
    }
  }

  const allEvents = await db.drillingEvent.findMany({ include: { well: { select: { code: true, name: true } }, formation: { select: { name: true } } } });
  for (const e of allEvents) {
    chunkQueue.push({
      documentLabel: `Daily_Drilling_${e.well.code}_Day_${e.dateOccurred.getUTCDate() % 30 + 1}.pdf`,
      wellCode: e.well.code,
      content: `${EVENT_SENTENCE(e.eventType)} Event on ${e.well.name} (${e.well.code}) at ${Math.round(e.depthMdM)} m MD${e.formation?.name ? ` within ${e.formation.name}` : ""}: ${e.description} Root cause: ${e.rootCause ?? "not documented"} Resolution: ${e.resolution ?? "—"}`,
      sourceLabel: `${e.well.code} · ${e.well.name} · Daily Drilling Report · ${Math.round(e.depthMdM)} m MD`,
      depthRefM: e.depthMdM, eventType: e.eventType,
    });
  }

  const lessons = await db.lesson.findMany();
  for (const l of lessons) {
    chunkQueue.push({
      documentLabel: "Knowledge Base — Lessons Learned",
      wellCode: null,
      content: `Lesson learned (${l.category}): ${l.title}. Observation: ${l.observation} Recommended practice: ${l.lessonText} Historical response: ${l.historicalResponse}`,
      sourceLabel: `Lesson · ${l.title.slice(0, 42)}`,
      depthRefM: l.depthFromM ?? undefined,
    });
  }

  for (let i = 0; i < chunkQueue.length; i += 200) {
    await db.documentChunk.createMany({
      data: chunkQueue.slice(i, i + 200).map((c, j) => ({
        documentLabel: c.documentLabel, wellCode: c.wellCode, idx: i + j, content: c.content,
        sourceLabel: c.sourceLabel, depthRefM: c.depthRefM ?? null, eventType: c.eventType ?? null,
        embedding: embedText(c.content),
      })),
    });
  }
  console.log(`Chunks indexed: ${chunkQueue.length}`);

  // ---------------- RISK ZONES ----------------
  const zones: any[] = [
    { fieldCode: "FIELD_ALPHA", formationName: "Zubair Sandstone", riskType: "STUCK_PIPE", severity: "HIGH", probability: 0.78, confidence: 91, depthFromM: 2750, depthToM: 2980, evidenceWellCodes: JSON.stringify(STUCK_WELLS), evidenceCount: 4, description: "Reactive interbedded streaks cause pipe-packoff; multiple offset incidents clustered in this window." },
    { fieldCode: "FIELD_ALPHA", formationName: "Kurra Dolomite", riskType: "LOST_CIRCULATION", severity: "MEDIUM", probability: 0.52, confidence: 83, depthFromM: 2600, depthToM: 2870, evidenceWellCodes: JSON.stringify(LC_SHALLOW), evidenceCount: 3, description: "Natural fracture corridors produce partial-to-full losses on entry." },
    { fieldCode: "FIELD_ALPHA", formationName: "Yamama Carbonate", riskType: "LOST_CIRCULATION", severity: "HIGH", probability: 0.66, confidence: 79, depthFromM: 3260, depthToM: 3530, evidenceWellCodes: JSON.stringify(LC_DEEP), evidenceCount: 3, description: "Vuggy carbonate columns have absorbed full returns historically." },
    { fieldCode: "FIELD_BETA", formationName: "Sargelu Marl", riskType: "HIGH_PRESSURE", severity: "CRITICAL", probability: 0.74, confidence: 88, depthFromM: 3620, depthToM: 3980, evidenceWellCodes: JSON.stringify(HIGH_PRESSURE_BETA), evidenceCount: 4, description: "Abnormal pore-pressure ramp begins in Sargelu transition." },
    { fieldCode: "FIELD_BETA", formationName: "Sargelu Marl", riskType: "KICK", severity: "HIGH", probability: 0.58, confidence: 84, depthFromM: 3650, depthToM: 3980, evidenceWellCodes: JSON.stringify(["MDLD-114", "PRMN-117", "MDLD-120"]), evidenceCount: 3, description: "Positive flow checks recorded when underbalanced by model lag." },
    { fieldCode: "FIELD_GAMMA", formationName: "Hartha Shale", riskType: "WELLBORE_INSTABILITY", severity: "HIGH", probability: 0.63, confidence: 86, depthFromM: 450, depthToM: 1020, evidenceWellCodes: JSON.stringify(UNSTABLE_GAMMA), evidenceCount: 5, description: "Stress-driven breakout and hydration swelling observed extensively." },
    { fieldCode: "FIELD_DELTA", formationName: "Nahr Umr Sandstone", riskType: "HOLE_CLEANING", severity: "MEDIUM", probability: 0.49, confidence: 82, depthFromM: 2150, depthToM: 3250, evidenceWellCodes: JSON.stringify(HOLE_CLEAN_DELTA), evidenceCount: 5, description: "Cuttings accumulation in >35° sections below cleaning-envelope flow rates." },
    { fieldCode: "FIELD_OMEGA", formationName: "Yamama Carbonate", riskType: "TORQUE_DRAG", severity: "MEDIUM", probability: 0.47, confidence: 77, depthFromM: 2600, depthToM: 3900, evidenceWellCodes: JSON.stringify(TORQUE_OMEGA), evidenceCount: 3, description: "Long laterals accumulate tortuosity-driven torque peaks." },
    { fieldCode: "FIELD_OMEGA", formationName: "Nahr Umr Sandstone", riskType: "DIFFERENTIAL_STUCK", severity: "MEDIUM", probability: 0.44, confidence: 79, depthFromM: 2700, depthToM: 3400, evidenceWellCodes: JSON.stringify(DIFF_STUCK_OMEGA), evidenceCount: 3, description: "High overbalance across permeable streaks produced sticking tendencies." },
  ];
  await db.riskZone.createMany({ data: zones });

  // ---------------- MAP LANDMARKS (real geography reference) ----------------
  const LANDMARKS: any[] = [
    // ----- India · Onshore -----
    { name: "Digboi", country: "India", region: "Tinsukia district, Assam", scope: "INDIA", isOffshore: false, lat: 27.39, lng: 95.42, operator: "Oil India Ltd · IOCL refinery", note: "Asia's oldest operating refinery (1901); birthplace of Indian oil." },
    { name: "Naharkatiya", country: "India", region: "Dibrugarh district, Assam", scope: "INDIA", isOffshore: false, lat: 27.3, lng: 95.06, operator: "Oil India Ltd", note: "OIL's flagship Dibrugarh-area production belt." },
    { name: "Moran", country: "India", region: "Dibrugarh district, Assam", scope: "INDIA", isOffshore: false, lat: 27.28, lng: 94.95, operator: "Oil India Ltd", note: "Historic OIL field adjacent to Naharkatiya complex." },
    { name: "Rudrasagar", country: "India", region: "Sivasagar district, Assam", scope: "INDIA", isOffshore: false, lat: 26.99, lng: 94.73, operator: "Oil India Ltd", note: "Upper Assam shelf producer, Sivasagar district." },
    { name: "Ankleshwar", country: "India", region: "Bharuch district, Gujarat", scope: "INDIA", isOffshore: false, lat: 21.67, lng: 73.0, operator: "ONGC", note: "Giant Cambay-basin oil field, producing since 1960." },
    { name: "Kalol", country: "India", region: "Gandhinagar district, Gujarat", scope: "INDIA", isOffshore: false, lat: 23.3, lng: 72.5, operator: "ONGC", note: "Mature Cambay basin field in the Ahmedabad–Mehsana trench." },
    { name: "Mehsana", country: "India", region: "Mehsana district, Gujarat", scope: "INDIA", isOffshore: false, lat: 23.59, lng: 72.37, operator: "ONGC", note: "North Gujarat asset hub (Sanand–Mehsana cluster)." },
    { name: "Cambay / Khambhat", country: "India", region: "Anand district, Gujarat", scope: "INDIA", isOffshore: false, lat: 22.32, lng: 72.65, operator: "ONGC", note: "Namesake field of the Cambay basin; Gulf of Khambhat head." },
    { name: "Sanand", country: "India", region: "Ahmedabad district, Gujarat", scope: "INDIA", isOffshore: false, lat: 22.98, lng: 72.38, operator: "ONGC", note: "Recent onshore discovery in the Ahmedabad block." },
    { name: "Barmer", country: "India", region: "Barmer district, Rajasthan", scope: "INDIA", isOffshore: false, lat: 25.0, lng: 71.38, operator: "Cairn Oil & Gas (Vedanta)", note: "Home to the massive Mangala, Bhagyam and Aishwarya fields." },
    { name: "Narimanam", country: "India", region: "Nagapattinam district, Tamil Nadu", scope: "INDIA", isOffshore: false, lat: 10.75, lng: 79.55, operator: "ONGC", note: "Cauvery basin onshore field & ONGC asset node." },
    { name: "Kamalapuram", country: "India", region: "Tiruvarur district, Tamil Nadu", scope: "INDIA", isOffshore: false, lat: 10.77, lng: 79.35, operator: "ONGC", note: "Cauvery basin development area near Narimanam." },
    { name: "Razole", country: "India", region: "East Godavari district, Andhra Pradesh", scope: "INDIA", isOffshore: false, lat: 16.77, lng: 81.85, operator: "ONGC", note: "Primarily natural gas — KG onshore gas hub." },
    { name: "Tatipaka", country: "India", region: "East Godavari district, Andhra Pradesh", scope: "INDIA", isOffshore: false, lat: 16.9, lng: 81.95, operator: "ONGC", note: "Gas field with ONGC processing facility, East Godavari." },
    // ----- India · Offshore -----
    { name: "Mumbai High", country: "India", region: "Arabian Sea — 160 km off Mumbai", scope: "INDIA", isOffshore: true, lat: 19.4, lng: 71.3, operator: "ONGC", note: "India's largest offshore oilfield." },
    { name: "Bassein / Vasai Field", country: "India", region: "Arabian Sea — north of Mumbai High", scope: "INDIA", isOffshore: true, lat: 19.75, lng: 71.9, operator: "ONGC", note: "Major gas-condensate complex north of Mumbai High." },
    { name: "Aliabet Island", country: "India", region: "Gulf of Khambhat, Gujarat", scope: "INDIA", isOffshore: true, lat: 22.0, lng: 72.3, operator: "ONGC", note: "Heavy-oil field on the estuarine island, Gulf of Khambhat." },
    { name: "KG-D6 Block", country: "India", region: "Bay of Bengal — deepwater off Kakinada, AP", scope: "INDIA", isOffshore: true, lat: 15.9, lng: 82.45, operator: "Reliance Industries + bp", note: "Flagship deepwater gas development (Dhirubhai-1&3, R-Cluster, MJ)." },
    { name: "Ravva Field", country: "India", region: "Bay of Bengal — shallow water off Surasani Yanam, AP", scope: "INDIA", isOffshore: true, lat: 16.3, lng: 82.35, operator: "ONGC / Cairn JV", note: "Shallow-water oil & gas field, Krishna-Godavari PML." },
    // ----- Global reference producers -----
    { name: "Ghawar · Safaniya", country: "Saudi Arabia", region: "Eastern Province / Persian Gulf", scope: "GLOBAL", isOffshore: false, lat: 25.4, lng: 49.3, operator: "Saudi Aramco", note: "Ghawar: world's largest onshore field; Safaniya: largest offshore." },
    { name: "Permian Basin", country: "United States", region: "West Texas / New Mexico", scope: "GLOBAL", isOffshore: false, lat: 31.9, lng: -102.1, operator: "ExxonMobil · Chevron · Occidental", note: "Largest US shale play (Midland & Delaware basins)." },
    { name: "West Siberian Basin", country: "Russia", region: "Khanty-Mansi — Surgut area", scope: "GLOBAL", isOffshore: false, lat: 61.25, lng: 73.4, operator: "Rosneft · Gazprom Neft", note: "Samotlor & the giant West Siberian oil province." },
    { name: "Rumaila", country: "Iraq", region: "Basra Governorate", scope: "GLOBAL", isOffshore: false, lat: 30.35, lng: 47.2, operator: "BP · PetroChina · SOMO", note: "One of the world's largest producing fields (Super-Giant)." },
    { name: "Burgan", country: "Kuwait", region: "Southeast Kuwait", scope: "GLOBAL", isOffshore: false, lat: 29.07, lng: 47.85, operator: "Kuwait Oil Company", note: "Second-largest conventional oilfield ever discovered." },
    { name: "Upper Zakum", country: "United Arab Emirates", region: "Offshore Abu Dhabi", scope: "GLOBAL", isOffshore: true, lat: 24.7, lng: 53.6, operator: "ADNOC", note: "Among the largest offshore fields globally." },
    { name: "Ahvaz–Marun", country: "Iran", region: "Khuzestan", scope: "GLOBAL", isOffshore: false, lat: 31.3, lng: 48.7, operator: "NIOC", note: "Core of Iran's onshore Zagros production." },
    { name: "Daqing", country: "China", region: "Heilongjiang Province", scope: "GLOBAL", isOffshore: false, lat: 46.6, lng: 125.1, operator: "PetroChina (CNPC)", note: "China's largest onshore field for six decades." },
    { name: "Tupi / Búzios pre-salt", country: "Brazil", region: "Santos Basin — offshore Rio", scope: "GLOBAL", isOffshore: true, lat: -26.0, lng: -48.5, operator: "Petrobras", note: "World's deepest production — pre-salt carbonate reservoirs." },
    { name: "Johan Sverdrup", country: "Norway", region: "North Sea (Utsira High)", scope: "GLOBAL", isOffshore: true, lat: 58.8, lng: 2.3, operator: "Equinor", note: "One of the largest North Sea discoveries; near-zero emissions power." },
    { name: "Forties / UK North Sea", country: "United Kingdom", region: "North Sea — east of Aberdeen", scope: "GLOBAL", isOffshore: true, lat: 57.7, lng: 1.0, operator: "Apache (FPSO system)", note: "Iconic UKCS hub, producing since 1975." },
    { name: "Niger Delta", country: "Nigeria", region: "Bonny / Port Harcourt offshore-onshore", scope: "GLOBAL", isOffshore: true, lat: 4.4, lng: 7.15, operator: "Shell · TotalEnergies · NNPC", note: "Africa's largest oil province, swamp & offshore belts." },
    { name: "Orinoco Belt", country: "Venezuela", region: "Faja — José Antonio Anzoátegui", scope: "GLOBAL", isOffshore: false, lat: 10.0, lng: -64.0, operator: "PDVSA", note: "Largest extra-heavy oil accumulation on Earth." },
    { name: "Tengiz · Kashagan", country: "Kazakhstan", region: "Caspian region", scope: "GLOBAL", isOffshore: false, lat: 44.5, lng: 52.6, operator: "TCO (Chevron) · NCOC", note: "Giant onshore Tengiz + Caspian offshore Kashagan." },
    { name: "North Field", country: "Qatar", region: "Persian Gulf — offshore Qatar", scope: "GLOBAL", isOffshore: true, lat: 25.9, lng: 52.0, operator: "QatarEnergy", note: "Largest non-associated gas field in the world (LNG powerhouse)." },
    { name: "Athabasca Oil Sands", country: "Canada", region: "Fort McMurray, Alberta", scope: "GLOBAL", isOffshore: false, lat: 57.0, lng: -111.6, operator: "Suncor · CNRL · Cenovus", note: "Largest bitumen reserves; mined & in-situ SAGD." },
    { name: "Cantarell", country: "Mexico", region: "Bay of Campeche — offshore", scope: "GLOBAL", isOffshore: true, lat: 19.3, lng: -92.3, operator: "PEMEX", note: "Once the world's fastest-declining giant, now nitrogen-assisted." },
    { name: "Hassi Messaoud", country: "Algeria", region: "Northern Sahara", scope: "GLOBAL", isOffshore: false, lat: 31.67, lng: 6.07, operator: "Sonatrach", note: "Algeria's largest onshore oilfield." },
  ];
  await db.mapLandmark.deleteMany();
  await db.mapLandmark.createMany({ data: LANDMARKS });
  console.log(`Landmarks seeded: ${LANDMARKS.length}`);

  // ---------------- ALERTS ----------------
  await db.alertItem.createMany({
    data: [
      { type: "RISK_APPROACHING", priority: "HIGH", title: "Historical Risk Zone Approaching — Stuck Pipe", message: "BARMER-P501 planned path enters 2750–2950 m stuck-pipe zone evidenced by 4 similar offset wells (MNGL-101, AISH-103, AISH-108, KMSG-110). Review casing seat and connection plan.", wellCode: "BARMER-P501", metaJson: JSON.stringify({ depthFromM: 2750, depthToM: 2950, riskType: "STUCK_PIPE" }) },
      { type: "HIGH_RISK_PREDICTION", priority: "CRITICAL", title: "New High-Risk Prediction for BARMER-P501", message: "Stuck Pipe risk predicted at 78% probability (confidence 91%) based on 4 similar offset wells.", wellCode: "BARMER-P501", metaJson: JSON.stringify({ riskType: "STUCK_PIPE", probability: 0.78 }) },
      { type: "DATA_QUALITY", priority: "MEDIUM", title: "Data Quality Warning — AISH-103", message: "Missing mud-weight samples (18%) and standpipe pressure readings (7%) reduce prediction confidence.", wellCode: "AISH-103", metaJson: JSON.stringify({ missingMW: 18, missingPressure: 7 }) },
      { type: "CONFIDENCE_DROP", priority: "LOW", title: "Model Confidence Note", message: "Lost-circulation predictions for Yamama Carbonate rely on 3 evidence wells — consider importing additional final reports to strengthen analogs.", metaJson: null },
      { type: "DOC_COMPLETE", priority: "LOW", title: "Document Batch Indexed", message: "50 historical end-of-well reports OCR-extracted and semantically indexed for retrieval.", metaJson: JSON.stringify({ count: 50 }) },
      { type: "NEW_EVENT", priority: "MEDIUM", title: "Consistent Pattern Detected", message: "4 of 6 similar wells experienced stuck-pipe events between 2750–2900 m — pattern consolidated into Risk Intelligence.", wellCode: "BARMER-P501", metaJson: null },
    ],
  });

  // ---------------- MODEL VERSIONS ----------------
  await db.modelVersion.createMany({
    data: [
      { version: "v0.9.0", modelName: "NWIS Offset Similarity Engine", trainedWells: 12, trainedEvents: 40, accuracy: 0.74, precisionVal: 0.71, recallVal: 0.69, f1: 0.7, falsePositives: 7, falseNegatives: 9, driftScore: 0.31, notes: "Initial prototype trained on Field Alpha subset.", releasedAt: new Date("2024-01-15"), isActive: false },
      { version: "v1.0.0", modelName: "NWIS Offset Risk Engine", trainedWells: 26, trainedEvents: 128, accuracy: 0.81, precisionVal: 0.78, recallVal: 0.76, f1: 0.77, falsePositives: 5, falseNegatives: 7, driftScore: 0.22, notes: "Added pressure-regime factor and NPT weighting.", releasedAt: new Date("2024-05-02"), isActive: false },
      { version: "v1.1.0", modelName: "NWIS Offset Risk Engine", trainedWells: 38, trainedEvents: 211, accuracy: 0.84, precisionVal: 0.82, recallVal: 0.8, f1: 0.81, falsePositives: 4, falseNegatives: 6, driftScore: 0.17, notes: "Expanded multi-field corpus; improved depth-band clustering.", releasedAt: new Date("2024-09-20"), isActive: false },
      { version: "v1.2.0", modelName: "NWIS Offset Risk Engine", trainedWells: 50, trainedEvents: 317, accuracy: 0.87, precisionVal: 0.85, recallVal: 0.83, f1: 0.84, falsePositives: 3, falseNegatives: 4, driftScore: 0.09, notes: "Current production model. Hybrid retrieval embeddings upgraded; explainability factors re-weighted via SHAP-style analysis.", releasedAt: new Date("2025-01-10"), isActive: true },
    ],
  });

  // ---------------- SYSTEM CONFIG ----------------
  await db.systemConfig.create({
    data: {
      orgName: "eRTMAC Energy",
      defaultUnits: "METRIC",
      featuresJson: JSON.stringify({ liveMode: true, scenarioAnalysis: true, knowledgeGraph: true }),
      aiConfigJson: JSON.stringify({ localEngine: "nwis-deterministic-v1.2.0", llmEnabled: false, minConfidenceWarn: 60 }),
    },
  });

  console.log("✅ Seed complete.");
  process.exit(0);
}

function FORMATION_TYPE(td: number): string {
  const f = [...FORMATIONS].reverse().find((x) => td >= x.top);
  return f ? f.name : "target";
}

function EVENT_SENTENCE(t: string): string {
  switch (t) {
    case "STUCK_PIPE": return "Stuck pipe occurred";
    case "LOST_CIRCULATION": return "Drilling mud circulation was lost";
    case "KICK": return "A kick (influx) was taken";
    case "WELLBORE_INSTABILITY": return "Wellbore instability developed";
    case "HIGH_PRESSURE": return "Abnormal formation pressure was encountered";
    case "HOLE_CLEANING": return "Poor hole cleaning conditions appeared";
    case "TORQUE_DRAG": return "Excessive torque and drag developed";
    case "DIFFERENTIAL_STUCK": return "Differential sticking tendency arose";
    default: return "Operational incident logged";
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
