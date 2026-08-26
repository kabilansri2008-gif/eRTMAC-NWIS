"use client";

/** Offset Wells — Tab B: Well Comparison (Task 7-a). */

import * as React from "react";
import { toast } from "sonner";
import {
  BrainCircuit, Search, Trash2, TriangleAlert,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Panel, RiskChip, AILabel, StateBlock } from "@/components/shared/ui-kit";
import { api, fmtNum, fmtHours } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { CHART_COLORS, AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import {
  COMPARE_METRICS, TOOLTIP_STYLE, normalizeScores, riskDotTone,
  type CompareMetricKey, type ParamSeries, type WellListItem,
} from "./shared";

const MAX_COMPARE = 10;
const SERVER_WELL_CAP = 8; // /api/analytics/parameters caps wells at 8 per request

export function CompareTab({ wells, listError, selected, onChange }: {
  wells: WellListItem[];
  listError: string | null;
  selected: string[];
  onChange: (codes: string[]) => void;
}) {
  const [query, setQuery] = React.useState("");
  const [activeMetric, setActiveMetric] = React.useState<CompareMetricKey>("ROP");
  const [seriesByMetric, setSeriesByMetric] = React.useState<Partial<Record<CompareMetricKey, ParamSeries[]>>>({});
  const [paramsLoading, setParamsLoading] = React.useState(false);
  const reqSeq = React.useRef(0);

  const byCode = React.useMemo(() => new Map(wells.map((w) => [w.code, w])), [wells]);
  const selWells = React.useMemo(
    () => selected.map((c) => byCode.get(c)).filter((w): w is WellListItem => Boolean(w)),
    [selected, byCode],
  );
  const selKey = selWells.map((w) => w.code).join(",");
  const enough = selKey.split(",").filter(Boolean).length >= 2;

  const filtered = React.useMemo(() => {
    if (!query) return wells;
    const lq = query.toLowerCase();
    return wells.filter((w) => w.code.toLowerCase().includes(lq) || w.name.toLowerCase().includes(lq));
  }, [wells, query]);

  const toggle = (code: string) => {
    if (selected.includes(code)) {
      onChange(selected.filter((c) => c !== code));
      return;
    }
    if (selected.length >= MAX_COMPARE) {
      toast.info(`Comparison is limited to ${MAX_COMPARE} wells — deselect one first.`);
      return;
    }
    onChange([...selected, code]);
  };

  // ---- fetch all six metric series whenever the selection stabilizes
  React.useEffect(() => {
    const codes = selKey ? selKey.split(",") : [];
    if (codes.length < 2) {
      setSeriesByMetric({});
      return;
    }
    let alive = true;
    const reqId = ++reqSeq.current;
    setParamsLoading(true);

    Promise.all(
      COMPARE_METRICS.map(async (m) => {
        try {
          const res = await api.get<{ series: ParamSeries[] }>(
            `/api/analytics/parameters?metric=${m.key}&wellCodes=${encodeURIComponent(codes.join(","))}&maxWells=${Math.min(SERVER_WELL_CAP, codes.length)}`,
          );
          return { ok: true as const, key: m.key, series: res.series };
        } catch (err) {
          return { ok: false as const, key: m.key, error: err instanceof Error ? err.message : "request failed" };
        }
      }),
    ).then((settled) => {
      if (!alive || reqId !== reqSeq.current) return;
      const next: Partial<Record<CompareMetricKey, ParamSeries[]>> = {};
      const failures: string[] = [];
      for (const s of settled) {
        if (s.ok) next[s.key] = s.series;
        else failures.push(`${s.key}: ${s.error}`);
      }
      setSeriesByMetric(next);
      if (failures.length > 0) toast.error(`Some parameter series failed — ${failures[0]}`);
      setParamsLoading(false);
    });

    return () => { alive = false; };
  }, [selKey]);

  // ---- multi-line chart data for active metric
  const chartRows = React.useMemo(() => {
    const series = seriesByMetric[activeMetric];
    if (!series || series.length === 0) return [];
    const depthSet = new Set<number>();
    for (const s of series) for (const p of s.points) depthSet.add(Math.round(p.mdM));
    const depths = Array.from(depthSet).sort((a, b) => a - b);
    return depths.map((md) => {
      const row: Record<string, number> = { md };
      for (const s of series) {
        const hit = s.points.find((p) => Math.round(p.mdM) === md);
        if (hit != null) row[s.wellCode] = hit.value;
      }
      return row;
    });
  }, [seriesByMetric, activeMetric]);

  const ropAvgByCode = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const s of seriesByMetric.ROP ?? []) {
      if (s.stats.avg != null) map.set(s.wellCode, s.stats.avg);
    }
    return map;
  }, [seriesByMetric]);

  // ---- normalized radar rows (axis-major)
  const radarRows = React.useMemo(() => {
    if (selWells.length < 2) return [];
    const tdN = normalizeScores(selWells.map((w) => w.tdM));
    const ropN = normalizeScores(selWells.map((w) => ropAvgByCode.get(w.code) ?? NaN));
    const nptN = normalizeScores(selWells.map((w) => w.nptHours), true);
    const relN = normalizeScores(selWells.map((w) => w.criticalEventCount), true);
    const build = (axis: string, scores: number[]) => ({
      axis,
      ...Object.fromEntries(selWells.map((w, i) => [w.code, scores[i]])),
    });
    return [
      build("TD reach", tdN),
      build("Avg ROP", ropN),
      build("Low NPT", nptN),
      build("Reliability", relN),
    ];
  }, [selWells, ropAvgByCode]);

  const summary = React.useMemo(() => buildAiSummary(selWells, ropAvgByCode), [selWells, ropAvgByCode]);
  const colorOf = (code: string) => CHART_COLORS[selected.indexOf(code) % CHART_COLORS.length];

  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-5 gap-4 items-start">
        {/* -------- selection */}
        <Panel title="Select Wells" subtitle={`choose 2–${MAX_COMPARE} offsets to compare`} className="lg:col-span-2">
          <div className="relative mb-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter well index…"
              aria-label="Filter wells"
              className="h-8 pl-8 text-xs bg-background/40"
            />
          </div>

          {listError && !wells.length && <StateBlock kind="error" title="Index unavailable" message={listError} />}

          <div className="max-h-[300px] overflow-y-auto scrollbar-thin space-y-0.5 pr-0.5" role="group" aria-label="Well selection checkboxes">
            {(listError && !wells.length ? [] : filtered).map((w) => (
              <label
                key={w.id}
                className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                  selected.includes(w.code) ? "border-cyan-400/40 bg-cyan-400/[0.07]" : "border-border/50 hover:bg-secondary/40"
                }`}
              >
                <Checkbox
                  checked={selected.includes(w.code)}
                  onCheckedChange={() => toggle(w.code)}
                  aria-label={`Compare ${w.code}`}
                  className="h-3.5 w-3.5"
                />
                <span className="h-2 w-2 rounded-full shrink-0" style={{ background: riskDotTone(w.riskLevel) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs mono-num font-semibold">{w.code}</span>
                  <span className="block text-[9px] text-muted-foreground truncate">{w.name}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block mono-num text-[9px] text-muted-foreground">{fmtNum(w.tdM)} m</span>
                  <span className="block mono-num text-[9px] text-muted-foreground">{fmtHours(w.nptHours)}</span>
                </span>
              </label>
            ))}
            {!listError && filtered.length === 0 && (
              <p className="text-center text-[11px] text-muted-foreground py-6">No wells match “{query}”.</p>
            )}
          </div>

          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border/50">
            <Badge variant="secondary" className="mono-num text-[10px]">{selected.length}/{MAX_COMPARE} selected</Badge>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="ml-auto h-7 text-[11px]" disabled={selected.length === 0}>
                  <Trash2 className="h-3 w-3 mr-1" /> Clear selection
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset comparison selection?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes all {selected.length} selected well{selected.length === 1 ? "" : "s"} and clears loaded parameter overlays and charts. You can re-select wells afterwards.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep selection</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onChange([])}>Clear all</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </Panel>

        {/* -------- parameters + AI summary */}
        <Panel
          title="Parameter Comparison"
          subtitle={enough ? `${selWells.length} wells · click-through to any profile` : "select at least two wells"}
          className="lg:col-span-3"
          actions={<AILabel kind="HISTORICAL_DATA" />}
        >
          {selWells.length < 2 ? (
            <StateBlock kind="empty" title="Pick 2–10 wells" message="Tick checkboxes on the left (or use 'compare +' inside the Finder results) to build a side-by-side table." />
          ) : paramsLoading ? (
            <div className="space-y-2" role="status" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 shimmer rounded-md" />)}</div>
          ) : (
            <>
              <div className="overflow-x-auto scrollbar-thin -mx-1">
                <table className="w-full text-left text-xs min-w-[520px]" aria-label="Well parameter comparison">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 px-2 sticky left-0 glass-strong">Parameter</th>
                      {selWells.map((w, i) => (
                        <th key={w.code} className="py-2 px-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigateTo(`/app/well-intelligence?well=${w.code}`)}
                            className="inline-flex items-center gap-1.5 hover:text-primary transition-colors focus-visible:outline-none"
                            title={`Open ${w.code}`}
                          >
                            <span className="h-2 w-2 rounded-full inline-block" style={{ background: colorOf(w.code) }} aria-hidden />
                            <span className="mono-num font-semibold normal-case tracking-normal">{w.code}</span>
                            <span className="text-[8.5px] opacity-60">#{i + 1}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Row label="Field" cells={selWells.map((w) => w.fieldName)} />
                    <Row label="Primary Formation" cells={selWells.map((w) => w.plannedFormation ?? "—")} />
                    <Row label="Total Depth" cells={selWells.map((w) => `${fmtNum(w.tdM)} m`)} mono />
                    <Row label="Type / Status" cells={selWells.map((w) => `${w.type} · ${w.status}`)} />
                    <Row label="Deviation" cells={selWells.map((w) => w.deviationType)} mono />
                    <Row label="Risk Level" nodes={selWells.map((w) => <RiskChip key={w.code} level={w.riskLevel} />)} />
                    <Row label="Critical Events" mono cells={selWells.map((w) => String(w.criticalEventCount))} />
                    <Row label="NPT Hours" mono cells={selWells.map((w) => fmtHours(w.nptHours))} />
                    {COMPARE_METRICS.map((m) => (
                      <Row
                        key={m.key}
                        label={`${m.label} avg (${m.unit})`}
                        mono
                        cells={selWells.map((w) => {
                          const s = (seriesByMetric[m.key] ?? []).find((x) => x.wellCode === w.code);
                          if (!s || s.stats.avg == null) {
                            return selWells.length > SERVER_WELL_CAP && selected.indexOf(w.code) >= SERVER_WELL_CAP ? "n/a*" : "—";
                          }
                          return String(Math.round(s.stats.avg * 100) / 100);
                        })}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              {selWells.length > SERVER_WELL_CAP && (
                <p className="text-[9.5px] text-muted-foreground mt-1.5 flex items-center gap-1">
                  <TriangleAlert className="h-3 w-3 shrink-0 text-amber-300" /> * The analytics endpoint overlays at most {SERVER_WELL_CAP} wells per request — parameter rows show n/a beyond that cap; index-level rows cover all selections.
                </p>
              )}
              <div className="mt-3 rounded-lg border border-cyan-400/25 bg-cyan-400/[0.04] p-3 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <BrainCircuit className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                  <p className="text-[11px] font-semibold">AI Summary</p>
                  <AILabel kind="AI_ANALYSIS" className="ml-auto" />
                </div>
                <p className="text-[11px] leading-relaxed text-foreground/85">{summary}</p>
                <p className="text-[9px] text-muted-foreground">Deterministic offline template over indexed history — no external model call.</p>
              </div>
            </>
          )}
        </Panel>
      </div>

      {/* -------- charts */}
      {enough && (
        <div className="grid xl:grid-cols-2 gap-4">
          <Panel
            title={`${metricLabel(activeMetric)} vs Depth`}
            subtitle={`per-well series · colors match the table headers`}
            actions={
              <Select value={activeMetric} onValueChange={(v) => setActiveMetric(v as CompareMetricKey)}>
                <SelectTrigger className="w-[150px] h-8 text-xs" aria-label="Chart metric">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMPARE_METRICS.map((m) => (
                    <SelectItem key={m.key} value={m.key}>{m.label} ({m.unit})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          >
            {paramsLoading && chartRows.length === 0 ? (
              <Skeleton className="h-[260px] shimmer rounded-xl" />
            ) : chartRows.length === 0 ? (
              <StateBlock kind="empty" title="No samples returned" message="The analytics engine has no downsampled points for this metric across the selection." />
            ) : (
              <div className="h-[260px]" role="img" aria-label={`${metricLabel(activeMetric)} versus depth for compared wells`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartRows} margin={{ top: 8, right: 14, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 8%)" />
                    <XAxis dataKey="md" tickLine={false} axisLine={false} fontSize={9} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} name="MD (m)" />
                    <YAxis tickLine={false} axisLine={false} fontSize={9} width={44} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    {selWells.slice(0, SERVER_WELL_CAP).map((w) => (
                      <Line
                        key={w.code}
                        type="monotone"
                        dataKey={w.code}
                        stroke={colorOf(w.code)}
                        strokeWidth={1.6}
                        dot={false}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel title="Normalized Performance Radar" subtitle="relative standing per axis (higher = better within this selection)" actions={<AILabel kind="HISTORICAL_DATA" />}>
            {radarRows.length === 0 ? (
              <StateBlock kind="empty" title="Radar needs 2+ wells" />
            ) : (
              <div className="h-[260px]" role="img" aria-label="Normalized performance radar across compared wells">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarRows} outerRadius="72%">
                    <PolarGrid stroke="oklch(1 0 0 / 12%)" />
                    <PolarAngleAxis dataKey="axis" tick={{ fontSize: 10 }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 8 }} axisLine={false} />
                    {selWells.slice(0, SERVER_WELL_CAP).map((w) => (
                      <Radar key={w.code} dataKey={w.code} stroke={colorOf(w.code)} fill={colorOf(w.code)} fillOpacity={0.08} strokeWidth={1.4} />
                    ))}
                    <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => `${v} / 100`} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[9px] text-muted-foreground">
              <span>TD reach — deepest offset leads</span>
              <span>Avg ROP — fastest penetration leads</span>
              <span>Low NPT — fewest lost hours lead</span>
              <span>Reliability — fewest critical incidents lead</span>
            </div>
          </Panel>
        </div>
      )}

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}

function Row({ label, cells, nodes, mono }: {
  label: string; cells?: string[]; nodes?: React.ReactNode[]; mono?: boolean;
}) {
  return (
    <tr className="border-t border-border/40 hover:bg-secondary/30 transition-colors align-top">
      <td className="py-2 px-2 font-medium text-muted-foreground sticky left-0 glass-strong whitespace-nowrap">{label}</td>
      {nodes
        ? nodes.map((n, i) => <td key={i} className="py-2 px-2">{n}</td>)
        : (cells ?? []).map((c, i) => <td key={i} className={`py-2 px-2 ${mono ? "mono-num" : ""}`}>{c}</td>)}
    </tr>
  );
}

function metricLabel(key: CompareMetricKey): string {
  return COMPARE_METRICS.find((m) => m.key === key)?.label ?? key;
}

/** Deterministic template AI summary — best NPT + fewest critical events narrative. */
function buildAiSummary(sel: WellListItem[], ropAvgByCode: Map<string, number>): string {
  if (sel.length === 0) return "";
  if (sel.length === 1) {
    const w = sel[0];
    return `${w.code} is the only well currently selected. Add at least one more offset to unlock comparative analysis.`;
  }
  const sorted = [...sel].sort((a, b) => a.code.localeCompare(b.code));
  const minNpt = Math.min(...sorted.map((w) => w.nptHours));
  const minCrit = Math.min(...sorted.map((w) => w.criticalEventCount));
  const maxTd = Math.max(...sorted.map((w) => w.tdM));

  const withMin = (values: number[], target: number) =>
    sorted.filter((_, i) => values[i] === target).map((w) => w.code);
  const nptBest = withMin(sorted.map((w) => w.nptHours), minNpt);
  const critBest = withMin(sorted.map((w) => w.criticalEventCount), minCrit);
  const tdBest = withMin(sorted.map((w) => w.tdM), maxTd);
  const names = (codes: string[]) => codes.length <= 3 ? codes.join(", ") : `${codes.slice(0, 3).join(", ")} +${codes.length - 3} more`;

  const ropVals = sorted.map((w) => ropAvgByCode.get(w.code)).filter((v): v is number => v != null);
  const maxRop = ropVals.length > 0 ? Math.max(...ropVals) : null;
  const ropBest = maxRop == null ? [] : withMin(sorted.map((w) => -(ropAvgByCode.get(w.code) ?? -Infinity)), -maxRop);

  const parts: string[] = [];
  parts.push(
    `Across the ${sorted.length} compared wells, ${names(nptBest)} delivered the lowest non-productive time (${fmtHours(minNpt)})`,
    `${names(critBest)} recorded the fewest high-severity incidents (${minCrit})`,
    `${names(tdBest)} reached the deepest target (${fmtNum(maxTd)} m TD).`,
  );
  if (ropBest.length > 0 && maxRop != null) {
    parts.push(`For penetration rate, ${names(ropBest)} led the group at ~${maxRop.toFixed(1)} m/h average ROP.`);
  }
  parts.push(`Use ${nptBest[0]} as the primary analog when transferability outweighs depth reach, cross-checking its event timeline against the others before finalizing the drilling program.`);
  return parts.join(". ");
}
