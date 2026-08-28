"use client";

import * as React from "react";
import dynamicImport from "next/dynamic";
import { toast } from "sonner";
import {
  Radar, Crosshair, ArrowUpRight, GitCompareArrows, Bot, FileStack, Activity,
  GaugeCircle, MapPin, CalendarDays, Layers3, Route, Loader2, X, Radar as ScoutRadar,
} from "lucide-react";
import { PageHeader, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { api, fmtNum, mToFt } from "@/components/shared/api";
import { navigateTo, useHashRoute } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ScoutPanel, ScoutSummaryLine, type ScoutData } from "@/components/views/map/scout-sidebar";
import type { ScoutWellInfo } from "@/components/shared/nwis-map";

const NwisMap = dynamicImport(() => import("@/components/shared/nwis-map").then((m) => m.NwisMap), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-secondary/40 shimmer rounded-xl" />,
});

interface Marker {
  code: string; name: string; fieldName: string; type: string; status: string; fluidType: string;
  latitude: number; longitude: number; tdM: number; year: number;
  riskScore: number; riskLevel: string; deviationType: string;
  primaryFormation: string | null; eventCount: number; nptHours: number;
  distanceToPlannedKm?: number | null;
}
interface Zone {
  id: string; fieldCode: string; formationName?: string | null; riskType: string; severity: string;
  probability: number; confidence: number; depthFromM: number; depthToM: number;
  lat: number | null; lng: number | null; radiusM: number | null; evidenceWellCodes: string[]; evidenceCount: number;
  description: string;
}
interface Landmark {
  id: string; name: string; country: string; region: string; scope: string;
  isOffshore: boolean; lat: number; lng: number; operator?: string | null; note?: string | null;
}

interface WellDetailLite {
  profile: {
    code: string; name: string; fieldName: string; type: string; status: string;
    latitude: number; longitude: number; tdM: number; deviationType: string;
    spudDate: string | null; completionDate: string | null; year: number;
    riskScore: number; riskLevel: string; distanceToPlannedKm: number | null;
    primaryFormation: string | null;
    totals: {
      events: number; criticalEvents: number; highEvents: number; nptHours: number;
      documents: number; avgRop: number | null; avgWob: number | null; avgRpm: number | null; maxPorePpg: number | null;
    };
  };
  documents: Array<{ id: string; filename: string; docType: string; status: string }>;
  events: Array<{ eventType: string; severity: string; depthMdM: number; description: string }>;
}

