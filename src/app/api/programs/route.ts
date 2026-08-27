import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleError, requireUser } from "@/lib/api-helpers";
import { AI_DISCLAIMER } from "@/lib/constants";

// ---------------------------------------------------------------- types

interface CasingOut {
  sizeIn: number;
  weightLbFt: string;
  grade: string;
  shoeMdM: number;
  shoeTvdM: number;
  cementTopM: number | null;
  synthesized: boolean;
}

interface MudOut {
  mdFromM: number;
  mdToM: number;
  system: string;
  weightPpg: number;
  pvCp: number | null;
  ypLb100ft2: number | null;
}

interface PressureOut {
  mdM: number;
  porePpg: number;
  fracPpg: number;
  testType: string;
}

interface BitOut {
  number: number;
  type: string;
  sizeIn: number;
  mdInM: number;
  mdOutM: number;
  footageM: number;
  avgRopMph: number;
  dullGrade: string | null;
}

interface WellProgram {
  wellCode: string;
  name: string;
  fieldName: string;
  type: string;
  status: string;
  tdM: number;
  deviationType: string;
  year: number;
  isPlanned: boolean;
  casing: CasingOut[];
  casingSynthesized: boolean;
  mud: MudOut[];
  mudSynthesized: false;
  pressure: PressureOut[];
  pressureSynthesized: boolean;
  bits: BitOut[];
  bitsSynthesized: boolean;
  mudMaxPpg: number;
  casingCount: number;
  bitCount: number;
  derivedAspects: string[];
}

interface Difference {
  metric: string;
  detail: string;
}

// ---------------------------------------------------------------- helpers

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}
function r50(v: number): number {
  return Math.round(v / 50) * 50;
}
function mean(vals: number[]): number {
  return vals.reduce((s, x) => s + x, 0) / vals.length;
}
function median(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
}

/** Telescopic casing template scaled to planned TD. */
function synthCasing(tdM: number): CasingOut[] {
  const tds = [260, 800, 1800, Math.min(3200, tdM), tdM];
  const rows = [
    { sizeIn: 26, weightLbFt: "87.5", grade: "K55" },
    { sizeIn: 20, weightLbFt: "94", grade: "K55" },
    { sizeIn: 13.375, weightLbFt: "61", grade: "N80" },
    { sizeIn: 9.625, weightLbFt: "47", grade: "N80" },
    { sizeIn: 7, weightLbFt: "29", grade: "P110" },
  ];
  const out: CasingOut[] = [];
  let prev = 0;
  for (let i = 0; i < rows.length; i++) {
    const shoe = i === rows.length - 1 ? tdM : Math.max(prev + 50, Math.min(tds[i], tdM));
    if (shoe <= prev + 49 && i < rows.length - 1) continue;
    out.push({
      sizeIn: rows[i].sizeIn,
      weightLbFt: rows[i].weightLbFt,
      grade: rows[i].grade,
      shoeMdM: shoe,
      shoeTvdM: Math.round(shoe * 0.985),
      cementTopM: prev,
      synthesized: true,
    });
    prev = shoe;
    if (shoe >= tdM) break;
  }
  if (!out.length) throw new Error("casing synthesis failed");
  // Guarantee the last row lands on TD with the production string.
  out[out.length - 1].shoeMdM = tdM;
  out[out.length - 1].shoeTvdM = Math.round(tdM * 0.985);
  return out;
}

const HOLE_SIZES = [26, 17.5, 12.25, 8.5, 6];
const HOLE_TYPES = ["ROLLER_CONE", "PDC", "PDC", "PDC", "HYBRID"];

/** Fractional bit/casing size labels, e.g. 12.25 -> `12-1/4"`. */
function fmtBitSize(sizeIn: number): string {
  const frac: Record<string, string> = { "13.375": "13-3/8", "9.625": "9-5/8", "17.5": "17-1/2", "12.25": "12-1/4", "8.5": "8-1/2" };
  return `${frac[String(sizeIn)] ?? String(sizeIn)}"`;
}

/** Deterministic bit program aligned to the synthesized casing seats. */
function synthBits(casing: CasingOut[], analogRopBySize: Map<number, number[]>): BitOut[] {
  const out: BitOut[] = [];
  let prevShoe = 0;
  for (let i = 0; i < casing.length; i++) {
    const sec = casing[i];
    const idx = Math.min(i, HOLE_SIZES.length - 1);
    const pool = analogRopBySize.get(HOLE_SIZES[idx]);
    const rop = pool && pool.length ? r1(median(pool)) : 22;
    out.push({
      number: out.length + 1,
      type: HOLE_TYPES[idx],
      sizeIn: HOLE_SIZES[idx],
      mdInM: prevShoe,
      mdOutM: sec.shoeMdM,
      footageM: Math.round(sec.shoeMdM - prevShoe),
      avgRopMph: rop,
      dullGrade: null,
    });
    prevShoe = sec.shoeMdM;
  }
  return out.filter((b) => b.footageM > 0);
}

