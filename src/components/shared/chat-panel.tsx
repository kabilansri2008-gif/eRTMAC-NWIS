"use client";

import * as React from "react";
import { toast } from "sonner";
import { Bot, SendHorizonal, Loader2, UserRound, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AILabel } from "@/components/shared/ui-kit";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

interface Source {
  kind: string;
  label: string;
  wellCode: string | null;
  documentLabel: string | null;
  depthRefM: number | null;
  excerpt: string;
  confidence: number;
}

interface Message {
  role: "user" | "assistant";
  text: string;
  classification?: string;
  sources?: Source[];
  confidence?: number;
  suggested?: string[];
  disclaimer?: string;
  mode?: string;
}

const WELLS_FOR_CONTEXT = ["W-501", "W-101", "W-102", "W-103", "W-104", "W-108", "W-110"];

export function ChatPanel({ compact }: { compact?: boolean }) {
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const [contextWell, setContextWell] = React.useState(plannedWellCode);
  const [messages, setMessages] = React.useState<Message[]>([
    {
      role: "assistant",
      text: "[AI ANALYSIS] Drilling Assistant online — operating over this project's demo/synthetic corpus.\n\nI retrieve historical evidence, explain offset-well rankings, and flag predicted hazards. Every answer is labeled HISTORICAL DATA · AI ANALYSIS · PREDICTION · RECOMMENDATION.",
      suggested: [
        "Which offset wells are most relevant to W-501?",
        "What happened around 2800 m?",
        "Show me all lost-circulation events.",
        "Why was W-103 selected?",
      ],
    },
  ]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setContextWell(plannedWellCode);
  }, [plannedWellCode]);

  const scrollToEnd = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    });
  };
  React.useEffect(scrollToEnd, [messages]);

  async function send(textRaw?: string) {
    const text = (textRaw ?? input).trim();
    if (!text || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", text }]);
    setBusy(true);
    try {
      const res = await api.post<{
        answerText: string; classification: string; sources: Source[]; confidence: number;
        suggested: string[]; disclaimer: string; responseMode: string;
      }>("/api/ai/chat", { message: text, contextWellCode: contextWell });

      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: res.answerText,
          classification: res.classification,
          sources: res.sources,
          confidence: res.confidence,
          suggested: res.suggested,
          disclaimer: res.disclaimer,
          mode: res.responseMode,
        },
      ]);
    } catch (err) {
      toast.error("Assistant unavailable", { description: err instanceof Error ? err.message : "" });
      setMessages((m) => [...m, { role: "assistant", text: "⚠ Retrieval failed — the intelligence engine could not be reached. Please retry." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* context selector */}
      <div className="shrink-0 px-3 py-2 border-b border-border/60 flex items-center gap-2 flex-wrap">
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Context well</span>
        <Select value={contextWell} onValueChange={setContextWell}>
          <SelectTrigger size="sm" className="h-7 text-[11px] w-[120px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {WELLS_FOR_CONTEXT.map((w) => <SelectItem key={w} value={w} className="text-xs">{w}</SelectItem>)}
          </SelectContent>
        </Select>
        <Badge variant="outline" className="ml-auto text-[9px] text-muted-foreground border-border">Local deterministic engine</Badge>
      </div>

      {/* messages */}
      <ScrollArea ref={undefined as never} className="flex-1 min-h-0">
        <div ref={scrollRef} className={cn("px-3 py-3 space-y-4 overflow-y-auto h-full scrollbar-thin", compact ? "" : "")}>
          {messages.map((msg, i) => (
            <MessageBubble key={i} msg={msg} onPick={(t) => void send(t)} onOpenSource={(href) => { navigateTo(href.replace(/^#/, "")); }} />
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground pl-1" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analyzing indexed evidence…
            </div>
          )}
        </div>
      </ScrollArea>

      {/* suggestions */}
      {(() => {
        const last = [...messages].reverse().find((m) => m.role === "assistant");
        if (!last?.suggested?.length || busy) return null;
        return (
          <div className="shrink-0 px-3 pt-2 flex gap-1.5 flex-wrap">
            {last.suggested.slice(0, compact ? 2 : 4).map((s) => (
              <button key={s} type="button" onClick={() => void send(s)}
                className="text-[10.5px] rounded-full border border-border bg-secondary/60 hover:border-primary/40 hover:bg-primary/5 transition-colors px-2.5 py-1 focus-visible:outline-none">
                {s}
              </button>
            ))}
          </div>
        );
      })()}

      {/* composer */}
      <form
        onSubmit={(e) => { e.preventDefault(); void send(); }}
        className="shrink-0 p-3 border-t border-border/70 flex items-end gap-2"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
          }}
          rows={Math.min(3, Math.max(1, input.split("\n").length))}
          placeholder={`Ask about ${contextWell}, risks, formations…`}
          aria-label="Assistant message"
          className="flex-1 resize-none rounded-lg border border-input bg-background/50 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-muted-foreground/70"
        />
        <Button type="submit" size="icon" disabled={busy || !input.trim()} className="h-9 w-9 shrink-0 bg-cyan-500 hover:bg-cyan-400 text-background" aria-label="Send message">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

function MessageBubble({ msg, onPick, onOpenSource }: {
  msg: Message;
  onPick: (t: string) => void;
  onOpenSource: (href: string) => void;
}) {
  if (msg.role === "user") {
    return (
      <div className="flex justify-end fade-up">
        <div className="max-w-[85%] rounded-xl rounded-br-sm bg-cyan-500/15 border border-cyan-400/25 px-3 py-2 text-sm whitespace-pre-wrap break-words">
          {msg.text}
        </div>
      </div>
    );
  }

  return (
    <div className="fade-up space-y-1.5">
      <div className="flex items-center gap-2 mb-0.5">
        <span className="h-5 w-5 rounded-md bg-gradient-to-br from-cyan-400 to-sky-600 flex items-center justify-center shrink-0">
          <Bot className="h-3 w-3 text-background" />
        </span>
        {msg.classification && <AILabel kind={msg.classification} />}
        {typeof msg.confidence === "number" && (
          <span className="mono-num ml-auto text-[10px] text-muted-foreground">{msg.confidence}% conf</span>
        )}
      </div>
      <div className="rounded-xl rounded-tl-sm border border-border/80 bg-secondary/40 px-3 py-2.5">
        <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{renderAnswer(msg.text)}</p>
        {msg.mode && <p className="mt-2 text-[9px] uppercase tracking-wider text-muted-foreground/70">{msg.mode.replace(/_/g, " ")}</p>}
      </div>

      {msg.sources && msg.sources.length > 0 && (
        <details className="group">
          <summary className="text-[11px] text-cyan-300 cursor-pointer select-none hover:text-cyan-200 transition-colors list-none flex items-center gap-1.5 px-1">
            <ExternalLink className="h-3 w-3" />
            {msg.sources.length} cited source{msg.sources.length > 1 ? "s" : ""} — click to inspect evidence
          </summary>
          <div className="mt-1.5 space-y-1.5">
            {msg.sources.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => s.wellCode && s.wellCode !== "Similarity Cache" && onOpenSource(`/app/well-intelligence?well=${s.wellCode}`)}
                className="w-full text-left rounded-lg border border-border/70 bg-background/40 p-2.5 hover:border-primary/30 transition-colors focus-visible:outline-none"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-semibold tracking-wide text-cyan-200/90">{s.label}</span>
                  <span className="mono-num ml-auto text-[10px] text-muted-foreground">{s.confidence}%</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{s.excerpt}</p>
              </button>
            ))}
          </div>
        </details>
      )}

      {msg.disclaimer && <p className="text-[9.5px] text-muted-foreground/70 px-1 leading-relaxed max-w-lg">{msg.disclaimer}</p>}
    </div>
  );
}

/** Highlights [LABEL] prefixes inside assistant answers. */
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
