"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BrainCircuit, GitCommitVertical, Ruler, Crosshair, Activity,
  Layers, CheckCircle2, Info, TrendingDown, History,
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell,
} from "recharts";
import { PageHeader, Panel, StateBlock, AILabel, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER } from "@/lib/constants";

// ---------- Types ----------
interface ModelVersionRow {
  version: string;
  modelName: string;
  trainedWells: number;
  trainedEvents: number;
  accuracy: number;      // 0-1
  precisionVal: number;  // 0-1
  recallVal: number;     // 0-1
  f1: number;            // 0-1
  falsePositives: number;
  falseNegatives: number;
  driftScore: number;    // 0..~0.4
  notes?: string | null;
  isActive: boolean;
  releasedAt: string;
}

interface VersionsResponse {
  versions: ModelVersionRow[];
  active: ModelVersionRow | null;
}

interface RiskPredictionsResponse {
  predictions: Array<{ confidence: number }>;
}

const CONF_BINS = [
  { label: "50–60", lo: 50 },
  { label: "60–70", lo: 60 },
  { label: "70–80", lo: 70 },
  { label: "80–90", lo: 80 },
  { label: "90–100", lo: 90 },
];

// ---------- Radial ring (pure div conic-gradient) ----------
function MetricRing({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const deg = Math.round(pct * 360);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className="relative h-[74px] w-[74px] rounded-full transition-transform hover:scale-105"
        style={{ background: `conic-gradient(${color} ${deg}deg, color-mix(in srgb, currentColor 12%, transparent) 0deg)` }}
        role="img"
        aria-label={`${label}: ${Math.round(pct * 100)} percent`}
      >
        <div className="absolute inset-[7px] rounded-full bg-background/95 grid place-items-center">
          <span className="mono-num text-sm font-bold" style={{ color }}>{Math.round(pct * 100)}<span className="text-[9px] text-muted-foreground">%</span></span>
        </div>
      </div>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</p>
    </div>
  );
}

function driftTone(d: number): { color: string; label: string } {
  if (d < 0.15) return { color: "#34d399", label: "Nominal" };
  if (d < 0.25) return { color: "#fbbf24", label: "Watch" };
  return { color: "#ef4444", label: "Action required" };
}

