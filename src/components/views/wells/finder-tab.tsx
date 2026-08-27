"use client";

/** Offset Wells — Tab A: AI Nearby Well Finder (Task 7-a). */

import * as React from "react";
import { toast } from "sonner";
import {
  ArrowUpRight, Crosshair, Layers, Radar, RotateCcw, Sparkles, Star,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import dynamicImport from "next/dynamic";
import { Panel, AILabel, StateBlock } from "@/components/shared/ui-kit";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import {
  FINDER_FACTOR_LABELS, RANKING_WEIGHTS_NOTE,
  type NearbyResultItem, type NearbyWellsResponse,
} from "./shared";

const NwisMap = dynamicImport(() => import("@/components/shared/nwis-map").then((m) => m.NwisMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-[320px] rounded-xl bg-secondary/40 shimmer" />,
});

const DEVIATIONS = ["ALL", "J", "S", "HORIZONTAL"] as const;

export function FinderTab({ byCode, onQuickCompare }: {
  byCode: Map<string, import("./shared").WellListItem>;
  onQuickCompare?: (code: string) => void;
}) {
  // form state
  const [lat, setLat] = React.useState("25.0500");
  const [lng, setLng] = React.useState("71.4500");
  const [radiusKm, setRadiusKm] = React.useState(10);
  const [targetDepth, setTargetDepth] = React.useState("3450");
  const [formation, setFormation] = React.useState("ALL");
  const [deviation, setDeviation] = React.useState("ALL");
  const [topN, setTopN] = React.useState("10");

  // data state
  const [formations, setFormations] = React.useState<Array<{ id: string; name: string }>>([]);
  const [results, setResults] = React.useState<NearbyResultItem[] | null>(null);
  const [queryUsed, setQueryUsed] = React.useState<NearbyWellsResponse["query"] | null>(null);
  const [running, setRunning] = React.useState(false);
  const [ranOnce, setRanOnce] = React.useState(false);
  const [mapSel, setMapSel] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    api.get<{ formations: Array<{ id: string; name: string }> }>("/api/formations")
      .then((res) => { if (alive) setFormations(res.formations); })
      .catch(() => { if (alive) setFormations([]); });
    return () => { alive = false; };
  }, []);

  const runRank = React.useCallback(async (overrideRadius?: number) => {
    const latN = Number(lat);
    const lngN = Number(lng);
    const depthN = Number(targetDepth);
    if (!Number.isFinite(latN) || latN < -90 || latN > 90) {
      toast.error("Latitude must be a decimal value between -90 and 90.");
      return;
    }
    if (!Number.isFinite(lngN) || lngN < -180 || lngN > 180) {
      toast.error("Longitude must be a decimal value between -180 and 180.");
      return;
    }
    setRunning(true);
    try {
      const params = new URLSearchParams({
        lat: String(latN),
        lng: String(lngN),
        radiusKm: String(overrideRadius ?? radiusKm),
        topN,
      });
      if (Number.isFinite(depthN) && depthN > 0) params.set("targetDepthM", String(depthN));
      if (formation !== "ALL") params.set("formation", formation);
      if (deviation !== "ALL") params.set("deviationType", deviation);

      const res = await api.get<NearbyWellsResponse>(`/api/nearby-wells?${params.toString()}`);
      setResults(res.results ?? []);
      setQueryUsed(res.query ?? null);
      setRanOnce(true);
      setMapSel(null);
      toast.success(`${res.results?.length ?? 0} analog well(s) ranked.`, { description: overrideRadius ? `radius widened to ${overrideRadius} km` : undefined });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "The ranking engine request failed.";
      toast.error(msg);
    } finally {
      setRunning(false);
    }
  }, [lat, lng, radiusKm, targetDepth, formation, deviation, topN]);

  const resetForm = () => {
    setLat("25.0500"); setLng("71.4500"); setRadiusKm(10); setTargetDepth("3450");
    setFormation("ALL"); setDeviation("ALL"); setTopN("10");
    setResults(null); setQueryUsed(null); setRanOnce(false);
  };

  const markers = React.useMemo(() => {
    if (!results) return [];
    return results.flatMap((r) => {
      const w = byCode.get(r.wellCode);
      if (!w) return [];
      return [{
        code: w.code,
        name: w.name,
        latitude: w.latitude,
        longitude: w.longitude,
        riskLevel: w.riskLevel,
        type: w.type === "PLANNED" ? "DEVELOPMENT" : w.type,
        tdM: w.tdM,
      }];
    });
  }, [results, byCode]);

  const centerLat = queryUsed ? queryUsed.lat : Number(lat);
  const centerLng = queryUsed ? queryUsed.lng : Number(lng);

  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-5 gap-4 items-start">
        {/* -------- parameters */}
        <Panel title="Finder Parameters" subtitle="arbitrary planned location — the engine ranks analog offsets around it" className="lg:col-span-2">
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); void runRank(); }}
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="finder-lat" className="text-[11px]">Latitude</Label>
                <Input id="finder-lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="25.0500" className="h-8 text-xs mono-num" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="finder-lng" className="text-[11px]">Longitude</Label>
                <Input id="finder-lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="71.4500" className="h-8 text-xs mono-num" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="finder-radius" className="text-[11px]">Radius</Label>
                <Badge variant="secondary" className="mono-num text-[10px]">{radiusKm} km</Badge>
              </div>
              <Slider
                id="finder-radius"
                min={1}
                max={25}
                step={1}
                value={[radiusKm]}
                onValueChange={(v) => setRadiusKm(Array.isArray(v) ? v[0] : v)}
                aria-label="Search radius in kilometers"
              />
              <p className="text-[9.5px] text-muted-foreground">1 – 25 km evaluation ring</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="finder-depth" className="text-[11px]">Target depth (m)</Label>
                <Input id="finder-depth" inputMode="numeric" value={targetDepth} onChange={(e) => setTargetDepth(e.target.value)} placeholder="3450" className="h-8 text-xs mono-num" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Top N</Label>
                <Select value={topN} onValueChange={setTopN}>
                  <SelectTrigger className="w-full h-8 text-xs" aria-label="Number of ranked wells">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["5", "10", "20"].map((n) => (
                      <SelectItem key={n} value={n}>Top {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Objective formation</Label>
                <Select value={formation} onValueChange={setFormation}>
                  <SelectTrigger className="w-full h-8 text-xs" aria-label="Objective formation">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="ALL">All formations</SelectItem>
                    {formations.map((f) => (
                      <SelectItem key={f.id} value={f.name}>{f.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Deviation type</Label>
                <Select value={deviation} onValueChange={setDeviation}>
                  <SelectTrigger className="w-full h-8 text-xs" aria-label="Trajectory type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEVIATIONS.map((d) => (
                      <SelectItem key={d} value={d}>{d === "ALL" ? "All trajectories" : d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <Button type="submit" size="sm" disabled={running} className="flex-1 bg-cyan-500 hover:bg-cyan-400 text-background font-medium">
                <Radar className={`h-4 w-4 mr-1.5 ${running ? "animate-spin" : ""}`} />
                {running ? "Ranking…" : "Rank Nearby Wells"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={resetForm} aria-label="Reset finder form">
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
              </Button>
            </div>
            <p className="text-[9.5px] text-muted-foreground leading-relaxed pt-1 border-t border-border/40">
              Defaults seed Field Alpha neighborhood (Barmer Basin, Rajasthan — 25.05° N, 71.45° E). Widen the ring when zero hits are returned.
            </p>
          </form>
        </Panel>

        {/* -------- rankings */}
        <Panel
          title="Ranked Analogs"
          subtitle={results ? `${results.length} wells scored · click any card to open its profile` : "run the finder to score historical offsets"}
          className="lg:col-span-3"
          actions={<AILabel kind="AI_ANALYSIS" />}
        >
          {!ranOnce && !running && (
            <StateBlock kind="empty" title="No ranking yet" message="Enter a location and press Rank Nearby Wells — the multi-factor similarity engine scores every drilled offset against your target." />
          )}
          {running && (
            <div className="space-y-2" role="status" aria-busy="true">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[104px] shimmer rounded-xl" />)}
            </div>
          )}
          {ranOnce && !running && results && results.length === 0 && (
            <StateBlock
              kind="empty" title="No nearby analogs found"
              message="Nothing matched inside this ring with those constraints."
              action={<Button variant="outline" size="sm" onClick={() => void runRank(Math.min(25, (queryUsed?.radiusKm ?? radiusKm) + 10))}><Sparkles className="h-3.5 w-3.5 mr-1" />Retry at +10 km radius</Button>}
            />
          )}
          {ranOnce && !running && results && results.length > 0 && (
            <div className="space-y-2 max-h-[560px] overflow-y-auto scrollbar-thin pr-0.5">
              {results.map((r) => (
                <FinderCard key={r.wellCode} r={r} selected={mapSel === r.wellCode} onSelect={() => setMapSel(mapSel === r.wellCode ? null : r.wellCode)} onQuickCompare={onQuickCompare} />
              ))}
            </div>
          )}
          <div className="mt-3 rounded-lg border border-border/50 bg-secondary/25 px-3 py-2 flex items-start gap-2">
            <Crosshair className="h-3.5 w-3.5 mt-0.5 shrink-0 text-cyan-300" />
            <p className="text-[9.5px] text-muted-foreground leading-relaxed">{RANKING_WEIGHTS_NOTE}</p>
          </div>
        </Panel>
      </div>

      {/* -------- embedded map */}
      <Panel
        dense
        title={undefined}
        className="h-[460px]"
        actions={undefined}
      >
        <div className="h-[calc(100%-26px)]">
          {ranOnce ? (
            <NwisMap
              markers={markers}
              zones={[]}
              showZones={false}
              plannedWell={{ latitude: centerLat, longitude: centerLng, code: "QUERY" }}
              radiusKm={queryUsed?.radiusKm ?? radiusKm}
              centerLat={centerLat}
              centerLng={centerLng}
              selectedWell={mapSel}
              onSelectWell={(code) => setMapSel(code)}
            />
          ) : (
            <StateBlock kind="empty" title="Evaluation map idle" message="Ranked offsets and the search ring appear here after the first ranking run." />
          )}
        </div>
        <p className="px-4 py-2 border-t border-border/60 text-[9.5px] text-muted-foreground flex items-center gap-2 flex-wrap">
          <Star className="h-3 w-3 shrink-0 text-sky-300" /> Hollow QUERY marker = entered location · dashed circle = search radius · colored dots = analogs by risk level
        </p>
      </Panel>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}

function FinderCard({ r, selected, onSelect, onQuickCompare }: {
  r: NearbyResultItem; selected: boolean; onSelect: () => void; onQuickCompare?: (code: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => navigateTo(`/app/well-intelligence?well=${r.wellCode}`)}
      onMouseEnter={onSelect}
      onFocus={onSelect}
      aria-label={`Open profile for ${r.wellCode}, rank ${r.rank}, overall ${Math.round(r.overall)} percent`}
      className={`group w-full rounded-xl border p-3.5 text-left transition-all hover:-translate-y-px focus-visible:outline-none ${
        selected ? "border-cyan-400/50 bg-cyan-400/[0.07]" : "border-border/70 hover:border-primary/40 hover:bg-secondary/40"
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="mono-num text-3xl font-bold text-gradient-cyan leading-none shrink-0 w-[86px]">{Math.round(r.overall * 10) / 10}%</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-400/12 border border-cyan-400/30 text-cyan-200">#{r.rank}</span>
            <span className="font-semibold text-sm mono-num">{r.wellCode}</span>
            <span className="text-[10px] text-muted-foreground mono-num">{r.distanceKm.toFixed(1)} km away</span>
            {r.tdM != null && (
              <Badge variant="secondary" className="text-[9px] font-mono font-normal">{fmtNum(r.tdM)} m TD</Badge>
            )}
            {r.deviationType && (
              <Badge variant="secondary" className="text-[9px] font-normal">{r.deviationType}</Badge>
            )}
          </div>
          <p className="text-[10.5px] text-muted-foreground mt-1 leading-relaxed">{r.explanation}</p>
          {r.sharedFormations.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {r.sharedFormations.slice(0, 4).map((f) => (
                <Badge key={f} variant="outline" className="text-[8.5px] font-normal gap-1">
                  <Layers className="h-2 w-2 opacity-60" />{f}
                </Badge>
              ))}
            </div>
          )}
          <div className="mt-2 grid grid-cols-5 gap-1.5" aria-label="Factor breakdown">
            {FINDER_FACTOR_LABELS.map(([key, short]) => {
              const pct = Math.max(0, Math.min(100, Math.round(r.scoresPercent?.[key] ?? 0)));
              return (
                <div key={key}>
                  <div className="h-1 rounded-full bg-secondary overflow-hidden">
                    <div className="h-full bg-cyan-400/80 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[8px] text-muted-foreground mt-0.5 text-center mono-num">{short} {pct}</p>
                </div>
              );
            })}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1.5">
          {onQuickCompare && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); onQuickCompare(r.wellCode); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); onQuickCompare(r.wellCode); } }}
              className="text-[9px] rounded border border-border/70 px-1.5 py-0.5 text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors cursor-pointer focus-visible:outline-none"
              aria-label={`Add ${r.wellCode} to comparison`}
            >
              compare +
            </span>
          )}
          <ArrowUpRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary transition-colors" />
        </div>
      </div>
    </button>
  );
}
