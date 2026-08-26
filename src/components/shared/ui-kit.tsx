"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Inbox, Info } from "lucide-react";

// ---------- Risk chips / AI labels ----------
export function RiskChip({ level, className }: { level: string; className?: string }) {
  const lvl = level?.toLowerCase() ?? "low";
  return <span className={cn("risk-chip", ["low", "medium", "high", "critical"].includes(lvl) ? lvl : "low", className)}>{level}</span>;
}

export function AILabel({ kind, className }: { kind: string; className?: string }) {
  const map: Record<string, string> = {
    HISTORICAL_DATA: "data",
    "AI_ANALYSIS": "analysis",
    PREDICTION: "prediction",
    RECOMMENDATION: "recommendation",
    SIMULATION: "simulation",
  };
  const labelMap: Record<string, string> = {
    HISTORICAL_DATA: "Historical Data",
    AI_ANALYSIS: "AI Analysis",
    PREDICTION: "Prediction",
    RECOMMENDATION: "Recommendation",
    SIMULATION: "Simulation",
  };
  return (
    <span className={cn("ai-label", map[kind] ?? "analysis", className)}>
      <Info className="h-3 w-3" aria-hidden />
      {labelMap[kind] ?? kind}
    </span>
  );
}

// ---------- Panels & headers ----------
export function Panel({ children, className, title, subtitle, actions, dense }: {
  children: React.ReactNode; className?: string; title?: string; subtitle?: string;
  actions?: React.ReactNode; dense?: boolean;
}) {
  return (
    <section className={cn("glass-panel rounded-xl overflow-hidden flex flex-col", className)} aria-label={title}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 border-b border-border/60">
          <div className="min-w-0">
            {title && <h2 className="text-[13px] font-semibold tracking-wide text-foreground/90 truncate">{title}</h2>}
            {subtitle && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{subtitle}</p>}
          </div>
          {actions && <div className="shrink-0 flex items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn("min-h-0 flex-1", dense ? "" : "p-4")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, breadcrumbs, actions }: {
  title: string; description?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 fade-up">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            {breadcrumbs.map((b, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-muted-foreground/40">/</span>}
                {b.href ? <a className="hover:text-primary transition-colors" href={b.href}>{b.label}</a> : <span>{b.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-xs text-muted-foreground mt-1 max-w-3xl">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

// ---------- Stat card ----------
export function StatCard({ label, value, sub, icon, tone = "default", loading, onClick }: {
  label: string; value: React.ReactNode; sub?: string; icon?: React.ReactNode;
  tone?: "default" | "cyan" | "green" | "amber" | "red"; loading?: boolean; onClick?: () => void;
}) {
  const toneRing: Record<string, string> = {
    default: "before:bg-cyan-400/70",
    cyan: "before:bg-cyan-400/80",
    green: "before:bg-emerald-400/80",
    amber: "before:bg-amber-400/80",
    red: "before:bg-red-400/80",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      tabIndex={onClick ? 0 : -1}
      aria-label={`${label}: ${typeof value === "string" || typeof value === "number" ? value : ""}`}
      className={cn(
        "glass-panel rounded-xl p-4 text-left w-full relative overflow-hidden transition-all duration-200 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        toneRing[tone],
        "before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px]",
        onClick && "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-cyan-500/5 cursor-pointer",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">{label}</p>
        <span className="text-muted-foreground/70 group-hover:text-primary transition-colors">{icon}</span>
      </div>
      {loading ? (
        <Skeleton className="h-7 w-16 mt-2" />
      ) : (
        <p className="mono-num text-2xl font-semibold mt-1.5 leading-none">{value}</p>
      )}
      {sub && !loading && <p className="text-[11px] text-muted-foreground mt-1.5 truncate">{sub}</p>}
    </button>
  );
}

// ---------- State blocks (loading/empty/error) ----------
export function StateBlock({ kind, title, message, action, className }: {
  kind: "loading" | "empty" | "error";
  title?: string; message?: string; action?: React.ReactNode; className?: string;
}) {
  if (kind === "loading") {
    return (
      <div className={cn("space-y-2 p-1", className)} role="status" aria-busy="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full shimmer rounded-lg" />
        ))}
      </div>
    );
  }
  if (kind === "error") {
    return (
      <div className={cn("rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center", className)} role="alert">
        <AlertTriangle className="mx-auto h-8 w-8 text-destructive/80 mb-2" />
        <p className="font-medium text-sm">{title ?? "Something went wrong"}</p>
        {message && <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">{message}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    );
  }
  return (
    <div className={cn("rounded-xl border border-dashed border-border/70 p-8 text-center", className)}>
      <Inbox className="mx-auto h-8 w-8 text-muted-foreground/50 mb-2" />
      <p className="font-medium text-sm">{title ?? "Nothing here yet"}</p>
      {message && <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

// ---------- Risk color helper ----------
export function riskColor(level: string): string {
  switch (level?.toUpperCase()) {
    case "CRITICAL": return "#ef4444";
    case "HIGH": return "#fb7185";
    case "MEDIUM": return "#fbbf24";
    default: return "#34d399";
  }
}
