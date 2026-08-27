"use client";

import * as React from "react";
import {
  Award, ChevronUp, Crown, Flag, Gauge, GitCompareArrows, Medal,
  Timer, ThumbsDown, ThumbsUp, TrendingDown, Trophy,
} from "lucide-react";
import {
  CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ReferenceLine,
  Bar, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";
import { AILabel, PageHeader, Panel, StatCard, StateBlock, RiskChip, riskColor } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";

// ---------------------------------------------------------------- types

interface ParamMeans {
  ropMph?: number;
  wobKlb?: number;
  rpm?: number;
  mudWeightPpg?: number;
  sppPsi?: number;
  torqueKlbFt?: number;
}

interface FleetRow {
  wellCode: string;
  name: string;
  fieldName: string;
  year: number;
  spudDate: string;
  tdM: number;
  deviationType: string;
  riskLevel: string;
  daysOnWell: number;
  metersPerDay: number;
  avgRopMph: number | null;
  nptHours: number;
  nptPct: number;
  eventsCount: number;
  criticalEvents: number;
  costPerMeterUsd: number;
  perfScore: number;
  percentile: number;
  flags: string[];
  paramMeans: ParamMeans;
}

interface QuadrantPoint { wellCode: string; x: number; y: number; z: number; riskLevel: string }

interface Medians {
  daysOnWell: number;
  metersPerDay: number;
  avgRopMph: number | null;
  nptPct: number;
  costPerMeterUsd: number;
  paramMeans: ParamMeans;
}

interface BenchResponse {
  scope: { fieldId: string; fieldName: string; wellsRanked: number };
  fleet: FleetRow[];
  medians: Medians;
  learningCurve: Array<{ year: number; medianDays: number; medianMpD: number; wells: number }>;
  quadrants: QuadrantPoint[];
  correlations: { nptVsCost: number | null; ropVsDays: number | null };
  insights: string[];
  meta: Record<string, string>;
}

interface FieldRow { id: string; code: string; name: string; wellCount: number }

// ---------------------------------------------------------------- helpers

const SORTS = [
  { key: "PERF_DESC", label: "Best composite score", dir: "highest perfScore first" },
  { key: "DAYS_ASC", label: "Fewest days on well", dir: "fastest wells first" },
  { key: "MPD_DESC", label: "Most meters per day", dir: "pace first" },
  { key: "ROP_DESC", label: "Highest weighted ROP", dir: "bit-rate first" },
  { key: "NPT_ASC", label: "Lowest NPT share", dir: "most reliable first" },
  { key: "COST_ASC", label: "Lowest cost per meter", dir: "cheapest first" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

function sortFleet(fleet: FleetRow[], key: SortKey): FleetRow[] {
  const arr = [...fleet];
  switch (key) {
    case "DAYS_ASC": return arr.sort((a, b) => a.daysOnWell - b.daysOnWell || b.perfScore - a.perfScore);
    case "MPD_DESC": return arr.sort((a, b) => b.metersPerDay - a.metersPerDay || b.perfScore - a.perfScore);
    case "ROP_DESC": return arr.sort((a, b) => (b.avgRopMph ?? 0) - (a.avgRopMph ?? 0) || b.perfScore - a.perfScore);
    case "NPT_ASC": return arr.sort((a, b) => a.nptPct - b.nptPct || b.perfScore - a.perfScore);
    case "COST_ASC": return arr.sort((a, b) => a.costPerMeterUsd - b.costPerMeterUsd || b.perfScore - a.perfScore);
    default: return arr.sort((a, b) => b.perfScore - a.perfScore || a.wellCode.localeCompare(b.wellCode));
  }
}

const FLAG_TONE: Record<string, string> = {
  TOP_QUARTILE: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  BOTTOM_QUARTILE: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  HIGH_NPT: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  FAST_RIG: "border-cyan-400/40 bg-cyan-400/10 text-cyan-200",
};

const TOOLTIP_STYLE = {
  background: "oklch(0.2 0.03 253 / 97%)",
  border: "1px solid oklch(1 0 0 / 12%)",
  borderRadius: 10,
  fontSize: 12,
} as const;

const PARAM_ROWS: Array<{ key: keyof ParamMeans | "nptPct"; label: string; unit: string; betterWhenLower: boolean | null }> = [
  { key: "nptPct", label: "NPT share", unit: "%", betterWhenLower: true },
  { key: "ropMph", label: "ROP", unit: "mph", betterWhenLower: false },
  { key: "wobKlb", label: "WOB", unit: "klb", betterWhenLower: null },
  { key: "rpm", label: "RPM", unit: "rpm", betterWhenLower: null },
  { key: "mudWeightPpg", label: "Mud weight", unit: "ppg", betterWhenLower: null },
  { key: "sppPsi", label: "SPP", unit: "psi", betterWhenLower: null },
  { key: "torqueKlbFt", label: "Torque", unit: "klb·ft", betterWhenLower: true },
];

interface ScatterPointProps { cx?: number; cy?: number; payload?: QuadrantPoint & { r: number } }

// =================================================================== VIEW

export default function BenchmarkingView() {
  const currentFieldId = useApp((s) => s.currentFieldId);

  const [scope, setScope] = React.useState<string>(currentFieldId ?? "ALL");
  const [sortKey, setSortKey] = React.useState<SortKey>("PERF_DESC");
  const [fields, setFields] = React.useState<FieldRow[]>([]);
  const [data, setData] = React.useState<BenchResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);

  // keep the field selector aligned with the workspace scope when it changes externally
  React.useEffect(() => {
    setScope(currentFieldId ?? "ALL");
  }, [currentFieldId]);

  const loadFields = React.useCallback(async () => {
    try {
      const res = await api.get<{ fields: FieldRow[] }>("/api/fields");
      setFields(res.fields);
    } catch {
      /* non-fatal — selector simply shows All Fields */
    }
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelected(null);
    try {
      const qs = scope !== "ALL" ? `?fieldId=${encodeURIComponent(scope)}` : "";
      const res = await api.get<BenchResponse>(`/api/benchmarking${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load benchmarking data.");
    } finally {
      setLoading(false);
    }
  }, [scope]);

  React.useEffect(() => { void loadFields(); }, [loadFields]);
  React.useEffect(() => { void load(); }, [load]);

  const fleet = data?.fleet ?? [];
  const sorted = React.useMemo(() => sortFleet(fleet, sortKey), [fleet, sortKey]);
  const byCode = React.useMemo(() => new Map(fleet.map((f) => [f.wellCode, f])), [fleet]);
  const selectedRow = selected ? byCode.get(selected) ?? null : null;

  const medians = data?.medians;
  const quadrantData = data?.quadrants ?? [];
  const qMedians = React.useMemo(() => ({
    x: medians?.avgRopMph ?? 0,
    y: medians?.nptPct ?? 0,
  }), [medians]);

  const learningSlope = React.useMemo(() => {
    const lc = data?.learningCurve ?? [];
    if (lc.length < 2) return null;
    const first = lc[0], last = lc[lc.length - 1];
    return { from: first.year, to: last.year, deltaDays: Math.round((last.medianDays - first.medianDays) * 10) / 10, lastWells: last.wells };
  }, [data]);

  function openWell(code: string) { setSelected(code); }

  const leader = sorted.length > 0 ? [...sorted].sort((a, b) => b.perfScore - a.perfScore)[0] : null;

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Performance Benchmarking"
        description="Fleet-wide drilling performance composite: pace, reliability and modeled cost benchmarked across drilled offsets with a learning curve and parameter comparison."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Drilling Analytics", href: "#/app/drilling-analytics" }, { label: "Benchmarking" }]}
        actions={
          <>
            <Badge variant="outline" className="text-[9px] text-muted-foreground border-border">
              <GitCompareArrows className="h-3 w-3 mr-1 opacity-60" />{data ? `${data.scope.wellsRanked} wells ranked` : "…"}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Refresh</Button>
          </>
        }
      />

      {/* controls */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Field</p>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[190px]" aria-label="Benchmarking field scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">All Fields</SelectItem>
              {fields.map((f) => (
                <SelectItem key={f.id} value={f.id} className="text-xs">{f.name} ({f.wellCount})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Rank by metric</p>
          <Select value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[210px]" aria-label="Leaderboard metric">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((s) => (
                <SelectItem key={s.key} value={s.key} className="text-xs">{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground pb-0.5 max-w-[300px] leading-snug">
          <Timer className="h-3.5 w-3.5 shrink-0 opacity-60" />
          {data ? `Scope: ${data.scope.fieldName} · ranking by “${SORTS.find((x) => x.key === sortKey)?.label}” (${SORTS.find((x) => x.key === sortKey)?.dir}).` : ""}
        </p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <StatCard loading={loading && !data} label="Fleet Median Days" value={medians ? `${fmtNum(medians.daysOnWell, 1)} d` : "—"} sub="completion minus spud" icon={<Timer className="h-4 w-4" />} tone="default" />
        <StatCard loading={loading && !data} label="Median m/day" value={medians ? fmtNum(medians.metersPerDay, 1) : "—"} sub="TD ÷ days on well" icon={<Gauge className="h-4 w-4" />} tone="cyan" />
        <StatCard loading={loading && !data} label="Median ROP" value={medians?.avgRopMph != null ? `${fmtNum(medians.avgRopMph, 1)} mph` : "—"} sub="footage-weighted bit runs" icon={<TrendingDown className="h-4 w-4 rotate-180" />} tone="green" />
        <StatCard loading={loading && !data} label="Median NPT %" value={medians ? `${fmtNum(medians.nptPct, 2)}%` : "—"} sub="hours lost ÷ well hours" icon={<TrendingDown className="h-4 w-4" />} tone="amber" />
        <StatCard
          loading={loading && !data}
          label="Leader Well"
          value={leader ? leader.wellCode : "—"}
          sub={leader ? `score ${leader.perfScore}/100 · ${leader.daysOnWell} d · P${leader.percentile}` : undefined}
          icon={<Crown className="h-4 w-4 text-amber-300" />}
          tone="cyan"
          onClick={leader ? () => openWell(leader.wellCode) : undefined}
        />
      </div>

      {loading && !data ? (
        <StateBlock kind="loading" />
      ) : error ? (
        <StateBlock kind="error" title="Benchmarking failed to load" message={error} action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>} />
      ) : !data || fleet.length === 0 ? (
        <StateBlock kind="empty" title="No rankable wells in scope" message="Benchmarking needs drilled wells with completion dates and TD > 500 m. Widen the field scope." />
      ) : (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
          {/* ------------------------------- left column ------------------------------ */}
          <Tabs defaultValue="quadrant" className="min-w-0">
            <TabsList className="flex flex-wrap h-auto gap-1 mb-3">
              <TabsTrigger value="quadrant" className="text-xs">Fleet Quadrant</TabsTrigger>
              <TabsTrigger value="board" className="text-xs">Leaderboard</TabsTrigger>
              <TabsTrigger value="learning" className="text-xs">Learning Curve</TabsTrigger>
              <TabsTrigger value="params" className="text-xs">Parameter Benchmark</TabsTrigger>
            </TabsList>

            {/* ------------------------ TAB 1: quadrant scatter ------------------------ */}
            <TabsContent value="quadrant">
              <Panel
                title="Pace vs Reliability Quadrant"
                subtitle={`X = footage-weighted ROP (mph) · Y = NPT % · bubble = TD · color = risk · split at fleet medians`}
                actions={<AILabel kind="AI_ANALYSIS" />}
                dense
              >
                <div className="p-3 relative">
                  <div style={{ height: 420 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 16, right: 18, bottom: 18, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                        {/* elite pocket: fast ROP + low NPT (bottom-right) */}
                        <ReferenceArea
                          x1={qMedians.x} x2={maxOf(quadrantData.map((q) => q.x)) * 1.04}
                          y1={0} y2={qMedians.y}
                          fill="#34d399" fillOpacity={0.07}
                          stroke="#34d399" strokeOpacity={0.35} strokeDasharray="4 3"
                        />
                        {/* trouble zone: slow ROP + high NPT (top-left) */}
                        <ReferenceArea
                          x1={0} x2={qMedians.x}
                          y1={qMedians.y} y2={maxOf(quadrantData.map((q) => q.y)) * 1.08}
                          fill="#ef4444" fillOpacity={0.06}
                          stroke="#ef4444" strokeOpacity={0.3} strokeDasharray="4 3"
                        />
                        <XAxis
                          type="number" dataKey="x" name="Avg ROP (mph)"
                          domain={[0, Math.max(1, maxOf(quadrantData.map((q) => q.x)) * 1.04)]}
                          tickLine={false} axisLine={false} fontSize={10} tickFormatter={(v: number) => `${Math.round(v)}`}
                          label={{ value: "Avg ROP (mph)", position: "insideBottom", offset: -8, fontSize: 10, fill: "rgb(148 163 184)" }}
                        />
                        <YAxis
                          type="number" dataKey="y" name="NPT %"
                          domain={[0, Math.max(5, maxOf(quadrantData.map((q) => q.y)) * 1.08)]}
                          tickLine={false} axisLine={false} fontSize={10} width={40}
                          label={{ value: "NPT %  (lower is better)", angle: -90, position: "insideLeft", fontSize: 10, fill: "rgb(148 163 184)", dy: 34 }}
                        />
                        <ZAxis type="number" dataKey="z" range={[36, 400]} />
                        <Tooltip cursor={{ strokeDasharray: "3 3", stroke: "rgba(34,211,238,0.35)" }} content={<QuadTooltip rows={byCode} />} contentStyle={TOOLTIP_STYLE} />
                        <ReferenceLine strokeDasharray="6 4" stroke="rgba(148,163,184,0.5)" x={qMedians.x} />
                        <ReferenceLine strokeDasharray="6 4" stroke="rgba(148,163,184,0.5)" y={qMedians.y} />
                        <Scatter
                          data={quadrantData}
                          shape={(props: unknown) => {
                            const p = props as ScatterPointProps;
                            const pt = p.payload;
                            if (!pt || p.cx == null || p.cy == null) return <g />;
                            const r = 5 + Math.sqrt(Math.max(0, pt.z)) / 22;
                            return (
                              <circle
                                cx={p.cx} cy={p.cy} r={r}
                                fill={riskColor(pt.riskLevel)}
                                fillOpacity={selected === pt.wellCode ? 0.95 : 0.55}
                                stroke={riskColor(pt.riskLevel)}
                                strokeWidth={1.4}
                                className="cursor-pointer focus-visible:outline-none"
                                tabIndex={0}
                                role="button"
                                aria-label={`Open ${pt.wellCode}`}
                                onClick={() => openWell(pt.wellCode)}
                              />
                            );
                          }}
                          isAnimationActive={false}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>

                  {/* quartile labels overlay */}
                  <span className="pointer-events-none absolute right-7 bottom-11 rounded-md border border-emerald-400/45 bg-emerald-400/10 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-emerald-200">
                    Elite — fast &amp; low NPT
                  </span>
                  <span className="pointer-events-none absolute left-7 top-9 rounded-md border border-rose-400/45 bg-rose-400/10 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-rose-200">
                    Trouble — slow &amp; high NPT
                  </span>

                  <p className="mt-1 text-[9.5px] text-muted-foreground flex items-center justify-between gap-2 flex-wrap">
                    <span>Quadrant split at fleet medians ({fmtNum(qMedians.x, 1)} mph · {fmtNum(qMedians.y, 2)}% NPT). Click any bubble for the well card.</span>
                    <LegendBubbleHints />
                  </p>
                </div>
              </Panel>
            </TabsContent>

            {/* -------------------------- TAB 2: leaderboard --------------------------- */}
            <TabsContent value="board">
              <div className="grid md:grid-cols-2 gap-4">
                <Panel title="Top 8" subtitle={`${SORTS.find((x) => x.key === sortKey)?.label}`} actions={<ThumbsUp className="h-3.5 w-3.5 text-emerald-300/80" />}>
                  <ul className="space-y-1.5">
                    {sorted.slice(0, 8).map((w, i) => (
                      <BoardRow key={w.wellCode} row={w} rank={i + 1} onOpen={openWell} selectedCode={selected} />
                    ))}
                  </ul>
                </Panel>
                <Panel title="Bottom 8" subtitle={`${SORTS.find((x) => x.key === sortKey)?.label} — worst first`} actions={<ThumbsDown className="h-3.5 w-3.5 text-rose-300/80" />}>
                  <ul className="space-y-1.5">
                    {[...sorted.slice(-8)].map((w, i) => (
                      <BoardRow key={w.wellCode} row={w} rank={sorted.length - i} onOpen={openWell} selectedCode={selected} worstFirst />
                    ))}
                  </ul>
                </Panel>
              </div>
              <p className="mt-2 text-[9.5px] text-muted-foreground">
                Ranks shown are positions under the active metric ordering; the P-chip is the API&apos;s composite-score percentile (99 = fleet best). Score weights: pace 40% · low-NPT 40% · low-cost 20%.
              </p>
            </TabsContent>

            {/* ------------------------- TAB 3: learning curve ------------------------- */}
            <TabsContent value="learning">
              <Panel
                title="Learning Curve — Wells Spudded ≥ 2015"
                subtitle="bars = cohort size · line = median days on well (left) · dashed = median m/day (right)"
                actions={<AILabel kind="HISTORICAL_DATA" />}
                dense
              >
                <div className="p-3 space-y-2">
                  <div style={{ height: 340 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={data.learningCurve} margin={{ top: 10, right: 8, bottom: 4, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                        <XAxis dataKey="year" tickLine={false} axisLine={false} fontSize={10} tickMargin={6} />
                        <YAxis yAxisId="days" tickLine={false} axisLine={false} fontSize={10} width={38} tickFormatter={(v: number) => fmtNum(v)} />
                        <YAxis yAxisId="mpd" orientation="right" tickLine={false} axisLine={false} fontSize={10} width={44} tickFormatter={(v: number) => fmtNum(v)} />
                        <Tooltip
                          cursor={{ fill: "rgba(34,211,238,0.05)" }}
                          contentStyle={TOOLTIP_STYLE}
                          formatter={(val: number | string, name: string): [string, string] =>
                            name === "Median days"
                              ? [`${fmtNum(Number(val), 1)} d`, name]
                              : name === "Median m/day"
                                ? [`${fmtNum(Number(val), 1)} m/d`, name]
                                : [fmtNum(Number(val)), name]
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 10.5 }} iconSize={9} />
                        <Bar yAxisId="days" dataKey="wells" name="Wells spudded" fill="#22d3ee" fillOpacity={0.28} radius={[3, 3, 0, 0]} barSize={26} isAnimationActive={false} />
                        <Line yAxisId="days" type="monotone" dataKey="medianDays" name="Median days" stroke="#fb7185" strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
                        <Line yAxisId="mpd" type="monotone" dataKey="medianMpD" name="Median m/day" stroke="#34d399" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3 }} isAnimationActive={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-secondary/25 px-3.5 py-2.5 flex items-start gap-3">
                    {learningSlope && learningSlope.deltaDays <= 0
                      ? <ChevronUp className="h-4 w-4 mt-0.5 rotate-0 text-emerald-300 shrink-0" aria-hidden />
                      : <ChevronUp className="h-4 w-4 mt-0.5 rotate-180 text-amber-300 shrink-0" aria-hidden />}
                    <div className="min-w-0">
                      {learningSlope ? (
                        <p className="text-[11.5px] leading-relaxed">
                          Improvement slope <span className="mono-num font-semibold">{learningSlope.from}→{learningSlope.to}</span>: median days-on-well moved{" "}
                          <strong className={learningSlope.deltaDays <= 0 ? "text-emerald-300" : "text-amber-300"}>
                            {learningSlope.deltaDays <= 0 ? `↓ ${Math.abs(learningSlope.deltaDays)} d` : `↑ +${learningSlope.deltaDays} d`}
                          </strong>{" "}
                          across the synthetic deterministic trend ({learningSlope.lastWells} wells in the latest cohort).
                        </p>
                      ) : (
                        <p className="text-[11.5px] text-muted-foreground">Not enough cohorts yet to compute an improvement slope.</p>
                      )}
                      <p className="text-[9.5px] text-muted-foreground mt-1">Deterministic synthetic demo trend — historical aggregates only, no prediction attached.</p>
                    </div>
                  </div>
                </div>
              </Panel>
            </TabsContent>

            {/* ---------------------- TAB 4: parameter benchmark ----------------------- */}
            <TabsContent value="params">
              <ParameterTab fleet={sorted} medians={medians} />
            </TabsContent>
          </Tabs>

          {/* ------------------------------ right rail ------------------------------- */}
          <aside className="xl:sticky xl:top-20 min-w-0 space-y-4">
            <Panel title="AI Insights" subtitle={`${data.insights.length} deterministic observations`} actions={<AILabel kind="AI_ANALYSIS" />}>
              <ol className="space-y-2.5">
                {data.insights.map((s, i) => (
                  <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed text-foreground/85">
                    <span className="mono-num grid place-items-center h-5 w-5 shrink-0 rounded-md bg-cyan-400/12 border border-cyan-400/30 text-cyan-200 text-[10px] font-bold">{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
              <details className="mt-3 group">
                <summary className="cursor-pointer select-none text-[10px] text-muted-foreground hover:text-foreground">Methodology (score / cost / flags)</summary>
                <div className="mt-1.5 space-y-1.5 rounded-lg border border-border/60 bg-background/50 p-2.5">
                  {Object.entries(data.meta).map(([k, v]) => (
                    <p key={k} className="text-[9.5px] leading-relaxed text-muted-foreground"><strong className="text-foreground/75 uppercase tracking-wide">{k}</strong> — {v}</p>
                  ))}
                </div>
              </details>
            </Panel>

            {typeof data.correlations.nptVsCost === "number" && (
              <Panel title="Correlations" subtitle="Pearson r within current scope">
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border/60 bg-secondary/20 p-2.5">
                    <dt className="text-[9px] uppercase tracking-wider text-muted-foreground">NPT ↔ Cost/m</dt>
                    <dd className="mono-num text-xl font-semibold mt-0.5" style={{ color: Math.abs(data.correlations.nptVsCost) >= 0.4 ? "#34d399" : "#94a3b8" }}>
                      {data.correlations.nptVsCost >= 0 ? "+" : ""}{data.correlations.nptVsCost.toFixed(2)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-secondary/20 p-2.5">
                    <dt className="text-[9px] uppercase tracking-wider text-muted-foreground">ROP ↔ Days</dt>
                    <dd className="mono-num text-xl font-semibold mt-0.5" style={{ color: typeof data.correlations.ropVsDays === "number" && Math.abs(data.correlations.ropVsDays) >= 0.4 ? "#34d399" : "#94a3b8" }}>
                      {data.correlations.ropVsDays != null ? `${data.correlations.ropVsDays >= 0 ? "+" : ""}${data.correlations.ropVsDays.toFixed(2)}` : "—"}
                    </dd>
                  </div>
                </dl>
              </Panel>
            )}
          </aside>
        </div>
      )}

      {/* ----------------------------- well dialog ------------------------------ */}
      <Dialog open={!!selectedRow} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-md">
          {selectedRow && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-sm">
                  <span className="mono-num">{selectedRow.wellCode}</span>
                  <span className="text-muted-foreground font-normal truncate">{selectedRow.name}</span>
                </DialogTitle>
                <DialogDescription className="text-[11px]">
                  {selectedRow.fieldName} · spudded {new Date(selectedRow.spudDate).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} · TD {fmtNum(selectedRow.tdM)} m · {selectedRow.deviationType}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RiskChip level={selectedRow.riskLevel} />
                  {selectedRow.flags.map((f) => (
                    <Badge key={f} variant="outline" className={`text-[8.5px] font-semibold tracking-wide ${FLAG_TONE[f] ?? ""}`}>{f.replace("_", " ")}</Badge>
                  ))}
                  <Badge variant="secondary" className="mono-num text-[9px]">percentile P{selectedRow.percentile}</Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <MiniStat label="Days" value={fmtNum(selectedRow.daysOnWell, 1)} />
                  <MiniStat label="m/day" value={fmtNum(selectedRow.metersPerDay, 2)} />
                  <MiniStat label="ROP" value={selectedRow.avgRopMph != null ? `${fmtNum(selectedRow.avgRopMph, 1)}` : "n/a"} sub="mph" />
                  <MiniStat label="NPT" value={`${fmtNum(selectedRow.nptHours, 1)} h`} sub={`${fmtNum(selectedRow.nptPct, 2)}%`} />
                  <MiniStat label="Events" value={String(selectedRow.eventsCount)} sub={`${selectedRow.criticalEvents} critical`} />
                  <MiniStat label="$ / meter" value={fmtNum(selectedRow.costPerMeterUsd)} />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="uppercase tracking-wider text-muted-foreground">Composite score</span>
                    <span className="mono-num font-semibold">{selectedRow.perfScore}/100</span>
                  </div>
                  <Progress
                    value={selectedRow.perfScore}
                    className={selectedRow.perfScore >= 66 ? "[&>div]:bg-emerald-400" : selectedRow.perfScore >= 33 ? "[&>div]:bg-amber-400" : "[&>div]:bg-rose-400"}
                    aria-label={`Composite score ${selectedRow.perfScore} of 100`}
                  />
                </div>

                <Button size="sm" className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium" onClick={() => navigateTo(`/app/well-intelligence?well=${selectedRow.wellCode}`)}>
                  Open Well Intelligence
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        <Flag className="inline h-3 w-3 mr-1 align-[-1px]" aria-hidden />{DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- sub-components

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-secondary/25 px-2 py-1.5">
      <p className="text-[8.5px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mono-num text-sm font-semibold leading-tight mt-0.5">{value}{sub && <span className="text-[9px] text-muted-foreground ml-1 font-normal">{sub}</span>}</p>
    </div>
  );
}

function BoardRow({ row, rank, onOpen, selectedCode, worstFirst }: {
  row: FleetRow; rank: number; onOpen: (code: string) => void; selectedCode: string | null; worstFirst?: boolean;
}) {
  const medal = rank === 1 ? <Trophy className="h-4 w-4 text-amber-300" aria-label="rank 1" />
    : rank === 2 ? <Medal className="h-4 w-4 text-slate-300" aria-label="rank 2" />
    : rank === 3 ? <Award className="h-4 w-4 text-orange-300" aria-label="rank 3" />
    : <span className="mono-num w-4 text-center text-[10px] text-muted-foreground">{worstFirst ? rank : rank}</span>;
  const barTone = row.perfScore >= 66 ? "bg-emerald-400" : row.perfScore >= 33 ? "bg-amber-400" : "bg-rose-400";
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row.wellCode)}
        className={`w-full text-left rounded-xl border px-3 py-2 transition-all hover:-translate-y-px hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          selectedCode === row.wellCode ? "border-cyan-400/50 bg-cyan-400/[0.07]" : "border-border/60 bg-secondary/20"
        }`}
        aria-label={`${row.wellCode}, rank ${rank}, score ${row.perfScore}`}
      >
        <div className="flex items-center gap-2">
          <span className="shrink-0 grid place-items-center">{medal}</span>
          <span className="mono-num text-xs font-semibold shrink-0">{row.wellCode}</span>
          <Badge variant="secondary" className="mono-num text-[8.5px] px-1 py-0 shrink-0">P{row.percentile}</Badge>
          <span className="ml-auto mono-num text-xs font-bold shrink-0">{row.perfScore}<span className="text-[9px] text-muted-foreground font-normal">/100</span></span>
        </div>
        <div className="mt-1.5 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
          <div className={`h-full rounded-full ${barTone} transition-all duration-700`} style={{ width: `${Math.max(3, row.perfScore)}%` }} />
        </div>
        <div className="mt-1.5 flex items-center gap-1 flex-wrap">
          <span className="mono-num text-[9px] text-muted-foreground">
            {fmtNum(row.daysOnWell, 1)} d · {fmtNum(row.metersPerDay, 1)} m/d · {row.avgRopMph != null ? `${fmtNum(row.avgRopMph, 1)} mph` : "n/a"} · {fmtNum(row.nptPct, 2)}% NPT · ${fmtNum(row.costPerMeterUsd)}/m
          </span>
          <span className="ml-auto inline-flex gap-1">
            {row.flags.map((f) => (
              <Badge key={f} variant="outline" className={`text-[8px] px-1 py-0 font-semibold ${FLAG_TONE[f] ?? ""}`}>{f.replace(/_/g, " ")}</Badge>
            ))}
          </span>
        </div>
      </button>
    </li>
  );
}

/** Inline legend explaining bubble encoding. */
function LegendBubbleHints() {
  return (
    <span className="inline-flex items-center gap-2">
      {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const).map((lvl) => (
        <span key={lvl} className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: riskColor(lvl), opacity: 0.75 }} />
          {lvl.toLowerCase()}
        </span>
      ))}
    </span>
  );
}

function QuadTooltip({ active, payload, rows }: {
  active?: boolean; payload?: Array<{ payload: QuadrantPoint }>; rows: Map<string, FleetRow>;
}): React.ReactElement | null {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const row = rows.get(p.wellCode);
  return (
    <div className="rounded-lg px-3 py-2 shadow-xl" style={TOOLTIP_STYLE}>
      <p className="mono-num text-xs font-bold">{p.wellCode}</p>
      {row && (
        <ul className="mt-1 space-y-0.5 text-[10.5px]">
          <li>{row.fieldName} · {row.year} · {row.deviationType}</li>
          <li className="mono-num">ROP {fmtNum(p.x, 1)} mph · NPT {fmtNum(p.y, 2)}% · TD {fmtNum(p.z)} m</li>
          <li className="mono-num">score {row.perfScore}/100 · P{row.percentile} · ${fmtNum(row.costPerMeterUsd)}/m</li>
          <li className="pt-0.5"><RiskChip level={row.riskLevel} /></li>
        </ul>
      )}
    </div>
  );
}

function ParameterTab({ fleet, medians }: { fleet: FleetRow[]; medians: Medians | undefined }) {
  const codes = fleet.map((f) => f.wellCode);
  const [code, setCode] = React.useState<string>("");
  // selection falls back to the fleet leader whenever the current pick leaves the scope
  const row = fleet.find((f) => f.wellCode === code) ?? fleet[0];
  const activeCode = row?.wellCode ?? "";

  if (!row || !medians) return <StateBlock kind="empty" title="No wells available" message="Load a fleet with rankable wells first." />;

  return (
    <Panel
      title="Well vs Fleet Median — Drilling Parameters"
      subtitle="mean of recorded samples per well vs fleet median-of-means (suppressed below 5 samples)"
      actions={<AILabel kind="HISTORICAL_DATA" />}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Pick a well</p>
            <Select value={activeCode} onValueChange={setCode}>
              <SelectTrigger size="sm" className="h-8 text-xs w-[220px]" aria-label="Well for parameter comparison">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {codes.map((c) => <SelectItem key={c} value={c} className="text-xs mono-num">{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-[10px] text-muted-foreground pb-1 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-4 rounded-sm bg-cyan-400" /> selected well</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-4 rounded-sm bg-slate-400" /> fleet median</span>
            <span className="inline-flex items-center gap-1"><Flag className="h-3 w-3 opacity-60" /> delta direction-aware</span>
          </p>
        </div>

        <ul className="space-y-2.5">
          {PARAM_ROWS.map((cfg) => {
            const wellVal = cfg.key === "nptPct" ? row[cfg.key] : row.paramMeans[cfg.key as keyof ParamMeans];
            const medVal = cfg.key === "nptPct" ? medians.nptPct : medians.paramMeans[cfg.key as keyof ParamMeans];
            if (wellVal == null || medVal == null) {
              return (
                <li key={cfg.key} className="flex items-center justify-between rounded-lg border border-dashed border-border/60 px-3 py-2">
                  <span className="text-[11px] font-medium">{cfg.label}</span>
                  <span className="text-[10px] text-muted-foreground italic">n/a — insufficient samples (&lt;5)</span>
                </li>
              );
            }
            const scaleMax = Math.max(wellVal, medVal) * 1.15 || 1;
            const wellPct = (wellVal / scaleMax) * 100;
            const medPct = (medVal / scaleMax) * 100;
            const deltaPct = ((wellVal - medVal) / (medVal || 1)) * 100;
            const improved = cfg.betterWhenLower == null ? null : cfg.betterWhenLower ? deltaPct < 0 : deltaPct > 0;
            const neutral = improved === null || Math.abs(deltaPct) < 2;
            const chipCls = neutral
              ? "border-slate-400/30 bg-secondary/40 text-slate-300"
              : improved
                ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                : "border-rose-400/40 bg-rose-400/10 text-rose-300";
            return (
              <li key={cfg.key} className="rounded-lg border border-border/60 bg-secondary/15 px-3 py-2">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-medium">{cfg.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="mono-num text-[11px] font-semibold text-cyan-300">{fmtNum(wellVal, 1)}</span>
                    <span className="text-[9px] text-muted-foreground">vs</span>
                    <span className="mono-num text-[11px] text-slate-400">{fmtNum(medVal, 1)}</span>
                    <span>
                      <Badge variant="outline" className={`mono-num text-[8.5px] px-1 py-0 ${chipCls}`}>
                        {deltaPct >= 0 ? "+" : ""}{deltaPct.toFixed(1)}%
                      </Badge>
                    </span>
                  </span>
                </div>
                <div className="relative h-4 w-full rounded-md bg-secondary/40 overflow-visible">
                  <div className="absolute inset-y-0 left-0 rounded-l-md bg-cyan-400/85 transition-all duration-700" style={{ width: `${wellPct}%` }} aria-label={`${cfg.label} selected well`} />
                  <div
                    className="absolute inset-y-[-3px] w-[2px] bg-slate-400 rounded-full"
                    style={{ left: `${medPct}%` }}
                    role="img"
                    aria-label={`${cfg.label} fleet median marker`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-[9.5px] text-muted-foreground">
          Delta coloring respects directional goodness: lower-is-better for NPT share and torque; higher-is-better for ROP; parameters without a strong directional bias show neutral chips.
        </p>
      </div>
    </Panel>
  );
}

function maxOf(arr: number[]): number {
  return arr.length > 0 ? Math.max(...arr) : 1;
}
