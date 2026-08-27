"use client";

import * as React from "react";
import {
  RefreshCw, Radar, Crosshair, Gauge, ShieldAlert, Download, TrendingUp, TrendingDown, MoveRight, Loader2,
} from "lucide-react";
import {
  PageHeader, Panel, StatCard, StateBlock, RiskChip, AILabel, riskColor,
} from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/components/shared/api";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";

// ---------------------------------------------------------------- types

type Status = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

interface PlotPt { tvdM: number; nsM: number; ewM: number }

interface Approach {
  wellCode: string;
  fieldName: string;
  distanceSurfaceKm: number;
  deviationType: string;
  tdM: number;
  closestApproachMdM: number;
  closestApproachTvdM: number;
  lateralDistanceM: number;
  travelAngleDeg: number;
  separationFactor: number;
  status: Status;
  parallelRiskMeters: number;
  recommendation: string;
  path: PlotPt[];
}

interface ScanResponse {
  plannedWell: { code: string; plannedDepthM: number; fieldCode: string; lat: number; lng: number };
  surveyConfidenceNote: string;
  scan: { radiusKm: number; wellsScanned: number; candidatesConsidered: number };
  plannedSynthesized: boolean;
  plannedPath: PlotPt[];
  approaches: Approach[];
  summaryText: string;
  classification: string;
  disclaimer: string;
}

// ---------------------------------------------------------------- small utils

function nearestPointByTvd(path: PlotPt[], tvd: number): PlotPt {
  let best = path[0];
  let bestDiff = Infinity;
  for (const p of path) {
    const d = Math.abs(p.tvdM - tvd);
    if (d < bestDiff) { bestDiff = d; best = p; }
  }
  return best;
}

/** Point on the planned polyline at (or nearest to) a given TVD. */
function planPointAt(plannedPath: PlotPt[], tvd: number): PlotPt {
  return nearestPointByTvd(plannedPath, tvd);
}

function trendOf(parallelRiskMeters: number): { Icon: typeof TrendingUp; label: string; cls: string } {
  if (parallelRiskMeters >= 1200) return { Icon: TrendingUp, label: "extended parallel exposure", cls: "text-amber-300" };
  if (parallelRiskMeters >= 500) return { Icon: MoveRight, label: "sustained corridor", cls: "text-muted-foreground" };
  return { Icon: TrendingDown, label: "brief closure", cls: "text-emerald-300" };
}

// =================================================================== VIEW

