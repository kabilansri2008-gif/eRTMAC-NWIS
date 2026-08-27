import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, audit, distanceKm, handleError, requireUser } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

/**
 * Time & Cost Estimator API — Task 8-c.
 *  POST /api/cost-estimate → run seeded-deterministic Monte Carlo AFE estimate and persist it.
 *  GET  /api/cost-estimate → latest 12 saved runs (for the history accordion).
 *
 * Simulation contract:
 *  - Identical request bodies replay byte-identical results (mulberry32 seeded from a stable
 *    hash of the inputs — never Date.now/Math.random inside the engine).
 *  - Drilling days = sum over four 25%-TD bands of lognormal(median rate from analog meter-rate
 *    means per band, σ=0.25) + Beta-distributed NPT share + Poisson-ish equipment events +
 *    fixed planned setup 4–8 d. Cost = days × rigDayRate × (1 + contingency).
 */

// ------------------------------ RNG utilities ------------------------------

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller standard normal from a uniform PRNG (2 uniforms per call). */
function randn(rng: () => number): number {
  let u = 0;
  while (u <= 1e-12) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Marsaglia-Tsang gamma sampler (shape < 1 handled via the boost trick). */
function randGamma(rng: () => number, shape: number): number {
  if (shape < 1) {
    const u = Math.max(rng(), 1e-12);
    return randGamma(rng, shape + 1) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = randn(rng);
    const v = 1 + c * x;
    if (v <= 0) continue;
    const vv = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * vv;
    if (Math.log(u) < 0.5 * x * x + d * (1 - vv + Math.log(vv))) return d * vv;
  }
}

function randBeta(rng: () => number, a: number, b: number): number {
  const x = randGamma(rng, Math.max(a, 1e-3));
  const y = randGamma(rng, Math.max(b, 1e-3));
  return x / (x + y + 1e-300);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

function median(vals: number[]): number {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function pctOfSorted(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = clamp(Math.ceil((p / 100) * sorted.length) - 1, 0, sorted.length - 1);
  return sorted[idx];
}

function histogram(values: number[], buckets: number, fmtStart: (v: number) => number): Array<{ start: number; count: number }> {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = max > min ? (max - min) / buckets : 1;
  const counts = new Array<number>(buckets).fill(0);
  for (const v of values) {
    const i = clamp(Math.floor((v - min) / width), 0, buckets - 1);
    counts[i]++;
  }
  return counts.map((count, i) => ({ start: fmtStart(min + i * width), count }));
}

// -------------------------------- validation --------------------------------

const BodySchema = z.object({
  plannedWellCode: z.string().min(2).max(24),
  tdM: z.number().min(1000, "tdM must be >= 1000").max(6000, "tdM must be <= 6000"),
  rigDayRateUsd: z.number().min(40000).max(250000).default(135000),
  contingencyPct: z.number().min(0).max(40).default(15),
  iterations: z.number().int().min(500).max(20000).optional(),
  analogWellCodes: z.array(z.string().min(2).max(24)).max(12).optional(),
});

const ITER_HARD_CAP = 15000;
const BAND_FRACTION = 0.25;
const RATE_SIGMA = 0.25;

interface AnalogRow {
  wellCode: string;
  tdM: number;
  daysOnWell: number;
  metersPerDay: number;
  nptHours: number;
  nptShare: number;
  costProxy: number;
  distanceKm: number | null;
  liteScore: number;
  weight: number;
}

interface McBundle {
  iterations: number;
  daysHistogram: Array<{ bucketStartDays: number; count: number }>;
  costHistogram: Array<{ bucketStartUsdMillions: number; count: number }>;
  sCurve: Array<{ p: number; days: number; costUsdMillions: number }>;
  p10: { days: number; costUsd: number; costUsdMillions: number };
  p50: { days: number; costUsd: number; costUsdMillions: number };
  p90: { days: number; costUsd: number; costUsdMillions: number };
  expectedNptHours: number;
  probabilityOverrunVsP50: number;
  probabilityOfSevereOverrun: number;
}

/** Maps the learned equipment-failure rate onto uniform draw thresholds for 0..2 events/run. */
function eventCountThresholds(rate: number): { p0: number; p1: number } {
  if (rate <= 0.34) return { p0: 0.75, p1: 0.94 };
  if (rate <= 0.67) return { p0: 0.62, p1: 0.88 };
  return { p0: 0.48, p1: 0.79 };
}

// ================================ POST: run =================================

export async function POST(req: NextRequest) {
  try {
    // Single-role form is deliberate: requireUser("DRILLING_ENGINEER") enforces the hierarchy
    // (ADMIN passes via hasMinRole; GEOLOGIST/VIEWER are rejected), while multi-role calls skip
    // the exact-set check in the shared helper, so we do not rely on them here.
    const user = await requireUser("DRILLING_ENGINEER");

    const raw = await req.json().catch(() => null);
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ApiError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
    }
    const body = parsed.data;
    const iterations = Math.min(body.iterations ?? 4000, ITER_HARD_CAP);

    const planned = await db.well.findUnique({
      where: { code: body.plannedWellCode },
      select: { id: true, code: true, fieldId: true, latitude: true, longitude: true },
    });
    if (!planned) throw new ApiError(404, `Planned well ${body.plannedWellCode} not found.`);

    // ---------------- candidates & analog selection ----------------
    const candidates = await db.well.findMany({
      where: {
        isPlanned: false,
        completionDate: { not: null },
        tdM: { gt: 500 },
        id: { not: planned.id },
      },
      select: {
        id: true, code: true, tdM: true, spudDate: true, completionDate: true,
        fieldId: true, latitude: true, longitude: true,
      },
      orderBy: { code: "asc" },
    });
    const ids = candidates.map((c) => c.id);

    const [nptRows, evRows, bitCount] = await Promise.all([
      db.nptEvent.findMany({ where: { wellId: { in: ids } }, select: { wellId: true, hoursLost: true } }),
      db.drillingEvent.findMany({ where: { wellId: { in: ids }, eventType: "EQUIPMENT_FAILURE" }, select: { wellId: true } }),
      db.bitRun.count({ where: { wellId: { in: ids } } }),
    ]);

    const DAY_MS = 86_400_000;
    interface Cand {
      id: string; wellCode: string; tdM: number; daysOnWell: number; metersPerDay: number;
      nptHours: number; nptShare: number; costProxy: number; distanceKm: number | null; liteScore: number;
      sameField: boolean;
    }

    const nptByWell = new Map<string, number>();
    for (const nr of nptRows) nptByWell.set(nr.wellId, (nptByWell.get(nr.wellId) ?? 0) + nr.hoursLost);
    const failByWell = new Map<string, number>();
    for (const er of evRows) failByWell.set(er.wellId, (failByWell.get(er.wellId) ?? 0) + 1);

    /** Same synthetic-but-deterministic proxy formula as GET /api/benchmarking (parity by design). */
    function costProxyOf(code: string, td: number, nptPct: number): number {
      const noise = 0.85 + 0.3 * mulberry32(fnv1a(code))();
      return Math.round((1400 + nptPct * 95 + 90_000 / Math.pow(td, 0.35)) * noise);
    }

    const enriched: Cand[] = candidates.map((c) => {
      const days = Math.max(1, r1(((c.completionDate?.getTime() ?? 0) - (c.spudDate?.getTime() ?? 0)) / DAY_MS));
      const mpd = c.tdM / days;
      const nptHours = r1(nptByWell.get(c.id) ?? 0);
      const nptPctRaw = Math.min(45, (nptHours / (days * 24)) * 100);
      const tdDelta = Math.abs(c.tdM - body.tdM) / Math.max(1000, body.tdM);
      const dk =
        planned.latitude != null && planned.longitude != null && c.latitude != null && c.longitude != null
          ? distanceKm(planned.latitude, planned.longitude, c.latitude, c.longitude)
          : null;
      return {
        id: c.id,
        wellCode: c.code,
        tdM: c.tdM,
        daysOnWell: days,
        metersPerDay: r2(mpd),
        nptHours,
        nptShare: clamp(nptHours / (days * 24), 0.01, 0.45),
        costProxy: costProxyOf(c.code, c.tdM, nptPctRaw),
        distanceKm: dk == null ? null : r2(dk),
        // similarity-lite: |ΔTD| normalized + haversine weighting (25 km ≈ one full ΔTD)
        liteScore: r2(tdDelta + (dk ?? 15) / 25),
        sameField: c.fieldId === planned.fieldId,
      };
    });

    // Explicit list wins (validated against known drilled wells); otherwise top-8 same-field,
    // topped up globally when the home field lacks offsets. Deterministic ordering throughout.
    const byCode = new Map(enriched.map((c) => [c.wellCode, c]));
    const liteCmp = (a: Cand, b: Cand) => a.liteScore - b.liteScore || a.wellCode.localeCompare(b.wellCode);

    let chosen: Cand[];
    if (body.analogWellCodes && body.analogWellCodes.length > 0) {
      chosen = body.analogWellCodes
        .map((code) => byCode.get(code))
        .filter((c): c is Cand => !!c)
        .slice(0, 10)
        .sort(liteCmp);
    } else {
      chosen = enriched.filter((c) => c.sameField).sort(liteCmp).slice(0, 8);
      if (chosen.length < 8) {
        for (const g of [...enriched].sort(liteCmp)) {
          if (chosen.length >= 8) break;
          if (!chosen.some((c) => c.wellCode === g.wellCode)) chosen.push(g);
        }
      }
    }
    if (chosen.length === 0) throw new ApiError(404, "No drilled offset analogs available for this target.");

    // normalized attention weights (closer in TD & space ⇒ heavier influence)
    const rawWeights = chosen.map((c) => 1 / (0.15 + c.liteScore));
    const wSum = rawWeights.reduce((s, w) => s + w, 0);
    const analogs: AnalogRow[] = chosen.map((c, i) => ({
      wellCode: c.wellCode,
      tdM: c.tdM,
      daysOnWell: c.daysOnWell,
      nptHours: c.nptHours,
      costProxy: c.costProxy,
      metersPerDay: c.metersPerDay,
      nptShare: r2(c.nptShare),
      distanceKm: c.distanceKm,
      liteScore: c.liteScore,
      weight: r2(rawWeights[i] / wSum),
    }));

    // ---------------- learned parameters (derived once from analogs) ----------------
    const mpdMean = chosen.reduce((s, c, i) => s + c.metersPerDay * (rawWeights[i] / wSum), 0);
    const rawEff = [1.28, 1.06, 0.87, 0.66]; // depth-band efficiency curve (shallow → TD)
    const gm = Math.exp(rawEff.reduce((s, e) => s + Math.log(e), 0) / 4);
    const bandEff = rawEff.map((e) => e / gm);
    const bandMedianRates = bandEff.map((e) => r2(mpdMean * e));

    const muShare = clamp(chosen.reduce((s, c, i) => s + c.nptShare * (rawWeights[i] / wSum), 0), 0.02, 0.42);
    const varShare =
      chosen.reduce((s, c) => s + (c.nptShare - muShare) ** 2, 0) / Math.max(1, chosen.length - 1) ||
      muShare * (1 - muShare);
    const kFit = Math.max(2, (muShare * (1 - muShare)) / Math.max(varShare, 1e-4));
    const nptShareBeta = {
      alpha: r2(Math.max(0.8, muShare * (kFit - 1))),
      beta: r2(Math.max(0.8, (1 - muShare) * (kFit - 1))),
    };

    const equipmentFailureRatePerWell = r2(
      chosen.reduce((s, c) => s + (failByWell.get(c.id) ?? 0), 0) / Math.max(1, chosen.length),
    );

    const learnedParams = {
      drillingDaysMeanPer1000m: r2(1000 / Math.max(1, mpdMean)),
      bandMedianRatesMdPerDay: bandMedianRates,
      nptShareBeta,
      equipmentFailureRatePerWell,
      plannedSetupDaysBase: 6,
      bandSigmaLognormal: RATE_SIGMA,
    };

    // ---------------- seeded Monte Carlo ----------------
    const seedSource = JSON.stringify({
      plannedWellCode: body.plannedWellCode,
      tdM: body.tdM,
      rigDayRateUsd: body.rigDayRateUsd,
      contingencyPct: body.contingencyPct,
      iterations,
      analogWellCodes: analogs.map((a) => a.wellCode),
    });
    const rng = mulberry32(fnv1a(seedSource));
    const evThresh = eventCountThresholds(equipmentFailureRatePerWell);

    const totals: number[] = [];
    const costArr: number[] = [];
    const nptDaysArr: number[] = [];
    const bandDays: number[][] = [[], [], [], []];

    for (let it = 0; it < iterations; it++) {
      let drilling = 0;
      for (let b = 0; b < 4; b++) {
        const rate = Math.max(5, Math.exp(Math.log(bandMedianRates[b]) + RATE_SIGMA * randn(rng)));
        const d = (body.tdM * BAND_FRACTION) / rate;
        bandDays[b].push(d);
        drilling += d;
      }
      const nptShareDraw = clamp(randBeta(rng, nptShareBeta.alpha, nptShareBeta.beta), 0.005, 0.6);
      const nptDays = drilling * nptShareDraw;

      let extraDays = 0;
      const u0 = rng(); // Poisson-ish equipment events: uniform chance of 0..2 × 3–7 d each
      const evCount = u0 < evThresh.p0 ? 0 : u0 < evThresh.p1 ? 1 : 2;
      for (let e = 0; e < evCount; e++) extraDays += 3 + rng() * 4;

      const setupDays = 4 + rng() * 4;
      const totalDays = drilling + nptDays + extraDays + setupDays;
      const cost = totalDays * body.rigDayRateUsd * (1 + body.contingencyPct / 100);

      totals.push(totalDays);
      costArr.push(cost);
      nptDaysArr.push(nptDays);
    }

    const sortedTotals = [...totals].sort((a, b) => a - b);
    const sortedCosts = [...costArr].sort((a, b) => a - b);

    const point = (p: number) => {
      const days = r1(pctOfSorted(sortedTotals, p));
      const costUsd = Math.round(pctOfSorted(sortedCosts, p));
      return { days, costUsd, costUsdMillions: r2(costUsd / 1e6) };
    };
    const p50Days = r1(pctOfSorted(sortedTotals, 50));
    const p90Days = r1(pctOfSorted(sortedTotals, 90));

    const monteCarlo: McBundle = {
      iterations,
      daysHistogram: histogram(totals, 24, r1).map((h) => ({ bucketStartDays: h.start, count: h.count })),
      costHistogram: histogram(costArr, 24, (v) => r2(v / 1e6)).map((h) => ({ bucketStartUsdMillions: h.start, count: h.count })),
      sCurve: Array.from({ length: 9 }, (_, i) => {
        const p = (i + 1) * 10;
        return { p, days: r1(pctOfSorted(sortedTotals, p)), costUsdMillions: r2(pctOfSorted(sortedCosts, p) / 1e6) };
      }),
      p10: point(10),
      p50: point(50),
      p90: point(90),
      expectedNptHours: r1((nptDaysArr.reduce((s, v) => s + v, 0) / iterations) * 24),
      probabilityOverrunVsP50: Math.round((totals.filter((t) => t > p50Days * 1.15).length / iterations) * 100),
      probabilityOfSevereOverrun: Math.round((totals.filter((t) => t > p90Days).length / iterations) * 100),
    };

    // ---------------- P50 phase breakdown ----------------
    const bandP50 = bandDays.map((arr) => median(arr));
    const otherP50 = Math.max(0, p50Days - bandP50.reduce((s, v) => s + v, 0));
    const bandShareSum = bandP50.reduce((s, v) => s + v, 0) || 1;
    const PHASE_NAMES = ["Surface / Conductor", "Intermediate String", "Production Interval", "Liner & Reach TD"];
    const effRate = body.rigDayRateUsd * (1 + body.contingencyPct / 100);
    const phases = PHASE_NAMES.map((phase, i) => ({
      phase,
      pctOfDepth: 25,
      mdFrom: Math.round(body.tdM * i * BAND_FRACTION),
      mdTo: Math.round(body.tdM * (i + 1) * BAND_FRACTION),
      daysP50: r1(bandP50[i]),
      costUsd: Math.round((bandP50[i] + otherP50 * (bandP50[i] / bandShareSum)) * effRate),
      drivers: [
        `Analog-informed median band rate ~ ${bandMedianRates[i]} m/day`,
        `lognormal spread σ=${RATE_SIGMA} across ${analogs.length} offsets${i === 0 ? " · includes setup-days allocation" : ""}`,
        `carries ${Math.round((bandP50[i] / bandShareSum) * 100)}% of drilling-days load`,
      ],
      methodology: "ANALOG_REGRESSION",
    }));

    // ---------------- narrative ----------------
    const mm = (usd: number) => `$${r2(usd / 1e6)}M`;
    const narrative: string[] = [
      `The P50 case lands at ${monteCarlo.p50.days} rig days (${mm(monteCarlo.p50.costUsd)}) versus an optimistic P10 of ${monteCarlo.p10.days} days (${mm(monteCarlo.p10.costUsd)}), regressed on ${analogs.length} offset analog${analogs.length === 1 ? "" : "s"} led by ${analogs[0].wellCode}.`,
      `Worst-case exposure (P90) reaches ${monteCarlo.p90.days} days / ${mm(monteCarlo.p90.costUsd)} — driven by compounding Beta-sampled NPT share plus up to two modeled equipment-failure events of 3–7 days each and a 4–8 day setup draw.`,
      analogs.length >= 6
        ? `Confidence is moderate-to-high: ${analogs.length} analogs anchor a weighted median pace of ${r2(mpdMean)} m/day, keeping the distribution tight around the offsets.`
        : `Confidence is limited — only ${analogs.length} usable analog${analogs.length === 1 ? "" : "s"} inform this run, so uncertainty bands widen materially; consider widening the analog net before committing an AFE figure.`,
      `Sensitivity: every +$10k/day on the rig rate moves the P50 line item by about ${mm(monteCarlo.p50.days * 10_000)} at ${body.contingencyPct}% contingency.`,
    ];

    const distributions = {
      secRateSamplesN: bitCount || chosen.length,
      learnedParams,
    };

    const resultsPayload = { monteCarlo, distributions, phases, narrative };

    // ---------------- persist + audit ----------------
    const record = await db.costEstimate.create({
      data: {
        plannedWellCode: body.plannedWellCode,
        tdM: body.tdM,
        analogWellCodes: JSON.stringify(analogs.map((a) => a.wellCode)),
        inputJson: JSON.stringify({
          plannedWellCode: body.plannedWellCode,
          tdM: body.tdM,
          rigDayRateUsd: body.rigDayRateUsd,
          contingencyPct: body.contingencyPct,
          iterations,
          ...(body.analogWellCodes ? { analogWellCodes: body.analogWellCodes.slice(0, 10) } : {}),
        }),
        resultsJson: JSON.stringify(resultsPayload),
        disclaimerText: AI_DISCLAIMER,
        createdBy: user.name,
      },
    });

    await audit(user, "CREATE", "cost-estimate", `${body.plannedWellCode} · td ${body.tdM} m · ${iterations} iter`, req);

    return NextResponse.json({
      id: record.id,
      inputs: {
        plannedWellCode: body.plannedWellCode,
        tdM: body.tdM,
        rigDayRateUsd: body.rigDayRateUsd,
        contingencyPct: body.contingencyPct,
        iterations,
        analogWellCodes: body.analogWellCodes ?? null,
      },
      analogs,
      distributions,
      monteCarlo,
      phases,
      narrative,
      classification: "SIMULATION",
      simulationNotice: `Seeded deterministic Monte Carlo (${iterations} iterations, seed = fnv1a(inputs)) — identical requests replay identical outputs. Advisory planning aid only, not an authorization-for-expenditure.`,
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}

// ================================ GET: history ===============================

export async function GET() {
  try {
    await requireUser();
    const rows = await db.costEstimate.findMany({ orderBy: { createdAt: "desc" }, take: 12 });

    const items = rows.map((row) => {
      let inputs: Record<string, unknown> = {};
      let results: Record<string, unknown> = {};
      try {
        inputs = JSON.parse(row.inputJson) as Record<string, unknown>;
      } catch {
        /* tolerate corrupt payload */
      }
      try {
        const parsedAll = JSON.parse(row.resultsJson) as Record<string, unknown>;
        const mc = parsedAll.monteCarlo as Record<string, unknown> | undefined;
        results = {
          p10: mc?.p10,
          p50: mc?.p50,
          p90: mc?.p90,
          iterations: mc?.iterations,
          phases: parsedAll.phases,
          secRateSamplesN: (parsedAll.distributions as { secRateSamplesN?: number } | undefined)?.secRateSamplesN,
        };
      } catch {
        /* tolerate corrupt payload */
      }
      return {
        id: row.id,
        plannedWellCode: row.plannedWellCode,
        tdM: row.tdM,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        inputs,
        results,
      };
    });

    return NextResponse.json({
      items,
      disclaimer: AI_DISCLAIMER,
      classification: "SIMULATION",
    });
  } catch (err) {
    return handleError(err);
  }
}
