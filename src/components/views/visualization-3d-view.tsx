"use client";

import * as React from "react";
import {
  Boxes, Layers3, Route, Radar, RotateCcw, X, ChevronRight,
  Crosshair, Eye, Slice, Info, MousePointerClick,
} from "lucide-react";
import { PageHeader, Panel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { api, fmtNum, mToFt } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { DEMO_DATA_NOTICE } from "@/lib/constants";
import type * as ThreeNS from "three";

// ================= Types & data-model helpers =================
interface MarkerRow {
  code: string;
  name: string;
  fieldName: string;
  type: string;
  status?: string;
  latitude: number;
  longitude: number;
  tdM: number | null;
  riskLevel: string;
  deviationType?: string | null;
  eventCount: number;
  nptHours: number;
  distanceToPlannedKm: number | null;
}

interface MapResponse {
  markers: MarkerRow[];
  plannedWell: { code: string; latitude: number; longitude: number } | null;
}

interface ZoneRow {
  id: string;
  fieldCode: string;
  formationName: string | null;
  riskType: string;
  severity: string;
  probability: number;
  confidence: number;
  depthFromM: number;
  depthToM: number;
  lat: number | null;
  lng: number | null;
  radiusM: number | null;
  evidenceWellCodes: string[];
}

interface SelectedWell {
  code: string;
  name: string;
  fieldName: string;
  tdM: number;
  riskLevel: string;
  deviationType: string;
  distanceKm: number | null;
  eventCount: number;
  nptHours: number;
}

/** Stratigraphic staging for the scene (top depth m, accent color). */
const LAYERS: Array<[string, number, string]> = [
  ["Dammam Chalk", 420, "#94a3b8"],
  ["Hartha Shale", 1020, "#a78bfa"],
  ["Tayarat Carbonate", 1600, "#38bdf8"],
  ["Shuaiba Limestone", 2050, "#22d3ee"],
  ["Nahr Umr Sandstone", 2500, "#facc15"],
  ["Kurra Dolomite", 2760, "#34d399"],
  ["Zubair Sandstone", 3260, "#f97316"],
  ["Yamama Carbonate", 3640, "#fb7185"],
  ["Sargelu Marl", 4000, "#ef4444"],
];

const PLANNED_COLOR = "#38bdf8";
const BG_COLOR = 0x0b1526;

// Scene unit ≈ 100 m of MD vertically; horizontal mapped from real offsets.
const UNITS_PER_KM = 4.2;
const KM_PER_DEG_LAT = 111.32;

interface TrajPt { md: number; x: number; z: number }

function inclinationDeg(frac: number, deviationType: string): number {
  switch ((deviationType || "").toUpperCase()) {
    case "J":
      return frac < 0.62 ? 0 : 45; // kick at ~62% then hold 45°
    case "S": // build, hold, drop back
      if (frac < 0.42) return 0;
      if (frac < 0.6) return 45;
      if (frac < 0.85) return Math.max(0, 45 * (1 - (frac - 0.6) / 0.25));
      return 0;
    case "HORIZONTAL": // build to 90° then long lateral
      return frac < 0.55 ? 0 : frac < 0.72 ? ((frac - 0.55) / 0.17) * 90 : 90;
    default:
      return 0; // VERTICAL and unknowns stay straight
  }
}

/** Procedural J-curve family — lateral offset accrues per segment inclination. */
function buildTrajectory(tdM: number, deviationType: string, dirRad: number): TrajPt[] {
  const td = Math.max(600, tdM || 3200);
  const n = 26;
  const raw: Array<{ f: number; l: number }> = [];
  let lateral = 0;
  for (let i = 1; i <= n; i++) {
    const thPrev = inclinationDeg((i - 1) / n, deviationType);
    const th = inclinationDeg(i / n, deviationType);
    lateral += (td / n) * Math.sin((((thPrev + th) / 2) * Math.PI) / 180);
    raw.push({ f: i / n, l: lateral });
  }
  if (deviationType.toUpperCase() === "HORIZONTAL" && lateral > 0) {
    const k = Math.max(1, 900 / lateral); // guarantee the promised ≥900 m lateral reach
    raw.forEach((r) => { r.l *= k; });
  }
  const dx = Math.sin(dirRad);
  const dz = Math.cos(dirRad);
  const pts: TrajPt[] = [{ md: 0, x: 0, z: 0 }];
  for (const r of raw) pts.push({ md: r.f * td, x: dx * (r.l / 100), z: dz * (r.l / 100) });
  return pts;
}

function makeLabelTexture(THREE: typeof import("three"), text: string, accent: string): ThreeNS.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgba(7,15,30,0.82)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    const r = 14;
    ctx.beginPath();
    ctx.moveTo(r + 2, 2); ctx.lineTo(canvas.width - r - 2, 2); ctx.quadraticCurveTo(canvas.width - 2, 2, canvas.width - 2, r + 2);
    ctx.lineTo(canvas.width - 2, canvas.height - r - 2); ctx.quadraticCurveTo(canvas.width - 2, canvas.height - 2, canvas.width - r - 2, canvas.height - 2);
    ctx.lineTo(r + 2, canvas.height - 2); ctx.quadraticCurveTo(2, canvas.height - 2, 2, canvas.height - r - 2);
    ctx.lineTo(2, r + 2); ctx.quadraticCurveTo(2, 2, r + 2, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e2f3ff";
    ctx.font = "bold 34px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.slice(0, 9), canvas.width / 2, canvas.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

interface WellRecord {
  well: MarkerRow;
  planned: boolean;
  line: ThreeNS.Line;
  sprite: ThreeNS.Sprite | null;
  geometry: ThreeNS.BufferGeometry;
  base: TrajPt[];
  sx: number;
  sz: number;
  dirRad: number;
}

interface HorizonRecord { top: number; plane: ThreeNS.Mesh; ring: ThreeNS.LineSegments }
interface ZoneRecord { zone: ZoneRow; mesh: ThreeNS.Mesh; capRing: ThreeNS.LineLoop }

// ================= Component =================
export default function Visualization3DView() {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [errMsg, setErrMsg] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  const [stats, setStats] = React.useState<{ wells: number; zones: number } | null>(null);
  const [selected, setSelected] = React.useState<SelectedWell | null>(null);
  const [layers, setLayers] = React.useState({ formations: true, offsets: true, planned: true, zones: true });
  const [slicePct, setSlicePct] = React.useState(100);

  const groupsRef = React.useRef<Partial<Record<"formations" | "offsets" | "planned" | "zones", ThreeNS.Group>>>({});
  const recordsRef = React.useRef<WellRecord[]>([]);
  const horizonsRef = React.useRef<HorizonRecord[]>([]);
  const zonesArrRef = React.useRef<ZoneRecord[]>([]);
  const maxTdRef = React.useRef<number>(4200);
  const sliceFracRef = React.useRef(1);
  const dirtyRef = React.useRef(true);
  const resetCamRef = React.useRef(() => {});

  // ---- Layer visibility toggle ----
  React.useEffect(() => {
    const g = groupsRef.current;
    if (g.formations) g.formations.visible = layers.formations;
    if (g.offsets) g.offsets.visible = layers.offsets;
    if (g.planned) g.planned.visible = layers.planned;
    if (g.zones) g.zones.visible = layers.zones;
  }, [layers]);

  // ---- Depth slice request (applied once inside render loop) ----
  React.useEffect(() => {
    sliceFracRef.current = Math.max(0.02, slicePct / 100);
    dirtyRef.current = true;
  }, [slicePct]);

  // ---- Scene lifecycle ----
  React.useEffect(() => {
    let disposed = false;
    let teardown: (() => void) | null = null;
    let cleanErr: string | null = null;

    (async () => {
      try {
        // 1 · data first so the scene builds in one pass
        const [mapRes, zoneRes] = await Promise.all([
          api.get<MapResponse>("/api/map/wells"),
          api.get<{ zones: ZoneRow[] }>("/api/risk-zones?fieldCode=FIELD_ALPHA"),
        ]);
        if (disposed) return;

        const markers = mapRes.markers ?? [];
        const zonesAll = zoneRes.zones ?? [];
        if (markers.length === 0) {
          setStats({ wells: 0, zones: zonesAll.length });
          setStatus("ready");
          return;
        }

        // 2 · heavy modules (dynamic import keeps three out of the initial bundle)
        const THREE = await import("three");
        const controlsMod = await import("three/examples/jsm/controls/OrbitControls.js");
        if (disposed || !hostRef.current) return;

        // WebGL capability probe → friendly fallback
        const probe = document.createElement("canvas");
        const gl = probe.getContext("webgl2") || probe.getContext("webgl") || probe.getContext("experimental-webgl");
        if (!gl) throw Object.assign(new Error("WebGL is unavailable in this browser — the 3D theater needs hardware-accelerated rendering."), { fatal: true });

        // ---- geometry helper: lat/lng → scene XZ with radial compression past 6 km ----
        const alphaMarkers = markers.filter((m) => m.type !== "PLANNED");
        const latC = alphaMarkers.reduce((s, m) => s + m.latitude, 0) / Math.max(1, alphaMarkers.length);
        const lngC = alphaMarkers.reduce((s, m) => s + m.longitude, 0) / Math.max(1, alphaMarkers.length);
        const toXZ = (lat: number, lng: number): { x: number; z: number } => {
          let vx = (lat - latC) * KM_PER_DEG_LAT;
          let vz = (lng - lngC) * KM_PER_DEG_LAT * Math.cos((latC * Math.PI) / 180);
          const r = Math.hypot(vx, vz);
          const R0 = 6;
          if (r > R0 && r > 0) { // fisheye compression keeps far fields visible without flattening Field Alpha detail
            const s = (R0 + (r - R0) * 0.32) / r;
            vx *= s; vz *= s;
          }
          return { x: vx * UNITS_PER_KM, z: vz * UNITS_PER_KM };
        };

        // ---- renderer / scene / camera ----
        const host = hostRef.current;
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setClearColor(BG_COLOR, 1);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(host.clientWidth || 800, host.clientHeight || 520, false);
        renderer.domElement.style.display = "block";
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        host.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(BG_COLOR, 0.0085);

        const camera = new THREE.PerspectiveCamera(52, (host.clientWidth || 800) / (host.clientHeight || 520), 0.5, 700);
        camera.position.set(34, 24, 48);

        const controls = new controlsMod.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.minDistance = 10;
        controls.maxDistance = 220;
        controls.maxPolarAngle = Math.PI * 0.53;
        controls.target.set(0, -14, 0);
        resetCamRef.current = () => controls.reset();
        controls.update();

        // ---- faint ground grid ----
        const grid = new THREE.GridHelper(150, 30, 0x1d4062, 0x132e49);
        const gridMat = grid.material as ThreeNS.Material;
        gridMat.transparent = true;
        gridMat.opacity = 0.32;
        scene.add(grid);

        // ---- orientation ambient + key light ----
        scene.add(new THREE.AmbientLight(0x9fc7ff, 0.55));
        const keyLight = new THREE.DirectionalLight(0xbfe3ff, 0.7);
        keyLight.position.set(24, -8, 18);
        scene.add(keyLight);

        // ---- surface footprint extent drives formation plate sizing ----
        let maxXY = 12;
        for (const m of markers) { const p = toXZ(m.latitude, m.longitude); maxXY = Math.max(maxXY, Math.abs(p.x), Math.abs(p.z)); }
        const plateSize = Math.min(150, Math.max(56, (maxXY + 16) * 2));

        // ---- groups ----
        const formationsGroup = new THREE.Group();
        const offsetsGroup = new THREE.Group();
        const plannedGroup = new THREE.Group();
        const zonesGroup = new THREE.Group();
        scene.add(formationsGroup, offsetsGroup, plannedGroup, zonesGroup);
        groupsRef.current.formations = formationsGroup;
        groupsRef.current.offsets = offsetsGroup;
        groupsRef.current.planned = plannedGroup;
        groupsRef.current.zones = zonesGroup;
        formationsGroup.visible = layers.formations;
        offsetsGroup.visible = layers.offsets;
        plannedGroup.visible = layers.planned;
        zonesGroup.visible = layers.zones;

        // ---- formation strata plates + boundary rings ----
        const horizonRecords: HorizonRecord[] = [];
        for (const [name, top, colorHex] of LAYERS) {
          const y = -top / 100;
          const planeGeom = new THREE.PlaneGeometry(plateSize, plateSize);
          const planeMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(colorHex), transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false,
          });
          const plane = new THREE.Mesh(planeGeom, planeMat);
          plane.rotation.x = -Math.PI / 2;
          plane.position.y = y;
          plane.userData = { name, top };
          formationsGroup.add(plane);

          const ring = new THREE.LineSegments(
            new THREE.EdgesGeometry(planeGeom),
            new THREE.LineBasicMaterial({ color: new THREE.Color(colorHex), transparent: true, opacity: 0.35 }),
          );
          ring.position.y = y;
          formationsGroup.add(ring);

          // tiny horizon tag at plate corner
          const tagTex = makeLabelTexture(THREE, name.split(" ")[0].toUpperCase(), colorHex);
          const tagMat = new THREE.SpriteMaterial({ map: tagTex, transparent: true, opacity: 0.8, depthTest: false });
          const tag = new THREE.Sprite(tagMat);
          const tx = -plateSize / 2 + 4.5;
          const tz = plateSize / 2 - 3.4;
          tag.position.set(tx, y - 0.6, tz);
          tag.scale.set(4.6, 1.35, 1);
          formationsGroup.add(tag);
          tag.userData.texture = tagTex;

          horizonRecords.push({ top, plane, ring });
        }
        horizonsRef.current = horizonRecords;

        // ---- trajectories ----
        recordsRef.current = [];
        maxTdRef.current = 2000;

        let wi = 0;
        for (const m of markers) {
          const isPlanned = m.type === "PLANNED";
          const surf = toXZ(m.latitude, m.longitude);
          const dirRad = Math.atan2(surf.x, surf.z) + (((wi * 137.508) % 360) - 60) * (Math.PI / 180) * 0.28;
          const td = m.tdM ?? 3200;
          maxTdRef.current = Math.max(maxTdRef.current, td);

          const pts = buildTrajectory(td, isPlanned ? (m.deviationType ?? "J") : (m.deviationType ?? "VERTICAL"), dirRad);
          const lineColorCss = isPlanned ? PLANNED_COLOR : riskColor(m.riskLevel);
          const geometry = new THREE.BufferGeometry();
          const buf = new Float32Array(pts.length * 3);
          for (let i = 0; i < pts.length; i++) {
            buf[i * 3] = surf.x + pts[i].x;
            buf[i * 3 + 1] = -(pts[i].md / 100);
            buf[i * 3 + 2] = surf.z + pts[i].z;
          }
          geometry.setAttribute("position", new THREE.BufferAttribute(buf, 3));
          geometry.setDrawRange(0, pts.length);

          const material = new THREE.LineBasicMaterial({ color: new THREE.Color(lineColorCss), transparent: !isPlanned, opacity: isPlanned ? 1 : 0.92 });
          const line = new THREE.Line(geometry, material);
          const targetGroup = isPlanned ? plannedGroup : offsetsGroup;

          if (isPlanned) {
            // doubled stroke → thicker silhouette for the star of the show
            const ghost = new THREE.Line(
              geometry.clone(),
              new THREE.LineBasicMaterial({ color: new THREE.Color(lineColorCss), transparent: true, opacity: 0.32 }),
            );
            targetGroup.add(ghost);
          }
          targetGroup.add(line);

          // TD billboard with well-code label
          const tex = makeLabelTexture(THREE, m.code, lineColorCss);
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
          const last = pts[pts.length - 1];
          sprite.position.set(surf.x + last.x, -(last.md / 100) - 1.1, surf.z + last.z);
          sprite.scale.set(isPlanned ? 5.6 : 4.4, isPlanned ? 1.7 : 1.35, 1);
          sprite.userData = { wellKey: m.code, texture: tex };
          targetGroup.add(sprite);

          recordsRef.current.push({
            well: m, planned: isPlanned, line, sprite,
            geometry, base: pts, sx: surf.x, sz: surf.z, dirRad,
          });

          // pulsing point light riding the planned TD
          if (isPlanned) {
            const glow = new THREE.PointLight(0x38bdf8, 2.4, 46, 2);
            glow.position.copy(sprite.position);
            plannedGroup.add(glow);
            sprite.userData.glow = glow;
          }
          wi++;
        }

        // ---- risk-zone glow cylinders (FIELD_ALPHA) ----
        const plannedPos: { x: number; z: number } | null =
          mapRes.plannedWell ? toXZ(mapRes.plannedWell.latitude, mapRes.plannedWell.longitude) : null;

        const zoneRecords: ZoneRecord[] = [];
        zonesAll.forEach((z, zi) => {
          const anchorLat = z.lat ?? mapRes.plannedWell?.latitude ?? latC;
          const anchorLng = z.lng ?? mapRes.plannedWell?.longitude ?? lngC;
          const p = toXZ(anchorLat, anchorLng);
          const jitter = ((zi % 3) - 1) * 2.4; // zones anchored on the pad spread out slightly to avoid full overlap
          const h = Math.max(1.2, (z.depthToM - z.depthFromM) / 100);
          const yc = -((z.depthFromM + z.depthToM) / 2) / 100;
          const radius = Math.max(3.2, Math.min(8.5, (z.radiusM ? z.radiusM / 1400 : 5) + (zi % 2) * 0.8));
          const geom = new THREE.CylinderGeometry(radius, radius * 0.94, h, 28, 1, true);
          const mat = new THREE.MeshBasicMaterial({
            color: riskColor(z.severity),
            transparent: true,
            opacity: 0.14,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const cyl = new THREE.Mesh(geom, mat);
          cyl.position.set((plannedPos?.x ?? p.x) * 0.25 + p.x * 0.75 + jitter, yc, (plannedPos?.z ?? p.z) * 0.25 + p.z * 0.75 + jitter);
          cyl.userData.zoneLabel = `${z.riskType} ${z.depthFromM}–${z.depthToM}m`;
          zonesGroup.add(cyl);

          // cap ring at zone top
          const capRing = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(
              Array.from({ length: 33 }, (_, a) => {
                const t = (a / 32) * Math.PI * 2;
                return new THREE.Vector3(cyl.position.x + Math.cos(t) * radius, z.depthFromM / -100, cyl.position.z + Math.sin(t) * radius);
              }),
            ),
            new THREE.LineBasicMaterial({ color: riskColor(z.severity), transparent: true, opacity: 0.5 }),
          );
          zonesGroup.add(capRing);
          zoneRecords.push({ zone: z, mesh: cyl, capRing });
        });
        zonesArrRef.current = zoneRecords;

        setStats({ wells: markers.length, zones: zonesAll.length });

        // ---- depth slicing (camera-independent clip via draw ranges) ----
        const applyClips = () => {
          const thrMd = sliceFracRef.current * maxTdRef.current;
          for (const rec of recordsRef.current) {
            const posAttr = rec.geometry.getAttribute("position") as ThreeNS.BufferAttribute;
            const arr = posAttr.array as Float32Array;
            const base = rec.base;
            let count = 0;
            for (let i = 0; i < base.length; i++) {
              const pt = base[i];
              if (pt.md <= thrMd) {
                arr[count * 3] = rec.sx + pt.x;
                arr[count * 3 + 1] = -(pt.md / 100);
                arr[count * 3 + 2] = rec.sz + pt.z;
                count++;
              } else {
                const prev = base[i - 1];
                if (prev) {
                  const f = (thrMd - prev.md) / (pt.md - prev.md);
                  arr[count * 3] = rec.sx + prev.x + (pt.x - prev.x) * f;
                  arr[count * 3 + 1] = -(thrMd / 100);
                  arr[count * 3 + 2] = rec.sz + prev.z + (pt.z - prev.z) * f;
                  count++;
                }
                break;
              }
            }
            posAttr.needsUpdate = true;
            rec.geometry.setDrawRange(0, count);
            rec.line.visible = count >= 2;
            if (rec.sprite) rec.sprite.visible = rec.well.tdM != null && rec.well.tdM <= thrMd;
          }
          for (const hz of horizonsRef.current) {
            const v = hz.top <= thrMd;
            hz.plane.visible = v;
            hz.ring.visible = v;
          }
          for (const zr of zonesArrRef.current) {
            const zv = zr.zone.depthFromM <= thrMd;
            zr.mesh.visible = zv;
            zr.capRing.visible = zv;
          }
        };

        dirtyRef.current = true;

        // ---- interaction: click TD labels ----
        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();
        const byKey = new Map<string, SelectedWell>();
        for (const rec of recordsRef.current) {
          byKey.set(rec.well.code, {
            code: rec.well.code, name: rec.well.name, fieldName: rec.well.fieldName,
            tdM: rec.well.tdM ?? 0, riskLevel: rec.well.riskLevel,
            deviationType: (rec.well.deviationType ?? "VERTICAL").toUpperCase(),
            distanceKm: rec.well.distanceToPlannedKm, eventCount: rec.well.eventCount, nptHours: rec.well.nptHours,
          });
        }
        let downAt: { x: number; y: number } | null = null;
        const onDown = (ev: PointerEvent) => { downAt = { x: ev.clientX, y: ev.clientY }; };
        const onUp = (ev: PointerEvent) => {
          if (!downAt) return;
          const moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
          downAt = null;
          if (moved > 5) return; // orbit drag, not a pick
          const rect = renderer.domElement.getBoundingClientRect();
          pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
          raycaster.setFromCamera(pointer, camera);
          const sprites: ThreeNS.Object3D[] = [];
          for (const rec of recordsRef.current) if (rec.sprite && rec.sprite.visible) sprites.push(rec.sprite);
          const hit = raycaster.intersectObjects(sprites, false)[0];
          if (hit) {
            const key = hit.object.userData?.wellKey;
            if (typeof key === "string" && byKey.has(key)) setSelected(byKey.get(key)!);
          } else {
            setSelected(null);
          }
        };
        renderer.domElement.addEventListener("pointerdown", onDown);
        renderer.domElement.addEventListener("pointerup", onUp);

        // ---- resize ----
        const resize = () => {
          if (!host) return;
          const w = host.clientWidth || 800;
          const hgt = host.clientHeight || 520;
          camera.aspect = w / hgt;
          camera.updateProjectionMatrix();
          renderer.setSize(w, hgt, false);
        };
        const ro = new ResizeObserver(resize);
        ro.observe(host);

        // ---- animation loop ----
        const clock = new THREE.Clock();
        let frameId = 0;
        const loop = () => {
          frameId = requestAnimationFrame(loop);
          const t = clock.getElapsedTime();
          if (dirtyRef.current) { dirtyRef.current = false; applyClips(); }
          // planned-well pulse: label breathing + light intensity surge
          for (const rec of recordsRef.current) {
            if (!rec.planned || !rec.sprite) continue;
            const glow = rec.sprite.userData.glow as ThreeNS.PointLight | undefined;
            const pulse = 1 + Math.sin(t * 2.6) * 0.09;
            rec.sprite.scale.set(5.6 * pulse, 1.7 * pulse, 1);
            if (glow) glow.intensity = 2.2 + Math.sin(t * 3.1) * 1.1;
          }
          controls.update();
          renderer.render(scene, camera);
        };
        loop();

        setStatus("ready");

        // ---- teardown ----
        teardown = () => {
          cancelAnimationFrame(frameId);
          ro.disconnect();
          renderer.domElement.removeEventListener("pointerdown", onDown);
          renderer.domElement.removeEventListener("pointerup", onUp);
          controls.dispose();
          scene.traverse((obj) => {
            const anyObj = obj as unknown as { geometry?: { dispose(): void }; material?: ThreeNS.Material | ThreeNS.Material[]; userData: Record<string, unknown> };
            anyObj.geometry?.dispose?.();
            const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
            for (const mm of mats) {
              const mat = mm as unknown as { dispose?: () => void; map?: { dispose(): void } | null };
              mat.map?.dispose?.();
              mat.dispose?.();
            }
            const nestedTex = anyObj.userData?.texture;
            if (nestedTex && typeof (nestedTex as ThreeNS.Texture).dispose === "function") (nestedTex as ThreeNS.Texture).dispose();
          });
          renderer.dispose();
          if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
          groupsRef.current = {};
          recordsRef.current = [];
          horizonsRef.current = [];
          zonesArrRef.current = [];
        };
      } catch (err) {
        cleanErr = err instanceof Error ? err.message : "The 3D scene failed to initialize.";
        if (!disposed) { setErrMsg(cleanErr); setStatus("error"); }
      }
    })().catch(() => { /* handled above */ });

    return () => {
      disposed = true;
      if (teardown) teardown();
    };
  }, [attempt]); // rebuilds only when the user retries after an error

  const thresholdMd = Math.round((slicePct / 100) * maxTdRef.current);

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="3D Subsurface Theater"
        description="Procedural J-curve trajectories, stratigraphic staging and FIELD_ALPHA hazard columns — orbit, slice and inspect the offset picture around the planned well."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Visualization 3D" }]}
        actions={
          <>
            <Badge variant="outline" className="gap-1 text-[10px]"><Boxes className="h-3 w-3" />three.js WebGL</Badge>
            <Button variant="outline" size="sm" onClick={() => resetCamRef.current()}>
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset view
            </Button>
          </>
        }
      />

      <div className="grid xl:grid-cols-[1fr_268px] gap-4 items-start">
        {/* ---------- Stage ---------- */}
        <div className="relative glass-panel rounded-xl overflow-hidden min-h-[560px]" style={{ background: BG_COLOR }}>
          <div ref={hostRef} className="absolute inset-0" aria-label="Three-dimensional subsurface visualization canvas" role="application" />

          {/* hint chip */}
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5 pointer-events-none">
            <span className="glass-strong rounded-md px-2 py-1 text-[10px] text-muted-foreground inline-flex items-center gap-1">
              <MousePointerClick className="h-3 w-3" /> Click a TD label to inspect
            </span>
            <span className="glass-strong rounded-md px-2 py-1 text-[10px] text-muted-foreground">Drag to orbit · scroll to zoom</span>
          </div>

          {/* legend */}
          <div className="absolute left-3 bottom-3 glass-strong rounded-lg px-2.5 py-2 pointer-events-none">
            <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-1">Risk edge</p>
            <div className="flex gap-2">
              {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const).map((lv) => (
                <span key={lv} className="inline-flex items-center gap-1 text-[9.5px] text-muted-foreground">
                  <span className="h-1.5 w-3 rounded-full" style={{ background: riskColor(lv) }} />{lv}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 text-[9.5px]" style={{ color: PLANNED_COLOR }}>
                <span className="h-1.5 w-3 rounded-full" style={{ background: PLANNED_COLOR }} />W-501
              </span>
            </div>
          </div>

          {/* selection HUD */}
          {selected && (
            <div className="absolute right-3 top-3 w-[250px] glass-strong rounded-xl border border-border/70 overflow-hidden fade-up">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border/60">
                <Crosshair className="h-3.5 w-3.5 shrink-0" style={{ color: selected.riskLevel ? riskColor(selected.riskLevel) : PLANNED_COLOR }} />
                <p className="mono-num text-sm font-bold">{selected.code}</p>
                <button className="ml-auto text-muted-foreground hover:text-foreground transition-colors" onClick={() => setSelected(null)} aria-label="Close inspector">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <dl className="px-3 py-2 space-y-1.5 text-[11px]">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Surface name</dt><dd className="truncate max-w-[130px]">{selected.name}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Field</dt><dd>{selected.fieldName}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">TD</dt><dd className="mono-num">{fmtNum(selected.tdM)} m · {fmtNum(mToFt(selected.tdM))} ft</dd></div>
                <div className="flex justify-between gap-2 items-center"><dt className="text-muted-foreground">Risk level</dt><dd><Badge variant="secondary" style={{ borderColor: riskColor(selected.riskLevel), color: riskColor(selected.riskLevel), backgroundColor: "transparent" }} className="text-[9.5px] h-4">{selected.riskLevel}</Badge></dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Deviation</dt><dd className="mono-num">{selected.deviationType}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">To W-501</dt><dd className="mono-num">{selected.distanceKm != null ? `${selected.distanceKm.toFixed(2)} km` : "—"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Events / NPT</dt><dd className="mono-num">{selected.eventCount} · {fmtNum(selected.nptHours)} h</dd></div>
              </dl>
              <div className="px-3 pb-2.5">
                <Button size="sm" variant="outline" className="w-full h-7 text-[11px]" onClick={() => navigateTo(`/app/well-intelligence?well=${selected.code}`)}>
                  View well profile <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
                </Button>
              </div>
            </div>
          )}

          {/* loading overlay */}
          {status === "loading" && (
            <div className="absolute inset-0 grid place-items-center bg-background/70 z-10">
              <div className="text-center space-y-2">
                <Boxes className="h-8 w-8 mx-auto text-cyan-300 animate-pulse" />
                <p className="text-xs text-muted-foreground">Assembling subsurface theatre…</p>
                <StateBlock kind="loading" className="w-64 mt-2" />
              </div>
            </div>
          )}

          {/* no-data overlay */}
          {status === "ready" && (stats?.wells ?? 0) === 0 && (
            <div className="absolute inset-0 grid place-items-center bg-background/80 z-10 p-6">
              <StateBlock kind="empty" title="No wells to plot" message="The workspace has no mapped wells yet." />
            </div>
          )}

          {/* error fallback */}
          {status === "error" && (
            <div className="absolute inset-0 grid place-items-center bg-background/80 z-10 p-6">
              <StateBlock
                kind="error"
                title="3D engine unavailable"
                message={errMsg ?? "WebGL rendering could not start in this environment."}
                action={<Button size="sm" variant="outline" onClick={() => { setStatus("loading"); setAttempt((a) => a + 1); }}>Try again</Button>}
              />
            </div>
          )}
        </div>

        {/* ---------- Control rail ---------- */}
        <div className="space-y-4">
          <Panel title="Scene stats" dense>
            <dl className="p-3.5 grid grid-cols-3 gap-2 text-center">
              <div>
                <dd className="mono-num text-lg font-bold leading-none">{stats?.wells ?? "—"}</dd>
                <dt className="text-[9.5px] uppercase tracking-wider text-muted-foreground mt-1">Wells plotted</dt>
              </div>
              <div>
                <dd className="mono-num text-lg font-bold leading-none text-gradient-cyan">{LAYERS.length}</dd>
                <dt className="text-[9.5px] uppercase tracking-wider text-muted-foreground mt-1">Horizons</dt>
              </div>
              <div>
                <dd className="mono-num text-lg font-bold leading-none">{stats?.zones ?? "—"}</dd>
                <dt className="text-[9.5px] uppercase tracking-wider text-muted-foreground mt-1">Risk zones</dt>
              </div>
            </dl>
          </Panel>

          <Panel title="Layer visibility" subtitle="toggle scene groups live">
            <div className="space-y-2.5">
              {([
                ["formations", "Formation horizons", <Layers3 className="h-3.5 w-3.5" key="f" />],
                ["offsets", "Offset trajectories", <Route className="h-3.5 w-3.5" key="o" />],
                ["planned", `Planned well (${mapPlannedLabel()})`, <Radar className="h-3.5 w-3.5" key="p" />],
                ["zones", "Field Alpha risk zones", <Radar className="h-3.5 w-3.5 opacity-60" key="z" />],
              ] as Array<[keyof typeof layers, string, React.ReactNode]>).map(([key, label, icon]) => (
                <div key={key} className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-secondary/25 px-3 py-2">
                  <Checkbox
                    id={`layer-${key}`}
                    checked={layers[key]}
                    onCheckedChange={(v) => setLayers((prev) => ({ ...prev, [key]: v === true }))}
                  />
                  <Label htmlFor={`layer-${key}`} className="flex items-center gap-1.5 text-[11.5px] font-normal cursor-pointer flex-1">
                    {icon}{label}
                  </Label>
                  <Eye className={`h-3 w-3 shrink-0 ${layers[key] ? "text-cyan-300" : "text-muted-foreground/40"}`} />
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Depth slicing" subtitle="camera-independent clipping sweep">
            <div className="space-y-3">
              <Slider
                value={[slicePct]}
                min={0}
                max={100}
                step={1}
                onValueChange={(v) => setSlicePct(Array.isArray(v) ? (v[0] ?? 100) : 100)}
                aria-label="Depth slice percentage"
              />
              <div className="flex items-baseline justify-between">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1"><Slice className="h-3 w-3" /> Cut at</p>
                <p className="mono-num text-sm font-semibold">{slicePct}% · {fmtNum(thresholdMd)} m <span className="text-muted-foreground font-normal">({fmtNum(mToFt(thresholdMd))} ft)</span></p>
              </div>
              <Button size="sm" variant="ghost" className="w-full h-7 text-[11px]" onClick={() => setSlicePct(100)}>Show full section</Button>
              <p className="text-[10px] text-muted-foreground leading-relaxed">
                Trajectories are re-ranged above the cut so deeper rows vanish progressively — horizons and hazard columns follow.
              </p>
            </div>
          </Panel>

          <div className="rounded-xl border border-dashed border-border/60 px-3.5 py-2.5 text-[10px] text-muted-foreground leading-relaxed flex gap-2">
            <Info className="h-3 w-3 shrink-0 mt-0.5" />
            Trajectories are procedural idealisations (VERTICAL / J / S / HORIZONTAL families) coloured by historical risk posture over the {DEMO_DATA_NOTICE.toLowerCase()}
          </div>
        </div>
      </div>
    </div>
  );

  function mapPlannedLabel(): string {
    return recordsRef.current.find((r) => r.planned)?.well.code ?? "W-501";
  }
}
