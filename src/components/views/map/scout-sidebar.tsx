"use client";

import * as React from "react";
import {
  Radar, MapPin, Droplets, Flame, Gem, MousePointerClick, X, Star,
  LocateFixed, Crosshair, ArrowRight,
} from "lucide-react";
import { AILabel, RiskChip } from "@/components/shared/ui-kit";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { fmtNum } from "@/components/shared/api";
import { cn } from "@/lib/utils";
import type { ScoutWellInfo } from "@/components/shared/nwis-map";

export interface ScoutResult {
  code: string; name: string; fieldName: string; basin: string;
  type: string; status: string; isPlanned: boolean; fluidType: string;
  latitude: number; longitude: number; tdM: number; year: number;
  riskLevel: string; riskScore: number; deviationType: string;
  primaryFormation: string | null; distanceKm: number;
  similarity: number; band: "HIGH" | "MEDIUM" | "LOW";
  factorPercents: Record<string, number>;
  explanation: string; sharedFormations: string[];
}

export interface ScoutData {
  query: { lat: number; lng: number; radiusKm: number; fluid: string };
  counts: { total: number; oil: number; gas: number; condensate: number; planned: number; high: number; medium: number; low: number };
  bestMatch: ScoutResult | null;
  nearest: ScoutResult | null;
  results: ScoutResult[];
}

const BAND_CHIP: Record<"HIGH" | "MEDIUM" | "LOW", string> = {
  HIGH: "border-emerald-400/40 bg-emerald-400/15 text-emerald-300",
  MEDIUM: "border-amber-400/40 bg-amber-400/15 text-amber-300",
  LOW: "border-rose-400/40 bg-rose-400/15 text-rose-300",
};

function FluidBadge({ fluid }: { fluid: string }) {
  if (fluid === "GAS") return <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold tracking-wide text-orange-300"><Flame className="h-3 w-3" />GAS</span>;
  if (fluid === "CONDENSATE") return <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold tracking-wide text-slate-300"><Gem className="h-3 w-3" />CONDENSATE</span>;
  return <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold tracking-wide text-amber-300"><Droplets className="h-3 w-3" />OIL</span>;
}

function SimChip({ value, band }: { value: number; band: "HIGH" | "MEDIUM" | "LOW" }) {
  return (
    <span className={cn("mono-num inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold shrink-0", BAND_CHIP[band])}>
      {Math.round(value)}%
    </span>
  );
}