/** Field-analog composite mud schedule for the planned well (drilled siblings only). */
function synthMudComposite(siblingMud: Array<{ midMd: number; system: string; weightPpg: number; pvCp: number | null; yp: number | null }>, tdM: number): MudOut[] {
  const edges = [0, r50(tdM * 0.25), r50(tdM * 0.5), r50(tdM * 0.75), tdM];
  const out: MudOut[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const inBin = siblingMud.filter((m) => m.midMd >= edges[i] && m.midMd < edges[i + 1]);
    if (!inBin.length) continue;
    const tally = new Map<string, number>();
    for (const b of inBin) tally.set(b.system, (tally.get(b.system) ?? 0) + 1);
    const system = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
    out.push({
      mdFromM: edges[i],
      mdToM: edges[i + 1],
      system,
      weightPpg: r1(mean(inBin.map((b) => b.weightPpg))),
      pvCp: inBin.some((b) => b.pvCp != null) ? Math.round(mean(inBin.filter((b) => b.pvCp != null).map((b) => b.pvCp as number))) : null,
      ypLb100ft2: inBin.some((b) => b.yp != null) ? Math.round(mean(inBin.filter((b) => b.yp != null).map((b) => b.yp as number))) : null,
    });
  }
  if (!out.length && siblingMud.length) {
    const pool = siblingMud;
    out.push({ mdFromM: 0, mdToM: tdM, system: pool[0].system, weightPpg: r1(mean(pool.map((b) => b.weightPpg))), pvCp: null, ypLb100ft2: null });
  }
  return out;
}

/** Interpolated pore/frac anchors from pooled same-field drilled pressure tests. */
function synthPressureFromField(siblings: Array<{ mdM: number; porePpg: number; fracPpg: number }>): PressureOut[] {
  const bins = new Map<number, { pore: number[]; frac: number[] }>();
  for (const p of siblings) {
    const key = Math.round(p.mdM / 250) * 250;
    const b = bins.get(key) ?? { pore: [], frac: [] };
    b.pore.push(p.porePpg);
    b.frac.push(p.fracPpg);
    bins.set(key, b);
  }
  let out = [...bins.entries()]
    .map(([mdM, b]) => ({ mdM, porePpg: r1(mean(b.pore)), fracPpg: r1(mean(b.frac)), testType: "MODEL" }))
    .sort((a, b) => a.mdM - b.mdM);
  if (!out.length) {
    out = [400, 900, 1400, 1900, 2400, 2900, 3400].map((mdM) => ({
      mdM,
      porePpg: r1(8.9 + 0.00058 * mdM),
      fracPpg: r1(8.9 + 0.00058 * mdM + 4.1),
      testType: "MODEL",
    }));
  }
  return out;
}

// ---------------------------------------------------------------- handler

