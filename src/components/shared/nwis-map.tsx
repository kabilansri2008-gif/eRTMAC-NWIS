"use client";

import * as React from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { cn } from "@/lib/utils";
import { riskColor } from "@/components/shared/ui-kit";

export interface MapMarker {
  code: string;
  name?: string;
  latitude: number;
  longitude: number;
  riskLevel: string;
  type: string;
  fluidType?: string;
  tdM?: number | null;
  distanceToPlannedKm?: number | null;
}

/** Per-well GeoScout overlay info (similarity vs. the pinned location). */
export interface ScoutWellInfo {
  code: string;
  similarity: number;
  band: "HIGH" | "MEDIUM" | "LOW";
  isBest: boolean;
  fluidType: string;
  distanceKm: number;
}

export const SIM_BAND_COLOR: Record<"HIGH" | "MEDIUM" | "LOW", string> = {
  HIGH: "#34d399",
  MEDIUM: "#fbbf24",
  LOW: "#fb7185",
};

export interface MapZone {
  lat: number | null;
  lng: number | null;
  radiusM: number | null;
  severity: string;
  riskType: string;
  depthFromM: number;
  depthToM: number;
}

export interface MapLandmarkItem {
  id: string;
  name: string;
  country: string;
  region: string;
  scope: string; // INDIA | GLOBAL
  isOffshore: boolean;
  lat: number;
  lng: number;
  operator?: string | null;
  note?: string | null;
}

const TYPE_HOLLOW = "PLANNED";

