"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  MoveVertical, TriangleAlert, Crosshair, Layers, Info, Hand, RotateCcw,
} from "lucide-react";
import { Panel, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, fmtNum } from "@/components/shared/api";
import { EVENT_LABELS } from "@/lib/constants";

// ---------- types ----------
interface RiskZone {
  id: string;
  fieldCode: string;
  formationName?: string | null;
  riskType: string;
  severity: string;
  probability: number;
  confidence: number;
  depthFromM: number;
  depthToM: number;
  evidenceWellCodes: string[];
  evidenceCount: number;
  description: string;
}

const FIELD_CODE = "FIELD_ALPHA";
const PLANNED_TD = 3450; // planned TD for W-501 storyline
const FALLBACK_TD = 4000;

// ---------- component ----------
export function DepthTimelineTab({ plannedWellCode }: { plannedWellCode: string }) {
  const [zones, setZones] = React.useState<RiskZone[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [simDepth, setSimDepth] = React.useState(2450); // current simulated depth
  const trackRef = React.useRef<HTMLDivElement>(null);
  const draggingRef = React.useRef(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ zones: RiskZone[] }>(`/api/risk-zones?fieldCode=${FIELD_CODE}`);
      setZones(res.zones ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load risk zones.");
      toast.error("Risk zones load failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !zones) return <StateBlock kind="loading" />;
  if (error && !zones) {
    return (
      <StateBlock
        kind="error" title="Risk timeline unavailable" message={error}
        action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
      />
    );
  }
  if (!zones) return null;

  const plannedTd = PLANNED_TD || FALLBACK_TD;
  const deepestZone = zones.reduce((m, z) => Math.max(m, z.depthToM), 0);
  const scaleMax = Math.ceil(Math.max(plannedTd || FALLBACK_TD, deepestZone + 120) / 250) * 250;
  const RULER_H = Math.round((scaleMax / 4500) * 980); // px

  const pct = (d: number) => `${Math.min(100, Math.max(0, (d / scaleMax) * 100))}%`;
  const ticks: number[] = [];
  for (let d = 0; d <= scaleMax; d += 500) ticks.push(d);

  const approach = zones.filter(
    (z) =>
      (simDepth >= z.depthFromM && simDepth <= z.depthToM) ||
      (z.depthFromM > simDepth && z.depthFromM - simDepth <= 150) ||
      (simDepth > z.depthToM && simDepth - z.depthToM <= 150),
  );

  const depthFromPointer = (clientY: number): number => {
    const el = trackRef.current;
    if (!el) return simDepth;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return Math.round((frac * scaleMax) / 5) * 5;
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setSimDepth(depthFromPointer(e.clientY));
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    setSimDepth(depthFromPointer(e.clientY));
  };
  const onUp = () => {
    draggingRef.current = false;
  };

  return (
    <div className="space-y-4 fade-up">
      {/* Proximity banners */}
      <div className="space-y-2">
        {approach.map((z) => (
          <div
            key={`banner-${z.id}`}
            role="alert"
            className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 flex flex-wrap items-center gap-2.5"
          >
            <TriangleAlert className="h-4 w-4 text-amber-300 shrink-0 pulse-dot" />
            <p className="text-xs sm:text-[13px] font-semibold text-amber-100 leading-snug">
              Historical Risk Zone Approaching — {EVENT_LABELS[z.riskType] ?? z.riskType} @ {fmtNum(z.depthFromM)}-{fmtNum(z.depthToM)} m · evidence: {z.evidenceCount} similar wells
            </p>
            <RiskChip level={z.severity} className="shrink-0 ml-auto" />
          </div>
        ))}
        {approach.length === 0 && (
          <div className="rounded-xl border border-border/60 bg-secondary/25 px-4 py-2.5 flex items-center gap-2.5">
            <Info className="h-3.5 w-3.5 text-emerald-300/80 shrink-0" />
            <p className="text-xs text-muted-foreground">No historical risk zone within 150 m of the simulated bit position — clear to continue.</p>
          </div>
        )}
      </div>

      <Panel
        title={`Depth Risk Timeline — ${plannedWellCode}`}
        subtitle={`${FIELD_CODE} · zones drawn against planned TD ${fmtNum(plannedTd)} m · drag the cyan marker to simulate bit depth`}
        actions={
          <div className="flex items-center gap-1.5">
            <AILabel kind="HISTORICAL_DATA" />
            <AILabel kind="SIMULATION" />
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Hand className="h-3 w-3" /> Drag marker or use ↑/↓ keys after focusing it · snap 5 m
          </span>
          <Button variant="ghost" size="sm" className="h-7 text-[10.5px]" onClick={() => setSimDepth(2450)}>
            <RotateCcw className="h-3 w-3 mr-1" /> Reset to 2450 m
          </Button>
        </div>

        {zones.length === 0 && (
          <StateBlock kind="empty" title="No indexed risk zones" message={`${FIELD_CODE} has no curated depth hazard bands.`} />
        )}

        <div className={zones.length === 0 ? "" : "overflow-x-auto pb-1"}>
          <div className={zones.length === 0 ? "" : "min-w-[620px] flex relative"} style={{ height: RULER_H }}>
            {/* Depth gutter */}
            <div className="relative w-14 shrink-0 select-none" aria-hidden>
              {ticks.map((t) => (
                <span key={t} className="absolute right-2 mono-num text-[10px] text-muted-foreground -translate-y-1/2" style={{ top: pct(t) }}>
                  {fmtNum(t)}
                </span>
              ))}
              <div className="absolute top-0 bottom-0 right-0 w-px bg-border/70" />
              {ticks.map((t) => (
                <span key={`tick-${t}`} className="absolute right-0 h-px w-1.5 bg-border/70" style={{ top: pct(t) }} />
              ))}
            </div>

            {/* Track */}
            <div
              ref={trackRef}
              className="relative flex-1 ml-3 touch-none cursor-crosshair"
              role="slider"
              tabIndex={0}
              aria-label={`Simulated bit depth — ${simDepth} metres`}
              aria-valuemin={0}
              aria-valuemax={scaleMax}
              aria-valuenow={simDepth}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 50 : 10;
                if (e.key === "ArrowDown") { e.preventDefault(); setSimDepth((d) => Math.min(scaleMax, d + step)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setSimDepth((d) => Math.max(0, d - step)); }
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {/* spine */}
              <div className="absolute inset-y-0 left-0 w-px bg-cyan-400/15" />

              {/* planned TD line */}
              <div className="absolute inset-x-0 z-20 pointer-events-none" style={{ top: pct(plannedTd) }}>
                <div className="relative border-t-2 border-dashed border-cyan-300/50">
                  <span className="absolute right-0 -top-5 mono-num text-[9.5px] font-semibold text-cyan-200/90 bg-secondary/70 rounded px-1.5 py-0.5 border border-cyan-400/20">
                    PLANNED TD {fmtNum(plannedTd)} m
                  </span>
                </div>
              </div>

              {/* risk zone bands */}
              {zones.map((z) => {
                const tone = riskColor(z.severity);
                return (
                  <div
                    key={z.id}
                    className="group absolute left-0 right-0 rounded-md border-l-4 transition-all hover:brightness-125"
                    style={{
                      top: pct(z.depthFromM),
                      height: `calc(${pct(z.depthToM)} - ${pct(z.depthFromM)})`,
                      background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 26%, transparent), color-mix(in srgb, ${tone} 7%, transparent))`,
                      borderColor: tone,
                      zIndex: 10,
                    }}
                  >
                    <div className="absolute inset-y-0 left-0 right-0 flex items-center gap-2 px-2 overflow-hidden">
                      <span className="text-[11px] font-semibold truncate" style={{ color: tone }}>
                        {EVENT_LABELS[z.riskType] ?? z.riskType}
                      </span>
                      <RiskChip level={z.severity} className="hidden md:inline-flex shrink-0" />
                      <span className="mono-num text-[10px] text-muted-foreground hidden sm:inline whitespace-nowrap">{fmtNum(z.depthFromM)}–{fmtNum(z.depthToM)} m</span>
                      <Badge variant="secondary" className="mono-num text-[9px] font-normal shrink-0">{z.evidenceCount} wells</Badge>

                      {/* hover tooltip card */}
                      <div className="hidden group-hover:block absolute left-full ml-2 top-1/2 -translate-y-1/2 w-72 glass-strong rounded-lg p-3 text-left shadow-xl pointer-events-none z-30">
                        <p className="flex items-center gap-2 text-xs font-semibold mb-1">
                          <Layers className="h-3 w-3 shrink-0" style={{ color: tone }} />
                          {EVENT_LABELS[z.riskType] ?? z.riskType} <RiskChip level={z.severity} />
                        </p>
                        <p className="mono-num text-[10px] text-muted-foreground mb-1.5">
                          {fmtNum(z.depthFromM)}–{fmtNum(z.depthToM)} m MD
                          {z.formationName ? ` · ${z.formationName}` : ""}
                        </p>
                        <p className="text-[10.5px] leading-relaxed text-foreground/80 mb-2">{z.description}</p>
                        <p className="mono-num text-[9.5px] text-muted-foreground mb-1.5">
                          probability {Math.round(z.probability * 100)}% · confidence {z.confidence}%
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {z.evidenceWellCodes.slice(0, 6).map((w) => (
                            <Badge key={w} variant="secondary" className="mono-num text-[8.5px] font-normal">{w}</Badge>
                          ))}
                          {z.evidenceWellCodes.length > 6 && <Badge variant="secondary" className="text-[8.5px] font-normal">+{z.evidenceWellCodes.length - 6}</Badge>}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* simulated current-depth marker */}
              <div className="absolute inset-x-0 z-40" style={{ top: pct(simDepth) }}>
                <div className="absolute inset-x-0 -translate-y-1/2 flex items-center pointer-events-none">
                  <div className="h-[2px] flex-1 bg-gradient-to-r from-cyan-300 via-cyan-400/70 to-transparent" />
                </div>
                <div className="absolute right-0 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none">
                  <Crosshair className="h-4 w-4 text-cyan-300" />
                  <span className="mono-num text-[10.5px] font-bold text-background bg-cyan-400 rounded px-1.5 py-0.5 shadow-lg shadow-cyan-500/25">
                    {fmtNum(simDepth)} m
                  </span>
                </div>
                <MoveVertical className="absolute left-1 -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 text-cyan-300" aria-hidden />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-4 rounded-sm bg-red-400/60 inline-block" /> band colour = historical severity</span>
          <span>{zones.length} curated zone{zones.length === 1 ? "" : "s"} in {FIELD_CODE}</span>
          <span>Alerts trigger inside a band or within 150 m below it.</span>
        </div>

        <div className="mt-3 rounded-lg border border-dashed border-border/60 px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
          <AILabel kind="HISTORICAL_DATA" className="mr-1.5" /> Zone bands are aggregated purely from documented offset-well history.
          The draggable bit-depth marker is a simulation aid (<AILabel kind="SIMULATION" />) — it does not stream from rig telemetry.
        </div>
      </Panel>
    </div>
  );
}