export function ScoutPanel({
  scout,
  radiusKm,
  onRadiusChange,
  fluid,
  onFluidChange,
  data,
  loading,
  onClear,
  onSelectWell,
  className,
}: {
  scout: { lat: number; lng: number } | null;
  radiusKm: number;
  onRadiusChange: (km: number) => void;
  fluid: string;
  onFluidChange: (f: string) => void;
  data: ScoutData | null;
  loading: boolean;
  onClear: () => void;
  onSelectWell: (code: string) => void;
  className?: string;
}) {
  const results = data?.results ?? [];
  const counts = data?.counts;
  const best = data?.bestMatch ?? null;

  const fluidPills: Array<[string, string, number | null]> = [
    ["ALL", "All", counts ? counts.total : null],
    ["OIL", "Oil", counts ? counts.oil : null],
    ["GAS", "Gas", counts ? counts.gas : null],
    ["CONDENSATE", "Cond.", counts ? counts.condensate : null],
  ];

  return (
    <div className={cn("flex flex-col gap-3 p-3.5", className)} aria-label="GeoScout nearby wells explorer">
      {/* header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-1.5"><Radar className="h-4 w-4 text-amber-300" /></span>
          <div>
            <p className="text-sm font-bold tracking-wide">GeoScout</p>
            <p className="text-[10px] text-muted-foreground">Nearby Wells Explorer</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <AILabel kind="AI_ANALYSIS" />
          {scout && (
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onClear} aria-label="Clear scout pin">
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* empty state */}
      {!scout && (
        <div className="rounded-xl border border-dashed border-border/80 bg-secondary/25 p-4 text-center">
          <MousePointerClick className="mx-auto h-6 w-6 text-amber-300/80" />
          <p className="mt-2 text-xs font-medium">Click anywhere on the map</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Drop a scout pin and GeoScout automatically scans the area — every nearby <span className="text-amber-300">oil</span> and <span className="text-orange-300">gas</span> well is ranked by similarity to that location.
          </p>
          <p className="mt-2 text-[10px] text-muted-foreground/80">Tip: open any place label (Digboi, Mumbai High, Barmer…) and tap <span className="text-amber-300/90">◎ Scan nearby wells</span>.</p>
        </div>
      )}

      {/* scout origin + controls */}
      {scout && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-3 py-2.5 space-y-2.5">
          <div className="flex items-center gap-2 text-[11px]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="mono-num font-semibold">{scout.lat.toFixed(4)}°, {scout.lng.toFixed(4)}°</span>
            <span className="ml-auto text-[9.5px] uppercase tracking-wider text-muted-foreground">scout pin</span>
          </div>
          <div className="flex items-center gap-2">
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <Slider
              value={[radiusKm]}
              min={10}
              max={300}
              step={10}
              onValueChange={([v]) => onRadiusChange(v)}
              className="flex-1"
              aria-label="Scan radius in kilometres"
            />
            <span className="mono-num w-12 text-right text-[11px]">{radiusKm} km</span>
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Fluid type filter">
            {fluidPills.map(([value, label, n]) => (
              <button
                key={value}
                type="button"
                onClick={() => onFluidChange(value)}
                aria-pressed={fluid === value}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                  fluid === value
                    ? "border-amber-400/60 bg-amber-400/20 text-amber-200"
                    : "border-border/70 bg-secondary/40 text-muted-foreground hover:border-amber-400/30",
                )}
              >
                {label}{n != null && <span className="mono-num ml-1 opacity-80">{n}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* loading */}
      {scout && loading && !data && (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
        </div>
      )}

      {/* best match banner */}
      {scout && best && !loading && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-400/[0.07] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-emerald-300">
              <Star className="h-3 w-3" /> Most comparable well
            </p>
            <span className={cn("mono-num rounded-md border px-1.5 py-0.5 text-[10px] font-bold", BAND_CHIP[best.band])}>
              {best.similarity}% Similar
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="mono-num text-base font-bold">{best.code}</span>
            <FluidBadge fluid={best.fluidType} />
            <RiskChip level={best.riskLevel} />
            <span className="mono-num ml-auto text-[10px] text-muted-foreground">{fmtNum(best.distanceKm)} km</span>
          </div>
          <p className="text-[11px] leading-relaxed text-foreground/85">{best.explanation}</p>
          <div className="flex flex-wrap gap-1">
            {Object.entries(best.factorPercents)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([k, v]) => (
                <span key={k} className="mono-num rounded border border-border/60 bg-secondary/40 px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
                  {k} {v}%
                </span>
              ))}
          </div>
          <Button size="sm" variant="outline" className="h-7 w-full text-[11px] border-emerald-400/30 hover:bg-emerald-400/10" onClick={() => onSelectWell(best.code)}>
            Inspect {best.code} <ArrowRight className="h-3 w-3 ml-1" />
          </Button>
        </div>
      )}

      {/* results list */}
      {scout && !loading && (
        results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 p-4 text-center">
            <LocateFixed className="mx-auto h-5 w-5 text-muted-foreground" />
            <p className="mt-1.5 text-xs text-muted-foreground">No registered wells within {radiusKm} km. Widen the scan radius or move the pin.</p>
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <div className="flex items-center justify-between px-0.5 pb-1.5">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Wells in radius · similarity-ranked
              </p>
              <span className="mono-num text-[10px] text-muted-foreground">
                {results.length}/{counts?.total ?? results.length}
              </span>
            </div>
            <ul className="space-y-1.5">
              {results.map((r) => (
                <li key={r.code}>
                  <button
                    type="button"
                    onClick={() => onSelectWell(r.code)}
                    className="w-full rounded-lg border border-border/70 bg-secondary/30 px-2.5 py-2 text-left transition-colors hover:border-amber-400/40 hover:bg-secondary/50 focus-visible:outline focus-visible:outline-amber-400/60"
                  >
                    <div className="flex items-center gap-2">
                      <SimChip value={r.similarity} band={r.band} />
                      <span className="mono-num text-xs font-semibold">{r.code}</span>
                      {r.isPlanned && <span className="rounded bg-cyan-400/15 px-1 text-[8.5px] font-bold tracking-wider text-cyan-300">PLANNED</span>}
                      <span className="mono-num ml-auto text-[10px] text-muted-foreground">{fmtNum(r.distanceKm)} km</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                      <FluidBadge fluid={r.fluidType} />
                      <span className="truncate">{r.fieldName}</span>
                      <RiskChip level={r.riskLevel} className="ml-auto shrink-0" />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {/* data provenance footer */}
      <p className="mt-auto pt-1 text-[9.5px] leading-relaxed text-muted-foreground/80">
        Distances: great-circle geometry from historical surface coordinates. Similarity: NWIS multi-factor offset-ranking engine (geology · formation · depth · trajectory · pressure · drilling) — indicative, not a substitute for engineering judgement.
      </p>
    </div>
  );
}

/** Compact GeoScout summary strip for the mobile sheet handle. */
export function ScoutSummaryLine({ data }: { data: ScoutData | null }) {
  if (!data) return <span className="text-[10px] text-muted-foreground">Tap the map to scan</span>;
  return (
    <span className="mono-num text-[10px] text-muted-foreground">
      {data.counts.total} wells · <span className="text-emerald-300">{data.counts.high} high</span> · <span className="text-amber-300">{data.counts.medium} med</span> · <span className="text-rose-300">{data.counts.low} low</span>
    </span>
  );
}
