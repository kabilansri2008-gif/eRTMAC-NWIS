"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Calculator, ChevronDown, Coins, Dices, History, Lock, Play, RotateCcw,
  Sigma, Timer, TriangleAlert, Zap,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AILabel, PageHeader, Panel, StatCard, StateBlock } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import { canEdit, fmtDate } from "@/components/views/dataops/bits";

// ---------------------------------------------------------------- types

interface PPoint { days: number; costUsd: number; costUsdMillions: number }

interface AnalogRow {
  wellCode: string;
  tdM: number;
  daysOnWell: number;
  nptHours: number;
  costProxy: number;
  metersPerDay: number;
  nptShare: number;
  distanceKm: number | null;
  liteScore: number;
  weight: number;
}

interface MonteCarlo {
  iterations: number;
  daysHistogram: Array<{ bucketStartDays: number; count: number }>;
  costHistogram: Array<{ bucketStartUsdMillions: number; count: number }>;
  sCurve: Array<{ p: number; days: number; costUsdMillions: number }>;
  p10: PPoint;
  p50: PPoint;
  p90: PPoint;
  expectedNptHours: number;
  probabilityOverrunVsP50: number;
  probabilityOfSevereOverrun: number;
}

interface PhaseRow {
  phase: string;
  pctOfDepth: number;
  mdFrom: number;
  mdTo: number;
  daysP50: number;
  costUsd: number;
  drivers: string[];
  methodology: string;
}

interface RunResponse {
  id: string;
  inputs: {
    plannedWellCode: string;
    tdM: number;
    rigDayRateUsd: number;
    contingencyPct: number;
    iterations: number;
    analogWellCodes: string[] | null;
  };
  analogs: AnalogRow[];
  distributions: {
    secRateSamplesN: number;
    learnedParams: Record<string, unknown>;
  };
  monteCarlo: MonteCarlo;
  phases: PhaseRow[];
  narrative: string[];
  simulationNotice: string;
}

interface HistoryItem {
  id: string;
  plannedWellCode: string;
  tdM: number;
  createdAt: string;
  createdBy: string;
  inputs: Partial<{ plannedWellCode: string; tdM: number; rigDayRateUsd: number; contingencyPct: number; iterations: number; analogWellCodes: string[] }>;
  results: Partial<{ p50: PPoint; p90: PPoint; iterations: number }>;
}

const TOOLTIP_STYLE = {
  background: "oklch(0.2 0.03 253 / 97%)",
  border: "1px solid oklch(1 0 0 / 12%)",
  borderRadius: 10,
  fontSize: 12,
} as const;

function fmtMM(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd)) return "—";
  return `$${(usd / 1e6).toFixed(2)}M`;
}

// =================================================================== VIEW

