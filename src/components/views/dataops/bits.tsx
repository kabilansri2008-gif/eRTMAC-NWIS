"use client";

/**
 * Task 7-d local helpers (data-management / reports / scenarios views only).
 * Pure presentational bits + tiny role gate shared across the three owned views.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/lib/store";

// ---------- Role gate ----------
const ROLE_RANK: Record<string, number> = {
  VIEWER: 0,
  GEOLOGIST: 1,
  DRILLING_ENGINEER: 2,
  ADMIN: 3,
};

/** Server enforces role too; this just disables UI affordances early. */
export function canEdit(user: SessionUser | null | undefined): boolean {
  return (ROLE_RANK[user?.role ?? "VIEWER"] ?? 0) >= ROLE_RANK.DRILLING_ENGINEER;
}

export function isAdmin(user: SessionUser | null | undefined): boolean {
  return user?.role === "ADMIN";
}

// ---------- Formatting ----------
export function fmtBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fmtDate(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// ---------- Confidence visuals ----------
export function confColor(pct: number): string {
  if (pct >= 80) return "#34d399";
  if (pct >= 60) return "#fbbf24";
  return "#fb7185";
}

/** SVG donut ring for an overall confidence percentage. */
export function ConfidenceDonut({ value, size = 104, stroke = 9, caption }: {
  value: number; size?: number; stroke?: number; caption?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = confColor(pct);
  return (
    <div className="flex flex-col items-center gap-1.5" aria-label={`Overall confidence ${pct}%`}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-secondary" />
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke={color} strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * c} ${c}`}
            style={{ transition: "stroke-dasharray 500ms ease" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className="mono-num text-lg font-bold leading-none" style={{ color }}>
            {pct}<span className="text-[10px] font-medium">%</span>
          </span>
        </div>
      </div>
      {caption && <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{caption}</p>}
    </div>
  );
}

/** Slim labeled bar for per-field confidence. */
export function FieldConfBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] text-muted-foreground w-24 shrink-0 truncate text-right" title={label}>{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-secondary overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: confColor(pct) }} />
      </div>
      <span className="mono-num text-[10px] w-8 text-right tabular-nums">{pct}</span>
    </div>
  );
}

/** Horizontal meter with risk-colored fill. */
export function Meter({ value, max = 100, color, className }: { value: number; max?: number; color?: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={cn("h-1.5 w-full rounded-full bg-secondary overflow-hidden", className)}>
      <div
        className="h-full rounded-full transition-all duration-700"
        style={{ width: `${pct}%`, background: color ?? "#22d3ee" }}
      />
    </div>
  );
}
