"use client";

/** Well Intelligence — per-tab content components (Task 7-a). */

import * as React from "react";
import {
  AlertTriangle, ArrowRight, BookOpenCheck, CircleDot, Clock3, FileStack, Gauge,
  MapPin, RefreshCw, ShieldAlert, Sparkles, TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Panel, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { api, fmtNum, fmtHours } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { EVENT_LABELS, NPT_LABELS, CHART_COLORS, AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import {
  TOOLTIP_STYLE, downsample, fmtDate, parseJsonArray, worstSeverity, eventFormationName, isPlannedWell,
  type WellProfileResponse, type WellProfileData as Profile, type ParameterSample,
  type RisksResponse,
} from "./shared";

export interface WiPayload extends Omit<WellProfileResponse, "profile"> {
  profile: Profile;
}

function ChartTooltip() {
  return <Tooltip contentStyle={TOOLTIP_STYLE} />;
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border/60 bg-secondary/30 px-3 py-2 min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-xs font-medium mt-0.5 mono-num truncate" title={typeof value === "string" ? value : undefined}>{value}</p>
    </div>
  );
}

// ------------------------------------------------------------------ Overview

export function OverviewTab({ data }: { data: WiPayload }) {
  const p = data.profile;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <Fact label="Operator" value={p.operator ?? "—"} />
        <Fact label="Rig" value={p.rigName ?? "—"} />
        <Fact label="Deviation" value={p.deviationType} />
        <Fact label="Spud → Completion" value={`${fmtDate(p.spudDate)} → ${fmtDate(p.completionDate)}`} />
        <Fact label="Avg ROP" value={p.totals.avgRop != null ? `${p.totals.avgRop.toFixed(1)} m/h` : "—"} />
        <Fact label="Max Pore Pressure" value={p.totals.maxPorePpg != null ? `${p.totals.maxPorePpg.toFixed(1)} ppg` : "—"} />
        <Fact label="Primary Formation" value={p.primaryFormation ?? p.plannedFormation ?? "—"} />
        <Fact label="Coordinates" value={`${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}`} />
        <Fact label="Field" value={p.fieldName} />
        <Fact label="Year" value={p.year ?? "—"} />
        <Fact label="Risk Score" value={`${Math.round((p.riskScore ?? 0) * 100)}%`} />
        <Fact label="Distance to W-501" value={!isPlannedWell(p) && p.distanceToPlannedKm != null ? `${p.distanceToPlannedKm} km` : "—"} />
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        <Panel title="Formation Tops" subtitle="tops / bottoms encountered in-hole" className="lg:col-span-3">
          <div className="overflow-x-auto max-h-[300px] overflow-y-auto scrollbar-thin -mx-1">
            <table className="w-full text-left text-xs" aria-label="Formation tops">
              <thead className="sticky top-0 glass-strong z-10">
                <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 px-2">Formation</th>
                  <th className="py-2 px-2">Lithology</th>
                  <th className="py-2 px-2 text-right">Top MD</th>
                  <th className="py-2 px-2 text-right">Bottom MD</th>
                  <th className="py-2 px-2 text-right">Avg ROP</th>
                </tr>
              </thead>
              <tbody>
                {data.formations.map((f) => (
                  <tr key={`${f.name}-${f.topMdM}`} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                    <td className="py-2 px-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: f.colorHex || "#22d3ee" }} />
                        <span className="font-medium">{f.name}</span>
                      </span>
                    </td>
                    <td className="py-2 px-2 text-muted-foreground">{f.lithology}</td>
                    <td className="py-2 px-2 text-right mono-num">{fmtNum(f.topMdM)} m</td>
                    <td className="py-2 px-2 text-right mono-num">{fmtNum(f.bottomMdM)} m</td>
                    <td className="py-2 px-2 text-right mono-num">{f.avgRopMph != null ? `${f.avgRopMph} m/h` : "—"}</td>
                  </tr>
                ))}
                {data.formations.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No tops indexed.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Latest Events" subtitle="most recent incidents on record" className="lg:col-span-2">
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto scrollbar-thin pr-0.5">
            {data.events.slice(-8).reverse().map((e) => (
              <div key={e.id} className="flex items-start gap-2 rounded-lg border border-border/60 px-2.5 py-2 hover:bg-secondary/40 transition-colors">
                <RiskChip level={e.severity} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium">{EVENT_LABELS[e.eventType] ?? e.eventType} @ <span className="mono-num">{fmtNum(e.depthMdM)}</span> m</p>
                  <p className="text-[10px] text-muted-foreground line-clamp-2 mt-0.5">{e.description}</p>
                </div>
              </div>
            ))}
            {data.events.length === 0 && <StateBlock kind="empty" title="No events recorded" message="A clean borehole run." />}
          </div>
        </Panel>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Trajectory

export function TrajectoryTab({ data }: { data: WiPayload }) {
  const traj = data.trajectory;
  const plan = React.useMemo(() => traj.map((t) => ({ ew: Math.round(t.ewOffsetM), ns: Math.round(t.nsOffsetM) })), [traj]);
  const incl = React.useMemo(
    () => downsample(traj.map((t) => ({ md: Math.round(t.mdM), deg: Math.round(t.inclDeg * 10) / 10 })), 120),
    [traj],
  );

  const stats = React.useMemo(() => {
    if (traj.length === 0) return null;
    const last = traj[traj.length - 1];
    const kick = traj.find((t) => t.inclDeg >= 1);
    return {
      points: traj.length,
      finalMd: last.mdM,
      finalTvd: last.tvdM,
      maxIncl: Math.max(...traj.map((t) => t.inclDeg)),
      lateralReach: Math.round(Math.hypot(last.nsOffsetM, last.ewOffsetM)),
      kickoffMd: kick ? kick.mdM : null,
    };
  }, [traj]);

  if (!stats) return <StateBlock kind="empty" title="No survey data" message="No trajectory stations indexed for this well." />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        <Fact label="Survey Stations" value={stats.points} />
        <Fact label="Final MD" value={`${fmtNum(stats.finalMd)} m`} />
        <Fact label="Final TVD" value={`${fmtNum(stats.finalTvd)} m`} />
        <Fact label="Max Inclination" value={`${stats.maxIncl.toFixed(1)}°`} />
        <Fact label="Lateral Reach" value={`${fmtNum(stats.lateralReach)} m`} />
        <Fact label="Kick-off MD" value={stats.kickoffMd != null ? `${fmtNum(stats.kickoffMd)} m` : "vertical"} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Plan View — Positional Offset" subtitle="north vs east displacement from surface location (m)">
          <div className="h-[290px]" role="img" aria-label="Well trajectory plan view">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={plan} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 8%)" />
                <XAxis dataKey="ew" tickLine={false} axisLine={false} fontSize={10} name="East offset (m)" label={{ value: "East offset (m)", position: "insideBottom", fontSize: 10, dy: 8 }} />
                <YAxis dataKey="ns" tickLine={false} axisLine={false} fontSize={10} width={44} label={{ value: "North offset (m)", angle: -90, position: "insideLeft", fontSize: 10 }} />
                <ChartTooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="linear" dataKey="ns" name="North offset (m)" stroke={CHART_COLORS[0]} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1.5">
            <MapPin className="h-3 w-3 shrink-0" /> Path shows azimuthal walk relative to the surface slot
          </p>
        </Panel>

        <Panel title="Inclination vs Measured Depth" subtitle="build / hold / drop profile along MD">
          <div className="h-[290px]" role="img" aria-label="Inclination versus depth chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={incl} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 8%)" />
                <XAxis dataKey="md" tickLine={false} axisLine={false} fontSize={10} name="MD (m)" />
                <YAxis tickLine={false} axisLine={false} fontSize={10} width={34} unit="°" />
                <ChartTooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="deg" name="Inclination (°)" stroke={CHART_COLORS[5]} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1.5">
            <TrendingUp className="h-3 w-3 shrink-0" /> Incline builds through curves and holds across laterals
          </p>
        </Panel>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- Drilling params

const PARAM_CHARTS: Array<{ key: keyof Pick<ParameterSample, "ropMph" | "wobKlb" | "rpm">; label: string; color: string; unit: string }> = [
  { key: "ropMph", label: "ROP", color: CHART_COLORS[0], unit: "m/h" },
  { key: "wobKlb", label: "WOB", color: CHART_COLORS[1], unit: "klbs" },
  { key: "rpm", label: "RPM", color: CHART_COLORS[2], unit: "rpm" },
];

export function ParamsTab({ data }: { data: WiPayload }) {
  if (data.samples.length === 0) {
    return <StateBlock kind="empty" title="No parameter samples" message="Surface parameter feeds were not indexed for this well." />;
  }
  return (
    <div className="space-y-4">
      <p className="text-[11px] text-muted-foreground">
        Averages across <span className="mono-num">{data.samples.length}</span> samples — ROP {data.profile.totals.avgRop?.toFixed(1) ?? "—"} m/h · WOB {data.profile.totals.avgWob?.toFixed(1) ?? "—"} klbs · RPM {data.profile.totals.avgRpm?.toFixed(0) ?? "—"}
      </p>
      <div className="grid md:grid-cols-3 gap-4">
        {PARAM_CHARTS.map((c) => {
          const rows = downsample(
            data.samples.filter((s) => s[c.key] != null).map((s) => ({ md: s.mdM, v: s[c.key] as number })),
            120,
          );
          return (
            <Panel key={c.key} title={`${c.label} vs Depth`} subtitle={`surface ${c.label.toLowerCase()} along MD (${c.unit})`}>
              <div className="h-[210px]" role="img" aria-label={`${c.label} versus depth chart`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 8%)" />
                    <XAxis dataKey="md" tickLine={false} axisLine={false} fontSize={9} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                    <YAxis tickLine={false} axisLine={false} fontSize={9} width={38} domain={["auto", "auto"]} />
                    <ChartTooltip />
                    <Line type="monotone" dataKey="v" name={`${c.label} (${c.unit})`} stroke={c.color} strokeWidth={1.8} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- Mud & pressure

export function MudPressureTab({ data }: { data: WiPayload }) {
  const pressureRows = React.useMemo(
    () => data.pressureData.map((p) => ({ md: Math.round(p.mdM), pore: p.porePpg, frac: p.fracPpg })),
    [data.pressureData],
  );
  return (
    <div className="grid xl:grid-cols-5 gap-4">
      <Panel title="Mud Program Records" subtitle="per-interval fluid system properties" className="xl:col-span-3">
        <div className="overflow-x-auto max-h-[340px] overflow-y-auto scrollbar-thin -mx-1">
          <table className="w-full text-left text-xs" aria-label="Mud records">
            <thead className="sticky top-0 glass-strong z-10">
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 px-2 whitespace-nowrap">Interval (m)</th>
                <th className="py-2 px-2">System</th>
                <th className="py-2 px-2 text-right">MW (ppg)</th>
                <th className="py-2 px-2 text-right">PV (cP)</th>
                <th className="py-2 px-2 text-right">YP</th>
                <th className="py-2 px-2 text-right">FL (cc)</th>
              </tr>
            </thead>
            <tbody>
              {data.mudRecords.map((m, i) => (
                <tr key={`${m.mdFromM}-${i}`} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                  <td className="py-2 px-2 mono-num whitespace-nowrap">{fmtNum(m.mdFromM)} – {fmtNum(m.mdToM)}</td>
                  <td className="py-2 px-2"><Badge variant="secondary" className="text-[9.5px] font-normal">{m.system}</Badge></td>
                  <td className="py-2 px-2 text-right mono-num">{m.weightPpg.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right mono-num">{m.pvCp ?? "—"}</td>
                  <td className="py-2 px-2 text-right mono-num">{m.ypLb100ft2 ?? "—"}</td>
                  <td className="py-2 px-2 text-right mono-num">{m.fluidLossCc ?? "—"}</td>
                </tr>
              ))}
              {data.mudRecords.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No mud records.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Pore vs Fracture Pressure" subtitle="ppg equivalent density vs MD" className="xl:col-span-2">
        {pressureRows.length === 0 ? (
          <StateBlock kind="empty" title="No pressure points" message="No PPFG tests indexed." />
        ) : (
          <>
            <div className="h-[280px]" role="img" aria-label="Pore and fracture pressure chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={pressureRows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 8%)" />
                  <XAxis dataKey="md" tickLine={false} axisLine={false} fontSize={9} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                  <YAxis tickLine={false} axisLine={false} fontSize={9} width={32} />
                  <ChartTooltip />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Line type="monotone" dataKey="pore" name="Pore ppg" stroke={CHART_COLORS[3]} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="frac" name="Frac ppg" stroke={CHART_COLORS[0]} strokeWidth={2} strokeDasharray="5 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1.5">
              <Gauge className="h-3 w-3 shrink-0" /> Narrow pore–frac windows flag hazards for mud-weight design
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------- Casing & bits

export function CasingBitsTab({ data }: { data: WiPayload }) {
  return (
    <div className="space-y-4">
      <Panel title="Casing Program" subtitle="set depths, grades and cement tops">
        <div className="overflow-x-auto scrollbar-thin -mx-1">
          <table className="w-full text-left text-xs" aria-label="Casing sections">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 px-2 text-right">Size (in)</th>
                <th className="py-2 px-2">Weight</th>
                <th className="py-2 px-2">Grade</th>
                <th className="py-2 px-2 text-right">Shoe MD</th>
                <th className="py-2 px-2 text-right">Shoe TVD</th>
                <th className="py-2 px-2 text-right">Cement Top</th>
              </tr>
            </thead>
            <tbody>
              {data.casing.map((c, i) => (
                <tr key={`${c.shoeMdM}-${i}`} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                  <td className="py-2 px-2 text-right mono-num">{c.sizeIn.toFixed(2)}</td>
                  <td className="py-2 px-2 mono-num">{c.weightLbFt}</td>
                  <td className="py-2 px-2"><Badge variant="secondary" className="text-[9.5px] font-normal">{c.grade}</Badge></td>
                  <td className="py-2 px-2 text-right mono-num">{fmtNum(c.shoeMdM)} m</td>
                  <td className="py-2 px-2 text-right mono-num">{fmtNum(c.shoeTvdM)} m</td>
                  <td className="py-2 px-2 text-right mono-num">{c.cementTopM != null ? `${fmtNum(c.cementTopM)} m` : "—"}</td>
                </tr>
              ))}
              {data.casing.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No casing program on file.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Bit Runs" subtitle="performance per run — footage and penetration rate">
        <div className="overflow-x-auto scrollbar-thin -mx-1">
          <table className="w-full text-left text-xs" aria-label="Bit runs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 px-2">#</th>
                <th className="py-2 px-2">Type</th>
                <th className="py-2 px-2 text-right">Size (in)</th>
                <th className="py-2 px-2 whitespace-nowrap">Interval (m)</th>
                <th className="py-2 px-2 text-right">Footage</th>
                <th className="py-2 px-2 text-right">Avg ROP</th>
                <th className="py-2 px-2">Dull</th>
              </tr>
            </thead>
            <tbody>
              {data.bits.map((b) => (
                <tr key={b.number} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                  <td className="py-2 px-2 mono-num font-semibold">{b.number}</td>
                  <td className="py-2 px-2"><Badge variant="secondary" className="text-[9.5px] font-normal">{b.type.replace(/_/g, " ")}</Badge></td>
                  <td className="py-2 px-2 text-right mono-num">{b.sizeIn.toFixed(2)}</td>
                  <td className="py-2 px-2 mono-num whitespace-nowrap">{fmtNum(b.mdInM)} – {fmtNum(b.mdOutM)}</td>
                  <td className="py-2 px-2 text-right mono-num">{fmtNum(b.footageM)} m</td>
                  <td className="py-2 px-2 text-right mono-num">{b.avgRopMph?.toFixed(1) ?? "—"} m/h</td>
                  <td className="py-2 px-2 text-muted-foreground">{b.dullGrade ?? "—"}</td>
                </tr>
              ))}
              {data.bits.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">No bit records.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

// -------------------------------------------------------------------- Events

export function EventsTab({ data }: { data: WiPayload }) {
  const [filter, setFilter] = React.useState("ALL");
  const types = React.useMemo(() => Array.from(new Set(data.events.map((e) => e.eventType))), [data.events]);
  const shown = React.useMemo(
    () => (filter === "ALL" ? data.events : data.events.filter((e) => e.eventType === filter)),
    [data.events, filter],
  );

  return (
    <Panel
      title={`Event Timeline — ${shown.length} incident${shown.length === 1 ? "" : "s"}`}
      subtitle="sorted by measured depth"
      actions={
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-[190px] h-8 text-xs" aria-label="Filter events by type">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All event types</SelectItem>
            {types.map((t) => (
              <SelectItem key={t} value={t}>{EVENT_LABELS[t] ?? t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {shown.length === 0 ? (
        <StateBlock kind="empty" title="Nothing matches this filter" message="Try another event type." />
      ) : (
        <ol className="relative ml-2.5 border-l border-border/70 space-y-4 pr-1 max-h-[520px] overflow-y-auto scrollbar-thin">
          {shown.map((e) => (
            <li key={e.id} className="relative pl-5">
              <span
                className="absolute -left-[6.5px] top-1.5 h-3 w-3 rounded-full border-2 border-background shadow"
                style={{ background: riskColor(e.severity) }}
                aria-hidden
              />
              <div className="rounded-lg border border-border/60 bg-secondary/25 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RiskChip level={e.severity} />
                  <Badge variant="secondary" className="text-[9.5px] font-normal">{EVENT_LABELS[e.eventType] ?? e.eventType}</Badge>
                  <span className="mono-num text-[10px] text-muted-foreground">@ {fmtNum(e.depthMdM)} m MD</span>
                  {eventFormationName(e) && <span className="text-[10px] text-muted-foreground">· {eventFormationName(e)}</span>}
                  <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 className="h-3 w-3" />{fmtHours(e.durationHr)}</span>
                </div>
                <p className="text-xs mt-2 leading-relaxed">{e.description}</p>
                {(e.rootCause || e.resolution) && (
                  <div className="mt-2 space-y-1 text-[11px]">
                    {e.rootCause && (
                      <p className="flex gap-1.5"><strong className="shrink-0 text-muted-foreground">Root cause:</strong><span className="text-foreground/80">{e.rootCause}</span></p>
                    )}
                    {e.resolution && (
                      <p className="flex gap-1.5"><strong className="shrink-0 text-muted-foreground">Resolution:</strong><span className="text-foreground/80">{e.resolution}</span></p>
                    )}
                  </div>
                )}
                <p className="mt-1.5 text-[9.5px] text-muted-foreground/70 mono-num">
                  {fmtDate(e.dateOccurred)}
                  {e.costImpactUsd != null ? ` · est. cost $${fmtNum(e.costImpactUsd)}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// ----------------------------------------------------------------------- NPT

export function NptTab({ data }: { data: WiPayload }) {
  const groups = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const n of data.nptEvents) map.set(n.category, (map.get(n.category) ?? 0) + n.hoursLost);
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [data.nptEvents]);
  const maxHours = groups.length > 0 ? groups[0][1] : 0;

  if (data.nptEvents.length === 0) {
    return <StateBlock kind="empty" title="Zero NPT recorded" message="This well reported no non-productive time." />;
  }

  return (
    <div className="space-y-4">
      <Panel title={`NPT by Category — total ${fmtHours(data.profile.totals.nptHours)}`} subtitle="hours lost grouped by failure class">
        <div className="space-y-2.5 max-h-[240px] overflow-y-auto scrollbar-thin pr-0.5">
          {groups.map(([cat, hours]) => (
            <div key={cat}>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-medium">{NPT_LABELS[cat] ?? cat}</span>
                <span className="mono-num text-muted-foreground">{fmtHours(hours)}</span>
              </div>
              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500/70 to-cyan-300"
                  style={{ width: `${maxHours > 0 ? Math.max(3, Math.round((hours / maxHours) * 100)) : 3}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="NPT Event Log" subtitle={`${data.nptEvents.length} entries ordered by depth`}>
        <div className="overflow-x-auto max-h-[360px] overflow-y-auto scrollbar-thin -mx-1">
          <table className="w-full text-left text-xs" aria-label="NPT events">
            <thead className="sticky top-0 glass-strong z-10">
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 px-2">Category</th>
                <th className="py-2 px-2">Cause</th>
                <th className="py-2 px-2 text-right">Depth</th>
                <th className="py-2 px-2 text-right">Lost</th>
                <th className="py-2 px-2">Description</th>
                <th className="py-2 px-2">Date</th>
              </tr>
            </thead>
            <tbody>
              {[...data.nptEvents].sort((a, b) => a.depthMdM - b.depthMdM).map((n) => (
                <tr key={n.id} className="border-t border-border/40 hover:bg-secondary/40 transition-colors align-top">
                  <td className="py-2 px-2 whitespace-nowrap"><Badge variant="secondary" className="text-[9.5px] font-normal">{NPT_LABELS[n.category] ?? n.category}</Badge></td>
                  <td className="py-2 px-2 mono-num">{n.causeCode ?? "—"}</td>
                  <td className="py-2 px-2 text-right mono-num">{fmtNum(n.depthMdM)} m</td>
                  <td className="py-2 px-2 text-right mono-num whitespace-nowrap">{n.hoursLost.toFixed(1)} h</td>
                  <td className="py-2 px-2 max-w-[280px]"><span className="line-clamp-2 text-[11px] text-foreground/85">{n.description}</span></td>
                  <td className="py-2 px-2 mono-num whitespace-nowrap text-muted-foreground">{fmtDate(n.dateOccurred)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

// ----------------------------------------------------------------- Documents

export function DocumentsTab({ data }: { data: WiPayload }) {
  if (data.documents.length === 0) {
    return <StateBlock kind="empty" title="No documents linked" message="Upload well files under Data Management to enrich this profile." />;
  }
  return (
    <Panel title={`Linked Documents — ${data.documents.length}`} subtitle="open any artifact inside Data Management">
      <div className="overflow-x-auto scrollbar-thin -mx-1">
        <table className="w-full text-left text-xs" aria-label="Well documents">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="py-2 px-2">File</th>
              <th className="py-2 px-2">Type</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 px-2">Review</th>
              <th className="py-2 px-2 text-right">Pages</th>
              <th className="py-2 px-2 text-right">Uploaded</th>
              <th className="py-2 px-2" />
            </tr>
          </thead>
          <tbody>
            {data.documents.map((d) => (
              <tr key={d.id} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                <td className="py-2 px-2 max-w-[240px]"><span className="block truncate font-medium" title={d.filename}>{d.filename}</span></td>
                <td className="py-2 px-2"><Badge variant="secondary" className="text-[9.5px] font-normal">{d.docType.replace(/_/g, " ")}</Badge></td>
                <td className="py-2 px-2"><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><CircleDot className="h-3 w-3 shrink-0" style={{ color: d.status === "COMPLETE" ? "#34d399" : "#fbbf24" }} />{d.status}</span></td>
                <td className="py-2 px-2 text-muted-foreground">{d.reviewState}</td>
                <td className="py-2 px-2 text-right mono-num">{d.pageCount ?? "—"}</td>
                <td className="py-2 px-2 text-right mono-num text-muted-foreground">{fmtDate(d.createdAt)}</td>
                <td className="py-2 px-2 text-right">
                  <Button variant="ghost" size="sm" className="h-7 text-[11px] gap-1" onClick={() => navigateTo(`/app/data-management?doc=${d.id}`)}>
                    Open <ArrowRight className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------- Lessons

export function LessonsTab({ data }: { data: WiPayload }) {
  if (data.lessons.length === 0) {
    return <StateBlock kind="empty" title="No curated lessons cite this well" message="Lessons surface once knowledge-base entries reference it." />;
  }
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
        <BookOpenCheck className="h-3.5 w-3.5 text-emerald-300" />
        Curated corporate lessons evidenced, in part or fully, by {data.profile.code}
      </p>
      {data.lessons.map((l) => {
        const evidence = parseJsonArray(l.evidenceWellCodes);
        return (
          <Panel
            key={l.id}
            title={l.title}
            subtitle={[l.category, l.fieldCode, l.formationName, l.depthFromM != null ? `${fmtNum(l.depthFromM)}–${fmtNum(l.depthToM ?? 0)} m` : null].filter(Boolean).join(" · ")}
            actions={<AILabel kind="HISTORICAL_DATA" />}
          >
            <div className="space-y-2.5 text-xs leading-relaxed">
              <p><strong className="text-muted-foreground">Observation:</strong> {l.observation}</p>
              <p><strong className="text-emerald-300/90">Lesson:</strong> {l.lessonText}</p>
              <p><strong className="text-cyan-300/90">Historical response:</strong> {l.historicalResponse}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Badge variant="secondary" className="text-[9.5px] font-normal">
                  <FileStack className="h-2.5 w-2.5 mr-1 opacity-70" />{Math.max(l.evidenceCount, evidence.length)} evidence wells
                </Badge>
                {evidence.slice(0, 6).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => navigateTo(`/app/well-intelligence?well=${code}`)}
                    className="mono-num text-[9.5px] rounded border border-border/70 px-1.5 py-0.5 hover:border-primary/40 hover:text-primary transition-colors focus-visible:outline-none"
                  >
                    {code}
                  </button>
                ))}
                <span className="ml-auto text-[9.5px] text-muted-foreground">confidence {l.confidence}%</span>
              </div>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------- Risk

interface HistGroup {
  eventType: string;
  count: number;
  worst: string;
  minDepth: number;
  maxDepth: number;
  totalDurationHr: number;
}

export function RiskTab({ data }: { data: WiPayload }) {
  const planned = isPlannedWell(data.profile);
  const [preds, setPreds] = React.useState<RisksResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const histGroups = React.useMemo<HistGroup[]>(() => {
    const map = new Map<string, { sevs: string[]; count: number; minD: number; maxD: number; dur: number }>();
    for (const e of data.events) {
      const g = map.get(e.eventType) ?? { sevs: [], count: 0, minD: Infinity, maxD: -Infinity, dur: 0 };
      g.count += 1;
      g.sevs.push(e.severity);
      g.minD = Math.min(g.minD, e.depthMdM);
      g.maxD = Math.max(g.maxD, e.depthMdM);
      g.dur += e.durationHr;
      map.set(e.eventType, g);
    }
    return Array.from(map.entries())
      .map(([eventType, g]) => ({ eventType, count: g.count, worst: worstSeverity(g.sevs), minDepth: g.minD, maxDepth: g.maxD, totalDurationHr: g.dur }))
      .sort((a, b) => b.count - a.count);
  }, [data.events]);

  const loadPredictions = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<RisksResponse>(`/api/risks?plannedWellCode=${encodeURIComponent(data.profile.code)}`);
      setPreds(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load predictions.");
    } finally {
      setLoading(false);
    }
  }, [data.profile.code]);

  React.useEffect(() => {
    setPreds(null);
    setError(null);
    if (planned) void loadPredictions();
  }, [planned, loadPredictions]);

  // ---- planned well: engine predictions
  if (planned) {
    if (loading && !preds) return <StateBlock kind="loading" title="Computing risk predictions…" />;
    if (error && !preds) {
      return (
        <StateBlock
          kind="error" title="Prediction engine failed" message={error}
          action={<Button variant="outline" size="sm" onClick={() => void loadPredictions()}><RefreshCw className="h-3.5 w-3.5 mr-1" />Retry</Button>}
        />
      );
    }
    const list = preds?.predictions ?? [];
    return (
      <div className="space-y-4">
        <Panel title={`AI Risk Predictions — ${preds?.plannedWellCode ?? data.profile.code}`} subtitle="multi-factor engine outputs ranked by probability" actions={<AILabel kind="PREDICTION" />}>
          {list.length === 0 ? (
            <StateBlock kind="empty" title="No predictions stored yet" message="Trigger a prediction run from Risk Intelligence." />
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {list.map((p) => (
                <div key={p.id} className="rounded-lg border border-border/60 bg-secondary/25 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" style={{ color: riskColor(p.severity) }} />
                    <p className="text-sm font-semibold truncate">{EVENT_LABELS[p.riskType] ?? p.riskType.replace(/_/g, " ")}</p>
                    <RiskChip level={p.severity} className="ml-auto shrink-0" />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="mono-num font-bold text-gradient-cyan">{Math.round(p.probability * 100)}%</span>
                      <span className="text-muted-foreground">confidence {Math.round(p.confidence * 100)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.round(p.probability * 100)}%`, background: riskColor(p.severity) }} />
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground mono-num">window {fmtNum(p.depthFromM)}–{fmtNum(p.depthToM)} m MD</p>
                  <div className="space-y-1.5">
                    {p.factors.map((f) => (
                      <div key={f.name}>
                        <div className="flex justify-between text-[10px]"><span>{f.name}</span><span className="mono-num text-muted-foreground">{Math.round(f.weightPct)}%</span></div>
                        <div className="h-1 rounded-full bg-secondary overflow-hidden">
                          <div className="h-full rounded-full bg-cyan-400/70" style={{ width: `${Math.min(100, Math.round(f.weightPct))}%` }} />
                        </div>
                        <p className="text-[9.5px] text-muted-foreground mt-0.5 leading-snug">{f.detail}</p>
                      </div>
                    ))}
                  </div>
                  {p.evidenceWells.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {p.evidenceWells.slice(0, 6).map((w) => (
                        <Badge key={w} variant="secondary" className="text-[9px] font-mono font-normal">{w}</Badge>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] rounded-md border border-cyan-400/20 bg-cyan-400/5 px-2 py-1.5 text-foreground/85 flex gap-1.5 leading-relaxed">
                    <Sparkles className="h-3 w-3 mt-0.5 shrink-0 text-cyan-300" /><span>{p.recommendation}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <DisclaimerNote>{preds?.disclaimer || AI_DISCLAIMER}</DisclaimerNote>
      </div>
    );
  }

  // ---- drilled well: explainable historical self-summary + note about scope
  return (
    <div className="space-y-4">
      <Panel title={`Historical Event Summary — ${data.profile.code}`} subtitle="aggregated client-side from this well's own drilling events" actions={<AILabel kind="HISTORICAL_DATA" />}>
        {histGroups.length === 0 ? (
          <StateBlock kind="empty" title="No events to summarize" message="This drilled well recorded zero incidents." />
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {histGroups.map((g) => (
              <div key={g.eventType} className="rounded-lg border border-border/60 bg-secondary/25 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <RiskChip level={g.worst} />
                  <p className="text-xs font-semibold truncate">{EVENT_LABELS[g.eventType] ?? g.eventType}</p>
                  <span className="ml-auto mono-num text-sm font-bold text-gradient-cyan">{g.count}</span>
                </div>
                <p className="text-[10px] text-muted-foreground mono-num">
                  {fmtNum(g.minDepth)}–{fmtNum(g.maxDepth)} m · cumulative {fmtHours(g.totalDurationHr)}
                </p>
                <div className="h-1 rounded-full bg-secondary overflow-hidden">
                  <div className="h-full rounded-full bg-cyan-400/70" style={{ width: `${Math.round((g.count / histGroups[0].count) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <div className="rounded-xl border border-dashed border-amber-400/40 bg-amber-400/5 px-4 py-3 text-[11px] text-foreground/80 leading-relaxed flex gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" aria-hidden />
        <span>
          AI risk predictions apply to <strong>planned wells only</strong> (e.g., W-501). {data.profile.code} is a drilled well, so this tab shows an explainable historical aggregation of its own events instead. Forward-looking forecasts for it would be speculative — open the Offset Finder around its location to plan the next sibling well.
        </span>
      </div>
      <DisclaimerNote>{AI_DISCLAIMER}</DisclaimerNote>
    </div>
  );
}

function DisclaimerNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
      {DEMO_DATA_NOTICE} {children}
    </div>
  );
}
