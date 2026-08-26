"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Globe2, Radar, GitBranch, Activity, ShieldAlert, BellRing, FileStack, Sparkles,
  ArrowUpRight, BrainCircuit, Clock3, Layers,
} from "lucide-react";
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip,
  AreaChart, Area, CartesianGrid,
} from "recharts";
import { PageHeader, Panel, StatCard, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { EVENT_LABELS, NPT_LABELS, DEMO_DATA_NOTICE, AI_DISCLAIMER } from "@/lib/constants";
import dynamicImport from "next/dynamic";

const NwisMap = dynamicImport(() => import("@/components/shared/nwis-map").then((m) => m.NwisMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-[320px] rounded-xl bg-secondary/40 shimmer" />,
});

interface StatsResponse {
  cards: {
    totalWells: number; drilledWells: number; nearbyWells: number; similarWells: number;
    historicalEvents: number; highRiskZones: number; activeAlerts: number;
    documentsProcessed: number; aiPredictions: number; nptHours: number;
  };
  riskDistribution: Array<{ level: string; count: number }>;
  eventsByType: Array<{ type: string; count: number }>;
  nptCategories: Array<{ category: string; hours: number }>;
  nptVsDepth: Array<{ depthBand: string; midDepth: number; hours: number }>;
  formations: Array<{
    name: string; lithology: string; wells: number; problems: number; npt: number;
    avgRop: number | null; pressurePpg: number | null; mudWeightPpg: number | null;
    riskScore: number; severity: string;
  }>;
  recentEvents: Array<{ wellCode: string; eventType: string; severity: string; depthMdM: number; dateOccurred: string; description: string }>;
  recentAlerts: Array<{ id: string; type: string; priority: string; title: string; message: string; isRead: boolean }>;
  topSimilar: Array<{ offsetCode: string; overall: number; rank: number; explanation: string; geo: number; formation: number; depth: number; trajectory: number; pressure: number; drilling: number }>;
  insights: Array<{ kind: string; text: string }>;
}

const RISK_COLORS = ["#34d399", "#fbbf24", "#fb7185", "#ef4444"];

export default function DashboardView() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const [stats, setStats] = React.useState<StatsResponse | null>(null);
  const [mapData, setMapData] = React.useState<{
    markers: Array<{ code: string; latitude: number; longitude: number; riskLevel: string; type: string; tdM?: number | null; distanceToPlannedKm?: number | null }>;
    zones: Array<{ lat: number | null; lng: number | null; radiusM: number | null; severity: string; riskType: string; depthFromM: number; depthToM: number }>;
    plannedWell: { latitude: number; longitude: number; code: string } | null;
  }>({ markers: [], zones: [], plannedWell: null });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = currentFieldId ? `?fieldId=${currentFieldId}` : "";
      const [statsRes, mapRes] = await Promise.all([
        api.get<StatsResponse>(`/api/wells/stats${qs}`),
        api.get<typeof mapData>(`/api/map/wells${qs}`),
      ]);
      setStats(statsRes);
      setMapData(mapRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [currentFieldId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !stats) return <StateBlock kind="loading" />;
  if (error && !stats) {
    return (
      <StateBlock
        kind="error" title="Dashboard failed to load" message={error}
        action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
      />
    );
  }
  if (!stats) return null;

  const c = stats.cards;

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Drilling Intelligence Dashboard"
        description={`${plannedWellCode} · Field-scoped executive overview across the indexed corpus.`}
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Dashboard" }]}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Refresh analytics
            </Button>
            <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" onClick={() => navigateTo("/app/risk-intelligence")}>
              <ShieldAlert className="h-4 w-4 mr-1.5" /> Open Risk Intelligence
            </Button>
          </>
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3 stagger">
        <StatCard label="Total Wells" value={fmtNum(c.totalWells)} sub={`${c.drilledWells} drilled · ${c.totalWells - c.drilledWells} planned`} icon={<Globe2 className="h-3.5 w-3.5" />} loading={loading} onClick={() => navigateTo("/app/well-intelligence")} />
        <StatCard label="Nearby Wells" value={fmtNum(c.nearbyWells)} sub="inside evaluation ring" icon={<Radar className="h-3.5 w-3.5" />} tone="cyan" loading={loading} onClick={() => navigateTo("/app/offset-wells")} />
        <StatCard label="Similar Wells" value={fmtNum(c.similarWells)} sub={`top analogs for ${plannedWellCode}`} icon={<GitBranch className="h-3.5 w-3.5" />} tone="green" loading={loading} onClick={() => navigateTo("/app/offset-wells")} />
        <StatCard label="Historical Events" value={fmtNum(c.historicalEvents)} sub="indexed incidents" icon={<Activity className="h-3.5 w-3.5" />} tone="amber" loading={loading} onClick={() => navigateTo("/app/knowledge-base")} />
        <StatCard label="High Risk Zones" value={fmtNum(c.highRiskZones)} sub="depth-banded hazards" tone="red" icon={<ShieldAlert className="h-3.5 w-3.5" />} loading={loading} onClick={() => navigateTo("/app/risk-intelligence")} />
        <StatCard label="Active Alerts" value={fmtNum(c.activeAlerts)} sub="unread notifications" icon={<BellRing className="h-3.5 w-3.5" />} tone={c.activeAlerts > 0 ? "red" : "default"} loading={loading} onClick={() => navigateTo("/app/alerts")} />
        <StatCard label="Documents Processed" value={fmtNum(c.documentsProcessed)} sub="OCR + extraction done" icon={<FileStack className="h-3.5 w-3.5" />} loading={loading} onClick={() => navigateTo("/app/data-management")} />
        <StatCard label="AI Predictions" value={fmtNum(c.aiPredictions)} sub="risk engine outputs" icon={<BrainCircuit className="h-3.5 w-3.5" />} tone="cyan" loading={loading} onClick={() => navigateTo("/app/model-intelligence")} />
      </div>

      {/* Map + Risk distribution */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Panel
          title="Interactive Well Map"
          subtitle="Field Alpha theater · color-coded by risk level"
          className="lg:col-span-2 h-[420px]"
          actions={<Button variant="ghost" size="sm" className="text-xs" onClick={() => navigateTo("/app/well-map")}>Open full map <ArrowUpRight className="h-3 w-3 ml-0.5" /></Button>}
        >
          <NwisMap
            markers={mapData.markers}
            zones={mapData.zones}
            plannedWell={mapData.plannedWell}
          />
        </Panel>

        <Panel title="Well Risk Distribution" subtitle="aggregated per-well historical posture">
          <div className="h-[172px]" role="img" aria-label="Pie chart of well risk distribution">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.riskDistribution.filter((r) => r.count > 0)}
                  dataKey="count" nameKey="level" innerRadius={44} outerRadius={68} paddingAngle={3} strokeWidth={0}
                >
                  {stats.riskDistribution.map((r) => (
                    <Cell key={r.level} fill={riskColor(r.level)} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                  formatter={(value, name) => [`${value} wells`, String(name).replace(/^./, (s) => s.toUpperCase())]}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mt-2">
            {stats.riskDistribution.map((r) => (
              <button key={r.level} type="button" onClick={() => navigateTo("/app/well-intelligence")} className="flex items-center justify-between rounded-md border border-border/70 px-2.5 py-1.5 hover:border-primary/30 transition-colors focus-visible:outline-none">
                <span className="flex items-center gap-1.5 text-[11px]"><span className="h-2 w-2 rounded-full" style={{ background: riskColor(r.level) }} />{r.level}</span>
                <span className="mono-num text-xs">{r.count}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      {/* Events + NPT + Insights */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title="Historical Event Types" subtitle="what bit the offsets hardest">
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.eventsByType.slice(0, 7)} layout="vertical" margin={{ left: 8, right: 14 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickLine={false} axisLine={false} fontSize={10} />
                <YAxis
                  type="category" dataKey="type" width={104} tickLine={false} axisLine={false} fontSize={9.5}
                  tickFormatter={(v: string) => (EVENT_LABELS[v] ?? v).slice(0, 16)}
                />
                <Tooltip
                  cursor={{ fill: "rgba(34,211,238,0.06)" }}
                  contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                  formatter={(v) => [`${v} events`, ""]}
                  labelFormatter={(v: string) => EVENT_LABELS[v] ?? v}
                />
                <Bar dataKey="count" fill="#22d3ee" radius={[0, 4, 4, 0]} barSize={13} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="NPT Analysis vs Depth" subtitle={`${fmtNum(c.nptHours)} total hours lost corpus-wide`}>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.nptVsDepth}>
                <defs>
                  <linearGradient id="nptGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#fbbf24" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="depthBand" tickLine={false} axisLine={false} fontSize={9} angle={-28} textAnchor="end" height={38} interval={0} />
                <YAxis tickLine={false} axisLine={false} fontSize={10} width={30} />
                <Tooltip
                  contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                  formatter={(v) => [`${fmtNum(Number(v))} h`, "NPT"]}
                />
                <Area type="monotone" dataKey="hours" stroke="#fbbf24" strokeWidth={2} fill="url(#nptGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            {stats.nptCategories.slice(0, 4).map((n) => (
              <Badge key={n.category} variant="secondary" className="text-[9.5px] font-normal">
                <Clock3 className="h-2.5 w-2.5 mr-1 opacity-70" />{NPT_LABELS[n.category] ?? n.category}: {fmtNum(n.hours)}h
              </Badge>
            ))}
          </div>
        </Panel>

        <Panel title="AI Insights" subtitle="generated from the live workspace state" actions={<AILabel kind="AI_ANALYSIS" />}>
          <div className="space-y-2.5 max-h-[268px] overflow-y-auto scrollbar-thin pr-0.5">
            {stats.insights.length === 0 && <StateBlock kind="empty" title="No insights yet" />}
            {stats.insights.map((ins, i) => (
              <div key={i} className="rounded-lg border border-border/70 bg-secondary/35 p-3 flex gap-2.5">
                {ins.kind === "PREDICTION" ? <ShieldAlert className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" /> : ins.kind === "HISTORICAL_DATA" ? <Sparkles className="h-3.5 w-3.5 text-emerald-300 shrink-0 mt-0.5" /> : <BrainCircuit className="h-3.5 w-3.5 text-cyan-300 shrink-0 mt-0.5" />}
                <p className="text-xs leading-relaxed text-foreground/85">{ins.text}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Formation risk + similar wells */}
      <div className="grid lg:grid-cols-5 gap-4">
        <Panel
          title="Formation Risk Table"
          subtitle="problem density · NPT · parameters per horizon"
          className="lg:col-span-3"
          actions={<Button variant="ghost" size="sm" className="text-xs" onClick={() => toast.info("Formation deep-dive lives in Knowledge Base → Formations.")}>Details</Button>}
        >
          <div className="overflow-x-auto -mx-1 max-h-[330px] overflow-y-auto scrollbar-thin">
            <table className="w-full text-left text-xs" aria-label="Formation risk">
              <thead className="sticky top-0 glass-strong z-10">
                <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 px-2">Formation</th>
                  <th className="py-2 px-2 text-right">Wells</th>
                  <th className="py-2 px-2 text-right">Problems</th>
                  <th className="py-2 px-2 text-right">NPT</th>
                  <th className="py-2 px-2 text-right">Avg ROP</th>
                  <th className="py-2 px-2 text-right">MW</th>
                  <th className="py-2 px-2">Risk</th>
                </tr>
              </thead>
              <tbody>
                {stats.formations.map((f) => (
                  <tr key={f.name} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                    <td className="py-2 px-2">
                      <span className="inline-flex items-center gap-2">
                        <Layers className="h-3 w-3 shrink-0" style={{ color: riskColor(f.severity) }} />
                        <div className="min-w-0">
                          <p className="font-medium truncate max-w-[170px]">{f.name}</p>
                          <p className="text-[9.5px] text-muted-foreground">{f.lithology}</p>
                        </div>
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right mono-num">{f.wells}</td>
                    <td className="py-2 px-2 text-right mono-num">{f.problems}</td>
                    <td className="py-2 px-2 text-right mono-num">{fmtNum(f.npt)}h</td>
                    <td className="py-2 px-2 text-right mono-num">{f.avgRop != null ? `${f.avgRop} m/h` : "—"}</td>
                    <td className="py-2 px-2 text-right mono-num">{f.mudWeightPpg ?? "—"}</td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1.5">
                        <div className="w-14 h-1.5 rounded-full bg-secondary overflow-hidden shrink-0">
                          <div className="h-full rounded-full" style={{ width: `${Math.round(f.riskScore * 100)}%`, background: riskColor(f.severity) }} />
                        </div>
                        <RiskChip level={f.severity} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title={`Top Similar Wells — ${plannedWellCode}`}
          subtitle="multi-factor similarity ranking"
          className="lg:col-span-2"
          actions={<Button variant="ghost" size="sm" className="text-xs" onClick={() => navigateTo("/app/offset-wells")}>Rankings <ArrowUpRight className="h-3 w-3 ml-0.5" /></Button>}
        >
          <div className="space-y-2.5 max-h-[320px] overflow-y-auto scrollbar-thin pr-0.5">
            {stats.topSimilar.length === 0 && (
              <StateBlock kind="empty" title="No similarity run cached" message="Open Offset Wells to compute fresh rankings." action={<Button size="sm" variant="outline" onClick={() => navigateTo("/app/offset-wells")}>Compute now</Button>} />
            )}
            {stats.topSimilar.map((s) => (
              <button
                key={s.offsetCode}
                type="button"
                onClick={() => navigateTo(`/app/well-intelligence?well=${s.offsetCode}`)}
                className="w-full rounded-lg border border-border/70 hover:border-primary/35 p-3 text-left transition-all hover:-translate-y-px focus-visible:outline-none group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="mono-num text-[11px] font-bold w-6 h-6 rounded-md bg-cyan-400/12 border border-cyan-400/25 text-cyan-200 grid place-items-center shrink-0">
                    {s.rank}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <p className="font-semibold text-sm mono-num">{s.offsetCode}</p>
                      <p className="ml-auto mono-num text-sm font-bold text-gradient-cyan">{Math.round(s.overall * 10) / 10}%</p>
                    </div>
                    <div className="mt-1.5 grid grid-cols-5 gap-1" aria-label="Factor breakdown">
                      {[
                        ["Geo", s.geo], ["Form", s.formation], ["Depth", s.depth], ["Traj", s.trajectory], ["Press", s.pressure],
                      ].map(([label, v]) => (
                        <div key={String(label)}>
                          <div className="h-1 rounded-full bg-secondary overflow-hidden">
                            <div className="h-full bg-cyan-400/80 rounded-full" style={{ width: `${Math.round(Number(v) * 100)}%` }} />
                          </div>
                          <p className="text-[8px] text-muted-foreground mt-0.5 text-center">{String(label)}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10px] text-muted-foreground line-clamp-2 leading-relaxed">{s.explanation}</p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-primary transition-colors shrink-0" />
                </div>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      {/* Recent alerts + events ticker */}
      <div className="grid lg:grid-cols-2 gap-4 pb-2">
        <Panel title="Recent Alerts" subtitle="operational watchlist" actions={<Button variant="ghost" size="sm" className="text-xs" onClick={() => navigateTo("/app/alerts")}>All alerts</Button>}>
          <div className="space-y-2 max-h-[240px] overflow-y-auto scrollbar-thin pr-0.5">
            {stats.recentAlerts.length === 0 && <StateBlock kind="empty" title="All clear" message="No active alerts." />}
            {stats.recentAlerts.map((a) => (
              <button key={a.id} type="button" onClick={() => navigateTo("/app/alerts")}
                className="w-full text-left rounded-lg border border-border/70 hover:border-primary/30 p-2.5 transition-colors focus-visible:outline-none">
                <div className="flex items-center gap-2">
                  <BellRing className="h-3 w-3 text-muted-foreground shrink-0" />
                  <p className="text-xs font-medium truncate">{a.title}</p>
                  {!a.isRead && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-red-400 pulse-dot shrink-0" style={{ color: "#fb7185" }} />}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">{a.message}</p>
              </button>
            ))}
          </div>
        </Panel>

        <Panel title="Latest Historical Events" subtitle="most recently documented incidents">
          <div className="space-y-1.5 max-h-[240px] overflow-y-auto scrollbar-thin pr-0.5">
            {stats.recentEvents.map((e, i) => (
              <button
                key={i}
                type="button"
                onClick={() => navigateTo(`/app/well-intelligence?well=${e.wellCode}&tab=events`)}
                className="w-full flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-secondary/50 transition-colors text-left focus-visible:outline-none"
              >
                <RiskChip level={e.severity} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px]"><span className="mono-num font-semibold">{e.wellCode}</span> · {EVENT_LABELS[e.eventType] ?? e.eventType} @ <span className="mono-num">{Math.round(e.depthMdM)}</span> m</p>
                  <p className="text-[10px] text-muted-foreground truncate mt-0.5">{e.description}</p>
                </div>
                <span className="ml-auto text-[9.5px] text-muted-foreground/70 mono-num shrink-0">{new Date(e.dateOccurred).toISOString().slice(0, 7)}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}
