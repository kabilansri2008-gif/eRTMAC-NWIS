"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  FlaskConical, Play, Loader2, Crown, Plus, X, History, RefreshCw, Lock, ChevronUp,
} from "lucide-react";
import {
  PageHeader, Panel, StateBlock, RiskChip, AILabel, riskColor,
} from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { api } from "@/components/shared/api";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE, EVENT_LABELS } from "@/lib/constants";
import { canEdit, fmtDate } from "@/components/views/dataops/bits";

// ---------------------------------------------------------------- types

interface Variant {
  key: string;
  enabled: boolean;
  name: string;
  depthM: number;
  mudWeightPpg: number;
  wobKlb: number;
  rpm: number;
  ropTargetMph: number;
  formation: string;
}

interface ScenarioResult {
  label: string;
  inputs: Partial<Variant>;
  overallRiskScore: number; // 0..1
  severity: string;
  topRisk: string;
  expectedNptHours: number;
  historicalSimilarityScore: number;
  confidence: number;
  drivers: string[];
}

interface RunResponse {
  id: string;
  results: ScenarioResult[];
  recommendation: string;
  baselineAnalogNptAvgH: number;
  disclaimer: string;
  simulationNotice: string;
}

interface HistoryItem {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
  results: { results: ScenarioResult[]; recommendedLabel: string };
  inputs: Variant[];
}

const RANGES = {
  depthM:        { min: 500, max: 4200, step: 10,   unit: "m",       label: "Depth MD" },
  mudWeightPpg:  { min: 9,   max: 16,   step: 0.1,  unit: "ppg",     label: "Mud weight" },
  wobKlb:        { min: 10,  max: 40,   step: 0.5,  unit: "klb",     label: "WOB" },
  rpm:           { min: 40,  max: 220,  step: 5,    unit: "rpm",     label: "RPM" },
  ropTargetMph:  { min: 5,   max: 45,   step: 1,    unit: "m/h",     label: "ROP target" },
} as const;

type NumericField = keyof typeof RANGES;

const FIELD_ORDER: NumericField[] = ["depthM", "mudWeightPpg", "wobKlb", "rpm", "ropTargetMph"];

function defaultVariants(): Variant[] {
  return [
    { key: "A", enabled: true, name: "Baseline",      depthM: 2800, mudWeightPpg: 11.8, wobKlb: 26, rpm: 130, ropTargetMph: 24, formation: "" },
    { key: "B", enabled: true, name: "Deeper & heavier", depthM: 2900, mudWeightPpg: 12.6, wobKlb: 26, rpm: 130, ropTargetMph: 24, formation: "" },
    { key: "C", enabled: false, name: "Conservative",   depthM: 2600, mudWeightPpg: 12.2, wobKlb: 24, rpm: 110, ropTargetMph: 18, formation: "" },
  ];
}

// =================================================================== VIEW