export default function AntiCollisionView() {
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const [radiusKm, setRadiusKm] = React.useState(5);
  const [data, setData] = React.useState<ScanResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [retryTick, setRetryTick] = React.useState(0);
  const [detail, setDetail] = React.useState<Approach | null>(null);

  // SVG hover tooltip state
  const plotWrapRef = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<{ idx: number; x: number; y: number } | null>(null);

  // ------------------------------------------------------------ loader

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ScanResponse>(`/api/anti-collision?plannedWellCode=${encodeURIComponent(plannedWellCode)}&radiusKm=${radiusKm}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Anti-collision scan failed.");
    } finally {
      setLoading(false);
    }
  }, [plannedWellCode, radiusKm]);

  React.useEffect(() => { void load(); }, [load, retryTick]);

  // ------------------------------------------------------------ derived

  const approaches = data?.approaches ?? [];
  const closest = approaches.length ? approaches.reduce((a, b) => (a.lateralDistanceM <= b.lateralDistanceM ? a : b)) : null;
  const lowestSf = approaches.length ? approaches.reduce((a, b) => (a.separationFactor <= b.separationFactor ? a : b)) : null;
  const criticalCount = approaches.filter((a) => a.status === "CRITICAL").length;
  const highCount = approaches.filter((a) => a.status === "HIGH").length;
  const worstStatus: Status = criticalCount > 0 ? "CRITICAL" : highCount > 0 ? "HIGH" : approaches.some((a) => a.status === "MEDIUM") ? "MEDIUM" : "LOW";

  // Plot extent: cover data + rings with margin
  const extent = React.useMemo(() => {
    let maxAbs = 2000;
    for (const p of data?.plannedPath ?? []) maxAbs = Math.max(maxAbs, Math.abs(p.nsM), Math.abs(p.ewM));
    for (const a of approaches) for (const p of a.path) maxAbs = Math.max(maxAbs, Math.abs(p.nsM), Math.abs(p.ewM));
    return Math.ceil((maxAbs * 1.12) / 250) * 250;
  }, [data]);

  // ------------------------------------------------------------ export CSV

  function exportCsv() {
    if (!data || !approaches.length) return;
    const header = ["wellCode", "fieldName", "surfaceDistanceKm", "offsetTdM", "closestApproachMdM", "closestApproachTvdM", "lateralDistanceM", "separationFactor", "status", "travelAngleDeg", "parallelRiskMeters"];
    const rows = approaches.map((a) => [
      a.wellCode, a.fieldName, a.distanceSurfaceKm, a.tdM, a.closestApproachMdM, a.closestApproachTvdM,
      a.lateralDistanceM, a.separationFactor, a.status, a.travelAngleDeg, a.parallelRiskMeters,
    ].join(","));
    const blob = new Blob([`${header.join(",")}\n${rows.join("\n")}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `anti-collision-${data.plannedWell.code}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // ------------------------------------------------------------ render

  return (
    <div className="space-y-4">
      <PageHeader
        title="Anti-Collision Analyzer"
        description={`Separation analysis of the ${plannedWellCode} planned trajectory against every surveyed offset well inside the scan radius — travel angles, closest approaches and survey-confidence guidance.`}
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Well Map", href: "#/app/well-map" }, { label: "Anti-Collision" }]}
        actions={
          <>
            <Select value={String(radiusKm)} onValueChange={(v) => setRadiusKm(Number(v))}>
              <SelectTrigger className="w-[118px] h-9 text-xs" aria-label="Scan radius">
                <Radar className="h-3.5 w-3.5 mr-1 text-primary/80" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3 km radius</SelectItem>
                <SelectItem value="5">5 km radius</SelectItem>
                <SelectItem value="10">10 km radius</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setRetryTick((t) => t + 1)} disabled={loading}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </Button>
          </>
        }
      />

      {loading && !data ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="glass-panel rounded-xl p-4"><div className="h-14 shimmer rounded-lg bg-secondary/30" /></div>
            ))}
          </div>
          <div className="glass-panel rounded-xl p-6 h-[420px] shimmer bg-secondary/20" />
        </div>
      ) : error && !data ? (
        <StateBlock
          kind="error"
          title="Scan failed"
          message={error}
          action={<Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setRetryTick((t) => t + 1)}><RefreshCw className="h-3.5 w-3.5" /> Retry scan</Button>}
        />
      ) : data ? (
        <>
          {/* ---- Stat row ---- */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatCard
              label="Wells Scanned"
              value={loading ? "…" : data.scan.candidatesConsidered}
              sub={`${data.scan.wellsScanned} drilled wells in database · ${data.scan.radiusKm} km radius`}
              icon={<Radar className="h-4 w-4" />}
            />
            <StatCard
              label="Closest Approach"
              value={loading ? "…" : closest ? `${Math.round(closest.lateralDistanceM)} m` : "—"}
              sub={closest ? `${closest.wellCode} @ ${closest.closestApproachTvdM} m TVD` : "no offsets inside radius"}
              icon={<Crosshair className="h-4 w-4" />}
              tone={closest && (closest.status === "CRITICAL" || closest.status === "HIGH") ? "red" : closest?.status === "MEDIUM" ? "amber" : "cyan"}
            />
            <StatCard
              label="Lowest Separation Factor"
              value={loading ? "…" : lowestSf ? `${lowestSf.separationFactor.toFixed(2)}×` : "—"}
              sub={lowestSf ? `${lowestSf.wellCode} · ${lowestSf.status}` : "—"}
              icon={<Gauge className="h-4 w-4" />}
              tone={lowestSf?.status === "CRITICAL" || lowestSf?.status === "HIGH" ? "red" : lowestSf?.status === "MEDIUM" ? "amber" : "green"}
              onClick={lowestSf ? () => setDetail(lowestSf) : undefined}
            />
          </div>

          {/* ---- Summary banner ---- */}
          <section
            aria-label="Scan summary"
            className="glass-panel rounded-xl p-4 flex flex-wrap items-start gap-3"
            style={{ borderLeft: `3px solid ${riskColor(worstStatus)}` }}
          >
            <ShieldAlert className="h-5 w-5 mt-0.5 shrink-0" style={{ color: riskColor(worstStatus) }} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 className="text-[13px] font-semibold tracking-wide text-foreground/90">Scan Verdict</h2>
                <AILabel kind="AI_ANALYSIS" />
                {(criticalCount > 0 || highCount > 0) ? (
                  <>
                    <Badge variant="destructive" className="text-[10px] px-1.5 h-4.5">{criticalCount} CRITICAL</Badge>
                    <Badge className="text-[10px] px-1.5 h-4.5 bg-rose-400/15 text-rose-200 border border-rose-400/25">{highCount} HIGH</Badge>
                  </>
                ) : (
                  <Badge className="text-[10px] px-1.5 h-4.5 bg-emerald-400/10 text-emerald-200 border border-emerald-400/25">No hazards flagged</Badge>
                )}
              </div>
              <p className="text-xs text-foreground/85 leading-relaxed">{data.summaryText}</p>
              {data.plannedSynthesized && (
                <p className="mt-2 flex items-center gap-2 text-[11px] text-amber-200/90">
                  <AILabel kind="SIMULATION" /> Planned well path synthesized from design assumptions — verify after first survey run.
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs shrink-0" onClick={exportCsv} disabled={!approaches.length}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </section>

          {/* ---- Plan-view SVG ---- */}
          <Panel
            title={`Plan View — Lateral Separation (${data.scan.radiusKm} km)`}
            subtitle={data.surveyConfidenceNote}
            actions={<AILabel kind="AI_ANALYSIS" />}
            dense
          >
            <div ref={plotWrapRef} className="relative px-4 pt-4 pb-1">
              <svg viewBox={`${-extent} ${-extent} ${extent * 2} ${extent * 2}`} className="w-full max-h-[520px]" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan view of well trajectories">
                {/* axes */}
                <line x1={-extent} y1={0} x2={extent} y2={0} stroke="oklch(1 0 0 / 8%)" strokeWidth={extent * 0.002} />
                <line x1={0} y1={-extent} x2={0} y2={extent} stroke="oklch(1 0 0 / 8%)" strokeWidth={extent * 0.002} />
                {[{ l: "N", x: 0, y: -extent * 0.965 }, { l: "E", x: extent * 0.965, y: 0 }, { l: "S", x: 0, y: extent * 0.985 }, { l: "W", x: -extent * 0.965, y: 0 }].map((c) => (
                  <text key={c.l} x={c.x} y={c.y} fill="oklch(1 0 0 / 35%)" fontSize={extent * 0.032} textAnchor="middle">{c.l}</text>
                ))}
                {/* range rings */}
                {[500, 1000, 2000].filter((r) => r < extent).map((r) => (
                  <g key={r}>
                    <circle cx={0} cy={0} r={r} fill="none" stroke="oklch(1 0 0 / 12%)" strokeWidth={extent * 0.0015} strokeDasharray={`${r * 0.05} ${r * 0.04}`} />
                    <text x={0} y={-r + extent * 0.035} fill="oklch(1 0 0 / 28%)" fontSize={extent * 0.026} textAnchor="middle">{r} m</text>
                  </g>
                ))}
                {/* surface offsets near center */}
                {[100, 200, 300].map((r) => (<circle key={`minor-${r}`} cx={0} cy={0} r={r} fill="none" stroke="oklch(1 0 0 / 7%)" strokeWidth={extent * 0.0012} />))}

                {/* offset paths */}
                {approaches.map((a, idx) => {
                  const pts = a.path.map((p) => `${p.ewM},${-p.nsM}`).join(" ");
                  const cAp = nearestPointByTvd(a.path, a.closestApproachTvdM);
                  const pAp = planPointAt(data.plannedPath, a.closestApproachTvdM);
                  const isHovered = hover?.idx === idx;
                  return (
                    <g key={a.wellCode}>
                      <polyline points={pts} fill="none" stroke={riskColor(a.status)} strokeWidth={isHovered ? extent * 0.010 : extent * 0.006} opacity={hover == null || isHovered ? 0.95 : 0.35} strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke-width .12s, opacity .12s" }} />
                      {/* connector between paths at closest approach */}
                      <line x1={pAp.ewM} y1={-pAp.nsM} x2={cAp.ewM} y2={-cAp.nsM} stroke={riskColor(a.status)} strokeWidth={extent * 0.0035} strokeDasharray={`${extent * 0.012} ${extent * 0.008}`} opacity={hover == null || isHovered ? 0.75 : 0.25} />
                      <circle cx={cAp.ewM} cy={-cAp.nsM} r={extent * (isHovered ? 0.016 : 0.011)} fill={riskColor(a.status)} stroke="#0b1526" strokeWidth={extent * 0.003} />
                      <text x={cAp.ewM} y={-cAp.nsM - extent * 0.02} fill={riskColor(a.status)} fontSize={extent * 0.026} textAnchor="middle" fontWeight={600}>{a.wellCode}</text>
                      {/* fat invisible hit line */}
                      <polyline
                        points={pts}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={extent * 0.05}
                        onMouseEnter={(e) => {
                          const rect = plotWrapRef.current?.getBoundingClientRect();
                          setHover({ idx, x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) });
                        }}
                        onMouseLeave={() => setHover(null)}
                      />
                    </g>
                  );
                })}

                {/* planned path */}
                {(() => {
                  const pts = data.plannedPath.map((p) => `${p.ewM},${-p.nsM}`).join(" ");
                  const end = data.plannedPath[data.plannedPath.length - 1];
                  const dSize = extent * 0.022;
                  return (
                    <g>
                      <polyline points={pts} fill="none" stroke="#22d3ee" strokeWidth={extent * 0.009} strokeLinecap="round" strokeLinejoin="round" opacity={hover == null ? 1 : 0.95} />
                      <path d={`M ${end.ewM} ${-end.nsM - dSize} L ${end.ewM + dSize} ${-end.nsM} L ${end.ewM} ${-end.nsM + dSize} L ${end.ewM - dSize} ${-end.nsM} Z`} fill="#22d3ee" stroke="#0b1526" strokeWidth={extent * 0.003} />
                      <text x={end.ewM + dSize * 2.1} y={-end.nsM + extent * 0.01} fill="#67e8f9" fontSize={extent * 0.032} fontWeight={700}>{data.plannedWell.code}</text>
                    </g>
                  );
                })()}

                {/* planned surface location */}
                <circle cx={0} cy={0} r={extent * 0.007} fill="none" stroke="#22d3ee" strokeWidth={extent * 0.004} />
              </svg>

              {/* hover tooltip */}
              {hover != null && approaches[hover.idx] && (
                <div
                  className="pointer-events-none absolute z-20 rounded-lg border border-border/70 bg-background/95 backdrop-blur px-3 py-2 shadow-xl text-[11px] leading-snug min-w-[190px]"
                  style={{ left: Math.min(hover.x + 14, (plotWrapRef.current?.clientWidth ?? 400) - 210), top: Math.max(hover.y - 10, 4) }}
                  role="tooltip"
                >
                  <p className="font-semibold text-foreground/90 mb-0.5 flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: riskColor(approaches[hover.idx].status) }} />
                    {approaches[hover.idx].wellCode}
                    <span className="text-muted-foreground font-normal">· {approaches[hover.idx].fieldName}</span>
                  </p>
                  <p>Min separation <span className="mono-num text-cyan-200">{Math.round(approaches[hover.idx].lateralDistanceM)}</span> m</p>
                  <p>at <span className="mono-num">{approaches[hover.idx].closestApproachTvdM}</span> m TVD (MD <span className="mono-num">{approaches[hover.idx].closestApproachMdM}</span>)</p>
                  <p>SF <span className="mono-num">{approaches[hover.idx].separationFactor.toFixed(2)}×</span></p>
                  <p className="text-muted-foreground mt-0.5">Travel angle {approaches[hover.idx].travelAngleDeg}° · parallel {approaches[hover.idx].parallelRiskMeters} m</p>
                </div>
              )}
            </div>

            {/* legend */}
            <div className="px-4 pb-4 pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="inline-block w-5 h-0.5 bg-cyan-400" /> {data.plannedWell.code} planned</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-5 h-0.5" style={{ background: "#ef4444" }} /> CRITICAL (SF&lt;1)</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-5 h-0.5" style={{ background: "#fb7185" }} /> HIGH (&lt;1.5)</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-5 h-0.5" style={{ background: "#fbbf24" }} /> MEDIUM (&lt;2.5)</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-5 h-0.5" style={{ background: "#34d399" }} /> LOW (≥2.5)</span>
              <span className="ml-auto">{data.scan.candidatesConsidered} of {data.scan.wellsScanned} drilled wells inside {data.scan.radiusKm} km</span>
            </div>
          </Panel>

          {/* ---- Separations table ---- */}
          <Panel title="Approach Register" subtitle="Sorted by minimum lateral separation — click a row for full approach detail" actions={<AILabel kind="HISTORICAL_DATA" />} dense>
            {approaches.length === 0 ? (
              <StateBlock kind="empty" title="No offset wells inside the scan radius" message="Increase the radius or move the planned surface location." />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border/60">
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9">Well</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9">Field</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9 text-right">Surface Dist</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9 text-right">Closest (m)</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9 text-right">@ TVD (m)</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9 text-right">Sep Factor</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9">Status</TableHead>
                      <TableHead className="text-[10.5px] uppercase tracking-wider h-9">Exposure</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {approaches.map((a) => {
                      const trend = trendOf(a.parallelRiskMeters);
                      return (
                        <TableRow
                          key={a.wellCode}
                          className="cursor-pointer border-border/40 hover:bg-secondary/40 transition-colors"
                          onClick={() => setDetail(a)}
                          tabIndex={0}
                          onKeyDown={(e) => { if (e.key === "Enter") setDetail(a); }}
                          aria-label={`Open ${a.wellCode} approach detail`}
                        >
                          <TableCell className="mono-num text-xs font-semibold py-2.5">{a.wellCode}</TableCell>
                          <TableCell className="text-xs text-muted-foreground py-2.5">{a.fieldName}</TableCell>
                          <TableCell className="mono-num text-xs text-right py-2.5">{a.distanceSurfaceKm.toFixed(2)} km</TableCell>
                          <TableCell className="mono-num text-xs text-right py-2.5">{Math.round(a.lateralDistanceM)}</TableCell>
                          <TableCell className="mono-num text-xs text-right py-2.5">{a.closestApproachTvdM}</TableCell>
                          <TableCell className="mono-num text-xs text-right font-semibold py-2.5" style={{ color: riskColor(a.status) }}>{a.separationFactor.toFixed(2)}×</TableCell>
                          <TableCell className="py-2.5"><RiskChip level={a.status} /></TableCell>
                          <TableCell className="py-2.5">
                            <span className={`inline-flex items-center gap-1 text-[10.5px] ${trend.cls}`} title={`${trend.label}: ${a.parallelRiskMeters} m of TVD within 2× closest approach`}>
                              <trend.Icon className="h-3.5 w-3.5" /> {a.parallelRiskMeters} m
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>

          {/* ---- Detail dialog ---- */}
          <Dialog open={detail != null} onOpenChange={(o) => { if (!o) setDetail(null); }}>
            <DialogContent className="max-w-md">
              {detail && (
                <>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: riskColor(detail.status) }} />
                      {detail.wellCode}
                      <RiskChip level={detail.status} className="ml-1" />
                    </DialogTitle>
                    <DialogDescription className="text-xs">{detail.fieldName} · deviation {detail.deviationType} · TD {detail.tdM} m</DialogDescription>
                  </DialogHeader>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {[
                      ["Surface distance", `${detail.distanceSurfaceKm.toFixed(2)} km`],
                      ["Minimum separation", `${Math.round(detail.lateralDistanceM)} m`],
                      ["At TVD / MD", `${detail.closestApproachTvdM} m / ${detail.closestApproachMdM} m`],
                      ["Separation factor", `${detail.separationFactor.toFixed(2)}×`],
                      ["Travel angle at close point", `${detail.travelAngleDeg}°`],
                      ["Parallel exposure ≤2× sep", `${detail.parallelRiskMeters} m of TVD`],
                    ].map(([k, v]) => (
                      <div key={k as string} className="contents">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="mono-num text-right text-foreground/90">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 mt-1">
                    <p className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-primary/90 mb-1"><AILabel kind="RECOMMENDATION" /></p>
                    <p className="text-xs leading-relaxed text-foreground/85">{detail.recommendation}</p>
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-relaxed mt-1">{AI_DISCLAIMER}</p>
                </>
              )}
            </DialogContent>
          </Dialog>
        </>
      ) : null}

      <footer className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed flex gap-2">
        <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground/70" />
        <span>{DEMO_DATA_NOTICE} {AI_DISCLAIMER}</span>
      </footer>
    </div>
  );
}
