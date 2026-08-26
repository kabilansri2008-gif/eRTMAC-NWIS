"use client";

import * as React from "react";
import { toast } from "sonner";
import { Sparkles, Search, Loader2, FileText, ExternalLink, ShieldQuestion } from "lucide-react";
import { PageHeader, Panel, StateBlock, AILabel } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { DEMO_DATA_NOTICE } from "@/lib/constants";

interface RagSource {
  kind: string;
  label: string;
  wellCode: string | null;
  documentLabel: string | null;
  depthRefM: number | null;
  excerpt: string;
  confidence: number;
}

interface ChatResult {
  answerText: string;
  classification: string;
  sources: RagSource[];
  confidence: number;
  disclaimer?: string;
  engine?: string;
  responseMode?: string;
}

const PRESET_QUERIES = [
  "Find wells where circulation was lost around 2700 meters",
  "Show wells with stuck-pipe incidents in Zubair Sandstone",
  "Which wells experienced high pressure?",
];

/** Local [LABEL] highlighter copied from chat-panel behavior (non-interactive). */
function renderAnswer(text: string): Array<React.ReactNode> {
  return text.split(/(\[(?:HISTORICAL DATA|AI ANALYSIS|PREDICTION|RECOMMENDATION|SIMULATION)\])/g).map((part, i) => {
    if (/^\[HISTORICAL DATA\]$/.test(part)) return <strong key={i} className="text-emerald-300">[HISTORICAL DATA]</strong>;
    if (/^\[AI ANALYSIS\]$/.test(part)) return <strong key={i} className="text-cyan-300">[AI ANALYSIS]</strong>;
    if (/^\[PREDICTION\]$/.test(part)) return <strong key={i} className="text-amber-300">[PREDICTION]</strong>;
    if (/^\[RECOMMENDATION\]$/.test(part)) return <strong key={i} className="text-violet-300">[RECOMMENDATION]</strong>;
    if (/^\[SIMULATION\]$/.test(part)) return <strong key={i} className="text-sky-300">[SIMULATION]</strong>;
    return part;
  });
}