export default function WellMapView() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const [route] = useHashRoute();
  const [markers, setMarkers] = React.useState<Marker[]>([]);
  const [zones, setZones] = React.useState<Zone[]>([]);
  const [plannedWell, setPlannedWell] = React.useState<{ latitude: number; longitude: number; code: string } | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // filters
  const [risk, setRisk] = React.useState("ALL");
  const [wellType, setWellType] = React.useState("ALL");
  const [formation, setFormation] = React.useState("ALL");
  const [depthMax, setDepthMax] = React.useState(6000);
  const [yearMin, setYearMin] = React.useState(2010);
  const [search, setSearch] = React.useState("");
  const [radiusKm, setRadiusKm] = React.useState<number | null>(null);
  const [showZones, setShowZones] = React.useState(true);
  const [landmarks, setLandmarks] = React.useState<Landmark[]>([]);
  const [landmarkScope, setLandmarkScope] = React.useState("ALL");
  const [formationsList, setFormationsList] = React.useState<string[]>([]);

  // selection panel
  const [selected, setSelected] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<WellDetailLite | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  // GeoScout — click-to-pin nearby wells explorer
  const [scoutPin, setScoutPin] = React.useState<{ lat: number; lng: number } | null>(null);
  const [scoutRadius, setScoutRadius] = React.useState(100);
  const [scoutFluid, setScoutFluid] = React.useState("ALL");
  const [scoutData, setScoutData] = React.useState<ScoutData | null>(null);
  const [scoutLoading, setScoutLoading] = React.useState(false);
  const [scoutSheetOpen, setScoutSheetOpen] = React.useState(false);

  const loadMap = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (currentFieldId) p.set("fieldId", currentFieldId);
      if (risk !== "ALL") p.set("risk", risk);
      if (wellType !== "ALL") p.set("type", wellType);
      if (formation !== "ALL") p.set("formation", formation);
      p.set("depthMax", String(depthMax));
      p.set("yearMin", String(yearMin));
      if (radiusKm != null && plannedWell) {
        p.set("centerLat", String(plannedWell.latitude));
        p.set("centerLng", String(plannedWell.longitude));
        p.set("radiusKm", String(radiusKm));
      }
      const res = await api.get<{ markers: Marker[]; zones: Zone[]; plannedWell: { latitude: number; longitude: number; code: string } | null }>(`/api/map/wells?${p.toString()}`);
      setMarkers(res.markers);
      setZones(res.zones);
      setPlannedWell(res.plannedWell);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Map data failed to load.");
      toast.error("Map load failed", { description: err instanceof Error ? err.message : "" });
    } finally {
      setLoading(false);
    }
  }, [currentFieldId, risk, wellType, formation, depthMax, yearMin, radiusKm, plannedWell]);

  React.useEffect(() => {
    void loadMap();
  }, [loadMap]);

  // formations list once
  React.useEffect(() => {
    api.get<{ formations: Array<{ name: string }> }>("/api/formations")
      .then((d) => setFormationsList(d.formations.map((f) => f.name)))
      .catch(() => undefined);
  }, []);

  // real-geography landmark layer (loaded once)
  React.useEffect(() => {
    api.get<{ items: Landmark[]; total: number; note: string }>("/api/landmarks?scope=ALL")
      .then((d) => setLandmarks(d.items))
      .catch(() => undefined);
  }, []);

  const visibleLandmarks = React.useMemo(() => {
    if (landmarkScope === "OFF") return [];
    if (landmarkScope === "ALL") return landmarks;
    return landmarks.filter((l) => (landmarkScope === "INDIA_OFFSHORE" ? l.scope === "INDIA" && l.isOffshore : l.scope === landmarkScope));
  }, [landmarks, landmarkScope]);

  // select from query param
  React.useEffect(() => {
    const w = route.query.get("well");
    if (w) setSelected(w.toUpperCase());
  }, [route.query]);

  React.useEffect(() => {
    if (!selected) { setDetail(null); return; }
    setDetailLoading(true);
    api.get<WellDetailLite>(`/api/wells/${selected}`)
      .then((d) => setDetail(d))
      .catch((err) => { toast.error("Well details failed", { description: err instanceof Error ? err.message : "" }); setSelected(null); })
      .finally(() => setDetailLoading(false));
  }, [selected]);

  // GeoScout proximity scan (debounced so slider drags & pin nudges don't storm the API)
  React.useEffect(() => {
    if (!scoutPin) { setScoutData(null); return; }
    let cancelled = false;
    setScoutLoading(true);
    const t = setTimeout(() => {
      api
        .get<ScoutData>(`/api/map/nearby?lat=${scoutPin.lat}&lng=${scoutPin.lng}&radiusKm=${scoutRadius}&fluid=${scoutFluid}`)
        .then((d) => { if (!cancelled) setScoutData(d); })
        .catch((err) => {
          if (!cancelled) {
            setScoutData(null);
            toast.error("GeoScout scan failed", { description: err instanceof Error ? err.message : "" });
          }
        })
        .finally(() => { if (!cancelled) setScoutLoading(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [scoutPin, scoutRadius, scoutFluid]);

  const handleMapPin = React.useCallback((lat: number, lng: number) => {
    setScoutPin({ lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000 });
  }, []);

  const clearScout = React.useCallback(() => {
    setScoutPin(null);
    setScoutData(null);
  }, []);

  const scoutWells: ScoutWellInfo[] = React.useMemo(() => {
    if (!scoutData) return [];
    const bestCode = scoutData.bestMatch?.code;
    return scoutData.results.map((r) => ({
      code: r.code,
      similarity: r.similarity,
      band: r.band,
      isBest: r.code === bestCode,
      fluidType: r.fluidType,
      distanceKm: r.distanceKm,
    }));
  }, [scoutData]);

  const scoutSelectWell = React.useCallback((code: string) => {
    setScoutSheetOpen(false);
    setSelected(code);
  }, []);

  const visible = React.useMemo(() => {
    if (!search.trim()) return markers;
    const q = search.trim().toLowerCase();
    return markers.filter((m) => m.code.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
  }, [markers, search]);

  const selectedMarker = markers.find((m) => m.code === selected);

  return (
    <div className="flex flex-col h-[calc(100vh-6.6rem)] min-h-[560px] fade-up">
      <div className="no-print">
        <PageHeader
          title="Well Map"
          description="Full-screen GIS: drilled wells worldwide color-coded by historical risk, planned wells in cyan, registered risk zones as dashed envelopes."
          breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Well Map" }]}
        />
      </div>

      {/* Filter bar */}
      <div className="glass-panel rounded-xl px-3.5 py-2.5 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 no-print" role="search" aria-label="Map filters">
        <div className="flex items-center gap-1.5 min-w-[150px] flex-1 max-w-[220px]">
          <Crosshair className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search well…" className="h-8 text-xs" aria-label="Search well" />
        </div>

        <FilterSelect label="Risk" value={risk} onChange={setRisk} options={[["ALL", "All risks"], ["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"], ["CRITICAL", "Critical"]]} />
        <FilterSelect label="Type" value={wellType} onChange={setWellType} options={[["ALL", "All types"], ["PLANNED", "Planned only"], ["DRILLED", "Drilled only"]]} />
        <FilterSelect label="Formation" value={formation} onChange={setFormation} options={[["ALL", "All formations"], ...formationsList.map((f) => [f, f] as [string, string])]} />

        <div className="flex items-center gap-2 min-w-[170px]">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">Depth ≤</Label>
          <Slider value={[depthMax]} min={500} max={6000} step={100} onValueChange={([v]) => setDepthMax(v)} className="w-24" aria-label="Maximum total depth" />
          <span className="mono-num text-[11px] w-14">{fmtNum(depthMax)} m</span>
        </div>
        <div className="flex items-center gap-2 min-w-[150px]">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">Spud ≥</Label>
          <Slider value={[yearMin]} min={2010} max={2025} step={1} onValueChange={([v]) => setYearMin(v)} className="w-16" aria-label="Minimum spud year" />
          <span className="mono-num text-[11px] w-8">{yearMin}</span>
        </div>

        <div className="flex items-center gap-2">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">Radius</Label>
          <Select
            value={radiusKm == null ? "OFF" : String(radiusKm)}
            onValueChange={(v) => setRadiusKm(v === "OFF" ? null : Number(v))}
          >
            <SelectTrigger size="sm" className="h-8 text-xs w-[104px]" aria-label="Radius filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="OFF">Off</SelectItem>
              {[3, 5, 10, 20].map((r) => <SelectItem key={r} value={String(r)}>{r} km</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
          <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} className="accent-cyan-400" />
          Risk zones
        </label>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Landmarks</span>
          <Select value={landmarkScope} onValueChange={setLandmarkScope}>
            <SelectTrigger size="sm" className="h-8 text-xs w-[110px]" aria-label="Landmark layer"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All</SelectItem>
              <SelectItem value="GLOBAL">Global</SelectItem>
              <SelectItem value="INDIA">India</SelectItem>
              <SelectItem value="INDIA_OFFSHORE">India offshore</SelectItem>
              <SelectItem value="OFF">Off</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <Badge variant="secondary" className="mono-num text-[10px]">{visible.length} wells</Badge>
          <Badge variant="secondary" className="mono-num text-[10px]">{zones.length} zones</Badge>
          {visibleLandmarks.length > 0 && <Badge variant="secondary" className="mono-num text-[10px]">{visibleLandmarks.length} landmarks</Badge>}
        </div>
      </div>

      {/* Map + GeoScout sidebar */}
      <div className="flex-1 min-h-0 flex gap-3">
        <div className="relative flex-1 min-w-0 glass-panel rounded-xl overflow-hidden">
          {error && markers.length === 0 ? (
            <div className="p-8">
              <StateBlock kind="error" title="Map failed to load" message={error} action={<Button size="sm" variant="outline" onClick={() => void loadMap()}>Retry</Button>} />
            </div>
          ) : (
            <NwisMap
              markers={visible}
              zones={showZones ? zones : []}
              landmarks={visibleLandmarks}
              plannedWell={plannedWell}
              selectedWell={selected}
              onSelectWell={(code) => setSelected(code)}
              radiusKm={radiusKm}
              centerLat={plannedWell?.latitude ?? null}
              centerLng={plannedWell?.longitude ?? null}
              showZones={showZones}
              scout={scoutPin ? { ...scoutPin, radiusKm: scoutRadius } : null}
              scoutWells={scoutWells}
              onMapPin={handleMapPin}
            />
          )}

          {/* Context strip */}
          <div className="absolute top-2 left-2 z-[500] glass-strong rounded-lg px-3 py-2 flex items-center gap-3 pointer-events-none">
            <Radar className="h-3.5 w-3.5 text-cyan-300" />
            <span className="text-[11px] text-foreground/85">
              {plannedWell ? <><span className="mono-num font-semibold">{plannedWell.code}</span> planned context · distances from it</> : "All-field view"}
            </span>
          </div>

          {/* GeoScout status chip (when scanning) */}
          {scoutPin && (
            <div className="absolute top-2 right-2 z-[500] glass-strong rounded-lg px-3 py-2 flex items-center gap-2 pointer-events-none border-amber-400/30">
              {scoutLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" /> : <ScoutRadar className="h-3.5 w-3.5 text-amber-300" />}
              <span className="text-[11px] text-foreground/85">
                GeoScout · {scoutRadius} km{scoutData ? <> · <span className="mono-num font-semibold text-emerald-300">{scoutData.counts.high}</span> high / <span className="mono-num font-semibold text-amber-300">{scoutData.counts.medium}</span> med / <span className="mono-num font-semibold text-rose-300">{scoutData.counts.low}</span> low</> : ""}
              </span>
            </div>
          )}

          {/* Mobile GeoScout launcher */}
          <button
            type="button"
            onClick={() => setScoutSheetOpen(true)}
            className="lg:hidden absolute bottom-3 right-3 z-[600] glass-strong rounded-full pl-3 pr-3.5 py-2 flex items-center gap-2 text-xs font-semibold shadow-lg border border-amber-400/30"
            aria-label="Open GeoScout nearby wells explorer"
          >
            <ScoutRadar className="h-4 w-4 text-amber-300" />
            GeoScout
            {scoutData && <span className="mono-num rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-200">{scoutData.counts.total}</span>}
          </button>
        </div>

        {/* Desktop GeoScout sidebar */}
        <aside
          className="hidden lg:flex w-[345px] xl:w-[380px] shrink-0 glass-panel rounded-xl flex-col overflow-y-auto scrollbar-thin"
          aria-label="GeoScout sidebar"
        >
          <ScoutPanel
            className="flex-1"
            scout={scoutPin}
            radiusKm={scoutRadius}
            onRadiusChange={setScoutRadius}
            fluid={scoutFluid}
            onFluidChange={setScoutFluid}
            data={scoutData}
            loading={scoutLoading}
            onClear={clearScout}
            onSelectWell={scoutSelectWell}
          />
        </aside>
      </div>

      {/* Mobile GeoScout sheet */}
      <Sheet open={scoutSheetOpen} onOpenChange={setScoutSheetOpen}>
        <SheetContent side="bottom" className="h-[82vh] p-0 bg-background border-t border-border overflow-y-auto scrollbar-thin" aria-label="GeoScout panel">
          <SheetHeader className="px-3.5 pt-3 pb-0 border-b border-border/60">
            <SheetTitle className="text-sm flex items-center gap-2">
              <ScoutRadar className="h-4 w-4 text-amber-300" /> GeoScout
              <span className="ml-auto"><ScoutSummaryLine data={scoutData} /></span>
            </SheetTitle>
          </SheetHeader>
          <ScoutPanel
            scout={scoutPin}
            radiusKm={scoutRadius}
            onRadiusChange={setScoutRadius}
            fluid={scoutFluid}
            onFluidChange={setScoutFluid}
            data={scoutData}
            loading={scoutLoading}
            onClear={clearScout}
            onSelectWell={scoutSelectWell}
          />
        </SheetContent>
      </Sheet>

      {/* Well intelligence side panel */}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="right" className="p-0 w-full sm:max-w-md bg-background border-l border-border overflow-y-auto scrollbar-thin" aria-label="Well intelligence panel">
          <SheetTitle className="sr-only">Well intelligence — {detail?.profile.code ?? "well"}</SheetTitle>
          {detailLoading || !detail ? (
            <div className="p-6"><StateBlock kind="loading" /></div>
          ) : (
            <WellPanel detail={detail} marker={selectedMarker} onClose={() => setSelected(null)} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function WellPanel({ detail, marker, onClose }: { detail: WellDetailLite; marker?: Marker; onClose: () => void }) {
  const p = detail.profile;
  const planned = useApp((s) => s.plannedWellCode);
  const topEvents = detail.events.slice(0, 4);

  return (
    <div className="p-5 space-y-4 fade-up">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="mono-num text-lg font-bold flex items-center gap-2">
            {p.code}
            <RiskChip level={p.riskLevel} />
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">{p.name}</p>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose} aria-label="Close panel"><X className="h-4 w-4" /></Button>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <Fact icon={<MapPin className="h-3 w-3" />} label="Location" value={`${p.latitude.toFixed(4)}°, ${p.longitude.toFixed(4)}°`} />
        <Fact icon={<Radar className="h-3 w-3" />} label="Distance" value={p.distanceToPlannedKm != null ? `${p.distanceToPlannedKm} km from ${planned}` : p.type === "PLANNED" ? "planned well" : "—"} />
        <Fact icon={<GaugeCircle className="h-3 w-3" />} label="Total depth" value={`${fmtNum(p.tdM)} m${mToFt(p.tdM) ? ` (${fmtNum(mToFt(p.tdM))} ft)` : ""}`} />
        <Fact icon={<Layers3 className="h-3 w-3" />} label="Formation" value={p.primaryFormation ?? "—"} />
        <Fact icon={<Route className="h-3 w-3" />} label="Trajectory" value={p.deviationType} />
        <Fact icon={<CalendarDays className="h-3 w-3" />} label="Spud" value={p.spudDate ? new Date(p.spudDate).toISOString().slice(0, 10) : "—"} />
        <Fact icon={<Activity className="h-3 w-3" />} label="Events" value={`${p.totals.events} (${p.totals.criticalEvents} critical)`} />
        <Fact icon={<Activity className="h-3 w-3" />} label="NPT" value={`${fmtNum(p.totals.nptHours)} h`} />
      </div>

      {/* similarity context */}
      {marker?.distanceToPlannedKm != null && (
        <div className="rounded-lg border border-cyan-400/25 bg-cyan-400/5 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <AILabel kind="AI_ANALYSIS" />
            <span className="text-[11px] text-muted-foreground">offset context</span>
          </div>
          <p className="text-[11.5px] mt-1.5 leading-relaxed">
            Ranked analog of <span className="mono-num font-semibold">{planned}</span> at {marker.distanceToPlannedKm} km.
            {p.totals.avgRop != null && <> Avg ROP {p.totals.avgRop.toFixed(1)} m/h · max pore {p.totals.maxPorePpg?.toFixed(1) ?? "—"} ppg.</>}
          </p>
        </div>
      )}

      {/* historical problems */}
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">Historical problems</p>
        <div className="space-y-1.5">
          {topEvents.length === 0 && <p className="text-xs text-muted-foreground">No indexed incidents — clean wellbore history.</p>}
          {topEvents.map((e, i) => (
            <div key={i} className="rounded-lg border border-border/70 px-2.5 py-1.5 flex items-center gap-2">
              <RiskChip level={e.severity} />
              <span className="text-[11px] truncate">{e.eventType.replace(/_/g, " ")} @ <span className="mono-num">{Math.round(e.depthMdM)}</span> m</span>
            </div>
          ))}
        </div>
      </div>

      {/* documents */}
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">Documents ({p.totals.documents})</p>
        <div className="flex flex-wrap gap-1">
          {detail.documents.slice(0, 5).map((d) => (
            <button key={d.id} type="button" onClick={() => navigateTo(`/app/data-management?doc=${d.id}`)}
              className="text-[10px] rounded-md border border-border bg-secondary/50 px-2 py-1 hover:border-primary/40 transition-colors flex items-center gap-1">
              <FileStack className="h-2.5 w-2.5" />{d.docType.replace(/_/g, " ")}
            </button>
          ))}
          {detail.documents.length === 0 && <p className="text-xs text-muted-foreground">None indexed.</p>}
        </div>
      </div>

      {/* actions */}
      <div className="grid grid-cols-3 gap-2 pt-1">
        <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background text-xs" onClick={() => navigateTo(`/app/well-intelligence?well=${p.code}`)}>
          View Well <ArrowUpRight className="h-3 w-3 ml-1" />
        </Button>
        <Button size="sm" variant="outline" className="text-xs" onClick={() => navigateTo(`/app/offset-wells?tab=compare&well=${p.code}`)}>
          <GitCompareArrows className="h-3 w-3 mr-1" /> Compare
        </Button>
        <Button size="sm" variant="outline" className="text-xs border-cyan-400/30 hover:bg-cyan-400/10" onClick={() => navigateTo(`/app/ai-assistant?contextWell=${p.code}`)}>
          <Bot className="h-3 w-3 mr-1" /> Ask AI
        </Button>
      </div>
    </div>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-secondary/30 px-2.5 py-2 min-w-0">
      <p className="flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-muted-foreground">{icon}{label}</p>
      <p className={cn("mt-0.5 truncate", /km|m$|h$/.test(value) ? "mono-num" : "")}>{value}</p>
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]>;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger size="sm" className="h-8 text-xs w-[112px]" aria-label={`${label} filter`}><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => <SelectItem key={v} value={v} className="text-xs">{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