export default function ScenariosView() {
  const user = useApp((s) => s.user);
  const editor = canEdit(user);

  // ---- builder ----
  const [variants, setVariants] = React.useState<Variant[]>(defaultVariants);
  const [runName, setRunName] = React.useState("Offset window what-if");
  const [busy, setBusy] = React.useState(false);
  const [formations, setFormations] = React.useState<string[]>([]);

  // ---- results ----
  const [result, setResult] = React.useState<RunResponse | null>(null);

  // ---- history ----
  const [history, setHistory] = React.useState<HistoryItem[] | null>(null);
  const [histLoading, setHistLoading] = React.useState(true);
  const [histError, setHistError] = React.useState<string | null>(null);

  // ------------------------------------------------------------ loaders

  React.useEffect(() => {
    let alive = true;
    api.get<{ formations: Array<{ name: string }> }>("/api/formations")
      .then((res) => { if (alive) setFormations(res.formations.map((f) => f.name)); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const loadHistory = React.useCallback(async () => {
    setHistLoading(true);
    setHistError(null);
    try {
      const res = await api.get<{ items: HistoryItem[] }>("/api/scenarios");
      setHistory(res.items);
    } catch (err) {
      setHistError(err instanceof Error ? err.message : "Failed to load scenario history.");
    } finally {
      setHistLoading(false);
    }
  }, []);

  React.useEffect(() => { void loadHistory(); }, [loadHistory]);

  // ------------------------------------------------------------ actions

  function patchVariant(key: string, patch: Partial<Variant>) {
    setVariants((prev) => prev.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  }

  async function runComparison() {
    if (!editor || busy) return;
    const payloadVariants = variants
      .filter((v) => v.enabled)
      .map(({ key, enabled, ...rest }) => {
        void key; void enabled;
        return rest;
      });
    if (payloadVariants.length < 2) {
      toast.error("Enable at least two variants to compare.");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await api.post<RunResponse>("/api/scenarios", { name: runName.trim() || "Scenario comparison", variants: payloadVariants });
      setResult(res);
      toast.success(`Comparison complete — ${res.results.length} variants scored`, { description: `Recommendation produced · analog NPT avg ≈ ${res.baselineAnalogNptAvgH} h` });
      void loadHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Scenario analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  const enabledCount = variants.filter((v) => v.enabled).length;

  // ============================================================ render

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="What-If Scenarios"
        description="Compare candidate drilling parameter sets against the historical evidence base before committing to a program."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Scenarios" }]}
        actions={<Button variant="outline" size="sm" onClick={() => void loadHistory()} disabled={histLoading}><RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${histLoading ? "animate-spin" : ""}`} /> Refresh</Button>}
      />

      {/* ---------------- simulation explainer banner ---------------- */}
      <div className="rounded-xl border border-amber-400/45 bg-amber-400/[0.07] px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <AILabel kind="SIMULATION" />
        <p className="text-[11.5px] leading-relaxed text-amber-100/90 flex-1 min-w-[240px]">
          This is a <strong className="font-semibold">what-if planning tool</strong> running on the demo synthetic dataset.
          Outputs model directional tendencies from historical evidence — they are <strong className="font-semibold">not guaranteed outcomes</strong>.
          The platform is advisory-only; final decisions belong to qualified drilling professionals.
        </p>
        <span className="mono-num text-[9.5px] text-amber-200/70 uppercase tracking-wider">Synthetic corpus · v-demo</span>
      </div>

      {/* ---------------- builder + results ---------------- */}
      <div className="grid xl:grid-cols-3 gap-4 items-start">
        <Panel
          title="Scenario Builder"
          subtitle={`${enabledCount}/3 variants armed · at least 2 required`}
          className="xl:col-span-1"
        >
          <div className="space-y-3">
            {!editor && (
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <Lock className="h-3 w-3 shrink-0" /> Drilling Engineer role required to run scenarios.
              </p>
            )}
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Comparison name</label>
              <Input value={runName} onChange={(e) => setRunName(e.target.value)} className="mt-1 h-8 text-xs" aria-label="Scenario name" />
            </div>

            {variants.map((v) =>
              !v.enabled ? null : (
                <div key={v.key} className="rounded-xl border border-border/70 bg-secondary/25 p-3 space-y-2.5 relative">
                  <button
                    type="button"
                    aria-label={`Remove variant ${v.key}`}
                    disabled={enabledCount <= 2}
                    title={enabledCount <= 2 ? "At least two variants required" : "Disable variant"}
                    onClick={() => patchVariant(v.key, { enabled: false })}
                    className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:text-red-300 hover:bg-red-400/10 transition-colors disabled:opacity-30"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>

                  <div className="flex items-center gap-2 pr-7">
                    <span className="mono-num grid place-items-center h-7 w-7 rounded-md bg-cyan-400/12 border border-cyan-400/30 text-cyan-200 text-xs font-bold shrink-0">
                      {v.key}
                    </span>
                    <Input
                      value={v.name}
                      onChange={(e) => patchVariant(v.key, { name: e.target.value })}
                      placeholder={`Variant ${v.key}`}
                      className="h-7 text-xs"
                      aria-label={`Variant ${v.key} name`}
                    />
                  </div>

                  {FIELD_ORDER.map((field) => {
                    const r = RANGES[field];
                    return (
                      <div key={field}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{r.label}</span>
                          <span className="text-[10px] flex items-center gap-1">
                            <Input
                              type="number"
                              value={v[field]}
                              min={r.min}
                              max={r.max}
                              step={r.step}
                              onChange={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isFinite(n)) patchVariant(v.key, { [field]: n } as Partial<Variant>);
                              }}
                              disabled={!editor}
                              className="h-6 w-[74px] px-1.5 text-[11px] mono-num text-right"
                            />
                            <span className="text-muted-foreground w-7">{r.unit}</span>
                          </span>
                        </div>
                        <Slider
                          value={[v[field]]}
                          min={r.min}
                          max={r.max}
                          step={r.step}
                          onValueChange={(vals) => patchVariant(v.key, { [field]: vals[0] } as Partial<Variant>)}
                          disabled={!editor}
                          aria-label={`${r.label} slider`}
                        />
                      </div>
                    );
                  })}

                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Formation context</span>
                    <Select value={v.formation || "AUTO"} onValueChange={(val) => patchVariant(v.key, { formation: val === "AUTO" ? "" : val })} disabled={!editor}>
                      <SelectTrigger className="h-7 w-full text-[11px]" size="sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AUTO">Auto — match evidence base</SelectItem>
                        {formations.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ),
            )}

            {/* re-enable strip */}
            {variants.some((v) => !v.enabled) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground">Disabled:</span>
                {variants.filter((v) => !v.enabled).map((v) => (
                  <Button key={v.key} variant="outline" size="sm" className="h-6 px-2 text-[10px]" onClick={() => patchVariant(v.key, { enabled: true })}>
                    <Plus className="h-2.5 w-2.5 mr-1" /> {v.key}
                  </Button>
                ))}
              </div>
            )}

            <Button
              size="sm"
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
              disabled={busy || !editor || enabledCount < 2}
              onClick={() => void runComparison()}
            >
              {busy ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Play className="h-4 w-4 mr-1.5" />}
              {busy ? "Scoring against evidence…" : "Run Comparison"}
            </Button>
          </div>
        </Panel>

        {/* -------- results -------- */}
        <Panel
          title="Comparison Results"
          subtitle={result ? `${result.results.length} variants · modeled vs evidence base` : "run a comparison to populate"}
          className="xl:col-span-2"
          actions={result && <Badge variant="outline" className="text-[9px] font-normal text-muted-foreground">run {result.id.slice(0, 8)}</Badge>}
        >
          {!result ? (
            <StateBlock
              kind="empty"
              title="No comparison yet"
              message="Tune the A/B/C parameter sets and hit “Run Comparison” — variants are scored against stuck-pipe windows, lost-circulation zones and offset NPT."
            />
          ) : (
            <div className="space-y-3 stagger">
              {/* winner logic */}
              {(() => {
                const best = result.results.reduce((a, b) => (a.overallRiskScore <= b.overallRiskScore ? a : b));
                return (
                  <>
                    <div className={`grid gap-3 ${result.results.length === 2 ? "md:grid-cols-2" : "lg:grid-cols-3"}`}>
                      {result.results.map((r) => {
                        const isWinner = r.label === best.label;
                        const pct = Math.round(r.overallRiskScore * 100);
                        return (
                          <div
                            key={r.label}
                            className={`rounded-xl border p-3 space-y-2.5 relative ${
                              isWinner ? "border-emerald-400/50 bg-emerald-400/[0.06] shadow-[0_0_14px_rgba(52,211,153,0.12)]" : "border-border/70 bg-secondary/25"
                            }`}
                          >
                            {isWinner && (
                              <span className="absolute -top-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-emerald-400/15 border border-emerald-400/50 px-2 py-0.5 text-[9px] font-semibold text-emerald-200 uppercase tracking-wider">
                                <Crown className="h-3 w-3" /> Lowest risk
                              </span>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-sm truncate">{r.label}</p>
                              <RiskChip level={r.severity} />
                            </div>

                            {/* risk gauge */}
                            <div>
                              <div className="flex items-baseline justify-between mb-1">
                                <span className="text-[9.5px] uppercase tracking-wider text-muted-foreground">Overall risk score</span>
                                <span className="mono-num text-xl font-bold leading-none" style={{ color: riskColor(r.severity) }}>{pct}<span className="text-[10px]">%</span></span>
                              </div>
                              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-700"
                                  style={{ width: `${Math.max(3, pct)}%`, background: riskColor(r.severity) }}
                                />
                              </div>
                            </div>

                            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px]">
                              <div>
                                <dt className="text-muted-foreground uppercase tracking-wide text-[8.5px]">Top risk</dt>
                                <dd className="font-medium">{EVENT_LABELS[r.topRisk] ?? r.topRisk}</dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground uppercase tracking-wide text-[8.5px]">Expected NPT</dt>
                                <dd className="mono-num font-semibold">{r.expectedNptHours} h</dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground uppercase tracking-wide text-[8.5px]">Hist. similarity</dt>
                                <dd className="flex items-center gap-1.5 mt-0.5">
                                  <span className="inline-block h-1.5 flex-1 rounded-full bg-secondary overflow-hidden">
                                    <span className="block h-full rounded-full bg-sky-400/80" style={{ width: `${Math.round(r.historicalSimilarityScore)}%` }} />
                                  </span>
                                  <span className="mono-num">{Math.round(r.historicalSimilarityScore)}%</span>
                                </dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground uppercase tracking-wide text-[8.5px]">Confidence</dt>
                                <dd className="mono-num font-semibold">{Math.round(r.confidence)}%</dd>
                              </div>
                            </dl>

                            <div>
                              <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-1">Drivers</p>
                              <ul className="space-y-1">
                                {r.drivers.map((d, di) => (
                                  <li key={di} className="flex gap-1.5 text-[10.5px] leading-snug text-foreground/85">
                                    <ChevronUp className="h-3 w-3 shrink-0 rotate-45 mt-px opacity-60" />
                                    {d}
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <p className="mono-num text-[9px] text-muted-foreground border-t border-border/50 pt-1.5 truncate">
                              {r.inputs.depthM ?? "?"} m · {(r.inputs.mudWeightPpg ?? "?")} ppg · WOB {r.inputs.wobKlb ?? "?"} · RPM {r.inputs.rpm ?? "?"} · ROP {r.inputs.ropTargetMph ?? "?"}{r.inputs.formation ? ` · ${r.inputs.formation}` : ""}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* recommendation — rendered verbatim */}
                    <div className="rounded-xl border border-violet-400/45 bg-violet-400/[0.08] px-3.5 py-2.5">
                      <div className="flex items-start gap-2.5">
                        <FlaskConical className="h-4 w-4 text-violet-300 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-[9px] uppercase tracking-[0.18em] text-violet-300/90 mb-0.5">Engine recommendation</p>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap">
                            {result.recommendation.split("[RECOMMENDATION]").map((part, i) =>
                              i === 0 && part === "" ? null : i === 0 ? part : (
                                <React.Fragment key={i}>
                                  <strong className="text-violet-200 font-bold uppercase tracking-wide">[RECOMMENDATION]</strong>
                                  {part}
                                </React.Fragment>
                              ),
                            )}
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="text-[9.5px] text-muted-foreground leading-relaxed">
                      Baseline analog NPT average ≈ <span className="mono-num">{result.baselineAnalogNptAvgH} h</span>. {result.simulationNotice}
                    </p>
                  </>
                );
              })()}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------------- history accordion ---------------- */}
      <Panel
        title="Recent Scenario Runs"
        subtitle="last 20 comparisons · click a row to expand"
      >
        {histLoading && !history ? (
          <StateBlock kind="loading" />
        ) : histError ? (
          <StateBlock kind="error" title="History failed to load" message={histError} action={<Button variant="outline" size="sm" onClick={() => void loadHistory()}>Retry</Button>} />
        ) : !history || history.length === 0 ? (
          <StateBlock kind="empty" title="No runs recorded" message="Your saved comparisons will appear here." />
        ) : (
          <Accordion type="single" collapsible className="max-h-[420px] overflow-y-auto scrollbar-thin pr-1">
            {history.map((h) => {
              const rec = h.results?.recommendedLabel;
              return (
                <AccordionItem key={h.id} value={h.id} className="border-border/40">
                  <AccordionTrigger className="py-2.5 hover:no-underline text-xs">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 pr-2">
                      <span className="font-semibold truncate max-w-[260px]">{h.name}</span>
                      {rec && <Badge variant="secondary" className="text-[9px] font-normal">best: {rec}</Badge>}
                      <span className="text-[9.5px] text-muted-foreground mono-num">{fmtDate(h.createdAt)} · {h.createdBy}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-3">
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {(h.results?.results ?? []).map((r) => (
                        <div key={r.label} className="rounded-lg border border-border/60 bg-secondary/20 p-2.5">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-semibold">{r.label}{r.label === rec ? " 👑" : ""}</span>
                            <RiskChip level={r.severity} />
                          </div>
                          <p className="mono-num text-[10px] text-muted-foreground">
                            risk {Math.round(r.overallRiskScore * 100)}% · NPT ≈ {r.expectedNptHours} h · conf {Math.round(r.confidence)}%
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">
                            Top: {EVENT_LABELS[r.topRisk] ?? r.topRisk}
                          </p>
                        </div>
                      ))}
                    </div>
                    <details className="mt-2 group">
                      <summary className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground select-none">
                        Show results JSON (pretty-lite)
                      </summary>
                      <pre className="mono-num mt-1.5 text-[9.5px] leading-relaxed rounded-lg border border-border/60 bg-background/50 p-2.5 overflow-x-auto scrollbar-thin max-h-56">
{JSON.stringify(h.results, null, 1)}
                      </pre>
                    </details>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        )}
      </Panel>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}