export default function CostEstimatorView() {
  const user = useApp((s) => s.user);
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const editor = canEdit(user);

  // ---- builder state ----
  const [tdM, setTdM] = React.useState(3450);
  const [rigDayRateUsd, setRigDayRateUsd] = React.useState(135000);
  const [contingencyPct, setContingencyPct] = React.useState(15);
  const [iterations, setIterations] = React.useState(4000);
  const [busy, setBusy] = React.useState(false);
  const [syncedFromPlanned, setSyncedFromPlanned] = React.useState(false);

  // ---- results ----
  const [result, setResult] = React.useState<RunResponse | null>(null);
  const [openPhase, setOpenPhase] = React.useState<number | null>(null);

  // ---- history ----
  const [history, setHistory] = React.useState<HistoryItem[] | null>(null);
  const [histLoading, setHistLoading] = React.useState(true);

  // sync the TD slider once with the planned well's stored depth (plannedDepthM/tdM)
  React.useEffect(() => {
    if (syncedFromPlanned || !plannedWellCode) return;
    let alive = true;
    api.get<{ profile: { tdM?: number; plannedDepthM?: number } }>(`/api/wells/${plannedWellCode}`)
      .then((res) => {
        if (!alive) return;
        const d = res.profile?.plannedDepthM ?? res.profile?.tdM;
        if (d && d >= 1000 && d <= 6000) setTdM(Math.round(d / 50) * 50);
      })
      .catch(() => undefined)
      .finally(() => { if (alive) setSyncedFromPlanned(true); });
    return () => { alive = false; };
  }, [plannedWellCode, syncedFromPlanned]);

  const loadHistory = React.useCallback(async () => {
    setHistLoading(true);
    try {
      const res = await api.get<{ items: HistoryItem[] }>("/api/cost-estimate");
      setHistory(res.items);
    } catch {
      /* history is non-fatal */
    } finally {
      setHistLoading(false);
    }
  }, []);

  React.useEffect(() => { void loadHistory(); }, [loadHistory]);

  async function run() {
    if (!editor || busy) return;
    const rate = Math.min(250_000, Math.max(40_000, Number(rigDayRateUsd) || 135_000));
    setBusy(true);
    try {
      const res = await api.post<RunResponse>("/api/cost-estimate", {
        plannedWellCode,
        tdM,
        rigDayRateUsd: rate,
        contingencyPct,
        iterations,
      });
      setResult(res);
      setOpenPhase(null);
      toast.success("Monte Carlo complete", { description: `${res.monteCarlo.iterations} iterations · P50 ${fmtMM(res.monteCarlo.p50.costUsd)} · ${res.analogs.length} analogs` });
      void loadHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Estimate failed.");
    } finally {
      setBusy(false);
    }
  }

  function prefill(item: HistoryItem) {
    const i = item.inputs ?? {};
    if (typeof i.tdM === "number") setTdM(i.tdM);
    if (typeof i.rigDayRateUsd === "number") setRigDayRateUsd(i.rigDayRateUsd);
    if (typeof i.contingencyPct === "number") setContingencyPct(i.contingencyPct);
    if (typeof i.iterations === "number") setIterations(i.iterations);
    toast.info(`Inputs prefilled from ${item.plannedWellCode} run (${fmtDate(item.createdAt)})`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const mc = result?.monteCarlo;
  const p90CostMM = mc?.p90.costUsdMillions ?? 0;

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Time & Cost Estimator"
        description="Monte Carlo AFE support: offset-analog distributions drive a seeded time/cost simulation for the planned well — built to frame contingency, not to replace it."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Time & Cost Estimator" }]}
        actions={
          mc ? (
            <Badge variant="outline" className="text-[9px] font-normal text-muted-foreground border-border mono-num">
              run {result?.id.slice(0, 8)} · {mc.iterations.toLocaleString()} iter
            </Badge>
          ) : undefined
        }
      />

      {/* ---------------- SIMULATION explainer strip ---------------- */}
      <div className="rounded-xl border border-amber-400/45 bg-amber-400/[0.07] px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <AILabel kind="SIMULATION" />
        <p className="text-[11.5px] leading-relaxed text-amber-100/90 flex-1 min-w-[240px]">
          <strong className="font-semibold">Deterministic Monte Carlo over offset-analog distributions — advisory only, not an authorization-for-expenditure.</strong>{" "}
          Identical inputs replay identical outputs (seeded PRNG); the demo dataset is synthetic and the model is a simplified band-rate/NPT/events engine.
        </p>
        <span className="mono-num text-[9.5px] text-amber-200/70 uppercase tracking-wider">mulberry32 · fnv1a seed</span>
      </div>

      {/* ---------------- builder + results ---------------- */}
      <div className="grid xl:grid-cols-3 gap-4 items-start">
        {/* ---------- builder card ---------- */}
        <Panel title="Estimate Builder" subtitle={`${plannedWellCode} · AFE support inputs`} className="xl:col-span-1">
          <div className="space-y-4">
            {!editor && (
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <Lock className="h-3 w-3 shrink-0" /> Read-only — Drilling Engineer role required to run estimates.
              </p>
            )}

            <div>
              <Label htmlFor="planned-well" className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Planned well</Label>
              <Input
                id="planned-well"
                value={plannedWellCode}
                readOnly
                aria-readonly
                className="mt-1 h-8 text-xs mono-num bg-secondary/30 cursor-not-allowed"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Total depth (MD)</span>
                <span className="mono-num text-xs font-semibold">{tdM.toLocaleString()} m</span>
              </div>
              <Slider
                value={[tdM]}
                min={1000}
                max={6000}
                step={50}
                onValueChange={(vals) => setTdM(vals[0])}
                disabled={!editor}
                aria-label="Total depth slider"
              />
              <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5 mono-num"><span>1,000 m</span><span>6,000 m</span></div>
              <p className="text-[9.5px] text-muted-foreground mt-1 flex items-center gap-1">
                <RotateCcw className="h-3 w-3" /> default synced from the planned well record
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Rig day rate ($/day)</span>
                <Input
                  type="number"
                  value={rigDayRateUsd}
                  min={40000}
                  max={250000}
                  step={1000}
                  disabled={!editor}
                  onChange={(e) => setRigDayRateUsd(Number(e.target.value))}
                  onBlur={() => setRigDayRateUsd((v) => Math.min(250_000, Math.max(40_000, Number(v) || 135_000)))}
                  className="h-7 w-[110px] px-2 text-right mono-num text-[11px]"
                  aria-label="Rig day rate in US dollars per day"
                />
              </div>
              <Slider
                value={[Math.min(250000, Math.max(40000, Number(rigDayRateUsd) || 135000))]}
                min={40000}
                max={250000}
                step={5000}
                onValueChange={(vals) => setRigDayRateUsd(vals[0])}
                disabled={!editor}
                aria-label="Rig day rate slider"
              />
              <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5 mono-num"><span>$40k/d</span><span>$250k/d</span></div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Contingency</span>
                <span className="mono-num text-xs font-semibold">{contingencyPct}%</span>
              </div>
              <Slider
                value={[contingencyPct]}
                min={0}
                max={40}
                step={1}
                onValueChange={(vals) => setContingencyPct(vals[0])}
                disabled={!editor}
                aria-label="Contingency percent slider"
              />
              <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5 mono-num"><span>0%</span><span>40%</span></div>
            </div>

            <details className="group rounded-xl border border-border/70 bg-secondary/25 px-3 py-2" open={false}>
              <summary className="cursor-pointer select-none text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground flex items-center justify-between">
                Advanced — iterations
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
              </summary>
              <div className="pt-2.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-muted-foreground">Simulation draws (server caps at 15,000)</span>
                  <span className="mono-num text-xs font-semibold">{iterations.toLocaleString()}</span>
                </div>
                <Slider
                  value={[iterations]}
                  min={1000}
                  max={10000}
                  step={500}
                  onValueChange={(vals) => setIterations(vals[0])}
                  disabled={!editor}
                  aria-label="Iteration count slider"
                />
              </div>
            </details>

            <Button
              size="sm"
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
              onClick={() => void run()}
              disabled={busy || !editor}
              title={editor ? "Run seeded Monte Carlo" : "Drilling Engineer role required"}
            >
              {busy ? <Dices className="h-4 w-4 mr-1.5 animate-pulse" /> : <Play className="h-4 w-4 mr-1.5" />}
              {busy ? "Simulating…" : "Run Estimate"}
            </Button>

            {/* analog source info line */}
            <div className="rounded-xl border border-border/60 bg-secondary/20 px-3 py-2.5">
              <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5">
                <Sigma className="h-3 w-3 opacity-60" /> Analog source {result ? `(${result.analogs.length})` : "(engine picks 8 same-field offsets)"}
              </p>
              {result ? (
                <div className="flex flex-wrap gap-1.5">
                  {result.analogs.map((a) => (
                    <button
                      key={a.wellCode}
                      type="button"
                      title={`${a.daysOnWell} d · ${fmtNumSafe(a.metersPerDay)} m/d · NPT ${a.nptHours} h${a.distanceKm != null ? ` · ${a.distanceKm} km` : ""} · proxy ${fmtNumSafe(a.costProxy)} $/m`}
                      onClick={() => navigateTo(`/app/well-intelligence?well=${a.wellCode}`)}
                      className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-400/[0.08] px-2 py-0.5 text-[10px] mono-num text-cyan-200 hover:bg-cyan-400/[0.16] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {a.wellCode}<span className="opacity-60">w{Math.round(a.weight * 100)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Similarity-lite selection: nearest in |ΔTD| plus haversine distance within the planned well&apos;s field. Chips appear here after your first run.
                </p>
              )}
              {result && (
                <p className="text-[9px] text-muted-foreground mt-1.5 mono-num">
                  rate evidence: {result.distributions.secRateSamplesN} bit-run samples
                </p>
              )}
            </div>
          </div>
        </Panel>

        {/* ---------- results area ---------- */}
        <div className="xl:col-span-2 space-y-4 min-w-0">
          {!mc ? (
            <Panel title="Results" subtitle="run an estimate to populate">
              <StateBlock
                kind="empty"
                title="No estimate yet"
                message="Set depth, day rate and contingency, then run the seeded Monte Carlo. The engine learns band rates and NPT share from drilled offsets before drawing distributions."
              />
            </Panel>
          ) : (
            <>
              {/* stat cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
                <StatCard label="P50 Days" value={mc.p50.days.toLocaleString()} sub={`P10 ${mc.p10.days} d · P90 ${mc.p90.days} d`} icon={<Timer className="h-4 w-4" />} tone="cyan" />
                <StatCard label="P50 Cost" value={fmtMM(mc.p50.costUsd)} sub={`@ ${result.inputs.rigDayRateUsd.toLocaleString()} $/d + ${result.inputs.contingencyPct}%`} icon={<Coins className="h-4 w-4" />} tone="default" />
                <StatCard label="P90 Cost" value={fmtMM(mc.p90.costUsd)} sub={`+${(((mc.p90.costUsd - mc.p50.costUsd) / Math.max(1, mc.p50.costUsd)) * 100).toFixed(0)}% vs P50`} icon={<TriangleAlert className="h-4 w-4" />} tone="amber" />
                <StatCard label="Prob Severe Overrun" value={`${mc.probabilityOfSevereOverrun}%`} sub={`days > P90 (${mc.p90.days} d)`} icon={<Zap className="h-4 w-4" />} tone={mc.probabilityOfSevereOverrun > 15 ? "red" : "green"} />
              </div>

              <Tabs defaultValue="scurve" className="min-w-0">
                <TabsList className="flex flex-wrap h-auto gap-1 mb-3">
                  <TabsTrigger value="scurve" className="text-xs">Cost S-Curve</TabsTrigger>
                  <TabsTrigger value="histogram" className="text-xs">Distribution</TabsTrigger>
                  <TabsTrigger value="phases" className="text-xs">Phases (P50)</TabsTrigger>
                  <TabsTrigger value="narrative" className="text-xs">Narrative</TabsTrigger>
                </TabsList>

                {/* ---------------- S-curve ---------------- */}
                <TabsContent value="scurve">
                  <Panel title="Cumulative Distribution — Cost vs Days" subtitle="P10→P90 spread across all simulated outcomes" actions={<AILabel kind="SIMULATION" />} dense>
                    <div className="p-3 space-y-1">
                      <div style={{ height: 340 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={mc.sCurve} margin={{ top: 14, right: 8, bottom: 8, left: 0 }}>
                            <defs>
                              <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.55} />
                                <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.05} />
                              </linearGradient>
                              <linearGradient id="daysGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.4} />
                                <stop offset="100%" stopColor="#fbbf24" stopOpacity={0.04} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                            <XAxis dataKey="p" tickLine={false} axisLine={false} fontSize={10} tickFormatter={(v: number) => `P${v}`} tickMargin={4} />
                            <YAxis yAxisId="cost" tickLine={false} axisLine={false} fontSize={10} width={46} tickFormatter={(v: number) => `$${Number(v).toFixed(0)}M`} />
                            <YAxis yAxisId="days" orientation="right" tickLine={false} axisLine={false} fontSize={10} width={42} tickFormatter={(v: number) => `${Math.round(Number(v))}d`} />
                            <Tooltip
                              contentStyle={TOOLTIP_STYLE}
                              formatter={(val: number | string, name: string): [string, string] =>
                                name === "Cost ($MM)"
                                  ? [`$${Number(val).toFixed(2)}M`, name]
                                  : name === "Days"
                                    ? [`${Number(val).toFixed(1)} d`, name]
                                    : [String(val), name]
                              }
                              labelFormatter={(p) => `Confidence level P${p}`}
                            />
                            {[mc.p10, mc.p50, mc.p90].map((pt, i) => {
                              const sRow = mc.sCurve.find((s) => Math.abs(s.days - pt.days) < 1e-6) ?? mc.sCurve[Math.min(i === 0 ? 0 : i === 1 ? 4 : 8, 8)];
                              return (
                                <ReferenceLine
                                  key={i}
                                  yAxisId="cost"
                                  x={sRow?.p}
                                  stroke={i === 0 ? "#34d399" : i === 1 ? "#22d3ee" : "#fb7185"}
                                  strokeDasharray="5 4"
                                  strokeWidth={i === 1 ? 1.8 : 1.2}
                                  label={{
                                    value: `P${i === 0 ? 10 : i === 1 ? 50 : 90}`,
                                    position: "top",
                                    fontSize: 10,
                                    fill: i === 0 ? "#34d399" : i === 1 ? "#22d3ee" : "#fb7185",
                                  }}
                                />
                              );
                            })}
                            <Area yAxisId="cost" type="monotone" dataKey="costUsdMillions" name="Cost ($MM)" stroke="#22d3ee" strokeWidth={2.2} fill="url(#costGrad)" isAnimationActive={false} />
                            <Area yAxisId="days" type="monotone" dataKey="days" name="Days" stroke="#fbbf24" strokeWidth={1.8} fill="url(#daysGrad)" isAnimationActive={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <p className="text-[9.5px] text-muted-foreground flex items-center gap-3 flex-wrap">
                        <span><span className="inline-block h-2 w-4 rounded-sm bg-cyan-400 align-middle" /> cost cumulative (left)</span>
                        <span><span className="inline-block h-2 w-4 rounded-sm bg-amber-400 align-middle" /> days cumulative (right)</span>
                        <span>P50 overrun risk ({`>`}115% of P50 days): <strong className="mono-num">{mc.probabilityOverrunVsP50}%</strong></span>
                      </p>
                    </div>
                  </Panel>
                </TabsContent>

                {/* ---------------- histogram ---------------- */}
                <TabsContent value="histogram">
                  <Panel title="Cost Distribution" subtitle={`${mc.iterations.toLocaleString()} draws · buckets in $MM`} actions={<AILabel kind="SIMULATION" />} dense>
                    <div className="p-3 space-y-1">
                      <div style={{ height: 320 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={mc.costHistogram} margin={{ top: 14, right: 8, bottom: 6, left: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                            <XAxis
                              dataKey="bucketStartUsdMillions"
                              tickLine={false} axisLine={false} fontSize={9.5}
                              tickFormatter={(v: number) => v.toFixed(1)}
                              label={{ value: "bucket start ($MM)", position: "insideBottom", offset: -4, fontSize: 10, fill: "rgb(148 163 184)", dy: 6 }}
                            />
                            <YAxis tickLine={false} axisLine={false} fontSize={10} width={44} tickFormatter={(v: number) => String(Math.round(Number(v)))} />
                            <Tooltip
                              cursor={{ fill: "rgba(34,211,238,0.06)" }}
                              contentStyle={TOOLTIP_STYLE}
                              formatter={(val: number | string): [string, string] => [`${val} runs`, "Frequency"]}
                              labelFormatter={(v) => `≥ $${Number(v).toFixed(2)}M`}
                            />
                            <ReferenceLine yAxisId={0} x={nearestBucket(mc.costHistogram, mc.p50.costUsdMillions)} stroke="#22d3ee" strokeDasharray="5 4" label={{ value: "P50", position: "top", fontSize: 10, fill: "#22d3ee" }} />
                            <ReferenceLine yAxisId={0} x={nearestBucket(mc.costHistogram, p90CostMM)} stroke="#fb7185" strokeDasharray="5 4" label={{ value: "P90", position: "top", fontSize: 10, fill: "#fb7185" }} />
                            <Bar dataKey="count" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                              {mc.costHistogram.map((entry) => (
                                <Cell
                                  key={entry.bucketStartUsdMillions}
                                  fill={entry.bucketStartUsdMillions >= p90CostMM ? "#fbbf24" : "#22d3ee"}
                                  fillOpacity={entry.bucketStartUsdMillions >= p90CostMM ? 0.85 : 0.28 + 0.55 * (entry.count / Math.max(...mc.costHistogram.map((c) => c.count)))}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <p className="text-[9.5px] text-muted-foreground">Bars beyond the P90 marker tint amber — the tail you budget contingency against.</p>
                    </div>
                  </Panel>
                </TabsContent>

                {/* ---------------- phases ---------------- */}
                <TabsContent value="phases">
                  <Panel title="P50 Phase Breakdown" subtitle="four 25%-TD bands · setup, NPT and event-days allocated by pace share" actions={<AILabel kind="AI_ANALYSIS" />} dense>
                    <ul className="divide-y divide-border/50">
                      {result.phases.map((ph, idx) => {
                        const maxDays = Math.max(...result.phases.map((x) => x.daysP50), 1);
                        const open = openPhase === idx;
                        return (
                          <li key={ph.phase} className="px-4 py-3 space-y-1.5">
                            <button type="button" className="w-full text-left group focus-visible:outline-none" onClick={() => setOpenPhase(open ? null : idx)} aria-expanded={open}>
                              <div className="flex items-center gap-2 flex-wrap">
                                <Calculator className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                                <span className="text-xs font-semibold flex items-center gap-2">
                                  {ph.phase}
                                  <Badge variant="secondary" className="mono-num text-[8.5px] font-normal">{ph.mdFrom.toLocaleString()}–{ph.mdTo.toLocaleString()} m</Badge>
                                </span>
                                <span className="ml-auto flex items-center gap-2">
                                  <AILabel kind="HISTORICAL_DATA" />
                                  <span className="mono-num text-sm font-bold text-cyan-300">{fmtMM(ph.costUsd)}</span>
                                  <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:text-foreground ${open ? "rotate-180" : ""}`} />
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2">
                                <div className="h-2.5 flex-1 rounded-full bg-secondary overflow-hidden">
                                  <div className="h-full rounded-full bg-gradient-to-r from-cyan-500/80 to-cyan-300/90" style={{ width: `${Math.max(4, (ph.daysP50 / maxDays) * 100)}%` }} />
                                </div>
                                <span className="mono-num text-[11px] shrink-0">{ph.daysP50.toFixed(1)} d</span>
                                <Badge variant="outline" className="text-[8.5px] font-normal text-muted-foreground border-border shrink-0">{ph.methodology}</Badge>
                              </div>
                            </button>
                            {open && (
                              <div className="pl-5 pt-0.5 space-y-1">
                                {ph.drivers.map((d, di) => (
                                  <p key={di} className="text-[10.5px] text-muted-foreground flex gap-1.5">
                                    <span className="text-cyan-300/80">▸</span>{d}
                                  </p>
                                ))}
                                <p className="text-[9px] text-muted-foreground pt-0.5 italic">Derived from HISTORICAL_DATA bit-run pace bands · distribution shape is modeled (SIMULATION).</p>
                              </div>
                            )}
                          </li>
                        );
                      })}
                      <li className="px-4 py-2.5 flex items-center justify-between text-[11px]" style={{ borderTop: "1px solid rgba(148,163,184,0.15)" }}>
                        <span className="uppercase tracking-wider text-muted-foreground text-[9.5px]">Σ phases ≈ P50 total</span>
                        <span className="mono-num font-bold">
                          {result.phases.reduce((s, p) => s + p.daysP50, 0).toFixed(1)} d · {fmtMM(result.phases.reduce((s, p) => s + p.costUsd, 0))}
                          <span className="text-[9px] text-muted-foreground font-normal ml-1.5">(vs P50 {fmtMM(mc.p50.costUsd)})</span>
                        </span>
                      </li>
                    </ul>
                  </Panel>
                </TabsContent>

                {/* ---------------- narrative ---------------- */}
                <TabsContent value="narrative">
                  <Panel title="Engine Narrative" subtitle="what the numbers are trying to tell you" actions={<AILabel kind="AI_ANALYSIS" />}>
                    <ol className="space-y-2.5">
                      {result.narrative.map((n, i) => (
                        <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed text-foreground/85">
                          <span className="mono-num grid place-items-center h-5 w-5 shrink-0 rounded-md bg-cyan-400/12 border border-cyan-400/30 text-cyan-200 text-[10px] font-bold">{i + 1}</span>
                          {n}
                        </li>
                      ))}
                    </ol>
                    <p className="mt-3 rounded-lg border border-border/60 bg-secondary/20 px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                      {result.simulationNotice} Expected NPT exposure: <span className="mono-num">{mc.expectedNptHours.toLocaleString()} h</span>.
                    </p>
                  </Panel>
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </div>

      {/* ---------------- history accordion ---------------- */}
      <Panel
        title="Recent Estimates"
        subtitle="last 12 saved runs · expand for P-bands, re-run pre-fills the builder"
        actions={<Button variant="outline" size="sm" onClick={() => void loadHistory()} disabled={histLoading}><History className={`h-3.5 w-3.5 mr-1.5 ${histLoading ? "animate-spin" : ""}`} /> Refresh</Button>}
      >
        {histLoading && !history ? (
          <StateBlock kind="loading" />
        ) : !history || history.length === 0 ? (
          <StateBlock kind="empty" title="No estimates saved yet" message="Your first run will appear here with its P10/P50/P90 summary." />
        ) : (
          <Accordion type="single" collapsible className="max-h-[420px] overflow-y-auto scrollbar-thin pr-1">
            {history.map((h) => (
              <AccordionItem key={h.id} value={h.id} className="border-border/40">
                <AccordionTrigger className="py-2.5 hover:no-underline text-xs">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 pr-2">
                    <span className="mono-num font-semibold">{h.plannedWellCode}</span>
                    <span className="text-[10px] text-muted-foreground mono-num">{h.tdM?.toLocaleString()} m · {h.results?.iterations?.toLocaleString() ?? "?"} iter</span>
                    {h.results?.p50 && <Badge variant="secondary" className="mono-num text-[9px] font-normal">P50 {h.results.p50.days} d · ${h.results.p50.costUsdMillions.toFixed(2)}M</Badge>}
                    {h.results?.p90 && <Badge variant="outline" className="mono-num text-[9px] font-normal border-amber-400/40 text-amber-200">P90 ${h.results.p90.costUsdMillions.toFixed(2)}M</Badge>}
                    <span className="text-[9.5px] text-muted-foreground mono-num ml-auto">{fmtDate(h.createdAt)} · {h.createdBy}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {Object.entries(h.inputs)
                      .filter(([k]) => k !== "analogWellCodes")
                      .map(([k, v]) => (
                        <Badge key={k} variant="outline" className="text-[9px] font-normal mono-num text-muted-foreground border-border">
                          {k}: {typeof v === "number" ? v.toLocaleString() : String(v)}
                        </Badge>
                      ))}
                    {(h.inputs.analogWellCodes ?? []).length > 0 && (
                      <Badge variant="outline" className="text-[9px] font-normal mono-num text-muted-foreground border-border">
                        analogs: {(h.inputs.analogWellCodes ?? []).join(", ")}
                      </Badge>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="ml-auto h-6 px-2 text-[10px]"
                      onClick={() => prefill(h)}
                      disabled={!editor}
                      title={editor ? "Copy these inputs into the builder" : "Engineer role required"}
                    >
                      <RotateCcw className="h-3 w-3 mr-1" /> Re-run → builder
                    </Button>
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </Panel>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}

function fmtNumSafe(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** Closest histogram bucket start to a percentile cost, so ReferenceLine lands on the category axis. */
function nearestBucket(hist: Array<{ bucketStartUsdMillions: number }>, target: number): number {
  if (!hist.length) return 0;
  let best = hist[0].bucketStartUsdMillions;
  for (const h of hist) {
    if (Math.abs(h.bucketStartUsdMillions - target) < Math.abs(best - target)) best = h.bucketStartUsdMillions;
  }
  return best;
}
