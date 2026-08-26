"use client";

import * as React from "react";
import { BookOpenCheck, ArrowRight, ExternalLink } from "lucide-react";
import { PageHeader, Panel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";

interface LessonRow {
  id: string;
  title: string;
  category: string;
  fieldCode: string | null;
  formationName: string | null;
  depthFromM: number | null;
  depthToM: number | null;
  observation: string;
  lessonText: string;
  historicalResponse: string;
  evidenceWellCodes: string[];
  evidenceCount: number;
  confidence: number;
  tags: string[];
}

const NON_RISK_CATEGORIES = new Set(["PERFORMANCE", "OFFSET_ANALOG"]);

function categoryColor(cat: string): string {
  return NON_RISK_CATEGORIES.has(cat) ? "#22d3ee" : riskColor(sevForCategory(cat));
}

function sevForCategory(cat: string): string {
  switch (cat) {
    case "STUCK_PIPE": case "KICK": return "CRITICAL";
    case "LOST_CIRCULATION": case "HIGH_PRESSURE": case "WELLBORE_INSTABILITY": return "HIGH";
    case "HOLE_CLEANING": case "TORQUE_DRAG": case "DIFFERENTIAL_STUCK": return "MEDIUM";
    default: return "LOW";
  }
}

export function LessonsPanel() {
  const [lessons, setLessons] = React.useState<LessonRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [category, setCategory] = React.useState("ALL");

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<{ lessons: LessonRow[] }>("/api/lessons");
        if (!cancelled) setLessons(res.lessons);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load lessons.");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const categories = React.useMemo(
    () => [...new Set((lessons ?? []).map((l) => l.category))].sort(),
    [lessons],
  );
  const filtered = (lessons ?? []).filter((l) => category === "ALL" || l.category === category);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Lessons Learned"
        description="Curated operational knowledge distilled from the historical corpus — observation, actionable lesson and verified historical response."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Knowledge Base", href: "#/app/knowledge-base" }, { label: "Lessons Learned" }]}
        actions={
          <div className="flex items-end gap-2">
            <Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Demo / Synthetic Dataset</Badge>
            <div className="space-y-1">
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground text-right">Category</p>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger size="sm" className="h-8 text-xs w-[180px]" aria-label="Lesson category filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs">All categories</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">{c.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase())}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        }
      />

      {!lessons && !error ? (
        <StateBlock kind="loading" />
      ) : error ? (
        <StateBlock kind="error" title="Lessons failed to load" message={error}
          action={<button type="button" className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/40" onClick={() => window.location.reload()}>Retry</button>} />
      ) : filtered.length === 0 ? (
        <StateBlock kind="empty" title={category === "ALL" ? "No lessons curated yet" : `No lessons in "${category}"`}
          message="Lessons are curated from post-well reviews and final-report extraction." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4 stagger">
          {filtered.map((l) => {
            const cColor = categoryColor(l.category);
            return (
              <article key={l.id} className="glass-panel rounded-xl p-4 relative overflow-hidden transition-all hover:border-primary/25">
                <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: cColor }} aria-hidden />
                <header className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span
                        className="rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                        style={{ borderColor: `${cColor}55`, color: cColor, background: `${cColor}14` }}
                      >
                        {l.category.replace(/_/g, " ")}
                      </span>
                      {l.fieldCode && <Badge variant="outline" className="text-[9px] text-muted-foreground">{l.fieldCode.replace("FIELD_", "Field ")}</Badge>}
                    </div>
                    <h3 className="text-sm font-semibold leading-snug">{l.title}</h3>
                    {(l.formationName || l.depthFromM != null) && (
                      <p className="mt-0.5 text-[10px] text-muted-foreground mono-num">
                        {[l.formationName, l.depthFromM != null ? `${fmtNum(l.depthFromM ?? 0)}–${fmtNum(l.depthToM ?? 0)} m` : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </header>

                {/* Observation → Lesson → Historical response flow */}
                <ol className="mt-3 space-y-0">
                  <li className="relative pl-4 pb-2.5 border-l border-border/60 ml-1">
                    <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-sky-400/80 ring-2 ring-background" aria-hidden />
                    <p className="text-[9px] uppercase tracking-wider text-sky-300/90 mb-0.5">Observation</p>
                    <p className="text-[11px] text-foreground/80 leading-relaxed">{l.observation}</p>
                  </li>
                  <li className="relative pl-4 pb-2.5 border-l border-border/60 ml-1">
                    <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-cyan-300 shadow shadow-cyan-500/40 ring-2 ring-background" aria-hidden />
                    <p className="text-[9px] uppercase tracking-wider text-cyan-300/90 mb-0.5 inline-flex items-center gap-1">Lesson <ArrowRight className="h-2.5 w-2.5 opacity-60" /></p>
                    <p className="text-[11.5px] font-medium leading-relaxed">{l.lessonText}</p>
                  </li>
                  <li className="relative pl-4 ml-1">
                    <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-emerald-400/90 ring-2 ring-background" aria-hidden />
                    <p className="text-[9px] uppercase tracking-wider text-emerald-300/90 mb-0.5">Historical response</p>
                    <p className="text-[11px] text-foreground/75 leading-relaxed">{l.historicalResponse}</p>
                  </li>
                </ol>

                <footer className="mt-3 pt-3 border-t border-border/60 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground mr-0.5">Evidence ({l.evidenceCount}):</span>
                    {l.evidenceWellCodes.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => navigateTo(`/app/well-intelligence?well=${code}`)}
                        className="mono-num rounded-md border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-400/20 hover:border-cyan-300/50 transition-colors inline-flex items-center gap-0.5 focus-visible:outline-none"
                        aria-label={`Open well ${code}`}
                      >
                        {code}<ExternalLink className="h-2.5 w-2.5 opacity-60" />
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground shrink-0">Confidence</span>
                    <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden" role="img" aria-label={`Confidence ${l.confidence}%`}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${l.confidence}%`, background: cColor }} />
                    </div>
                    <span className="mono-num text-[10.5px] font-semibold">{l.confidence}%</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {l.tags.map((t) => (
                      <Badge key={t} variant="secondary" className="text-[9px] font-normal text-muted-foreground">#{t}</Badge>
                    ))}
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <p className="text-[10px] text-muted-foreground flex items-center gap-1.5 px-1 pb-2">
        <BookOpenCheck className="h-3 w-3" /> Source: GET /api/lessons — Historical Data with human-curated narrative fields.
      </p>
    </div>
  );
}