/**
 * GET /api/programs?wellCodes=W-101,W-103,W-501
 * Side-by-side drilling-program comparison; unknown codes ignored.
 * Empty/invalid selection falls back to the top analog trio W-101/W-103/W-108.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const sp = req.nextUrl.searchParams;
    const raw = sp.get("wellCodes") ?? "";
    let codes = raw
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 8); // selection cap keeps SVG/comparison payloads bounded
    if (!codes.length) codes = ["W-101", "W-103", "W-108"];

    const found = await db.well.findMany({
      where: { code: { in: codes } },
      include: {
        field: true,
        casing: { orderBy: { shoeMdM: "asc" } },
        mudRecords: { orderBy: { mdFromM: "asc" } },
        pressureData: { orderBy: { mdM: "asc" } },
        bits: { orderBy: { number: "asc" } },
      },
    });
    const byCode = new Map(found.map((w) => [w.code.toUpperCase(), w]));
    const ordered = codes.map((c) => byCode.get(c)).filter((w): w is NonNullable<typeof w> => Boolean(w));

    // Fallback to the default trio when nothing resolved.
    if (!ordered.length) {
      const url = new URL(req.url);
      url.searchParams.set("wellCodes", "W-101,W-103,W-108");
      return GET(new NextRequest(url));
    }

    const wells: WellProgram[] = [];

    for (const w of ordered) {
      const isPlanned = w.isPlanned || w.type === "PLANNED" || w.status !== "DRILLED";
      const td = isPlanned ? (w.plannedDepthM ?? w.tdM ?? 3450) : w.tdM;
      const derivedAspects: string[] = [];

      // ---- casing ----
      let casingRows: CasingOut[];
      let casingSynthesized: boolean;
      if (w.casing.length > 0) {
        casingRows = w.casing.map((c) => ({
          sizeIn: c.sizeIn,
          weightLbFt: c.weightLbFt,
          grade: c.grade,
          shoeMdM: c.shoeMdM,
          shoeTvdM: c.shoeTvdM,
          cementTopM: c.cementTopM,
          synthesized: false,
        }));
        casingSynthesized = false;
      } else {
        casingRows = synthCasing(td);
        casingSynthesized = true;
        derivedAspects.push("casing program from deterministic design template");
      }

      // ---- mud ----
      let mudRows: MudOut[] = w.mudRecords.map((m) => ({
        mdFromM: m.mdFromM,
        mdToM: m.mdToM,
        system: m.system,
        weightPpg: m.weightPpg,
        pvCp: m.pvCp,
        ypLb100ft2: m.ypLb100ft2,
      }));
      if (!mudRows.length) {
        const siblings = await db.mudRecord.findMany({
          where: { well: { fieldId: w.fieldId, status: "DRILLED" } },
        });
        mudRows = synthMudComposite(
          siblings.map((m) => ({ midMd: (m.mdFromM + m.mdToM) / 2, system: m.system, weightPpg: m.weightPpg, pvCp: m.pvCp, yp: m.ypLb100ft2 })),
          td,
        );
        derivedAspects.push("mud schedule composited from same-field analog records");
      }
      const mudMaxPpg = mudRows.length ? Math.max(...mudRows.map((m) => m.weightPpg)) : 0;

      // ---- pore pressure / frac ----
      let pressureRows: PressureOut[];
      let pressureSynthesized: boolean;
      if (w.pressureData.length > 0) {
        pressureRows = w.pressureData.map((p) => ({ mdM: p.mdM, porePpg: p.porePpg, fracPpg: p.fracPpg, testType: p.testType }));
        pressureSynthesized = false;
      } else {
        const sib = await db.pressurePoint.findMany({
          where: { well: { fieldId: w.fieldId, status: "DRILLED" } },
          select: { mdM: true, porePpg: true, fracPpg: true },
        });
        pressureRows = synthPressureFromField(sib);
        pressureSynthesized = true;
        derivedAspects.push(`pore-pressure/frac window interpolated from ${sib.length} same-field analog test points`);
      }

      // ---- bit runs ----
      let bitRows: BitOut[];
      let bitsSynthesized: boolean;
      if (w.bits.length > 0) {
        bitRows = w.bits.map((b) => ({
          number: b.number,
          type: b.type,
          sizeIn: b.sizeIn,
          mdInM: b.mdInM,
          mdOutM: b.mdOutM,
          footageM: b.footageM,
          avgRopMph: b.avgRopMph,
          dullGrade: b.dullGrade,
        }));
        bitsSynthesized = false;
      } else {
        const allBits = await db.bitRun.findMany({
          where: { well: { fieldId: w.fieldId, status: "DRILLED" } },
          select: { sizeIn: true, avgRopMph: true },
        });
        const bySize = new Map<number, number[]>();
        for (const b of allBits) {
          const arr = bySize.get(b.sizeIn) ?? [];
          arr.push(b.avgRopMph);
          bySize.set(b.sizeIn, arr);
        }
        bitRows = synthBits(casingRows, bySize);
        bitsSynthesized = true;
        derivedAspects.push("bit run timeline projected from casing seats + analog median ROP per hole size");
      }

      wells.push({
        wellCode: w.code,
        name: w.name,
        fieldName: w.field.name,
        type: w.type,
        status: w.status,
        tdM: td,
        deviationType: w.deviationType,
        year: w.year,
        isPlanned,
        casing: casingRows,
        casingSynthesized,
        mud: mudRows,
        mudSynthesized: false,
        pressure: pressureRows,
        pressureSynthesized,
        bits: bitRows,
        bitsSynthesized,
        mudMaxPpg,
        casingCount: casingRows.length,
        bitCount: bitRows.length,
        derivedAspects,
      });
    }

    // ---------------- deterministic cross-well differences (real data only) ----------------
    const differences: Difference[] = [];
    const realWells = wells.filter((x) => !x.isPlanned);

    if (realWells.length >= 2) {
      // Total depth spread
      const tds = [...realWells].sort((a, b) => a.tdM - b.tdM);
      if (tds[tds.length - 1].tdM - tds[0].tdM > 10) {
        differences.push({
          metric: "Total depth spread",
          detail: `${Math.round(tds[tds.length - 1].tdM - tds[0].tdM)} m between ${tds[tds.length - 1].wellCode} (${Math.round(tds[tds.length - 1].tdM)} m) and ${tds[0].wellCode} (${Math.round(tds[0].tdM)} m).`,
        });
      }

      // Max mud-weight delta across compared wells
      const mudRank = [...realWells].sort((a, b) => a.mudMaxPpg - b.mudMaxPpg);
      if (mudRank[mudRank.length - 1].mudMaxPpg - mudRank[0].mudMaxPpg >= 0.05) {
        differences.push({
          metric: "Max mud weight delta",
          detail: `${r1(mudRank[mudRank.length - 1].mudMaxPpg - mudRank[0].mudMaxPpg)} ppg spread — ${mudRank[mudRank.length - 1].wellCode} tops out at ${r1(mudRank[mudRank.length - 1].mudMaxPpg)} ppg vs ${r1(mudRank[0].mudMaxPpg)} ppg in ${mudRank[0].wellCode}.`,
        });
      }

      // Casing-design deltas
      const counts = [...new Set(realWells.map((x) => x.casingCount))].sort((a, b) => a - b);
      if (counts.length === 1) {
        differences.push({
          metric: "Casing design",
          detail: `All compared wells use a consistent ${counts[0]}-string telescopic design.`,
        });
      } else {
        differences.push({
          metric: "Casing design",
          detail: `String counts span ${counts[0]}–${counts[counts.length - 1]} across the selection — review liner/tail-string choices below 1800 m before finalizing the planned design.`,
        });
      }

      // Largest ROP swing per bit size
      let bestSwing: { sizeIn: number; swing: number; hiWell: string; hiRop: number; loWell: string; loRop: number } | null = null;
      const sizes = new Set(realWells.flatMap((x) => x.bits.map((b) => b.sizeIn)));
      for (const size of sizes) {
        const perWell = realWells
          .map((x) => {
            const runs = x.bits.filter((b) => b.sizeIn === size);
            return runs.length ? { code: x.wellCode, rop: mean(runs.map((b) => b.avgRopMph)) } : null;
          })
          .filter((v): v is { code: string; rop: number } => v !== null);
        if (perWell.length < 2) continue;
        const sorted = [...perWell].sort((a, b) => a.rop - b.rop);
        const swing = sorted[sorted.length - 1].rop - sorted[0].rop;
        if (!bestSwing || swing > bestSwing.swing) {
          bestSwing = {
            sizeIn: size,
            swing,
            hiWell: sorted[sorted.length - 1].code,
            hiRop: sorted[sorted.length - 1].rop,
            loWell: sorted[0].code,
            loRop: sorted[0].rop,
          };
        }
      }
      if (bestSwing) {
        differences.push({
          metric: "Largest ROP swing per bit size",
          detail: `Ø${fmtBitSize(bestSwing.sizeIn)} runs swing ${r1(bestSwing.swing)} m/h (${bestSwing.hiWell} ${r1(bestSwing.hiRop)} → ${bestSwing.loWell} ${r1(bestSwing.loRop)} m/h) — biggest parametric gap in the selection.`,
        });
      }

      // Narrowest pore-frac window
      let narrowest: { code: string; win: number; mdM: number } | null = null;
      for (const x of realWells) {
        if (x.pressureSynthesized || !x.pressure.length) continue;
        for (const p of x.pressure) {
          const win = p.fracPpg - p.porePpg;
          if (!narrowest || win < narrowest.win) narrowest = { code: x.wellCode, win, mdM: p.mdM };
        }
      }
      if (narrowest) {
        differences.push({
          metric: "Narrowest pore↔frac window",
          detail: `${narrowest.code} shows only ${r1(narrowest.win)} ppg of margin at ${Math.round(narrowest.mdM)} m — schedule leak-off/LOT verification before entering this zone.`,
        });
      }
    }

    const plannedSel = wells.filter((x) => x.isPlanned);
    for (const p of plannedSel) {
      differences.push({
        metric: `${p.wellCode} provenance`,
        detail: p.derivedAspects.length
          ? `No drilled records exist yet — ${p.derivedAspects.join("; ")}. All values are decision-support placeholders pending actual surveys/tests.`
          : `${p.wellCode} carries no derived placeholders; it served as a reference column only.`,
      });
    }

    return NextResponse.json({
      wells,
      differences,
      classification: "HISTORICAL_DATA",
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return handleError(err);
  }
}
