"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BrainCircuit, RefreshCw, ScanSearch, Lightbulb, Radar, GitBranch,
  ShieldAlert, ArrowUpRight, Layers,
} from "lucide-react";
import { Panel, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { EVENT_LABELS, AI_DISCLAIMER } from "@/lib/constants";

// ---------- types ----------
export interface PredictionFactor {
  name: string;
  weightPct: number;
  detail: string;
}

export interface Prediction {
  id: string;
  riskType: string;
  severity: string;
  probability: number; // 0..1
  confidence: number; // 0..100
  depthFromM: number;
  depthToM: number;
  factors: PredictionFactor[];
  evidenceWells: string[];
  evidenceEvents: Array<{ wellCode: string; depthMdM: number; severity: string; durationHr?: number | null }>;
  recommendation: string;
  updatedAt?: string;
}

interface RisksResponse {
  plannedWellCode: string;
  disclaimer: string;
  predictions: Prediction[];
}

interface SimilarWellsResponse {
  target: { code: string; name: string; tdM: number | null; formation: string | null };
  results: Array<{
    rank: number; wellCode: string; overall: number; distanceKm: number;
    explanation: string; fieldName: string; nptHours: number; criticalEvents: number;
  }>;
}

// ---------- component ----------
export function PredictionsTab({ plannedWellCode, canRefresh }: { plannedWellCode: string; canRefresh: boolean }) {
  const [predictions, setPredictions] = React.useState<Prediction[] | null>(null);
  const [analog, setAnalog] = React.useState<SimilarWellsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<Prediction | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [risks, sim] = await Promise.all([
        api.get<RisksResponse>(`/api/risks?plannedWellCode=${encodeURIComponent(plannedWellCode)}&refresh=1`),
        api.get<SimilarWellsResponse>(`/api/similar-wells?plannedWellCode=${encodeURIComponent(plannedWellCode)}&topN=3`),
      ]);
      setPredictions([...risks.predictions].sort((a, b) => b.probability - a.probability));
      setAnalog(sim);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load risk predictions.");
      toast.error("Risk prediction load failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [plannedWellCode]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await api.get<RisksResponse>(`/api/risks?plannedWellCode=${encodeURIComponent(plannedWellCode)}&refresh=1`);
      setPredictions([...res.predictions].sort((a, b) => b.probability - a.probability));
      toast.success("Predictions refreshed", { description: `${res.predictions.length} risks recomputed for ${plannedWellCode}.` });
    } catch (err) {
      toast.error("Refresh failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setRefreshing(false);
    }
  }

  if (loading && !predictions) return <StateBlock kind="loading" />;
  if (error && !predictions) {
    return (
      <StateBlock
        kind="error" title="Predictions unavailable" message={error}
        action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
      />
    );
  }
  if (!predictions) return null;

  const topAnalogs = analog?.results.slice(0, 3) ?? [];

  return (
    <div className="space-y-4 fade-up">
      {/* Analog context strip */}
      <Panel
        title={`Why these predictions — ${plannedWellCode} context`}
        subtitle={analog?.target?.formation
          ? `Target ${analog.target.name} · planned TD ${fmtNum(analog.target.tdM)} m · ${analog.target.formation}`
          : "engine-ranked offset analogs anchor every score below"}
        actions={<AILabel kind="AI_ANALYSIS" />}
      >
        <div className="flex items-start gap-3 flex-col lg:flex-row">
          <div className="lg:w-52 shrink-0">
            <GitBranch className="h-4 w-4 text-cyan-300 mb-1.5" />
            <p className="text-[11px] leading-snug text-muted-foreground">
              Ranked by the similarity engine across geology, formation, depth, trajectory, pressure and drilling practice. Click an analog to inspect its history.
            </p>
          </div>
          <div className="grid flex-1 gap-2 sm:grid-cols-3 w-full">
            {topAnalogs.length === 0 && (
              <StateBlock kind="empty" title="No analogs cached yet" message="The similarity engine has not ranked offsets for this target." />
            )}
            {topAnalogs.map((a) => (
              <button
                key={a.wellCode}
                type="button"
                aria-label={`Open offset well ${a.wellCode}`}
                onClick={() => navigateTo(`/app/well-intelligence?well=${a.wellCode}`)}
                className="group rounded-lg border border-border/70 bg-secondary/30 hover:border-cyan-400/35 p-3 text-left transition-all hover:-translate-y-px focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-2">
                  <span className="mono-num text-[10px] font-bold h-5 w-5 rounded bg-cyan-400/12 border border-cyan-400/25 text-cyan-200 grid place-items-center shrink-0">{a.rank}</span>
                  <p className="mono-num text-sm font-semibold group-hover:text-cyan-200 transition-colors">{a.wellCode}</p>
                  <p className="ml-auto mono-num text-sm font-bold text-gradient-cyan">{Math.round(a.overall * 10) / 10}%</p>
                </div>
                <p className="mt-1 text-[10px] text-muted-foreground mono-num">{fmtNum(a.distanceKm, 1)} km · {fmtNum(a.nptHours)}h NPT · {a.criticalEvents} crit.</p>
              </button>
            ))}
          </div>
        </div>
      </Panel>

      {/* Prediction cards */}
      <section aria-label={`AI risk predictions for ${plannedWellCode}`}>
        <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <BrainCircuit className="h-4 w-4 text-cyan-300 shrink-0" />
            <h2 className="text-[13px] font-semibold tracking-wide">Explainable Risk Predictions</h2>
            <Badge variant="secondary" className="mono-num text-[10px] font-normal">{predictions.length}</Badge>
            <AILabel kind="PREDICTION" />
          </div>
          {canRefresh && (
            <Button variant="outline" size="sm" disabled={refreshing} onClick={() => void refresh()}>
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Recomputing…" : "Refresh Predictions"}
            </Button>
          )}
        </div>

        {predictions.length === 0 ? (
          <StateBlock kind="empty" title="No predictions on record" message={`Run the risk engine for ${plannedWellCode} to generate explainable predictions.`} />
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 stagger">
            {predictions.map((p) => (
              <PredictionCard key={p.id} p={p} onOpen={() => setSelected(p)} />
            ))}
          </div>
        )}
      </section>

      <div className="rounded-xl border border-dashed border-amber-400/25 bg-amber-400/5 px-4 py-3 text-[10.5px] leading-relaxed text-amber-200/80 flex gap-2">
        <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-300/80" />
        <span>{AI_DISCLAIMER}</span>
      </div>

      <ExplainDialog p={selected} plannedWellCode={plannedWellCode} onClose={() => setSelected(null)} />
    </div>
  );
}

function PredictionCard({ p, onOpen }: { p: Prediction; onOpen: () => void }) {
  const label = EVENT_LABELS[p.riskType] ?? p.riskType;
  const pct = Math.round(p.probability * 100);
  const tone = riskColor(p.severity);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open Explainable AI panel for ${label}`}
      className="group glass-panel rounded-xl p-4 w-full text-left relative overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-lg hover:shadow-cyan-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: tone }} />
      <div className="flex items-center gap-2 flex-wrap">
        <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: tone }} />
        <p className="font-semibold text-sm truncate">{label}</p>
        <RiskChip level={p.severity} className="shrink-0 ml-auto" />
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="mono-num text-[38px] leading-none font-bold tracking-tight" style={{ color: tone }}>
            {pct}<span className="text-lg align-top opacity-70">%</span>
          </p>
          <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground mt-1">probability</p>
        </div>
        <div className="text-right">
          <p className="mono-num text-base font-semibold">{Math.round(p.confidence)}%</p>
          <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">confidence</p>
          <AILabel kind="PREDICTION" className="mt-1.5" />
        </div>
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">Expected depth window</p>
      <p className="mono-num text-xs font-medium">{fmtNum(p.depthFromM)}–{fmtNum(p.depthToM)} m MD</p>

      <div className="mt-2.5 flex items-center gap-1 flex-wrap">
        {p.evidenceWells.slice(0, 4).map((w) => (
          <Badge key={w} variant="secondary" className="mono-num text-[9px] font-normal">{w}</Badge>
        ))}
        {p.evidenceWells.length > 4 && (
          <Badge variant="secondary" className="text-[9px] font-normal">+{p.evidenceWells.length - 4}</Badge>
        )}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground line-clamp-2 leading-relaxed border-l-2 border-violet-400/40 pl-2">{p.recommendation}</p>

      <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground/70">
        <span className="inline-flex items-center gap-1"><ScanSearch className="h-3 w-3" /> Explainable AI</span>
        <ArrowUpRight className="h-3.5 w-3.5 group-hover:text-primary transition-colors" />
      </div>
    </button>
  );
}

function ExplainDialog({ p, plannedWellCode, onClose }: { p: Prediction | null; plannedWellCode: string; onClose: () => void }) {
  const open = !!p;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[86vh] overflow-y-auto scrollbar-thin">
        {p && (() => {
          const label = EVENT_LABELS[p.riskType] ?? p.riskType;
          const pct = Math.round(p.probability * 100);
          const tone = riskColor(p.severity);
          return (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 pr-6 flex-wrap">
                  <ScanSearch className="h-4 w-4 text-cyan-300 shrink-0" />
                  <span>{label} — Explainable AI</span>
                  <RiskChip level={p.severity} />
                </DialogTitle>
                <DialogDescription className="text-left">
                  Evidence-driven forecast for planned well <span className="mono-num">{plannedWellCode}</span>
                  {p.updatedAt ? <> · updated {new Date(p.updatedAt).toISOString().slice(0, 16).replace("T", " ")}</> : null}
                </DialogDescription>
              </DialogHeader>

              {/* probability gauge + confidence */}
              <div className="grid sm:grid-cols-[1fr_auto] gap-x-6 gap-y-3 items-end rounded-lg border border-border/70 bg-secondary/25 p-3.5">
                <div>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Probability gauge</p>
                    <p className="mono-num text-2xl font-bold leading-none" style={{ color: tone }}>{pct}%</p>
                  </div>
                  <div className="h-3 w-full rounded-full bg-secondary overflow-hidden" role="img" aria-label={`Probability ${pct} percent`}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 55%, transparent), ${tone})` }}
                    />
                  </div>
                  <p className="mono-num text-[10px] text-muted-foreground mt-1.5">
                    Window {fmtNum(p.depthFromM)}–{fmtNum(p.depthToM)} m MD · severity class {p.severity}
                  </p>
                </div>
                <div className="sm:text-right sm:min-w-[110px]">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Confidence</p>
                  <p className="mono-num text-xl font-semibold text-cyan-300">{Math.round(p.confidence)}%</p>
                  <AILabel kind="PREDICTION" className="mt-1.5" />
                </div>
              </div>

              {/* evidence wells */}
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground mb-1.5">
                  <Radar className="h-3 w-3" /> Evidence wells ({p.evidenceWells.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {p.evidenceWells.map((w) => (
                    <button key={w} type="button" onClick={() => navigateTo(`/app/well-intelligence?well=${w}`)} className="focus-visible:outline-none">
                      <Badge variant="secondary" className="mono-num text-[10px] font-normal hover:border-cyan-400/40 cursor-pointer transition-colors">{w}</Badge>
                    </button>
                  ))}
                  {p.evidenceWells.length === 0 && <p className="text-xs text-muted-foreground">No evidence wells recorded.</p>}
                </div>
              </div>

              {/* evidence events */}
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground mb-1.5">Evidence events ({p.evidenceEvents.length})</p>
                <div className="rounded-lg border border-border/60 divide-y divide-border/40 max-h-44 overflow-y-auto scrollbar-thin">
                  {p.evidenceEvents.map((e, i) => (
                    <div key={`${e.wellCode}-${e.depthMdM}-${i}`} className="flex items-center gap-2.5 px-2.5 py-1.5 text-[11px]">
                      <span className="mono-num font-semibold w-14 shrink-0">{e.wellCode}</span>
                      <span className="mono-num">@ {fmtNum(e.depthMdM)} m</span>
                      {typeof e.durationHr === "number" && <span className="text-muted-foreground hidden sm:inline">{fmtNum(e.durationHr, 1)} h</span>}
                      <RiskChip level={e.severity} className="ml-auto shrink-0" />
                    </div>
                  ))}
                  {p.evidenceEvents.length === 0 && <p className="text-xs text-muted-foreground px-2.5 py-2">No underlying events indexed.</p>}
                </div>
              </div>

              {/* contributing factors */}
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground mb-1.5">Contributing factors</p>
                <div className="overflow-x-auto rounded-lg border border-border/60">
                  <table className="w-full text-left text-[11px]" aria-label="Contributing factors">
                    <thead>
                      <tr className="text-[9.5px] uppercase tracking-wider text-muted-foreground bg-secondary/40">
                        <th className="py-1.5 px-2.5 font-medium">Factor</th>
                        <th className="py-1.5 px-2.5 font-medium w-28">Weight</th>
                        <th className="py-1.5 px-2.5 font-medium">Basis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {(Array.isArray(p.factors) ? p.factors : []).map((f) => (
                        <tr key={f.name}>
                          <td className="py-1.5 px-2.5 font-medium whitespace-nowrap align-top">{f.name}</td>
                          <td className="py-1.5 px-2.5 align-top">
                            <div className="flex items-center gap-1.5">
                              <div className="h-1.5 w-14 rounded-full bg-secondary overflow-hidden shrink-0">
                                <div className="h-full rounded-full bg-cyan-400/80" style={{ width: `${Math.min(100, Math.max(0, f.weightPct))}%` }} />
                              </div>
                              <span className="mono-num">{f.weightPct}%</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-muted-foreground leading-relaxed">{f.detail}</td>
                        </tr>
                      ))}
                      {(!Array.isArray(p.factors) || p.factors.length === 0) && (
                        <tr><td colSpan={3} className="py-2 px-2.5 text-muted-foreground">Factor breakdown unavailable.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* recommendation */}
              <div className="rounded-lg border border-violet-400/25 bg-violet-400/5 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-violet-300/90 mb-1">
                  <Lightbulb className="h-3 w-3" /> Recommendation <AILabel kind="RECOMMENDATION" />
                </p>
                <p className="text-xs leading-relaxed text-foreground/85">{p.recommendation}</p>
              </div>

              {/* prominent AI disclaimer */}
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2.5 flex gap-2">
                <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-300" />
                <p className="text-[10.5px] leading-relaxed text-amber-200/90">{AI_DISCLAIMER}</p>
              </div>
            </>
          );
        })()}
      </DialogContent>
    </Dialog>
  );
}
