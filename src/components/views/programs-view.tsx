"use client";

import * as React from "react";
import {
  Layers3, Droplets, Activity, GaugeCircle, GitCompareArrows, ListChecks,
  ArrowRight, TriangleAlert, RefreshCw, ShieldAlert, Search, ChevronDown,
} from "lucide-react";
import {
  ResponsiveContainer, ComposedChart, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { PageHeader, Panel, StateBlock, AILabel } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/components/shared/api";
import { useApp } from "@/lib/store";
import { toast } from "sonner";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE, CHART_COLORS } from "@/lib/constants";

// ---------------------------------------------------------------- types

interface CasingSec {
  sizeIn: number;
  weightLbFt: string;
  grade: string;
  shoeMdM: number;
  shoeTvdM: number;
  cementTopM: number | null;
  synthesized: boolean;
}

interface MudInt {
  mdFromM: number;
  mdToM: number;
  system: string;
  weightPpg: number;
  pvCp: number | null;
  ypLb100ft2: number | null;
}

interface PressPt {
  mdM: number;
  porePpg: number;
  fracPpg: number;
  testType: string;
}

interface BitRunI {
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
  casing: CasingSec[];
  casingSynthesized: boolean;
  mud: MudInt[];
  mudSynthesized: boolean;
  pressure: PressPt[];
  pressureSynthesized: boolean;
  bits: BitRunI[];
  bitsSynthesized: boolean;
  mudMaxPpg: number;
  casingCount: number;
  bitCount: number;
  derivedAspects: string[];
}

interface ProgramsResponse {
  wells: WellProgram[];
  differences: Array<{ metric: string; detail: string }>;
  classification: string;
  disclaimer: string;
}

interface CatalogItem {
  code: string;
  name: string;
  type: string;
  status: string;
}

// ---------------------------------------------------------------- constants & utils

const MAX_WELLS = 6;
const TOP_ANALOGS = ["W-101", "W-103", "W-108"];

const SYSTEM_COLORS: Record<string, string> = {
  WBM: "#38bdf8",
  OBM: "#fbbf24",
  SBM: "#34d399",
  Brine: "#a78bfa",
};
const systemColor = (s: string) => SYSTEM_COLORS[s] ?? "oklch(1 0 0 / 35%)";

function fmtSize(sizeIn: number): string {
  const frac: Record<string, string> = {
    "13.375": "13-3/8",
    "9.625": "9-5/8",
    "17.5": "17-1/2",
    "12.25": "12-1/4",
    "8.5": "8-1/2",
    "6.625": "6-5/8",
  };
  return `${frac[String(sizeIn)] ?? String(sizeIn)}"`;
}

/** Mud weight of the interval containing depth d (null when outside records). */
function mudWeightAt(well: WellProgram, d: number): MudInt | null {
  for (const m of well.mud) {
    if (d >= m.mdFromM && d <= m.mdToM) return m;
  }
  return null;
}

// =================================================================== VIEW