export default function ModelIntelligenceView() {
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const userRole = useApp((s) => s.user?.role ?? "VIEWER");
  const isAdmin = userRole === "ADMIN";

  const [data, setData] = React.useState<VersionsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [predConfidences, setPredConfidences] = React.useState<number[] | null>(null);
  const [predError, setPredError] = React.useState<string | null>(null);

  const [pendingActivate, setPendingActivate] = React.useState<ModelVersionRow | null>(null);
  const [activating, setActivating] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<VersionsResponse>("/api/model-versions");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load model versions.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Confidence distribution — computed ONLY from model outputs currently stored.
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.get<RiskPredictionsResponse>(
          `/api/risks?plannedWellCode=${encodeURIComponent(plannedWellCode)}`,
        );
        if (!alive) return;
        setPredConfidences(res.predictions.map((p) => Math.round(Number(p.confidence))).filter((c) => Number.isFinite(c)));
      } catch (err) {
        if (!alive) return;
        setPredError(err instanceof Error ? err.message : "Failed to load stored predictions.");
      }
    })();
    return () => { alive = false; };
  }, [plannedWellCode]);

  async function activate(v: ModelVersionRow) {
    setPendingActivate(null);
    setActivating(true);
    try {
      await api.patch("/api/model-versions", { version: v.version });
      toast.success(`${v.version} activated — drift score recalculated.`);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Activation failed.");
    } finally {
      setActivating(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 fade-up">
        <PageHeader title="Model Intelligence" breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Model Intelligence" }]} />
        <StateBlock kind="loading" />
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="space-y-4 fade-up">
        <PageHeader title="Model Intelligence" breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Model Intelligence" }]} />
        <StateBlock kind="error" title="Model registry failed to load" message={error} action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>} />
      </div>
    );
  }

  const versions = data?.versions ?? [];
  const active = data?.active ?? versions.find((v) => v.isActive) ?? null;

  // Real histogram — from stored risk prediction confidences (no synthetic data).
  const belowFifty = predConfidences?.filter((c) => c < 50).length ?? 0;
  const histogram = CONF_BINS.map((b, i) => ({
    bin: b.label,
    count:
      predConfidences?.filter((c) => (i === CONF_BINS.length - 1 ? c >= b.lo && c <= 100 : c >= b.lo && c < b.lo + 10)).length ?? 0,
  }));
  const histTotal = histogram.reduce((s, b) => s + b.count, 0);

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Model Intelligence"
        description="Registry of the NWIS offset-risk engine: live metrics on the active release, validation confusion profile and drift posture."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Model Intelligence" }]}
        actions={
          <>
            <Badge variant="outline" className="gap-1 text-[10px]"><BrainCircuit className="h-3 w-3" />{active ? active.modelName : "No active model"}</Badge>
            <Button variant="ghost" size="sm" onClick={() => void load()} aria-label="Reload registry">
              <History className="h-3.5 w-3.5" />
            </Button>
          </>
        }
      />

      {/* ---------- Active model hero ---------- */}
      {active ? (
        <Panel
          title={`Active model — ${active.version}`}
          subtitle={active.notes ?? undefined}
          actions={
            <Badge className="bg-emerald-400/15 text-emerald-300 border border-emerald-400/40 font-semibold text-[10px] gap-1">
              <CheckCircle2 className="h-3 w-3" /> ACTIVE
            </Badge>
          }
          dense
        >
          <div className="grid lg:grid-cols-[1.35fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-border/50">
            {/* left: identity + metric rings */}
            <div className="p-4 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border/70 bg-secondary/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Ruler className="h-3 w-3" /> Training corpus</p>
                  <p className="mono-num text-xl font-semibold mt-1">{fmtNum(active.trainedWells)} wells</p>
                  <p className="text-[11px] text-muted-foreground mono-num mt-0.5">{fmtNum(active.trainedEvents)} indexed historical events</p>
                </div>
                <div className="rounded-lg border border-border/70 bg-secondary/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><GitCommitVertical className="h-3 w-3" /> Released</p>
                  <p className="mono-num text-xl font-semibold mt-1">{active.releasedAt.slice(0, 10)}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Engine: deterministic local inference</p>
                </div>
              </div>

              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium mb-3">Validation metrics</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 place-items-center">
                  <MetricRing label="Accuracy" value={active.accuracy} color="#22d3ee" />
                  <MetricRing label="Precision" value={active.precisionVal} color="#34d399" />
                  <MetricRing label="Recall" value={active.recallVal} color="#a78bfa" />
                  <MetricRing label="F1" value={active.f1} color="#fbbf24" />
                </div>
              </div>
            </div>

            {/* right: confusion mini-matrix + drift */}
            <div className="p-4 space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium mb-2 flex items-center gap-1.5"><Crosshair className="h-3 w-3" /> Confusion mini-matrix <span className="normal-case font-normal">(validation)</span></p>
                <div className="grid grid-cols-2 gap-2 max-w-[260px]" role="table" aria-label="Validation misclassifications">
                  <div className="rounded-lg border border-rose-400/35 bg-rose-400/8 p-3">
                    <p className="text-[9.5px] uppercase tracking-wider text-rose-300/90 font-semibold">False positives</p>
                    <p className="mono-num text-2xl font-bold text-rose-300 mt-0.5">{active.falsePositives}</p>
                    <p className="text-[9.5px] text-muted-foreground mt-1">false alarms</p>
                  </div>
                  <div className="rounded-lg border border-violet-400/35 bg-violet-400/8 p-3">
                    <p className="text-[9.5px] uppercase tracking-wider text-violet-300/90 font-semibold">False negatives</p>
                    <p className="mono-num text-2xl font-bold text-violet-300 mt-0.5">{active.falseNegatives}</p>
                    <p className="text-[9.5px] text-muted-foreground mt-1">missed hazards</p>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium mb-2 flex items-center gap-1.5"><Activity className="h-3 w-3" /> Drift score</p>
                {(() => {
                  const tone = driftTone(active.driftScore);
                  const widthPct = Math.min(100, Math.round((active.driftScore / 0.35) * 100));
                  return (
                    <>
                      <div className="h-3 rounded-full bg-secondary overflow-hidden relative" role="progressbar" aria-valuenow={Math.round(active.driftScore * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${widthPct}%`, background: `linear-gradient(90deg, #34d399 0%, #fbbf24 55%, ${tone.color} 100%)` }} />
                        {/* threshold ticks at .15 / .25 */}
                        <span className="absolute top-0 bottom-0 w-px bg-white/40" style={{ left: `${Math.round((0.15 / 0.35) * 100)}%` }} />
                        <span className="absolute top-0 bottom-0 w-px bg-white/40" style={{ left: `${Math.round((0.25 / 0.35) * 100)}%` }} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1">
                        <p className="text-xs font-semibold mono-num" style={{ color: tone.color }}>
                          {active.driftScore.toFixed(2)} · {tone.label}
                        </p>
                        <p className="text-[10px] text-muted-foreground inline-flex items-center gap-1">
                          <TrendingDown className="h-3 w-3" /> green &lt; 0.15 · amber &lt; 0.25 · red ≥
                        </p>
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-1 italic">Drift is recalculated on every model activation.</p>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </Panel>
      ) : (
        <StateBlock kind="empty" title="No active model version" message="An ADMIN can activate a release from the version history below." />
      )}

      {/* ---------- Confidence distribution + drift context ---------- */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel
          title="Confidence Distribution"
          subtitle={`model outputs currently stored for ${plannedWellCode}`}
          actions={<AILabel kind="PREDICTION" />}
        >
          {predConfidences == null ? (
            predError ? (
              <StateBlock kind="error" title="Stored predictions unavailable" message={predError} />
            ) : (
              <StateBlock kind="loading" />
            )
          ) : predConfidences.length === 0 || histTotal === 0 ? (
            <StateBlock
              kind="empty"
              title="No stored model outputs yet"
              message={`The prediction store has no confidence values in the plotted range for ${plannedWellCode}. Open Risk Intelligence and refresh predictions to populate model outputs.`}
              action={<Button size="sm" variant="outline" onClick={() => navigateTo("/app/risk-intelligence")}>Open Risk Intelligence</Button>}
            />
          ) : (
            <>
              <div className="h-[210px] -ml-2" role="img" aria-label="Histogram of stored prediction confidences in ten-point bins from fifty to one hundred">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histogram} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.35} />
                    <XAxis dataKey="bin" tickLine={false} axisLine={false} fontSize={10} interval={0} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={10} width={34} />
                    <Tooltip
                      cursor={{ fill: "rgba(34,211,238,0.07)" }}
                      contentStyle={{ background: "oklch(0.2 0.03 253 / 97%)", border: "1px solid oklch(1 0 0 / 12%)", borderRadius: 10, fontSize: 12 }}
                      formatter={(v) => [`${v} prediction${Number(v) === 1 ? "" : "s"}`, "stored"]}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={34}>
                      {histogram.map((entry, i) => (
                        <Cell key={i} fill={["#38bdf8", "#22d3ee", "#34d399", "#a78bfa", "#fbbf24"][i]} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[10px] text-muted-foreground mt-2 leading-relaxed flex gap-1.5">
                <Info className="h-3 w-3 shrink-0 mt-px" />
                Built live from the {predConfidences.length} prediction row{predConfidences.length === 1 ? "" : "s"} currently persisted by the risk engine{belowFifty > 0 ? ` · ${belowFifty} low-confidence output${belowFifty === 1 ? "" : "s"} below 50 fall outside plotted bins` : ""}.
              </p>
            </>
          )}
        </Panel>

        <Panel title="Validation Trajectory" subtitle="quality of past releases at their training cut-off">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs" aria-label="Per-version validation quality">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/50">
                  <th className="py-2 px-2">Release</th>
                  <th className="py-2 px-2 text-right">Accuracy</th>
                  <th className="py-2 px-2 text-right">F1</th>
                  <th className="py-2 px-2 text-right">FP/FN</th>
                  <th className="py-2 px-2 text-right">Drift</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.version} className="border-b border-border/30 last:border-0 hover:bg-secondary/40 transition-colors">
                    <td className="py-2 px-2 mono-num font-medium">{v.version}{v.isActive && <span className="ml-1.5 text-[9px] text-emerald-300 align-middle">●</span>}</td>
                    <td className="py-2 px-2 text-right mono-num">{Math.round(v.accuracy * 100)}%</td>
                    <td className="py-2 px-2 text-right mono-num">{v.f1.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right mono-num text-muted-foreground">{v.falsePositives}/{v.falseNegatives}</td>
                    <td className="py-2 px-2 text-right mono-num font-semibold" style={{ color: driftTone(v.driftScore).color }}>{v.driftScore.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed">
            Metrics are point-in-time validation snapshots recorded with each release — they are not recomputed retroactively after activation.
          </p>
        </Panel>
      </div>

      {/* ---------- Version history ---------- */}
      <Panel
        title="Version History"
        subtitle={`${versions.length} registered releases · activation requires ADMIN`}
        actions={<AILabel kind="AI_ANALYSIS" />}
      >
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs min-w-[720px]" aria-label="Model version history">
            <thead className="glass-strong sticky top-0 z-10">
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 px-2">Version</th>
                <th className="py-2.5 px-2">Released</th>
                <th className="py-2.5 px-2">Model</th>
                <th className="py-2.5 px-2 text-right">Trained</th>
                <th className="py-2.5 px-2">Notes</th>
                <th className="py-2.5 px-2 text-center">Status</th>
                {isAdmin && <th className="py-2.5 px-2 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.version} className={`border-t border-border/40 transition-colors ${v.isActive ? "bg-emerald-400/5" : "hover:bg-secondary/40"}`}>
                  <td className="py-2.5 px-2 mono-num font-semibold whitespace-nowrap">{v.version}</td>
                  <td className="py-2.5 px-2 mono-num whitespace-nowrap text-muted-foreground">{v.releasedAt.slice(0, 10)}</td>
                  <td className="py-2.5 px-2 whitespace-nowrap">{v.modelName}</td>
                  <td className="py-2.5 px-2 text-right mono-num whitespace-nowrap">{fmtNum(v.trainedWells)}w · {fmtNum(v.trainedEvents)}e</td>
                  <td className="py-2.5 px-2 max-w-[280px]">
                    <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">{v.notes ?? "—"}</p>
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    {v.isActive ? (
                      <Badge className="bg-emerald-400/15 text-emerald-300 border border-emerald-400/40 text-[9.5px] font-semibold">ACTIVE</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[9.5px] font-normal">archived</Badge>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-2.5 px-2 text-right">
                      {!v.isActive ? (
                        <Button size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" disabled={activating} onClick={() => setPendingActivate(v)}>
                          Activate
                        </Button>
                      ) : (
                        <span className="text-[10px] text-emerald-300/80 font-medium">in production</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!isAdmin && (
          <p className="text-[10.5px] text-muted-foreground mt-2 flex items-center gap-1.5">
            <Layers className="h-3 w-3" /> Activation controls are visible to ADMIN accounts only.
          </p>
        )}
      </Panel>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-2.5 text-[10px] text-muted-foreground leading-relaxed">
        {AI_DISCLAIMER}
      </div>

      {/* ---------- Activate confirm dialog ---------- */}
      <Dialog open={!!pendingActivate} onOpenChange={(o) => !o && setPendingActivate(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Activate model {pendingActivate?.version}?</DialogTitle>
            <DialogDescription>
              This release becomes the production engine for similarity ranking, risk prediction and alert generation.
              The previous active version is archived automatically and the drift score for {pendingActivate?.version} will be recalculated on activation.
            </DialogDescription>
          </DialogHeader>
          {pendingActivate && (
            <div className="rounded-lg border border-border/70 bg-secondary/30 p-3 text-xs space-y-1">
              <p><span className="text-muted-foreground">Trained:</span> <span className="mono-num">{fmtNum(pendingActivate.trainedWells)}</span> wells · <span className="mono-num">{fmtNum(pendingActivate.trainedEvents)}</span> events</p>
              <p><span className="text-muted-foreground">Validation:</span> accuracy <span className="mono-num">{Math.round(pendingActivate.accuracy * 100)}%</span>, F1 <span className="mono-num">{pendingActivate.f1.toFixed(2)}</span></p>
              <p><span className="text-muted-foreground">Drift:</span> <span className="mono-num font-semibold" style={{ color: driftTone(pendingActivate.driftScore).color }}>{pendingActivate.driftScore.toFixed(2)}</span></p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPendingActivate(null)}>Cancel</Button>
            <Button
              className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
              disabled={activating}
              onClick={() => pendingActivate && void activate(pendingActivate)}
            >
              {activating ? "Activating…" : `Activate ${pendingActivate?.version ?? ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
