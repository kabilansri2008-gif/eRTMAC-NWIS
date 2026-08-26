"use client";

import * as React from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, ExternalLink, Filter, Search, Plus } from "lucide-react";
import { PageHeader, Panel, StateBlock, RiskChip } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { EVENT_LABELS, SEVERITIES } from "@/lib/constants";

interface EventItem {
  id: string; wellCode: string; fieldName: string; eventType: string; severity: string;
  depthMdM: number; durationHr: number; dateOccurred: string; description: string;
  rootCause: string | null; resolution: string | null; costImpactUsd: number | null;
  formationName: string | null;
}

const PAGE_STEP = 150;
const PAGE_MAX = 500;

export function EventsExplorer() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const [fType, setFType] = React.useState("ALL");
  const [fSeverity, setFSeverity] = React.useState("ALL");
  const [dMinDraft, setDMinDraft] = React.useState("");
  const [dMaxDraft, setDMaxDraft] = React.useState("");
  const [qDraft, setQDraft] = React.useState("");
  const [applied, setApplied] = React.useState({ dMin: "", dMax: "", q: "" });

  const [items, setItems] = React.useState<EventItem[]>([]);
  const [limit, setLimit] = React.useState(PAGE_STEP);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  // debounce free-text + numeric inputs into the applied filter bundle
  React.useEffect(() => {
    const t = setTimeout(() => {
      setApplied({ dMin: dMinDraft.trim(), dMax: dMaxDraft.trim(), q: qDraft.trim() });
      setLimit(PAGE_STEP);
    }, 350);
    return () => clearTimeout(t);
  }, [dMinDraft, dMaxDraft, qDraft]);

  const load = React.useCallback(async (nextLimit: number, isMore: boolean) => {
    if (isMore) setLoadingMore(true); else setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ limit: String(nextLimit) });
      if (fType !== "ALL") sp.set("eventType", fType);
      if (fSeverity !== "ALL") sp.set("severity", fSeverity);
      if (applied.dMin) sp.set("depthMin", applied.dMin);
      if (applied.dMax) sp.set("depthMax", applied.dMax);
      if (applied.q) sp.set("q", applied.q);
      if (currentFieldId) sp.set("fieldId", currentFieldId);
      const res = await api.get<{ items: EventItem[] }>(`/api/events?${sp.toString()}`);
      setItems(res.items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load events.";
      setError(msg);
      toast.error("Events Explorer failed", { description: msg });
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [fType, fSeverity, applied, currentFieldId]);

  React.useEffect(() => {
    void load(limit, false);
  }, [load]);

  function loadMore() {
    const next = Math.min(PAGE_MAX, limit + PAGE_STEP);
    setLimit(next);
    void load(next, true);
  }

  function toggleRow(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const hasMore = items.length >= limit && limit < PAGE_MAX;
  const activeFilters =
    (fType !== "ALL" ? 1 : 0) + (fSeverity !== "ALL" ? 1 : 0) +
    (applied.dMin || applied.dMax ? 1 : 0) + (applied.q ? 1 : 0);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Events Explorer"
        description="Server-filtered incident register across all indexed wells — expand any row for full forensic detail."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Knowledge Base", href: "#/app/knowledge-base" }, { label: "Events Explorer" }]}
        actions={<Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Demo / Synthetic Dataset</Badge>}
      />

      {/* Filters */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-end gap-3">
        <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2">
          <Filter className="h-3 w-3" /> Server-side filters
        </span>
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Event type</p>
          <Select value={fType} onValueChange={(v) => { setFType(v); setLimit(PAGE_STEP); }}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[190px]" aria-label="Event type filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">All types</SelectItem>
              {Object.entries(EVENT_LABELS).map(([k, v]) => (
                <SelectItem key={k} value={k} className="text-xs">{v}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Severity</p>
          <Select value={fSeverity} onValueChange={(v) => { setFSeverity(v); setLimit(PAGE_STEP); }}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[130px]" aria-label="Severity filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">All severities</SelectItem>
              {SEVERITIES.map((s) => (
                <SelectItem key={s} value={s} className="text-xs">{s.charAt(0)}{s.slice(1).toLowerCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label htmlFor="ev-dmin" className="block text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Depth min (m)</label>
          <Input id="ev-dmin" inputMode="numeric" placeholder="e.g. 2600" value={dMinDraft}
            onChange={(e) => setDMinDraft(e.target.value.replace(/[^\d]/g, ""))}
            className="h-8 w-[110px] text-xs mono-num" />
        </div>
        <div className="space-y-1">
          <label htmlFor="ev-dmax" className="block text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Depth max (m)</label>
          <Input id="ev-dmax" inputMode="numeric" placeholder="e.g. 3000" value={dMaxDraft}
            onChange={(e) => setDMaxDraft(e.target.value.replace(/[^\d]/g, ""))}
            className="h-8 w-[110px] text-xs mono-num" />
        </div>
        <div className="space-y-1 flex-1 min-w-[200px]">
          <label htmlFor="ev-q" className="block text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Free text</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
            <Input id="ev-q" placeholder="description / well / cause…" value={qDraft} onChange={(e) => setQDraft(e.target.value)}
              className="h-8 pl-8 text-xs" />
          </div>
        </div>
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" className="text-[11px]" onClick={() => { setFType("ALL"); setFSeverity("ALL"); setDMinDraft(""); setDMaxDraft(""); setQDraft(""); }}>
            Clear ({activeFilters})
          </Button>
        )}
      </div>

      <Panel
        title="Incident register"
        subtitle={`${items.length} shown${hasMore ? ` of ≥${items.length + 1}` : ""}${activeFilters ? ` · ${activeFilters} filter${activeFilters > 1 ? "s" : ""} active` : ""}`}
        dense
      >
        {loading && items.length === 0 ? (
          <div className="p-4"><StateBlock kind="loading" /></div>
        ) : error && items.length === 0 ? (
          <div className="p-4">
            <StateBlock kind="error" title="Events failed to load" message={error}
              action={<Button variant="outline" size="sm" onClick={() => void load(limit, false)}>Retry</Button>} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateBlock kind="empty" title="No events match these filters"
              message="Loosen depth bounds or clear the free-text query." />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs min-w-[920px]" aria-label="Drilling events">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60 glass-strong sticky top-0 z-10">
                    <th className="py-2 px-2 font-medium w-8" aria-label="Expand" />
                    <th className="py-2 px-2 font-medium">Date</th>
                    <th className="py-2 px-2 font-medium">Well</th>
                    <th className="py-2 px-2 font-medium">Type</th>
                    <th className="py-2 px-2 font-medium">Severity</th>
                    <th className="py-2 px-2 text-right font-medium">Depth MD</th>
                    <th className="py-2 px-2 text-right font-medium">Duration</th>
                    <th className="py-2 px-2 font-medium">Formation</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((ev) => {
                    const isOpen = expanded.has(ev.id);
                    return (
                      <React.Fragment key={ev.id}>
                        <tr
                          className={`border-b border-border/40 transition-colors cursor-pointer ${isOpen ? "bg-secondary/45" : "hover:bg-secondary/30"}`}
                          onClick={() => toggleRow(ev.id)}
                        >
                          <td className="py-2 px-2 align-middle">
                            {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-cyan-300" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />}
                          </td>
                          <td className="py-2 px-2 mono-num whitespace-nowrap">{new Date(ev.dateOccurred).toISOString().slice(0, 10)}</td>
                          <td className="py-2 px-2">
                            <button
                              type="button"
                              className="mono-num font-semibold text-cyan-300 hover:text-cyan-200 hover:underline inline-flex items-center gap-1 focus-visible:outline-none"
                              onClick={(e) => { e.stopPropagation(); navigateTo(`/app/well-intelligence?well=${ev.wellCode}`); }}
                            >
                              {ev.wellCode} <ExternalLink className="h-3 w-3 opacity-60" />
                            </button>
                          </td>
                          <td className="py-2 px-2 max-w-[170px] truncate" title={EVENT_LABELS[ev.eventType] ?? ev.eventType}>{EVENT_LABELS[ev.eventType] ?? ev.eventType}</td>
                          <td className="py-2 px-2"><RiskChip level={ev.severity} /></td>
                          <td className="py-2 px-2 text-right mono-num">{fmtNum(ev.depthMdM)} m</td>
                          <td className="py-2 px-2 text-right mono-num">{fmtNum(ev.durationHr, 1)} h</td>
                          <td className="py-2 px-2 max-w-[150px] truncate text-muted-foreground">{ev.formationName ?? "—"}</td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-border/40 bg-background/40">
                            <td colSpan={8} className="py-3 px-4 fade-up">
                              <div className="grid md:grid-cols-3 gap-3 max-w-5xl mx-auto text-[11px] leading-relaxed">
                                <div>
                                  <p className="text-[9.5px] uppercase tracking-wider text-cyan-300/80 mb-1">Description</p>
                                  <p className="text-foreground/85">{ev.description}</p>
                                </div>
                                <div>
                                  <p className="text-[9.5px] uppercase tracking-wider text-amber-300/80 mb-1">Root cause</p>
                                  <p className="text-foreground/85">{ev.rootCause ?? "Not documented."}</p>
                                </div>
                                <div>
                                  <p className="text-[9.5px] uppercase tracking-wider text-emerald-300/80 mb-1">Resolution</p>
                                  <p className="text-foreground/85">{ev.resolution ?? "Not documented."}</p>
                                </div>
                                <div className="md:col-span-3 flex flex-wrap gap-x-6 gap-y-1 pt-1 border-t border-border/50 mt-1">
                                  <span className="text-muted-foreground">Field: <span className="text-foreground/80">{ev.fieldName || "—"}</span></span>
                                  <span className="text-muted-foreground">Formation: <span className="text-foreground/80">{ev.formationName ?? "—"}</span></span>
                                  <span className="text-muted-foreground">Cost impact: <span className="mono-num text-amber-300/90">{ev.costImpactUsd != null ? `$${fmtNum(ev.costImpactUsd)}` : "—"}</span></span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {hasMore && (
              <div className="border-t border-border/60 p-2.5 flex justify-center">
                <Button variant="outline" size="sm" disabled={loadingMore} onClick={loadMore}>
                  {loadingMore ? <span className="animate-pulse">Loading…</span> : (<><Plus className="h-3.5 w-3.5 mr-1" /> Load more (+{Math.min(PAGE_STEP, PAGE_MAX - limit)})</>)}
                </Button>
              </div>
            )}
            <p className="px-3 py-2 text-[9.5px] text-muted-foreground border-t border-border/40">
              Rendering capped at {PAGE_MAX} rows (virtualized-lite paging via API limit increases). Source: GET /api/events.
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}
