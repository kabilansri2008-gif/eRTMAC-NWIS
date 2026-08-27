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
  tdM?: number | null;
  distanceToPlannedKm?: number | null;
}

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
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const layerRef = React.useRef<L.LayerGroup | null>(null);
  const landmarkLayerRef = React.useRef<L.LayerGroup | null>(null);

  // ---- init map once
  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat ?? 22.4, centerLng ?? 79.8],
      zoom: centerLat != null ? 9 : 5,
      minZoom: 2,
      maxBounds: [
        [-85, -179],
        [85, 179],
      ],
      maxBoundsViscosity: 0.6,
      worldCopyJump: true,
      zoomControl: true,
      preferCanvas: true,
      attributionControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
      // Focused on the Indian subcontinent: dark filter applied via .leaflet-tile-pane CSS.
      className: "india-basemap",
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    landmarkLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ---- fit bounds when markers change drastically (first load / field switch)
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map || markers.length === 0) return;
    const lats = markers.map((m) => m.latitude);
    const lngs = markers.map((m) => m.longitude);
    try {
      map.fitBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        { padding: [28, 28], maxZoom: 11 },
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
      const color = isPlanned ? "#38bdf8" : riskColor(mk.riskLevel);
      const r = isPlanned ? 10 : isSelected ? 8 : 6.5;

      const marker = L.circleMarker([mk.latitude, mk.longitude], {
        radius: r,
        color,
        weight: isSelected ? 3 : isPlanned ? 2 : 1.4,
        fillColor: color,
        fillOpacity: isPlanned ? 0.35 : 0.85,
        className: isPlanned ? "pulse-dot" : undefined,
      });

      marker.bindTooltip(
        `<b>${mk.code}</b>${isPlanned ? " · PLANNED" : ""}<br/>${mk.tdM != null ? `${Math.round(mk.tdM)} m` : ""}${!isPlanned && mk.distanceToPlannedKm != null ? ` · ${mk.distanceToPlannedKm} km` : ""}<br/><span style="opacity:.7">${mk.riskLevel}</span>`,
        { direction: "top", offset: [0, -4], opacity: 0.95 },
      );

      marker.on("click", () => onSelectWell?.(mk.code));
      marker.addTo(layer);

      if (isSelected || isPlanned) {
        marker.unbindTooltip();
        marker.bindTooltip(`<b>${mk.code}</b><br/><span style="opacity:.7">${isPlanned ? "PLANNED WELL · click to inspect path context" : mk.riskLevel}</span>`, {
          permanent: true, direction: "right", offset: [r + 2, 0],
          className: "well-label",
        });
      }
    }
  }, [markers, zones, selectedWell, radiusKm, centerLat, centerLng, showZones, onSelectWell]);

  // ---- draw real-geography landmark layer (reference locations)
  React.useEffect(() => {
    const map = mapRef.current;
    const layer = landmarkLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!landmarks || landmarks.length === 0) return;

    for (const lm of landmarks) {
      const isIndia = lm.scope !== "GLOBAL";
      const cls = `lm-dot ${isIndia ? "lm-india" : "lm-global"}${lm.isOffshore ? " lm-off" : ""}`;
      const html = `<div class="lm"><span class="${cls}"></span><span class="lm-label${isIndia ? "" : " lm-label-global"}">${lm.name}</span></div>`;
      const icon = L.divIcon({ html, className: "nwis-landmark", iconSize: [0, 0], iconAnchor: [0, 0] });

      L.marker([lm.lat, lm.lng], { icon, zIndexOffset: -800, keyboard: false })
        .bindPopup(
          `<div class="lm-popup"><b>${lm.name}</b><br/>` +
            `<span style="opacity:.75">${lm.region} · ${lm.country}</span><br/>` +
            (lm.operator ? `<span style="opacity:.9">Operator: ${lm.operator}</span><br/>` : "") +
            (lm.note ? `<span style="opacity:.85">${lm.note}</span><br/>` : "") +
            `<span style="opacity:.6">${lm.isOffshore ? "OFFSHORE" : "ONSHORE"} · real-geography reference</span></div>`,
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
        {(landmarks?.length ?? 0) > 0 && (
          <>
            <div className="border-t border-border/40 my-0.5" />
            <LegendRow color="#fbbf24" label="India landmark · onshore" diamond />
            <LegendRow color="#22d3ee" label="India landmark · offshore" diamond />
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
