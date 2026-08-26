"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BellRing, CheckCheck, Radar, ExternalLink, X, RefreshCw,
  ShieldAlert, Gauge, FileCheck2, Activity, Inbox, Filter,
} from "lucide-react";
import { PageHeader, Panel, StateBlock } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";

// ---------- Types ----------
interface AlertItemRow {
  id: string;
  type: string;
  priority: string;
  title: string;
  message: string;
  wellCode?: string | null;
  metaJson?: Record<string, unknown> | null;
  isRead: boolean;
  isDismissed: boolean;
  createdAt: string;
}

interface AlertsResponse {
  total: number;
  unread: number;
  items: AlertItemRow[];
}

const ALERT_TYPE_LABELS: Record<string, string> = {
  RISK_APPROACHING: "Risk Approaching",
  HIGH_RISK_PREDICTION: "High-Risk Prediction",
  DATA_QUALITY: "Data Quality",
  CONFIDENCE_DROP: "Confidence Drop",
  DOC_COMPLETE: "Doc Complete",
  NEW_EVENT: "New Event",
};

const PRIORITY_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

const PRIORITY_EDGE: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#fb7185",
  MEDIUM: "#fbbf24",
  LOW: "#34d399",
};

type ModeFilter = "ALL" | "UNREAD" | (typeof PRIORITY_ORDER)[number];

// ---------- Helpers ----------
function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diffMin = Math.floor((Date.now() - t) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toISOString().slice(0, 10);
}

/** Meta extras → display chips (depth windows, probabilities, quality gaps…). */
function metaChips(meta: Record<string, unknown> | null): Array<{ label: string; icon: React.ReactNode }> {
  if (!meta || typeof meta !== "object") return [];
  const chips: Array<{ label: string; icon: React.ReactNode }> = [];
  const num = (k: string) => (typeof meta[k] === "number" ? (meta[k] as number) : null);

  const from = num("depthFromM");
  const to = num("depthToM");
  if (from != null && to != null) chips.push({ label: `${from}–${to} m window`, icon: <Gauge className="h-2.5 w-2.5" /> });
  else if (from != null && to == null) chips.push({ label: `from ${from} m`, icon: <Gauge className="h-2.5 w-2.5" /> });

  const prob = num("probability");
  if (prob != null) chips.push({ label: `p=${Math.round(prob * 100)}%`, icon: <ShieldAlert className="h-2.5 w-2.5" /> });

  if (typeof meta.riskType === "string") chips.push({ label: String(meta.riskType).replace(/_/g, " "), icon: <ShieldAlert className="h-2.5 w-2.5" /> });

  const mw = num("missingMW");
  const sp = num("missingPressure");
  if (mw != null || sp != null) {
    chips.push({ label: `gaps: ${mw != null ? `MW ${mw}%` : ""}${mw != null && sp != null ? " · " : ""}${sp != null ? `SPP ${sp}%` : ""}`, icon: <Activity className="h-2.5 w-2.5" /> });
  }
  if (num("count") != null) chips.push({ label: `${num("count")} docs`, icon: <FileCheck2 className="h-2.5 w-2.5" /> });
  if (typeof meta.wellCode === "string") chips.push({ label: String(meta.wellCode), icon: undefined });
  return chips.slice(0, 4);
}

/** Deep link when the alert's type/meta suggests a destination surface. */
function openLinkFor(a: AlertItemRow): string | null {
  switch (a.type) {
    case "RISK_APPROACHING":
    case "HIGH_RISK_PREDICTION":
      return "#/app/risk-intelligence";
    case "DATA_QUALITY":
    case "DOC_COMPLETE":
      return "#/app/data-management";
    case "NEW_EVENT":
      return a.metaJson && typeof a.metaJson.riskType === "string" ? "#/app/risk-intelligence" : null;
    default:
      return null;
  }
}