export function NwisMap({
  markers,
  zones,
  landmarks,
  plannedWell,
  selectedWell,
  onSelectWell,
  radiusKm,
  centerLat,
  centerLng,
  showZones = true,
  scout,
  scoutWells,
  onMapPin,
  className,
}: {
  markers: MapMarker[];
  zones?: MapZone[];
  landmarks?: MapLandmarkItem[];
  plannedWell?: { latitude: number; longitude: number; code: string } | null;
  selectedWell?: string | null;
  onSelectWell?: (code: string) => void;
  radiusKm?: number | null;
  centerLat?: number | null;
  centerLng?: number | null;
  showZones?: boolean;
  scout?: { lat: number; lng: number; radiusKm: number } | null;
  scoutWells?: ScoutWellInfo[];
  onMapPin?: (lat: number, lng: number) => void;
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const layerRef = React.useRef<L.LayerGroup | null>(null);
  const landmarkLayerRef = React.useRef<L.LayerGroup | null>(null);
  const scoutLayerRef = React.useRef<L.LayerGroup | null>(null);
  const onPinRef = React.useRef(onMapPin);
  /** True once fitBounds has been called at least once; prevents filter changes from snapping the view. */
  const hasFitRef = React.useRef(false);
  /** True once the user has manually zoomed/panned; prevents any automatic re-centering after that. */
  const userInteractedRef = React.useRef(false);
  React.useEffect(() => {
    onPinRef.current = onMapPin;
  }, [onMapPin]);
  const scoutByCode = React.useMemo(() => new Map((scoutWells ?? []).map((s) => [s.code, s])), [scoutWells]);

  // ---- init map once
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [centerLat ?? 20, centerLng ?? 10],
      zoom: centerLat != null ? 7 : 2,
      minZoom: 1,
      maxZoom: 18,
      worldCopyJump: true,
      zoomControl: true,
      preferCanvas: true,
      attributionControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
      className: "nwis-basemap",
    }).addTo(map);

    // Track user interactions so we never snap the view after manual zoom/pan
    map.on("zoomstart", () => { userInteractedRef.current = true; });
    map.on("dragstart", () => { userInteractedRef.current = true; });

    layerRef.current = L.layerGroup().addTo(map);
    landmarkLayerRef.current = L.layerGroup().addTo(map);
    scoutLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // GeoScout: click empty map → drop / move the scout pin.
    map.on("click", (e: L.LeafletMouseEvent) => {
      onPinRef.current?.(e.latlng.lat, e.latlng.lng);
    });
    // Landmark popups render a "Scan nearby wells" button — capture-phase delegate
    // (Leaflet stops bubble propagation inside popups, so capture is required).
    const captureClick = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement | null)?.closest?.("[data-scout-lat]") as HTMLElement | null;
      if (!el) return;
      const la = Number(el.dataset.scoutLat);
      const ln = Number(el.dataset.scoutLng);
      if (Number.isFinite(la) && Number.isFinite(ln)) {
        ev.preventDefault();
        ev.stopPropagation();
        onPinRef.current?.(la, ln);
      }
    };
    container.addEventListener("click", captureClick, true);

    return () => {
      container.removeEventListener("click", captureClick, true);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ---- fit bounds ONLY on first load (not on filter changes that alter marker count)
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map || markers.length === 0) return;
    // Only auto-fit on the very first batch of markers, or when the user hasn't interacted yet.
    if (hasFitRef.current && userInteractedRef.current) return;
    hasFitRef.current = true;
    const lats = markers.map((m) => m.latitude);
    const lngs = markers.map((m) => m.longitude);
    try {
      map.fitBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        // maxZoom: 8 gives a wide global view when markers span the world
        { padding: [28, 28], maxZoom: 8 },
      );
    } catch {
      /* noop */
    }
  }, [markers.length]);

  // ---- draw markers + zones
  React.useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    // radius circle
    if (radiusKm != null && centerLat != null && centerLng != null) {
      L.circle([centerLat, centerLng], {
        radius: radiusKm * 1000,
        color: "#22d3ee",
        weight: 1.2,
        dashArray: "5 6",
        fillColor: "#22d3ee",
        fillOpacity: 0.04,
      }).addTo(layer);
    }

    // risk zones bubbles
    if (showZones && zones) {
      for (const z of zones) {
        if (z.lat == null || z.lng == null) continue;
        L.circleMarker([z.lat, z.lng], {
          radius: Math.max(14, Math.min(26, ((z.radiusM ?? 1800) as number) / 120)),
          color: riskColor(z.severity),
          weight: 1,
          fillColor: riskColor(z.severity),
          fillOpacity: 0.09,
          dashArray: "4 5",
        })
          .bindTooltip(`${z.riskType.replace(/_/g, " ")} · ${z.depthFromM}–${z.depthToM} m`, { direction: "top", className: "well-label" })
          .addTo(layer);
      }
    }

    // wells
    for (const mk of markers) {
      const isPlanned = mk.type === TYPE_HOLLOW;
      const isSelected = selectedWell === mk.code;
      const sw = scout ? scoutByCode.get(mk.code) : undefined;
      const isActiveScout = !!sw;

      // GeoScout recolors wells inside the scan radius by similarity band;
      // wells outside the scan dim so the radar sweep reads clearly.
      const color = sw ? SIM_BAND_COLOR[sw.band] : isPlanned ? "#38bdf8" : riskColor(mk.riskLevel);
      const r = isPlanned ? 10 : sw?.isBest ? 9.5 : sw ? 7.5 : isSelected ? 8 : 6.5;
      const dimmed = !!scout && !isActiveScout && !isPlanned;

      const marker = L.circleMarker([mk.latitude, mk.longitude], {
        radius: r,
        color,
        weight: isPlanned ? 2 : sw?.isBest ? 3 : isActiveScout ? 2 : isSelected ? 3 : dimmed ? 0.8 : 1.4,
        fillColor: color,
        fillOpacity: dimmed ? 0.15 : isPlanned ? 0.35 : isActiveScout ? 0.92 : 0.85,
        className: isPlanned ? "pulse-dot" : undefined,
      });

      const displayName = mk.name ? `${mk.name} (${mk.code})` : mk.code;
      const fluidTag = mk.fluidType ?? "";
      const scoutLine = sw
        ? `<br/><b style="color:${SIM_BAND_COLOR[sw.band]}">◉ ${sw.similarity}% Similar</b> · ${Math.round(sw.distanceKm * 10) / 10} km${sw.isBest ? " ★ best match" : ""}`
        : "";
      marker.bindTooltip(
        `<b>${displayName}</b>${isPlanned ? " · PLANNED" : ""}${fluidTag ? ` · ${fluidTag}` : ""}<br/>${mk.tdM != null ? `${Math.round(mk.tdM)} m` : ""}${!isPlanned && !sw && mk.distanceToPlannedKm != null ? ` · ${mk.distanceToPlannedKm} km` : ""}${scoutLine}<br/><span style="opacity:.7">${mk.riskLevel}</span>`,
        { direction: "top", offset: [0, -4], opacity: 0.95 },
      );

      marker.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        onSelectWell?.(mk.code);
      });
      marker.addTo(layer);

      if (isSelected || isPlanned || sw?.isBest) {
        marker.unbindTooltip();
        const label = sw?.isBest
          ? `<b>${displayName}</b> ★ ${sw.similarity}% Similar`
          : isPlanned
            ? `<b>${displayName}</b><br/><span style="opacity:.7">PLANNED WELL · click to inspect path context</span>`
            : `<b>${displayName}</b><br/><span style="opacity:.7">${mk.riskLevel}</span>`;
        marker.bindTooltip(label, {
          permanent: true, direction: "right", offset: [r + 2, 0],
          className: sw?.isBest ? "well-label scout-best-label" : "well-label",
        });
      }
    }
  }, [markers, zones, selectedWell, radiusKm, centerLat, centerLng, showZones, onSelectWell, scout, scoutByCode]);

  // Track previous scout coordinates to avoid unnecessary flyTo on zoom/re-render
  const lastScoutRef = React.useRef<{ lat: number; lng: number } | null>(null);

  // ---- GeoScout layer: pin, scan ring, best-match connector
  React.useEffect(() => {
    const map = mapRef.current;
    const layer = scoutLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!scout) {
      lastScoutRef.current = null;
      return;
    }

    const prev = lastScoutRef.current;
    const moved = !prev || Math.abs(prev.lat - scout.lat) > 0.0001 || Math.abs(prev.lng - scout.lng) > 0.0001;
    lastScoutRef.current = { lat: scout.lat, lng: scout.lng };

    // Pan to pin only when pin location changes and is out of current viewport
    if (moved) {
      const pinInView = map.getBounds().pad(-0.1).contains([scout.lat, scout.lng]);
      if (!pinInView) {
        map.panTo([scout.lat, scout.lng], { animate: true });
      }
    }

    // scan radius
    L.circle([scout.lat, scout.lng], {
      radius: scout.radiusKm * 1000,
      color: "#fbbf24",
      weight: 1.4,
      dashArray: "6 7",
      fillColor: "#fbbf24",
      fillOpacity: 0.05,
    }).addTo(layer);

    // connector to the most comparable well
    const best = (scoutWells ?? []).find((s) => s.isBest);
    if (best) {
      const mk = markers.find((m) => m.code === best.code);
      if (mk) {
        L.polyline(
          [
            [scout.lat, scout.lng],
            [mk.latitude, mk.longitude],
          ],
          { color: SIM_BAND_COLOR[best.band], weight: 1.8, dashArray: "3 5", opacity: 0.85 },
        ).addTo(layer);
      }
    }

    // pin
    const icon = L.divIcon({
      html: `<div class="scout-pin"><span class="scout-ring"></span><span class="scout-cross"></span></div>`,
      className: "nwis-scout",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
    L.marker([scout.lat, scout.lng], { icon, zIndexOffset: 900, keyboard: false, interactive: false })
      .bindTooltip(`Scout location<br/><span style="opacity:.7">${scout.lat.toFixed(4)}°, ${scout.lng.toFixed(4)}° · ${scout.radiusKm} km scan</span>`, {
        direction: "top", offset: [0, -10], opacity: 0.95, className: "well-label",
      })
      .addTo(layer);
  }, [scout, scoutWells, markers]);

  // ---- draw real-geography landmark layer (reference locations)
  React.useEffect(() => {
    const map = mapRef.current;
    const layer = landmarkLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!landmarks || landmarks.length === 0) return;

    for (const lm of landmarks) {
      const isRegional = lm.scope !== "GLOBAL";
      const cls = `lm-dot ${isRegional ? "lm-india" : "lm-global"}${lm.isOffshore ? " lm-off" : ""}`;
      const html = `<div class="lm"><span class="${cls}"></span><span class="lm-label${isRegional ? "" : " lm-label-global"}">${lm.name}</span></div>`;
      const icon = L.divIcon({ html, className: "nwis-landmark", iconSize: [0, 0], iconAnchor: [0, 0] });

      L.marker([lm.lat, lm.lng], { icon, zIndexOffset: -800, keyboard: false })
        .bindPopup(
          `<div class="lm-popup"><b>${lm.name}</b><br/>` +
            `<span style="opacity:.75">${lm.region} · ${lm.country}</span><br/>` +
            (lm.operator ? `<span style="opacity:.9">Operator: ${lm.operator}</span><br/>` : "") +
            (lm.note ? `<span style="opacity:.85">${lm.note}</span><br/>` : "") +
            `<span style="opacity:.6">${lm.isOffshore ? "OFFSHORE" : "ONSHORE"} · real-geography reference</span><br/>` +
            `<button type="button" class="lm-scout-btn" data-scout-lat="${lm.lat}" data-scout-lng="${lm.lng}">◎ Scan nearby wells</button></div>`,
          { closeButton: true, offset: [6, 0] },
        )
        .addTo(layer);
    }
  }, [landmarks]);

  return (
    <div className={cn("nwis-map relative h-full w-full min-h-[320px]", className)}>
      {/* Legend */}
      <div className="absolute bottom-3 left-3 z-[500] glass-strong rounded-lg px-3 py-2 space-y-1 pointer-events-none shadow-lg">
        <LegendRow color="#34d399" label="Low risk" />
        <LegendRow color="#fbbf24" label="Medium risk" />
        <LegendRow color="#fb7185" label="High risk" />
        <LegendRow color="#ef4444" label="Critical" />
        <LegendRow color="#38bdf8" label="Planned well" />
        <LegendRow dashed label="Risk zone envelope" />
        {scout && (
          <>
            <div className="border-t border-border/40 my-0.5" />
            <LegendRow color="#34d399" label="Similarity ≥ 70% · high" />
            <LegendRow color="#fbbf24" label="Similarity 45–69% · medium" />
            <LegendRow color="#fb7185" label="Similarity < 45% · low" />
            <LegendRow color="#fde68a" label="Scout pin + scan radius" diamond />
          </>
        )}
        {(landmarks?.length ?? 0) > 0 && (
          <>
            <div className="border-t border-border/40 my-0.5" />
            <LegendRow color="#fbbf24" label="Regional landmark · onshore" diamond />
            <LegendRow color="#22d3ee" label="Regional landmark · offshore" diamond />
            <LegendRow color="#94a3b8" label="Global reference" />
          </>
        )}
      </div>
      {!navigator.onLine && (
        <div className="absolute top-2 right-2 z-[500] glass-strong rounded-md px-2 py-1 text-[9px] text-muted-foreground">
          Offline — basemap tiles unavailable; positions & grid remain live.
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0 rounded-xl" role="application" aria-label="Interactive well location map" />
    </div>
  );
}

function LegendRow({ color, label, dashed, diamond }: { color?: string; label: string; dashed?: boolean; diamond?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-[10px] text-foreground/80">
      <span
        className={cn("h-2.5 w-2.5 border")}
        style={{
          borderColor: color ?? "#94a3b8",
          background: color ? `${color}99` : "transparent",
          borderStyle: dashed ? "dashed" : "solid",
          borderRadius: diamond ? "1px" : "9999px",
          transform: diamond ? "rotate(45deg) scale(0.85)" : undefined,
        }}
      />
      {label}
    </div>
  );
}