export function SemanticSearch() {
  const [query, setQuery] = React.useState("");
  const [topK, setTopK] = React.useState(6);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<(ChatResult & { q: string; k: number }) | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function run(qRaw?: string) {
    const q = (qRaw ?? query).trim();
    if (!q || busy) return;
    setQuery(q);
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<ChatResult>("/api/ai/chat", {
        message: q,
        contextWellCode: null,
        fieldId: undefined,
        topK,
      });
      setResult({ ...res, q, k: topK });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Semantic retrieval failed.";
      setError(msg);
      toast.error("Retrieval failed", { description: msg });
    } finally {
      setBusy(false);
    }
  }

  const hasResult = !!result;

  return (
    <div className="space-y-3">
      <PageHeader
        title="Semantic Search Playground"
        description="Natural-language retrieval over the indexed corpus via the deterministic RAG engine — every answer carries classification labels, cited sources and disclaimers."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Knowledge Base", href: "#/app/knowledge-base" }, { label: "Semantic Search" }]}
        actions={<Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Local deterministic engine</Badge>}
      />

      {/* Query composer */}
      <div className="glass-panel rounded-xl px-4 py-3 space-y-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); void run(); }}
        >
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="rag-q" className="sr-only">Semantic question</label>
            <Input
              id="rag-q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='e.g. "Find wells where circulation was lost around 2700 meters"'
              className="h-10 text-sm"
              autoComplete="off"
            />
          </div>
          <div className="w-[190px] shrink-0 px-1 pb-0.5">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Top-K sources</span>
              <span className="mono-num text-[11px] font-semibold text-cyan-200">{topK}</span>
            </div>
            <Slider value={[topK]} min={4} max={12} step={1} onValueChange={(v) => setTopK(v?.[0] ?? 6)} aria-label="top K results" />
          </div>
          <Button type="submit" size="sm" disabled={busy || !query.trim()} className="h-10 bg-cyan-500 hover:bg-cyan-400 text-background font-medium">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4 mr-1" />}
            {busy ? "Retrieving…" : "Ask corpus"}
          </Button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground self-center mr-1">Examples</span>
          {PRESET_QUERIES.map((p) => (
            <button
              key={p}
              type="button"
              disabled={busy}
              onClick={() => void run(p)}
              className="text-[10.5px] rounded-full border border-border bg-secondary/60 hover:border-primary/40 hover:bg-primary/5 transition-colors px-2.5 py-1 disabled:opacity-50 focus-visible:outline-none"
            >
              <Sparkles className="h-3 w-3 inline mr-1 opacity-60" />
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Result */}
      {!hasResult && !busy && !error ? (
        <Panel title="RAG answer appears here" subtitle="POST /api/ai/chat · contextWellCode=null · global retrieval across wells, formations, events, lessons & documents">
          <StateBlock
            kind="empty"
            title="No query executed yet"
            message="Ask a semantic question or fire one of the preset examples. The engine retrieves evidenced chunks, composes a labeled answer and cites its sources."
          />
        </Panel>
      ) : busy ? (
        <Panel title="Analyzing indexed evidence…" subtitle={`retrieving top-${topK} chunks`} dense>
          <StateBlock kind="loading" />
        </Panel>
      ) : (
        result && (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
            {/* Answer */}
            <Panel
              title={`Answer — “${result.q.length > 48 ? `${result.q.slice(0, 47)}…` : result.q}”`}
              subtitle={`engine: ${result.engine ?? "NWIS Deterministic Assistant"} · mode: ${result.responseMode ?? "DETERMINISTIC_LOCAL_AI"} · top-K ${result.k}`}
              dense
              actions={
                <>
                  <AILabel kind={result.classification} />
                  {typeof result.confidence === "number" && (
                    <span className="mono-num text-[11px] font-semibold text-gradient-cyan">{result.confidence}%</span>
                  )}
                </>
              }
            >
              <div className="p-4">
                {error ? (
                  <StateBlock kind="error" title="Retrieval failed" message={error}
                    action={<Button variant="outline" size="sm" onClick={() => void run(result.q)}>Retry</Button>} />
                ) : (
                  <div className="rounded-xl border border-border/80 bg-secondary/40 px-4 py-3.5 fade-up">
                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{renderAnswer(result.answerText)}</p>
                  </div>
                )}
                <p className="mt-3 text-[9.5px] text-muted-foreground leading-relaxed flex items-start gap-1.5">
                  <ShieldQuestion className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  {result.disclaimer ?? "AI-generated decision-support output — review by qualified drilling professionals."}&nbsp;{DEMO_DATA_NOTICE}
                </p>
              </div>
            </Panel>

            {/* Sources */}
            <Panel title={`Sources (${result.sources.length})`} subtitle={`ranked by chunk-level retrieval score · requested top-${result.k}`} dense>
              {result.sources.length === 0 ? (
                <div className="p-4"><StateBlock kind="empty" title="No sources cited" message="The composed answer did not require chunk citations." /></div>
              ) : (
                <ol className="divide-y divide-border/40 max-h-[520px] overflow-y-auto scrollbar-thin">
                  {result.sources.slice(0, 12).map((s, i) => (
                    <li key={`${s.label}-${i}`} className="p-3 space-y-1.5 hover:bg-secondary/25 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[10.5px] font-semibold tracking-wide text-cyan-200/90 leading-snug">{s.label}</p>
                        <span className="mono-num text-[10px] text-muted-foreground shrink-0">#{i + 1}</span>
                      </div>
                      {(s.wellCode || s.documentLabel || s.depthRefM != null) && (
                        <p className="text-[9.5px] text-muted-foreground mono-num flex flex-wrap gap-x-2.5 gap-y-0.5">
                          {s.kind && <span>{s.kind.toLowerCase()}</span>}
                          {s.documentLabel && <span><FileText className="h-2.5 w-2.5 inline mr-0.5 -mt-px" />{s.documentLabel}</span>}
                          {s.depthRefM != null && <span>@ {fmtNum(s.depthRefM)} m MD</span>}
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1 rounded-full bg-secondary overflow-hidden" role="img" aria-label={`confidence ${Math.round(s.confidence)}%`}>
                          <div className="h-full rounded-full bg-cyan-400/80" style={{ width: `${Math.max(4, Math.min(100, Math.round(s.confidence)))}%` }} />
                        </div>
                        <span className="mono-num text-[9.5px] text-muted-foreground shrink-0">{Math.round(s.confidence)}%</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-4">{s.excerpt}</p>
                      {s.wellCode && s.wellCode !== "Similarity Cache" && (
                        <Button size="sm" variant="ghost" className="h-6 text-[10px] px-2 -ml-1 text-cyan-300" onClick={() => navigateTo(`/app/well-intelligence?well=${s.wellCode}`)}>
                          Open {s.wellCode} profile <ExternalLink className="h-2.5 w-2.5 ml-0.5" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>
        )
      )}

      <p className="text-[10px] text-muted-foreground px-1 pb-2">
        Retrieval index: DocumentChunk embeddings + entity registers (289 chunks seeded). Every response is labeled HISTORICAL DATA / AI ANALYSIS / PREDICTION / RECOMMENDATION so facts stay separable from inference.
      </p>
    </div>
  );
}