export default function ProgramsView() {
  const plannedWellCode = useApp((s) => s.plannedWellCode);

  // ---- selection ----
  const [catalog, setCatalog] = React.useState<CatalogItem[]>([]);
  const [selected, setSelected] = React.useState<string[]>(TOP_ANALOGS);
  const [query, setQuery] = React.useState("");
  const [pickerOpen, setPickerOpen] = React.useState(false);

  // ---- data ----
  const [data, setData] = React.useState<ProgramsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [retryTick, setRetryTick] = React.useState(0);
  const selKey = selected.join(",");

  // ---- chart visibility (legend toggles) ----
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setHidden(new Set()), [selKey]);

  // ------------------------------------------------------------ loaders

  React.useEffect(() => {
    let alive = true;
    api.get<{ items: CatalogItem[] }>("/api/wells")
      .then((res) => {
        if (!alive) return;
        setCatalog(res.items.map((w) => ({ code: w.code, name: w.name, type: w.type, status: w.status })));
      })
      .catch(() => undefined); // selector is optional; main fetch shows errors
    return () => { alive = false; };
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ProgramsResponse>(`/api/programs?wellCodes=${encodeURIComponent(selKey || TOP_ANALOGS.join(","))}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load drilling programs.");
    } finally {
      setLoading(false);
    }
  }, [selKey]);

  React.useEffect(() => { void load(); }, [load, retryTick]);

  // ------------------------------------------------------------ selection helpers

  function toggleWell(code: string) {
    setSelected((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) {
          toast.error("At least one well must remain selected.");
          return prev;
        }
        return prev.filter((c) => c !== code);
      }
      if (prev.length >= MAX_WELLS) {
        toast.error(`Compare up to ${MAX_WELLS} wells at once.`);
        return prev;
      }
      return [...prev, code];
    });
  }

  const includePlanned = selected.includes(plannedWellCode);
  function setIncludePlanned(on: boolean) {
    setSelected((prev) => {
      if (on && !prev.includes(plannedWellCode)) {
        if (prev.length >= MAX_WELLS) {
          toast.error(`Compare up to ${MAX_WELLS} wells at once — remove one first.`);
          return prev;
        }
        return [...prev, plannedWellCode];
      }
      if (!on && prev.includes(plannedWellCode)) {
        if (prev.length === 1) {
          toast.error("At least one well must remain selected.");
          return prev;
        }
        return prev.filter((c) => c !== plannedWellCode);
      }
      return prev;
    });
  }

  function toggleVisible(code: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  // ------------------------------------------------------------ derived

  const wells = data?.wells ?? [];
  const visibleWells = wells.filter((w) => !hidden.has(w.wellCode));
  const anySynth = wells.some((w) => w.casingSynthesized || w.pressureSynthesized || w.bitsSynthesized);

  const maxTd = Math.max(1000, ...visibleWells.map((w) => w.tdM), ...wells.map((w) => w.tdM));
  const axisMax = Math.ceil(maxTd / 500) * 500;

  /** Union of all mud interval boundaries → shared step-line depth rows. */
  const mudRows = React.useMemo(() => {
    const depths = new Set<number>([0]);
    for (const w of visibleWells) for (const m of w.mud) { depths.add(m.mdFromM); depths.add(m.mdToM); }
    return [...depths].sort((a, b) => a - b).map((d) => {
      const row: { depth: number; [k: string]: number | null } = { depth: d };
      for (const w of visibleWells) row[`mw_${w.wellCode}`] = mudWeightAt(w, d)?.weightPpg ?? null;
      return row;
    });
  }, [data, hidden]);

  /** Pressure points merged on rounded depth keys so both series share an X axis. */
  const pressureData = React.useMemo(() => {
    const bins = new Map<number, { depth: number; [k: string]: number | null }>();
    const touch = (dRaw: number): { depth: number; [k: string]: number | null } => {
      const d = Math.round(dRaw / 25) * 25;
      let row = bins.get(d);
      if (!row) { row = { depth: d }; bins.set(d, row); }
      return row;
    };
    for (const w of visibleWells) {
      for (const p of w.pressure) {
        const row = touch(p.mdM);
        row[`p_${w.wellCode}`] = p.porePpg;
        row[`f_${w.wellCode}`] = p.fracPpg;
      }
    }
    return [...bins.values()].sort((a, b) => a.depth - b.depth);
  }, [data, hidden]);

  const minWindows = React.useMemo(
    () =>
      visibleWells.map((w) => {
        let best: { win: number; mdM: number } | null = null;
        for (const p of w.pressure) {
          const win = p.fracPpg - p.porePpg;
          if (!best || win < best.win) best = { win, mdM: p.mdM };
        }
        return { code: w.wellCode, synth: w.pressureSynthesized, win: best ? Math.round(best.win * 10) / 10 : null, mdM: best ? Math.round(best.mdM) : null };
      }),
    [wells, hidden],
  );

  const colorOf = React.useMemo(() => new Map(wells.map((w, i) => [w.wellCode, CHART_COLORS[i % CHART_COLORS.length]])), [wells]);

  // Unique casing sizes across the selection in ascending order → legend colors.
  const sizeColorMap = React.useMemo(() => {
    const sizes = [...new Set(visibleWells.flatMap((w) => w.casing.map((c) => c.sizeIn)))].sort((a, b) => a - b);
    return new Map(sizes.map((s, i) => [s, CHART_COLORS[i % CHART_COLORS.length]]));
  }, [wells, hidden]);

  const filteredCatalog = catalog
    .filter((w) => !query || w.code.toLowerCase().includes(query.toLowerCase()) || w.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 24);

  // ------------------------------------------------------------ chart tooltip content

  interface TipProps {
    active?: boolean;
    label?: string | number;
    payload?: Array<{ dataKey?: string | number; value?: number | null; payload?: Record<string, unknown> }>;
  }

  function MudTip({ active, label, payload }: TipProps) {
    if (!active || !payload?.length) return null;
    const depth = Number(label ?? (payload[0]?.payload as { depth?: number })?.depth ?? 0);
    return (
      <div className="rounded-lg border border-border/70 bg-background/95 backdrop-blur px-3 py-2 shadow-xl text-[11px]">
        <p className="font-semibold text-foreground/90 mb-1 mono-num">{depth} m MD</p>
        <div className="space-y-1">
          {payload.map((p) => {
            const code = String(p.dataKey ?? "").replace(/^mw_/, "");
            const well = visibleWells.find((w) => w.wellCode === code);
            const seg = well ? mudWeightAt(well, depth) : null;
            return (
              <p key={String(p.dataKey)} className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorOf.get(code) }} />
                <span className="mono-num font-medium">{code}</span>
                <span className="text-muted-foreground">
                  {seg ? `${seg.weightPpg.toFixed(1)} ppg · ${seg.system} (${seg.mdFromM}–${seg.mdToM} m)` : "—"}
                </span>
              </p>
            );
          })}
        </div>
      </div>
    );
  }

  function PressureTip({ active, label, payload }: TipProps) {
    if (!active || !payload?.length) return null;
    const byCode = new Map<string, { pore?: number; frac?: number }>();
    for (const p of payload) {
      const key = String(p.dataKey ?? "");
      const code = key.slice(2);
      const cur = byCode.get(code) ?? {};
      if (key.startsWith("p_")) cur.pore = p.value ?? undefined;
      else cur.frac = p.value ?? undefined;
      byCode.set(code, cur);
    }
    return (
      <div className="rounded-lg border border-border/70 bg-background/95 backdrop-blur px-3 py-2 shadow-xl text-[11px]">
        <p className="font-semibold text-foreground/90 mb-1 mono-num">{label} m MD</p>
        <div className="space-y-1">
          {[...byCode.entries()].map(([code, v]) => (
            <p key={code} className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorOf.get(code) }} />
              <span className="mono-num font-medium">{code}</span>
              <span className="mono-num text-muted-foreground">pore {v.pore != null ? v.pore.toFixed(1) : "—"} · frac {v.frac != null ? v.frac.toFixed(1) : "—"} ppg</span>
            </p>
          ))}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------ render

  const tooltipStyle = { background: "transparent", border: "none", padding: 0, boxShadow: "none" } as const;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Drilling Programs Comparison"
        description="Side-by-side casing design, mud program, bit runs and pore-pressure regimes with deterministic deltas across the selection."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Drilling Programs" }]}
        actions={<AILabel kind="HISTORICAL_DATA" />}
      />

      {/* ---- Well selector row ---- */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-center gap-3">
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-2 text-xs min-w-[210px] justify-between">
              <span className="flex items-center gap-2 truncate">
                <ListChecks className="h-3.5 w-3.5 text-primary/80" />
                {selected.length} well{selected.length > 1 ? "s" : ""}: {selected.join(", ")}
              </span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-3 space-y-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/70" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search code or name…" className="h-8 pl-8 text-xs" />
            </div>
            <div className="max-h-64 overflow-y-auto scrollbar-thin rounded-md border border-border/50 divide-y divide-border/30">
              {filteredCatalog.length === 0 && <p className="text-[11px] text-muted-foreground p-3">No wells match.</p>}
              {filteredCatalog.map((w) => (
                <label
                  key={w.code}
                  className="flex items-center gap-2.5 px-2.5 py-2 cursor-pointer hover:bg-secondary/40 transition-colors"
                >
                  <Checkbox checked={selected.includes(w.code)} onCheckedChange={() => toggleWell(w.code)} aria-label={`Select ${w.code}`} />
                  <span className="mono-num text-xs font-semibold">{w.code}</span>
                  <span className="text-[11px] text-muted-foreground truncate flex-1">{w.name}</span>
                  {(w.type === "PLANNED" || w.status !== "DRILLED") && <Badge className="text-[9px] h-4 px-1 bg-cyan-400/15 text-cyan-200 border-cyan-400/25">PLANNED</Badge>}
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        <Button variant="secondary" size="sm" className="h-9 text-xs" onClick={() => setSelected(TOP_ANALOGS)}>
          Top Analogs
        </Button>

        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
          <Switch checked={includePlanned} onCheckedChange={setIncludePlanned} aria-label="Include planned well" />
          Include Planned <span className="mono-num text-cyan-200">{plannedWellCode}</span>
        </label>

        <span className="ml-auto text-[10.5px] text-muted-foreground">max {MAX_WELLS} wells · keep ≥1 selected</span>
      </div>

      {/* ---- Body ---- */}
      {loading && !data ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4" role="status" aria-busy="true">
          <div className="glass-panel rounded-xl p-5 h-[380px] shimmer bg-secondary/20 xl:col-span-2" />
          <div className="glass-panel rounded-xl p-5 h-[300px] shimmer bg-secondary/20" />
          <div className="glass-panel rounded-xl p-5 h-[300px] shimmer bg-secondary/20" />
        </div>
      ) : error && !data ? (
        <StateBlock
          kind="error"
          title="Could not load programs"
          message={error}
          action={
            <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setRetryTick((t) => t + 1)}>
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </Button>
          }
        />
      ) : data && wells.length === 0 ? (
        <StateBlock kind="empty" title="No wells resolved" message="Adjust the selection and try again." />
      ) : data ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {/* ================= CASING SCHEMATICS (full width) ================= */}
          <Panel
            className="xl:col-span-2"
            title="Casing Schematics"
            subtitle={`Telescopic strings to scale against a shared ${axisMax} m depth axis — hover a section for grade · weight · shoe`}
            actions={<AILabel kind={anySynth ? "SIMULATION" : "HISTORICAL_DATA"} />}
            dense
          >
            <div className="overflow-x-auto scrollbar-thin px-4 pt-3 pb-1">
              <svg viewBox={`0 0 ${220 + visibleWells.length * 170} 600`} preserveAspectRatio="xMidYMid meet" className="min-w-[520px]" role="img" aria-label="Casing schematic comparison">
                {(() => {
                  const leftPad = 56;
                  const colW = 170;
                  const topPad = 46;
                  const botPad = 26;
                  const plotH = 600 - topPad - botPad;
                  const yFor = (md: number) => topPad + (Math.min(md, axisMax) / axisMax) * plotH;

                  // depth grid + labels
                  const ticks: Array<number> = [];
                  for (let t = 0; t <= axisMax; t += 500) ticks.push(t);

                  return (
                    <>
                      {ticks.map((t) => (
                        <g key={t}>
                          <line x1={leftPad} y1={yFor(t)} x2={leftPad + visibleWells.length * colW} y2={yFor(t)} stroke="oklch(1 0 0 / 7%)" strokeWidth={1} />
                          <text x={leftPad - 8} y={yFor(t) + 3.5} textAnchor="end" fontSize={10} fill="oklch(1 0 0 / 45%)" className="mono-num">{t}</text>
                        </g>
                      ))}
                      <text x={14} y={topPad - 18} fontSize={10} fill="oklch(1 0 0 / 55%)">Depth (m)</text>

                      {visibleWells.map((well, ci) => {
                        const cx = leftPad + ci * colW + colW / 2;
                        const barMax = colW * 0.62; // max pixel width for conductor (~Ø30")
                        const planCol = well.isPlanned;
                        return (
                          <g key={well.wellCode}>
                            {/* column header */}
                            <text x={cx} y={topPad - 22} textAnchor="middle" fontSize={12} fontWeight={700} fill={planCol ? "#67e8f9" : "oklch(1 0 0 / 78%)"} className="mono-num">
                              {well.wellCode}{planCol ? " ◆" : ""}
                            </text>
                            <text x={cx} y={topPad - 8} textAnchor="middle" fontSize={9} fill="oklch(1 0 0 / 40%)">
                              {planCol ? `PLANNED · SYNTHESIZED · TD ${well.tdM} m` : `TD ${well.tdM} m`}
                            </text>
                            {planCol && (
                              <text x={cx + colW * 0.28} y={yFor(well.tdM * 0.72)} fontSize={11} fontWeight={700} fill="oklch(1 0 0 / 16%)" textAnchor="middle" transform={`rotate(-90 ${cx + colW * 0.28} ${yFor(well.tdM * 0.72)})`} letterSpacing={3}>
                                SYNTHESIZED
                              </text>
                            )}

                            {/* telescopic sections */}
                            {well.casing.map((sec, si) => {
                              const prevShoe = si === 0 ? 0 : well.casing[si - 1].shoeMdM;
                              const yTop = yFor(prevShoe);
                              const yBot = yFor(sec.shoeMdM);
                              const w = Math.min(barMax, sec.sizeIn * (barMax / 30));
                              const color = sizeColorMap.get(sec.sizeIn) ?? CHART_COLORS[si % CHART_COLORS.length];
                              const labelRight = cx + w / 2 + 8;
                              const flip = labelRight + 92 > leftPad + visibleWells.length * colW;
                              return (
                                <g key={`${well.wellCode}-${si}`} role="group">
                                  <title>{`${fmtSize(sec.sizeIn)} ${sec.grade} · ${sec.weightLbFt} lb/ft · shoe ${sec.shoeMdM} m MD / ${sec.shoeTvdM} m TVD · cement top ${sec.cementTopM ?? 0} m`}</title>
                                  <rect
                                    x={cx - w / 2}
                                    y={yTop}
                                    width={w}
                                    height={Math.max(2, yBot - yTop)}
                                    fill={color}
                                    fillOpacity={planCol ? 0.42 : 0.82}
                                    stroke={planCol ? "#22d3ee" : "oklch(0.15 0.02 250 / 65%)"}
                                    strokeWidth={planCol ? 1.4 : 1}
                                    strokeDasharray={planCol ? "4 3" : undefined}
                                    rx={1.5}
                                  />
                                  {/* cement-top dashed mark */}
                                  {sec.cementTopM != null && yFor(sec.cementTopM) > yTop + 2 && (
                                    <line x1={cx - w / 2} y1={yFor(sec.cementTopM)} x2={cx + w / 2} y2={yFor(sec.cementTopM)} stroke="oklch(1 0 0 / 70%)" strokeWidth={1} strokeDasharray="3 3" />
                                  )}
                                  {/* shoe tick + label */}
                                  <line x1={cx - w / 2 - 6} y1={yBot} x2={cx + w / 2 + 6} y2={yBot} stroke="oklch(1 0 0 / 45%)" strokeWidth={1} />
                                  <text
                                    x={flip ? cx - w / 2 - 8 : cx + w / 2 + 8}
                                    y={yBot + 3}
                                    textAnchor={flip ? "end" : "start"}
                                    fontSize={9}
                                    fill="oklch(1 0 0 / 60%)"
                                    className="mono-num"
                                  >
                                    {fmtSize(sec.sizeIn)} · {sec.shoeMdM} m
                                  </text>
                                </g>
                              );
                            })}
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>

            {/* size legend */}
            <div className="px-4 pb-4 pt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] text-muted-foreground">
              {[...sizeColorMap.entries()].map(([size, color]) => (
                <span key={size} className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
                  Ø{fmtSize(size)}
                </span>
              ))}
              <span className="ml-auto inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-cyan-300 bg-cyan-400/20" /> dashed = synthesized program</span>
            </div>
          </Panel>

          {/* ================= MUD PROGRAM ================= */}
          <Panel
            title="Mud Program"
            subtitle="Weight lines (ppg) vs depth — click legend chips to toggle wells"
            actions={<AILabel kind="HISTORICAL_DATA" />}
            dense
          >
            <div className="px-3 pt-3">
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={mudRows} margin={{ top: 4, right: 12, bottom: 4, left: -18 }}>
                  <CartesianGrid stroke="oklch(1 0 0 / 7%)" vertical={false} />
                  <XAxis dataKey="depth" type="number" domain={[0, axisMax]} tickFormatter={(v: number) => `${v}`} tick={{ fontSize: 10, fill: "oklch(1 0 0 / 45%)" }} stroke="oklch(1 0 0 / 20%)" />
                  <YAxis domain={[8, 18]} tick={{ fontSize: 10, fill: "oklch(1 0 0 / 45%)" }} stroke="oklch(1 0 0 / 20%)" />
                  <Tooltip content={<MudTip />} contentStyle={tooltipStyle} cursor={{ stroke: "oklch(1 0 0 / 15%)" }} />
                  {visibleWells.map((w) => (
                    <Line
                      key={w.wellCode}
                      dataKey={`mw_${w.wellCode}`}
                      type="stepAfter"
                      stroke={colorOf.get(w.wellCode)}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>

              {/* clickable legend chips */}
              <div className="flex flex-wrap gap-2 mt-1.5 px-1">
                {wells.map((w) => {
                  const off = hidden.has(w.wellCode);
                  return (
                    <button
                      key={w.wellCode}
                      type="button"
                      onClick={() => toggleVisible(w.wellCode)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] transition-opacity ${off ? "opacity-35" : ""}`}
                      style={{ borderColor: colorOf.get(w.wellCode), color: colorOf.get(w.wellCode) }}
                      aria-pressed={!off}
                    >
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorOf.get(w.wellCode) }} />
                      {w.wellCode}
                    </button>
                  );
                })}
              </div>

              {/* system share bars */}
              <div className="mt-3 space-y-1.5 pb-4">
                {visibleWells.map((w) => {
                  const totalFootage = w.mud.reduce((s, m) => s + Math.max(0, m.mdToM - m.mdFromM), 0) || 1;
                  return (
                    <div key={w.wellCode} className="flex items-center gap-2 text-[10px]">
                      <span className="mono-num w-11 text-right text-muted-foreground shrink-0">{w.wellCode}</span>
                      <div className="flex flex-1 h-3 rounded overflow-hidden bg-secondary/40" role="img" aria-label={`${w.wellCode} mud system share`}>
                        {w.mud.map((m, i) => (
                          <div
                            key={i}
                            className="h-full first:rounded-l last:rounded-r"
                            style={{ width: `${((m.mdToM - m.mdFromM) / totalFootage) * 100}%`, background: systemColor(m.system), opacity: 0.85 }}
                            title={`${m.system} · ${m.mdFromM}–${m.mdToM} m · ${m.weightPpg.toFixed(1)} ppg`}
                          />
                        ))}
                      </div>
                      <span className="w-44 shrink-0 truncate text-muted-foreground">
                        {w.mud.map((m) => `${m.system}`).filter((v, i, arr) => arr.indexOf(v) === i).join("/")}
                      </span>
                    </div>
                  );
                })}
                <p className="text-[9.5px] text-muted-foreground pt-0.5">
                  Bars show interval share per system ({Object.keys(SYSTEM_COLORS).join(" / ")}) · hover segments for weights.
                </p>
              </div>
            </div>
          </Panel>

          {/* ================= PORE PRESSURE & FRAC OVERLAY ================= */}
          <Panel
            title="Pore Pressure & Frac Overlay"
            subtitle="Solid = pore · dashed = frac gradient (ppg) · dotted = field-interpolated"
            actions={<AILabel kind="HISTORICAL_DATA" />}
            dense
          >
            <div className="px-3 pt-3">
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={pressureData} margin={{ top: 4, right: 12, bottom: 4, left: -18 }}>
                  <CartesianGrid stroke="oklch(1 0 0 / 7%)" vertical={false} />
                  <XAxis dataKey="depth" type="number" domain={["dataMin", axisMax]} tick={{ fontSize: 10, fill: "oklch(1 0 0 / 45%)" }} tickFormatter={(v: number) => `${v}`} stroke="oklch(1 0 0 / 20%)" />
                  <YAxis domain={[8, 18]} tick={{ fontSize: 10, fill: "oklch(1 0 0 / 45%)" }} stroke="oklch(1 0 0 / 20%)" />
                  <Tooltip content={<PressureTip />} contentStyle={tooltipStyle} cursor={{ stroke: "oklch(1 0 0 / 15%)" }} />
                  {visibleWells.flatMap((w) => [
                    <Line
                      key={`p_${w.wellCode}`}
                      dataKey={`p_${w.wellCode}`}
                      type="monotone"
                      stroke={colorOf.get(w.wellCode)}
                      strokeWidth={2}
                      strokeDasharray={w.pressureSynthesized ? "1.5 4.5" : undefined}
                      strokeLinecap="round"
                      dot={false}
                      connectNulls
                    />,
                    <Line
                      key={`f_${w.wellCode}`}
                      dataKey={`f_${w.wellCode}`}
                      type="monotone"
                      stroke={colorOf.get(w.wellCode)}
                      strokeWidth={1.6}
                      strokeDasharray={w.pressureSynthesized ? "1.5 4.5" : "6 4"}
                      opacity={0.75}
                      dot={false}
                      connectNulls
                    />,
                  ])}
                </LineChart>
              </ResponsiveContainer>

              {/* narrowest-window badges */}
              <div className="flex flex-wrap gap-2 px-1 pt-1.5 pb-4">
                {minWindows.filter((m) => m.win != null).map((m) => (
                  <Badge
                    key={m.code}
                    variant="outline"
                    className={`text-[10px] gap-1 ${m.synth ? "border-amber-400/30 text-amber-200" : "border-border/60 text-foreground/80"}`}
                  >
                    <GaugeCircle className="h-3 w-3" />
                    <span className="mono-num">{m.code}</span> · min window {m.win} ppg @ {m.mdM} m{m.synth ? " (interp)" : ""}
                  </Badge>
                ))}
                <p className="w-full text-[9.5px] text-muted-foreground">
                  Dotted variants are interpolated from same-field analog tests (planned wells have no recorded pressure measurements yet).
                </p>
              </div>
            </div>
          </Panel>

          {/* ================= BIT RUN TIMELINE ================= */}
          <Panel
            title="Bit Run Timeline"
            subtitle="Horizontal extent = footage share of TD · inner label Ø hole size · bit type"
            actions={<AILabel kind={wells.some((w) => w.bitsSynthesized) ? "SIMULATION" : "HISTORICAL_DATA"} />}
            dense
          >
            <div className="p-4 space-y-3">
              {visibleWells.map((w) => {
                const counts = new Map<string, number>();
                for (const b of w.bits) counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
                const avgRop = w.bits.length ? w.bits.reduce((s, b) => s + b.avgRopMph, 0) / w.bits.length : 0;
                return (
                  <div key={w.wellCode} className="space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="mono-num text-xs font-semibold" style={{ color: colorOf.get(w.wellCode) }}>{w.wellCode}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {w.bits.length} runs · {[...counts.entries()].map(([t, n]) => `${n}× ${t.replace("_", "-")}`).join(" · ")} · avg ROP {avgRop.toFixed(1)} m/h
                      </span>
                    </div>
                    <div className="relative h-7 rounded bg-secondary/30 border border-border/40 overflow-hidden" role="img" aria-label={`${w.wellCode} bit runs over depth`}>
                      {w.bits.map((b) => {
                        const left = (b.mdInM / axisMax) * 100;
                        const width = Math.max(((b.mdOutM - b.mdInM) / axisMax) * 100, 1.2);
                        return (
                          <div
                            key={`${b.number}`}
                            className="absolute top-0 bottom-0 flex items-center overflow-hidden cursor-default"
                            style={{
                              left: `${left}%`,
                              width: `${width}%`,
                              background: CHART_COLORS[(b.number - 1) % CHART_COLORS.length],
                              opacity: 0.88,
                              borderRadius: 3,
                              marginInline: "0.5px",
                            }}
                            title={`#${b.number} Ø${fmtSize(b.sizeIn)} ${b.type.replace("_", "-")} · ${b.mdInM}–${b.mdOutM} m (${Math.round(b.footageM)} m) · avg ROP ${b.avgRopMph.toFixed(1)} m/h${b.dullGrade ? ` · dull ${b.dullGrade}` : ""}${w.bitsSynthesized ? " · SYNTHESIZED" : ""}`}
                          >
                            <span className="pl-1 pr-0.5 whitespace-nowrap text-[8.5px] font-semibold text-[#08101e]/85 tracking-tight">
                              Ø{fmtSize(b.sizeIn)} {b.type.replace("_", "-")}
                            </span>
                          </div>
                        );
                      })}
                      <span className="absolute inset-y-0 right-1 flex items-center text-[8.5px] text-muted-foreground/60 pointer-events-none">{axisMax} m</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* ================= DIFFERENCES & INSIGHTS ================= */}
          <Panel
            title="Differences & Insights"
            subtitle="Deterministic cross-well analysis over real recorded data only"
            actions={<AILabel kind="AI_ANALYSIS" />}
            dense
          >
            <div className="p-4 space-y-2.5">
              {data.differences.length === 0 ? (
                <StateBlock kind="empty" title="Nothing to compare yet" message="Select at least two drilled wells to compute deltas." />
              ) : (
                <ul className="space-y-2">
                  {data.differences.map((d, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs leading-relaxed">
                      <ArrowRight className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary/70" />
                      <span className="min-w-0">
                        <span className="font-semibold text-foreground/95">{d.metric}</span>{" "}
                        <AILabel kind="AI_ANALYSIS" className="mx-1 align-middle" />{" "}
                        <span className="text-muted-foreground">{d.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {anySynth && (
                <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 flex gap-2.5 mt-3">
                  <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0 text-amber-300" />
                  <div className="text-[11px] leading-relaxed text-amber-100/90">
                    <p className="font-semibold mb-0.5">Simulated aspects included in this comparison</p>
                    <ul className="list-disc list-inside space-y-0.5 text-amber-100/75">
                      {wells.filter((w) => w.casingSynthesized || w.pressureSynthesized || w.bitsSynthesized).map((w) => (
                        <li key={w.wellCode}>
                          <span className="mono-num">{w.wellCode}</span>: {" "}
                          {[w.casingSynthesized && "casing template", w.pressureSynthesized && "interpolated pore/frac window", w.bitsSynthesized && "projected bit runs"]
                            .filter(Boolean)
                            .join(", ")}.
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>
      ) : null}

      <footer className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed flex gap-2">
        <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground/70" />
        <span>{DEMO_DATA_NOTICE} {AI_DISCLAIMER}</span>
      </footer>
    </div>
  );
}