export default function AlertsView() {
  const userRole = useApp((s) => s.user?.role ?? "VIEWER");
  const canRunDetector = userRole === "ADMIN" || userRole === "DRILLING_ENGINEER";

  const [data, setData] = React.useState<AlertsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<ModeFilter>("ALL");
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [pendingDismiss, setPendingDismiss] = React.useState<AlertItemRow | null>(null);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [runningDetector, setRunningDetector] = React.useState(false);

  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<AlertsResponse>("/api/alerts");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alerts.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    // auto-refresh poll every 30s
    const iv = setInterval(() => void load(true), 30000);
    return () => clearInterval(iv);
  }, [load]);

  const visible = React.useMemo(() => {
    const items = data?.items.filter((a) => !a.isDismissed) ?? [];
    let out = items;
    if (mode === "UNREAD") out = out.filter((a) => !a.isRead);
    else if (mode !== "ALL") out = out.filter((a) => a.priority === mode);
    if (typeFilter !== "ALL") out = out.filter((a) => a.type === typeFilter);
    return out;
  }, [data, mode, typeFilter]);

  const activeItems = data?.items.filter((a) => !a.isDismissed) ?? [];
  const unreadCount = activeItems.filter((a) => !a.isRead).length;
  const dismissedCount = data ? data.total - activeItems.length : 0;

  // ---------- Actions ----------
  async function markRead(a: AlertItemRow) {
    try {
      await api.patch(`/api/alerts/${a.id}`, { isRead: true });
      setData((prev) =>
        prev ? { ...prev, items: prev.items.map((i) => (i.id === a.id ? { ...i, isRead: true } : i)) } : prev,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not mark alert read.");
    }
  }

  async function dismiss(a: AlertItemRow) {
    setPendingDismiss(null);
    try {
      await api.patch(`/api/alerts/${a.id}`, { isDismissed: true });
      toast.success(`Dismissed “${a.title.slice(0, 40)}${a.title.length > 40 ? "…" : ""}”`);
      void load(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not dismiss alert.");
    }
  }

  async function markAllRead() {
    const targets = activeItems.filter((a) => !a.isRead);
    if (targets.length === 0) return;
    setMarkingAll(true);
    let done = 0;
    for (const a of targets) {
      try {
        await api.patch(`/api/alerts/${a.id}`, { isRead: true });
        done++;
      } catch {
        break; // sequential — stop on first failure to avoid hammering
      }
    }
    setMarkingAll(false);
    toast.success(done > 0 ? `Marked ${done} alert${done === 1 ? "" : "s"} read.` : "Nothing to mark.");
    void load(true);
  }

  async function runDetector() {
    setRunningDetector(true);
    try {
      const res = await api.post<{ generated: number }>("/api/alerts/generate");
      toast.success(res.generated > 0 ? `+${res.generated} generated` : "No new anomalies detected.");
      void load(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Detector run failed.");
    } finally {
      setRunningDetector(false);
    }
  }

  // ---------- Render ----------
  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Alerts Center"
        description="Operational watchlist derived from risk zones, prediction freshness, data-quality scans and document processing."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Alerts" }]}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => void load()} aria-label="Refresh alerts">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" disabled={markingAll || unreadCount === 0} onClick={() => void markAllRead()}>
              <CheckCheck className="h-3.5 w-3.5 mr-1.5" /> Mark all read{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </Button>
            {canRunDetector && (
              <Button
                size="sm"
                className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
                disabled={runningDetector}
                onClick={() => void runDetector()}
              >
                <Radar className={`h-3.5 w-3.5 mr-1.5 ${runningDetector ? "animate-spin" : ""}`} />
                Run detector
              </Button>
            )}
          </>
        }
      />

      {/* Filter toolbar */}
      <div className="glass-panel rounded-xl px-3 py-2.5 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground font-medium mr-1">
          <Filter className="h-3 w-3" /> Filter
        </span>
        <div role="tablist" aria-label="Alert filter mode" className="flex flex-wrap rounded-lg border border-border/70 p-0.5 gap-0.5 bg-secondary/30">
          {(["ALL", "UNREAD", ...PRIORITY_ORDER] as ModeFilter[]).map((m) => {
            const count =
              m === "ALL"
                ? activeItems.length
                : m === "UNREAD"
                  ? unreadCount
                  : activeItems.filter((a) => a.priority === m).length;
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                  active ? "bg-cyan-400/15 text-cyan-200 border border-cyan-400/40" : "border border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                }`}
              >
                {m === "UNREAD" ? (
                  <span className="inline-flex items-center gap-1">
                    Unread
                    {count > 0 && <span className="h-1.5 w-1.5 rounded-full bg-red-400 pulse-dot" />}
                  </span>
                ) : (
                  m.charAt(0) + m.slice(1).toLowerCase()
                )}
                <span className="ml-1 mono-num opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger size="sm" className="w-[190px] h-8 text-xs ml-auto" aria-label="Filter by alert type">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All types</SelectItem>
            {Object.entries(ALERT_TYPE_LABELS).map(([v, label]) => (
              <SelectItem key={v} value={v}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Content */}
      {loading && !data ? (
        <StateBlock kind="loading" />
      ) : error && !data ? (
        <StateBlock
          kind="error" title="Alerts failed to load" message={error}
          action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
        />
      ) : visible.length === 0 ? (
        activeItems.length === 0 ? (
          <StateBlock
            kind="empty" title="Inbox zero" message="No active alerts. Run the detector to scan the workspace state again."
            action={canRunDetector ? (
              <Button size="sm" variant="outline" onClick={() => void runDetector()}><Radar className="h-3.5 w-3.5 mr-1.5" />Run detector</Button>
            ) : undefined}
          />
        ) : (
          <StateBlock
            kind="empty" title="No alerts match this filter" message={`${activeItems.length} active alert${activeItems.length === 1 ? "" : "s"} exist outside the current filter.`}
            action={
              <Button size="sm" variant="outline" onClick={() => { setMode("ALL"); setTypeFilter("ALL"); }}>
                Reset filters
              </Button>
            }
          />
        )
      ) : (
        <Panel
          title={`${visible.length} Alert${visible.length === 1 ? "" : "s"}${unreadCount > 0 ? ` · ${unreadCount} unread` : ""}`}
          subtitle={dismissedCount > 0 ? `${dismissedCount} dismissed alert${dismissedCount === 1 ? "" : "s"} hidden` : "sorted by priority, newest first · auto-refreshes every 30 s"}
          dense
        >
          <ul className="divide-y divide-border/40">
            {visible.map((a) => {
              const link = openLinkFor(a);
              return (
                <li
                  key={a.id}
                  className={`relative px-4 py-3 transition-colors ${a.isRead ? "" : "bg-secondary/25"} hover:bg-secondary/45`}
                  style={{ borderLeft: `3px solid ${PRIORITY_EDGE[a.priority] ?? "#64748b"}` }}
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden
                      className="mt-1 h-2.5 w-2.5 shrink-0 grid place-items-center"
                    >
                      {!a.isRead && <span className="h-2 w-2 rounded-full pulse-dot" style={{ background: PRIORITY_EDGE[a.priority] ?? "#94a3b8" }} />}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className={`text-sm leading-snug ${a.isRead ? "text-foreground/75 font-medium" : "font-semibold"}`}>{a.title}</p>
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 font-semibold uppercase tracking-wide" style={{ color: PRIORITY_EDGE[a.priority], borderColor: `${PRIORITY_EDGE[a.priority]}55` }}>
                          {a.priority}
                        </Badge>
                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 font-normal text-muted-foreground">
                          {ALERT_TYPE_LABELS[a.type] ?? a.type.replace(/_/g, " ")}
                        </Badge>
                        {a.wellCode && <Badge variant="outline" className="text-[9px] px-1.5 py-0 font-normal mono-num">{a.wellCode}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{a.message}</p>
                      {metaChips(a.metaJson ?? null).length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {metaChips(a.metaJson ?? null).map((c, i) => (
                            <span key={i} className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-secondary/40 px-1.5 py-0.5 text-[9.5px] text-muted-foreground mono-num">
                              {c.icon}{c.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 flex flex-col sm:flex-row sm:items-center gap-1.5">
                      <span className="text-[10px] text-muted-foreground/70 mono-num order-first sm:order-none sm:mr-1 whitespace-nowrap">{relTime(a.createdAt)}</span>
                      {!a.isRead && (
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => void markRead(a)}>
                          <BellRing className="h-3 w-3 mr-1 opacity-70" /> Mark read
                        </Button>
                      )}
                      {link && (
                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={() => navigateTo(link)}>
                          <ExternalLink className="h-3 w-3 mr-1" /> Open
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                        onClick={() => setPendingDismiss(a)}
                      >
                        <X className="h-3 w-3" /><span className="sr-only">Dismiss alert</span>
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {/* Dismiss confirm */}
      <AlertDialog open={!!pendingDismiss} onOpenChange={(o) => !o && setPendingDismiss(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dismiss this alert?</AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDismiss?.title}” will be hidden from the inbox and excluded from future detector duplicates.
              This cannot be undone from this panel.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => pendingDismiss && void dismiss(pendingDismiss)}
            >
              Dismiss alert
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-2.5 text-[10px] text-muted-foreground flex items-center gap-2">
        <Inbox className="h-3 w-3 shrink-0" />
        Alerts are generated by the deterministic local detector over the demo/synthetic dataset — no external feeds are used.
      </div>
    </div>
  );
}
