"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Activity, ArrowDownRight, ArrowUpRight, Minus, RefreshCw, Radar, Waves, Gauge,
  Flame, Droplets, Zap, AlertTriangle, TrendingUp, TrendingDown, GitCompareArrows,
} from "lucide-react";
import {
  ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ScatterChart, Scatter, ZAxis,
} from "recharts";
import { PageHeader, Panel, StateBlock, AILabel, RiskChip, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { CHART_COLORS, EVENT_LABELS, SEVERITIES, DEMO_DATA_NOTICE, AI_DISCLAIMER } from "@/lib/constants";

// ---------------- types ----------------

interface ParamPoint { mdM: number; value: number }
interface SeriesStats { min: number | null; max: number | null; avg: number | null; trend: string }
interface ParamSeries { wellCode: string; points: ParamPoint[]; stats: SeriesStats }
interface ParamsResponse { metric: string; unit: string; series: ParamSeries[] }

interface FieldRow { id: string; code: string; name: string; wellCount: number }

interface EventItem {
  id: string; wellCode: string; fieldName: string; eventType: string; severity: string;
  depthMdM: number; durationHr: number; dateOccurred: string; description: string;
  rootCause: string | null; resolution: string | null; costImpactUsd: number | null;
  formationName: string | null;
}

const METRICS: Array<{ key: string; label: string; icon: React.ReactNode }> = [
  { key: "ROP", label: "ROP — Rate of Penetration", icon: <Gauge className="h-3 w-3" /> },
  { key: "WOB", label: "WOB — Weight on Bit", icon: <Activity className="h-3 w-3" /> },
  { key: "RPM", label: "RPM — Rotary Speed", icon: <RefreshCw className="h-3 w-3" /> },
  { key: "TORQUE", label: "Torque", icon: <Flame className="h-3 w-3" /> },
  { key: "MUD_WEIGHT", label: "Mud Weight", icon: <Droplets className="h-3 w-3" /> },
  { key: "PRESSURE", label: "Standpipe Pressure", icon: <Zap className="h-3 w-3" /> },
];

const FLEET_AVG_KEY = "__fleetAvg";
const MAX_RENDER_POINTS = 400;

function TrendIcon({ trend }: { trend: string }) {
  if (trend === "UP") return <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" aria-label="increasing with depth" />;
  if (trend === "DOWN") return <ArrowDownRight className="h-3.5 w-3.5 text-sky-400" aria-label="decreasing with depth" />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" aria-label="stable" />;
}

export default function DrillingAnalyticsView() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const [metric, setMetric] = React.useState("ROP");
  const [scope, setScope] = React.useState<string>(currentFieldId ?? "__all");
  const [maxWells, setMaxWells] = React.useState("6");
  const [fields, setFields] = React.useState<FieldRow[]>([]);
  const [params, setParams] = React.useState<ParamsResponse | null>(null);
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [hiddenSeries, setHiddenSeries] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [eventsLoading, setEventsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [eventsError, setEventsError] = React.useState<string | null>(null);

  // keep selector aligned with workspace field when it changes externally
  React.useEffect(() => {
    setScope(currentFieldId ?? "__all");
  }, [currentFieldId]);

  const loadFields = React.useCallback(async () => {
    try {
      const res = await api.get<{ fields: FieldRow[] }>("/api/fields");
      setFields(res.fields);
    } catch {
      /* non-fatal — scope selector simply stays limited */
    }
  }, []);

  const loadParams = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setHiddenSeries(new Set());
    try {
      const sp = new URLSearchParams({ metric, maxWells });
      if (scope !== "__all") sp.set("fieldId", scope);
      const res = await api.get<ParamsResponse>(`/api/analytics/parameters?${sp.toString()}`);
      setParams(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load parameter analytics.");
      toast.error("Analytics failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [metric, scope, maxWells]);

  const loadEvents = React.useCallback(async () => {
    setEventsLoading(true);
    setEventsError(null);
    try {
      const res = await api.get<{ items: EventItem[] }>("/api/events?limit=300");
      setEvents(res.items);
    } catch (err) {
      setEventsError(err instanceof Error ? err.message : "Failed to load events.");
      toast.error("Events layer failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setEventsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadFields();
  }, [loadFields]);

  React.useEffect(() => {
    void loadParams();
  }, [loadParams]);

  React.useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  // ---- derive per-depth-bucket overlay rows (rounded to nearest 50 m) ----
  const bucketData = React.useMemo(() => {
    if (!params || params.series.length === 0) return [];
    const buckets = new Map<number, Record<string, number>>();
    for (const s of params.series) {
      for (const p of s.points) {
        const b = Math.round(p.mdM / 50) * 50;
        let row = buckets.get(b);
        if (!row) { row = {}; buckets.set(b, row); }
        // average duplicates within the same bucket
        row[s.wellCode] = row[s.wellCode] != null ? (row[s.wellCode] + p.value) / 2 : p.value;
      }
    }
    const visible = params.series.filter((s) => !hiddenSeries.has(s.wellCode));
    const rows: Array<Record<string, number>> = [];
    for (const [b, row] of [...buckets.entries()].sort((a, c) => a[0] - c[0])) {
      const vals = visible.map((s) => row[s.wellCode]).filter((v): v is number => typeof v === "number");
      const fleet = vals.length ? Math.round((vals.reduce((x, v) => x + v, 0) / vals.length) * 100) / 100 : null;
      const out: Record<string, number> = { md: b };
      for (const s of params.series) if (row[s.wellCode] != null) out[s.wellCode] = Math.round(row[s.wellCode] * 100) / 100;
      if (fleet != null) out[FLEET_AVG_KEY] = fleet;
      rows.push(out);
    }
    return rows.slice(0, MAX_RENDER_POINTS);
  }, [params, hiddenSeries]);

  const wellSeries = params?.series ?? [];

  const toggleSeries = React.useCallback((code: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  }, []);

  // ---- fleet-wide medians for anomaly detection ----
  const fleetMedianMax = React.useMemo(() => {
    const maxes = wellSeries.map((s) => s.stats.max).filter((v): v is number => v != null).sort((a, b) => a - b);
    if (!maxes.length) return null;
    const mid = Math.floor(maxes.length / 2);
    return maxes.length % 2 ? maxes[mid] : (maxes[mid - 1] + maxes[mid]) / 2;
  }, [wellSeries]);

  const anomalyNotes = React.useMemo(() => {
    if (!wellSeries.length) return [] as Array<{ code: string; reasons: string[]; severity: "high" | "info" }>;
    return wellSeries
      .map((s) => {
        const reasons: string[] = [];
        if (s.stats.trend === "UP") reasons.push(`strong ${metric} increase toward TD`);
        if (s.stats.trend === "DOWN") reasons.push(`strong ${metric} decrease toward TD`);
        if (fleetMedianMax != null && s.stats.max != null && s.stats.max > fleetMedianMax * 1.6 && fleetMedianMax > 0) {
          reasons.push(`peak ${Math.round(s.stats.max)} exceeds 1.6× fleet median (${Math.round(fleetMedianMax)})`);
        }
        return { code: s.wellCode, reasons, severity: reasons.some((r) => r.includes("1.6×")) ? ("high" as const) : ("info" as const) };
      })
      .filter((n) => n.reasons.length > 0);
  }, [wellSeries, fleetMedianMax, metric]);

  const unit = params?.unit ?? "";

  // ---- events categorical mapping ----
  const eventRows = React.useMemo(() => {
    const types = [...new Set(events.map((e) => e.eventType))];
    const medianDepth = new Map<string, number>();
    for (const t of types) {
      const ds = events.filter((e) => e.eventType === t).map((e) => e.depthMdM).sort((a, b) => a - b);
      medianDepth.set(t, ds[Math.floor(ds.length / 2)] ?? 0);
    }
    const ordered = types.sort((a, b) => (medianDepth.get(a) ?? 0) - (medianDepth.get(b) ?? 0));
    const idxOf = new Map(ordered.map((t, i) => [t, i]));
    return { ordered, idxOf };
  }, [events]);

  const scatterBySeverity = React.useMemo(() => {
    const groups = new Map<string, Array<{ x: number; y: number; z: number; ev: EventItem }>>();
    for (const ev of events) {
      const arr = groups.get(ev.severity) ?? [];
      arr.push({ x: ev.depthMdM, y: eventRows.idxOf.get(ev.eventType) ?? 0, z: Math.max(30, Math.min(300, ev.durationHr)), ev });
      groups.set(ev.severity, arr);
    }
    return groups;
  }, [events, eventRows]);

  const catTicks = eventRows.ordered.map((_, i) => i);

  const customLegend = React.useCallback((props: unknown) => {
    const payload = (props as { payload?: Array<{ value?: string | number; color?: string; dataKey?: string | number }> }).payload ?? [];
    const items = payload;
    return (
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-1">
        {items.map((it, i) => {
          const key = String(it.dataKey ?? it.value ?? i);
          const isFleet = key === FLEET_AVG_KEY;
          const dimmed = !isFleet && hiddenSeries.has(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => (isFleet ? undefined : toggleSeries(key))}
              className={`inline-flex items-center gap-1.5 text-[10.5px] transition-opacity focus-visible:outline-none ${dimmed ? "opacity-35 line-through" : "opacity-100"} ${isFleet ? "cursor-default" : "cursor-pointer hover:opacity-80"}`}
              aria-pressed={!isFleet ? !dimmed : undefined}
            >
              <span className="inline-block h-[3px] w-4 rounded-full" style={{ background: it.color, opacity: isFleet ? 0.9 : 1 }} />
              {isFleet ? "Fleet Avg (benchmark)" : String(it.value)}
            </button>
          );
        })}
      </div>
    );
  }, [hiddenSeries, toggleSeries]);

  const paramChartHeight = 360;

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Drilling Parameter Analytics"
        description="Cross-well parameter-vs-depth overlays with fleet benchmarking, statistical per-well cards and heuristic anomaly flagging."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Drilling Analytics" }]}
        actions={
          <>
            <Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Demo / Synthetic Dataset</Badge>
            <Button variant="outline" size="sm" onClick={() => { void loadParams(); void loadEvents(); }}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
            </Button>
          </>
        }
      />

      {/* Controls row */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Metric</p>
          <Select value={metric} onValueChange={setMetric}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[220px]" aria-label="Parameter metric">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {METRICS.map((m) => (
                <SelectItem key={m.key} value={m.key} className="text-xs">
                  <span className="inline-flex items-center gap-1.5">{m.icon}{m.label}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Field scope</p>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[190px]" aria-label="Field scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all" className="text-xs">All fields</SelectItem>
              {fields.map((f) => (
                <SelectItem key={f.id} value={f.id} className="text-xs">
                  {f.name} ({f.wellCount})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Max wells</p>
          <Select value={maxWells} onValueChange={setMaxWells}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[90px]" aria-label="Maximum wells compared">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["3", "6", "8"].map((n) => (
                <SelectItem key={n} value={n} className="text-xs">{n} wells</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="ml-auto flex items-center gap-2 pb-0.5">
          <Radar className="h-3.5 w-3.5 text-cyan-300/70" />
          <p className="text-[10px] text-muted-foreground max-w-[260px] leading-snug">
            Samples bucketed every 50 m MD for cross-well overlay; dashes mark the computed fleet-average benchmark.
          </p>
        </div>
      </div>

      {/* Overlay chart */}
      <Panel
        title={`${metric.replace(/_/g, " ")} vs Measured Depth — Multi-Well Overlay`}
        subtitle={params ? `${wellSeries.length} well series · ${bucketData.length} depth buckets · unit: ${unit}` : "loading series…"}
        className="min-h-[440px]"
        dense
        actions={
          error ? <AILabel kind="HISTORICAL_DATA" /> : (
            <Badge variant="secondary" className="text-[9px] font-normal gap-1">
              <GitCompareArrows className="h-3 w-3 opacity-60" /> {fmtNum(bucketData.reduce((n, r) => n + Object.keys(r).filter((k) => k !== "md" && k !== FLEET_AVG_KEY && r[k] != null).length, 0))} plotted pts
            </Badge>
          )
        }
      >
        <div className="p-3">
          {loading && !params ? (
            <StateBlock kind="loading" />
          ) : error && !params ? (
            <StateBlock
              kind="error" title="Parameter analytics failed to load" message={error}
              action={<Button variant="outline" size="sm" onClick={() => void loadParams()}>Retry</Button>}
            />
          ) : !params || wellSeries.length === 0 ? (
            <StateBlock
              kind="empty" title="No parameter samples found"
              message="No drilled wells with recorded samples match this metric / field combination. Try another metric or widen the scope."
            />
          ) : (
            <>
              <div style={{ height: paramChartHeight }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={bucketData} margin={{ top: 8, right: 14, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis
                      dataKey="md" type="number" domain={["dataMin", "dataMax"]} tickMargin={6}
                      tickLine={false} axisLine={false} fontSize={10} tickFormatter={(v: number) => `${Math.round(v)}`}
                      label={{ value: "Measured depth (m MD)", position: "insideBottom", offset: -2, fontSize: 10, fill: "rgb(148 163 184)", dy: 8 }}
                    />
                    <YAxis tickLine={false} axisLine={false} fontSize={10} width={44} tickFormatter={(v: number) => fmtNum(v)} />
                    <Tooltip
                      cursor={{ stroke: "rgba(34,211,238,0.25)" }}
                      contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                      labelFormatter={(v) => `${Math.round(Number(v))} m MD`}
                      formatter={(val, name): [string, string] =>
                        name === FLEET_AVG_KEY
                          ? [`${fmtNum(Number(val), 2)} ${unit}`, "Fleet Avg"]
                          : [`${fmtNum(Number(val), 2)} ${unit}`, String(name)]
                      }
                    />
                    <Legend content={customLegend} />
                    {wellSeries.map((s, i) => (
                      <Line
                        key={s.wellCode}
                        type="monotone"
                        dataKey={s.wellCode}
                        name={s.wellCode}
                        stroke={CHART_COLORS[i % CHART_COLORS.length]}
                        strokeWidth={1.8}
                        dot={false}
                        connectNulls
                        strokeOpacity={hiddenSeries.has(s.wellCode) ? 0.08 : 1}
                        isAnimationActive={false}
                      />
                    ))}
                    <Line
                      type="monotone"
                      dataKey={FLEET_AVG_KEY}
                      name={FLEET_AVG_KEY}
                      stroke="#94a3b8"
                      strokeWidth={1.6}
                      strokeDasharray="6 4"
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-[9.5px] text-muted-foreground">
                Source: <span className="mono-num">GET /api/analytics/parameters?metric={metric}&amp;maxWells={maxWells}{scope !== "__all" ? "&amp;fieldId=…" : ""}</span> — Historical Data. Click legend entries to isolate series.
              </p>
            </>
          )}
        </div>
      </Panel>

      {/* Per-well stat cards */}
      {!loading && !error && wellSeries.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 stagger">
          {wellSeries.map((s, i) => (
            <button
              key={s.wellCode}
              type="button"
              onClick={() => navigateTo(`/app/well-intelligence?well=${s.wellCode}`)}
              className="glass-panel rounded-xl p-3 text-left relative overflow-hidden transition-all hover:-translate-y-0.5 hover:border-primary/30 focus-visible:outline-none group"
              aria-label={`Open ${s.wellCode} profile`}
            >
              <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold mono-num truncate">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                  {s.wellCode}
                </span>
                <TrendIcon trend={s.stats.trend} />
              </div>
              <dl className="mt-2 space-y-1 text-[11px]">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Min</dt><dd className="mono-num">{fmtNum(s.stats.min ?? undefined, 1)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Avg</dt><dd className="mono-num">{fmtNum(s.stats.avg ?? undefined, 1)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Max</dt><dd className="mono-num">{fmtNum(s.stats.max ?? undefined, 1)}</dd></div>
              </dl>
              <p className="mt-1.5 text-[9.5px] text-muted-foreground/70 uppercase tracking-wide">{unit}</p>
            </button>
          ))}
        </div>
      )}

      {/* Benchmark strip */}
      {!loading && !error && wellSeries.length > 0 && (
        <div className="grid md:grid-cols-3 gap-4">
          <Panel title="Fleet Benchmark Summary" subtitle="computed across the loaded series (dashed reference)" className="md:col-span-1">
            <ul className="space-y-2 text-xs">
              <li className="flex items-center justify-between"><span className="text-muted-foreground">Fleet mean of avgs</span><span className="mono-num font-semibold">{fmtNum(avg(wellSeries.map((s) => s.stats.avg)), 2)} {unit}</span></li>
              <li className="flex items-center justify-between"><span className="text-muted-foreground">Best-series avg</span><span className="mono-num">{bestSeriesLabel(wellSeries, "avg", unit)}</span></li>
              <li className="flex items-center justify-between"><span className="text-muted-foreground">Highest peak</span><span className="mono-num">{bestSeriesLabel(wellSeries, "max", unit)}</span></li>
              <li className="pt-1 border-t border-border/60 text-[10.5px] text-muted-foreground leading-relaxed flex gap-1.5">
                <Waves className="h-3.5 w-3.5 shrink-0 text-slate-300 mt-0.5" />
                The dashed slate line on the overlay is the client-side average of all visible series per 50 m bucket.
              </li>
            </ul>
          </Panel>

          {/* Trend / anomaly detection notes */}
          <Panel
            title="Trend & Anomaly Detection Notes"
            subtitle="heuristic thresholds: strong trend vs stable · peak > 1.6× fleet median"
            className="md:col-span-2"
            actions={<AILabel kind="AI_ANALYSIS" />}
          >
            {anomalyNotes.length === 0 ? (
              <StateBlock kind="empty" title="No anomalies flagged" message="All series sit within neutral trends and fleet-median peak bounds." />
            ) : (
              <ul className="space-y-1.5 max-h-[168px] overflow-y-auto scrollbar-thin pr-1">
                {anomalyNotes.map((n) => (
                  <li key={n.code} className="flex items-start gap-2 rounded-lg border border-border/60 bg-secondary/30 px-2.5 py-2">
                    {n.severity === "high" ? <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" /> : <TrendingUp className="h-3.5 w-3.5 text-cyan-300 shrink-0 mt-0.5" />}
                    <p className="text-[11px] leading-relaxed">
                      <button type="button" className="mono-num font-semibold text-cyan-200 hover:underline" onClick={() => navigateTo(`/app/well-intelligence?well=${n.code}`)}>{n.code}</button>
                      {" — "}
                      {n.reasons.join("; ")}.
                    </p>
                  </li>
                ))}
                <li className="flex items-start gap-1.5 pt-1 text-[9.5px] text-muted-foreground">
                  {wellSeries.filter((s) => s.stats.trend === "DOWN").length > 0 ? <TrendingDown className="h-3 w-3 mt-0.5 shrink-0" /> : null}
                  Directional trend = first-10 vs last-10 sample means from the upstream statistics endpoint (Historical Data); exceedance test is client-side (AI Analysis).
                </li>
              </ul>
            )}
          </Panel>
        </div>
      )}

      {/* Events vs depth scatter */}
      <Panel
        title="Historical Events vs Depth — Severity Scatter"
        subtitle={`${events.length} indexed events · Y grouped by event type, sized by duration`}
        dense
        actions={
          eventsLoading ? <Badge variant="secondary" className="text-[9px]">loading…</Badge> : (
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => navigateTo("/app/knowledge-base?tab=events")}>
              Open Events Explorer
            </Button>
          )
        }
      >
        <div className="p-3">
          {eventsLoading && events.length === 0 ? (
            <StateBlock kind="loading" />
          ) : eventsError && events.length === 0 ? (
            <StateBlock
              kind="error" title="Events failed to load" message={eventsError}
              action={<Button variant="outline" size="sm" onClick={() => void loadEvents()}>Retry</Button>}
            />
          ) : events.length === 0 ? (
            <StateBlock kind="empty" title="No historical events" message="No drilling events indexed yet." />
          ) : (
            <>
              <div style={{ height: 380 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 4, left: 118 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis
                      type="number" dataKey="x" domain={["dataMin", "dataMax"]} tickMargin={6}
                      tickLine={false} axisLine={false} fontSize={10} tickFormatter={(v: number) => `${Math.round(v)}`}
                      label={{ value: "Depth (m MD)", position: "insideBottom", offset: -2, fontSize: 10, fill: "rgb(148 163 184)", dy: 8 }}
                    />
                    <YAxis
                      type="number" dataKey="y" domain={[-0.6, Math.max(0.6, eventRows.ordered.length - 0.4)]}
                      ticks={catTicks} tickLine={false} axisLine={false} fontSize={9.5} width={112}
                      tickFormatter={(v: number) => shortLabel(eventRows.ordered[v])}
                    />
                    <ZAxis type="number" dataKey="z" range={[30, 240]} />
                    <Tooltip
                      cursor={{ strokeDasharray: "4 3", stroke: "rgba(34,211,238,0.3)" }}
                      contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                      content={<EventTip />}
                    />
                    <Legend
                      verticalAlign="top" align="right" height={26} iconType="circle" iconSize={8}
                      formatter={(v: string) => <span className="text-[10.5px] text-foreground/85">{v}</span>}
                    />
                    {SEVERITIES.filter((sev) => (scatterBySeverity.get(sev)?.length ?? 0) > 0).map((sev) => (
                      <Scatter
                        key={sev}
                        name={`${sev.charAt(0)}${sev.slice(1).toLowerCase()} severity`}
                        data={scatterBySeverity.get(sev)}
                        fill={riskColor(sev)}
                        fillOpacity={0.62}
                        stroke={riskColor(sev)}
                        strokeOpacity={0.9}
                        isAnimationActive={false}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-[9.5px] text-muted-foreground mr-1">Severity legend:</span>
                {SEVERITIES.map((sev) => (
                  <RiskChip key={sev} level={sev} />
                ))}
                <span className="ml-auto text-[9.5px] text-muted-foreground">
                  Bubble size scales with incident duration. Source: <span className="mono-num">GET /api/events?limit=300</span>.
                </span>
              </div>
            </>
          )}
        </div>
      </Panel>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}

// ---------------- helpers ----------------

function avg(vals: Array<number | null>): number | null {
  const xs = vals.filter((v): v is number => v != null);
  if (!xs.length) return null;
  return Math.round((xs.reduce((s, v) => s + v, 0) / xs.length) * 100) / 100;
}

function bestSeriesLabel(series: ParamSeries[], key: "avg" | "max", unit: string): string {
  let best: ParamSeries | null = null;
  for (const s of series) {
    const v = s.stats[key];
    if (v == null) continue;
    if (!best || (best.stats[key] ?? -Infinity) < v) best = s;
  }
  if (!best) return "—";
  return `${fmtNum(best.stats[key], 1)} ${unit} · ${best.wellCode}`;
}

function shortLabel(typeKey?: string): string {
  if (!typeKey) return "";
  const label = EVENT_LABELS[typeKey] ?? typeKey;
  return label.length > 20 ? `${label.slice(0, 19)}…` : label;
}

/** Custom tooltip for the events scatter — reads the embedded event object. */
function EventTip(props: { active?: boolean; payload?: Array<{ payload?: { ev?: EventItem } }> }) {
  if (!props.active || !props.payload || props.payload.length === 0) return null;
  const ev = props.payload[0]?.payload?.ev;
  if (!ev) return null;
  return (
    <div className="rounded-lg border border-border/70 bg-background/95 px-3 py-2 text-xs shadow-xl max-w-[280px]">
      <div className="flex items-center gap-2 mb-1">
        <span className="mono-num font-semibold text-cyan-200">{ev.wellCode}</span>
        <RiskChip level={ev.severity} />
        <span className="ml-auto text-[10px] text-muted-foreground mono-num">{new Date(ev.dateOccurred).toISOString().slice(0, 10)}</span>
      </div>
      <p className="font-medium">{EVENT_LABELS[ev.eventType] ?? ev.eventType}</p>
      <p className="text-muted-foreground mt-0.5">@ {fmtNum(ev.depthMdM)} m MD · {fmtNum(ev.durationHr, 1)} h{ev.formationName ? ` · ${ev.formationName}` : ""}</p>
      {ev.description && <p className="mt-1 text-[11px] text-foreground/75 line-clamp-3 leading-relaxed">{ev.description}</p>}
      {ev.costImpactUsd != null && (
        <p className="mt-1 text-[10px] mono-num text-amber-300/90">Cost impact ${fmtNum(ev.costImpactUsd)}</p>
      )}
    </div>
  );
}
