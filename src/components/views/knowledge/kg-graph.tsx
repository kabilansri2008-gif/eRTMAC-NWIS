"use client";

import * as React from "react";
import {
  Maximize2, Minus, Plus, RotateCcw, Network, ArrowUpRight, MousePointerClick,
} from "lucide-react";
import { PageHeader, Panel, StateBlock, AILabel, RiskChip } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { CHART_COLORS, EVENT_LABELS, DEMO_DATA_NOTICE, AI_DISCLAIMER } from "@/lib/constants";

// ---------------- data shapes ----------------

interface TopSimRow { offsetCode: string; overall: number; rank: number }
interface FormationLite {
  id: string; name: string; colorHex: string; riskScore: number; severity: string;
  typicalTopM: number; typicalBottomM: number; lithology: string;
}
interface ZoneRow {
  id: string; fieldCode: string; formationName: string | null; riskType: string; severity: string;
  probability: number; confidence: number; depthFromM: number; depthToM: number;
  evidenceWellCodes: string[]; evidenceCount: number; description: string;
}
interface LessonLite {
  id: string; title: string; category: string; fieldCode: string | null;
  depthFromM: number | null; depthToM: number | null; confidence: number;
}

// ---------------- graph model ----------------

interface KGNode {
  id: string; layer: number; label: string; sub?: string; initial: string;
  kind: "FIELD" | "WELL" | "FORMATION" | "BAND" | "TYPE" | "PROBLEM" | "LESSON";
  meta: Array<[string, string]>;
  href?: string | null;
}
interface KGEdge { from: string; to: string }

const BANDS: Array<[number, number]> = [[2400, 2800], [2800, 3200], [3200, 3600]];
const LAYER_NAMES = ["Field", "Analog Wells", "Formation", "Depth Band", "Event Type", "Problem Zone", "Lessons"];
const NODE_R = 24;
const COL_X = [80, 250, 420, 590, 765, 955, 1145];
const SVG_W = 1230;

function overlaps(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return Math.max(aFrom, bFrom) <= Math.min(aTo, bTo);
}

export function KnowledgeGraph({ onOpenLessons }: { onOpenLessons?: () => void }) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [graph, setGraph] = React.useState<{ columns: KGNode[][]; edges: KGEdge[] } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [stats, formationsRes, zonesRes, lessonsRes] = await Promise.all([
          api.get<{ topSimilar: TopSimRow[] }>("/api/wells/stats"),
          api.get<{ formations: FormationLite[] }>("/api/formations"),
          api.get<{ zones: ZoneRow[] }>("/api/risk-zones?fieldCode=FIELD_ALPHA"),
          api.get<{ lessons: LessonLite[] }>("/api/lessons"),
        ]);
        if (cancelled) return;

        const wells = stats.topSimilar.slice(0, 8).map((s) => s.offsetCode);
        const formations = formationsRes.formations ?? [];
        const zones = [...(zonesRes.zones ?? [])].sort((a, b) => a.depthFromM - b.depthFromM || a.riskType.localeCompare(b.riskType));
        const lessons = lessonsRes.lessons ?? [];

        // --- Layer 0 : field ---
        const columns: KGNode[][] = [];
        const fieldNode: KGNode = {
          id: "K:F", layer: 0, kind: "FIELD", label: "Field Alpha", sub: "W-501 program", initial: "FA",
          meta: [
            ["Field code", "FIELD_ALPHA"],
            ["Operator", "eRTMAC Energy"],
            ["Baseline planned well", "W-501"],
          ],
          href: "/app/well-map",
        };
        columns.push([fieldNode]);

        // --- Layer 1 : wells ---
        const wellNodes: KGNode[] = wells.map((code) => {
          const sim = stats.topSimilar.find((t) => t.offsetCode === code);
          return {
            id: `K:W:${code}`, layer: 1, kind: "WELL", label: code, sub: sim ? `${Math.round(sim.overall)}% sim` : undefined,
            initial: code.split("-")[1] ?? code.slice(-2),
            meta: [
              ["Well", code],
              ...(sim ? [["Overall similarity", `${Math.round(sim.overall)}%`], ["Engine rank", `#${sim.rank}`]] as Array<[string, string]> : []),
            ],
            href: `/app/well-intelligence?well=${code}`,
          };
        });
        columns.push(wellNodes);

        // --- Layer 2 : formations touched by Field Alpha zones ---
        const zoneFormations = [...new Set(zones.map((z) => z.formationName).filter((n): n is string => !!n))];
        let picked = formations.filter((f) => zoneFormations.includes(f.name)).slice(0, 5);
        if (picked.length === 0 && formations.length > 0) picked = [...formations].sort((a, b) => b.riskScore - a.riskScore).slice(0, 4);

        const formNodes: KGNode[] = picked.map((f) => ({
          id: `K:N:${f.name}`, layer: 2, kind: "FORMATION", label: f.name, sub: f.lithology.slice(0, 18),
          initial: f.name.slice(0, 2).toUpperCase(),
          meta: [
            ["Formation", f.name], ["Lithology", f.lithology],
            ["Interval", `${Math.round(f.typicalTopM)}–${Math.round(f.typicalBottomM)} m MD`],
            ["Risk score", `${Math.round(f.riskScore * 100)}% (${f.severity})`],
          ],
          href: "/app/well-intelligence",
        }));
        columns.push(formNodes);

        // --- Layer 3 : fixed depth bands ---
        const bandNodes: KGNode[] = BANDS.map(([a, b]) => ({
          id: `K:D:${a}`, layer: 3, kind: "BAND", label: `${a}–${b} m`, sub: "watch band", initial: String(Math.round(a / 400)),
          meta: [["Depth band", `${a}–${b} m MD`], ["Role", "clustering window for hazards"]],
        }));
        columns.push(bandNodes);

        // --- Layer 4 : event types seen in zones ---
        const typeList = [...new Set(zones.map((z) => z.riskType))];
        const typeNodes: KGNode[] = typeList.map((t) => ({
          id: `K:T:${t}`, layer: 4, kind: "TYPE", label: EVENT_LABELS[t] ?? t, sub: `${zones.filter((z) => z.riskType === t).length} zone(s)`,
          initial: (EVENT_LABELS[t] ?? t).slice(0, 1),
          meta: [["Event / risk type", EVENT_LABELS[t] ?? t]],
          href: "/app/risk-intelligence",
        }));
        columns.push(typeNodes);

        // --- Layer 5 : individual problem zones ---
        const problemNodes: KGNode[] = zones.map((z) => ({
          id: `K:P:${z.id}`, layer: 5, kind: "PROBLEM",
          label: `${(EVENT_LABELS[z.riskType] ?? z.riskType).replace("High Formation Pressure", "High Pressure")} · ${z.depthFromM}–${z.depthToM}`,
          sub: z.severity.toLowerCase(), initial: "!",
          meta: [
            ["Registered problem", `${EVENT_LABELS[z.riskType] ?? z.riskType}`],
            ["Window", `${z.depthFromM}–${z.depthToM} m MD`],
            ["Severity", z.severity],
            ["Probability", `${Math.round(z.probability * 100)}%`],
            ["Confidence", `${z.confidence}%`],
            ["Evidence wells", z.evidenceWellCodes.join(", ") || "—"],
            ["Description", z.description],
          ],
          href: "/app/risk-intelligence",
        }));
        columns.push(problemNodes);

        // --- Layer 6 : lessons linked by category (+field match) ---
        const lessonByZone = new Map<string, LessonLite[]>();
        const usedLessons = new Set<string>();
        for (const z of zones) {
          const matched = lessons
            .filter((l) => l.category === z.riskType && (!usedLessons.has(l.id)) && (l.fieldCode == null || l.fieldCode === z.fieldCode))
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 3);
          for (const m of matched) usedLessons.add(m.id);
          lessonByZone.set(z.id, matched);
        }
        const lessonNodes: KGNode[] = [];
        for (const z of zones) {
          for (const l of lessonByZone.get(z.id) ?? []) {
            lessonNodes.push({
              id: `K:L:${l.id}`, layer: 6, kind: "LESSON",
              label: l.title.length > 34 ? `${l.title.slice(0, 33)}…` : l.title,
              sub: `${l.confidence}% conf`, initial: "L",
              meta: [["Lesson", l.title], ["Category", l.category.replace(/_/g, " ")], ["Confidence", `${l.confidence}%`]],
            });
          }
        }
        columns.push(lessonNodes);

        // --- Edges ---
        const edges: KGEdge[] = [];
        for (const w of wellNodes) edges.push({ from: "K:F", to: w.id });
        if (wellNodes.length === 0) for (const n of formNodes) edges.push({ from: "K:F", to: n.id });

        const nodeIds = new Set(columns.flat().map((n) => n.id));
        for (const w of wellNodes) {
          const code = w.label;
          for (const z of zones) {
            if (!z.evidenceWellCodes.includes(code)) continue;
            if (z.formationName && nodeIds.has(`K:N:${z.formationName}`)) edges.push({ from: w.id, to: `K:N:${z.formationName}` });
            if (problemNodes.some((p) => p.id === `K:P:${z.id}`)) edges.push({ from: w.id, to: `K:P:${z.id}` });
          }
        }
        for (const f of picked) {
          for (const [a, b] of BANDS) {
            if (overlaps(f.typicalTopM, f.typicalBottomM, a, b)) edges.push({ from: `K:N:${f.name}`, to: `K:D:${a}` });
          }
        }
        for (const z of zones) {
          for (const [a] of BANDS) {
            if (overlaps(z.depthFromM, z.depthToM, a, a + 400) && nodeIds.has(`K:T:${z.riskType}`)) {
              edges.push({ from: `K:D:${a}`, to: `K:T:${z.riskType}` });
            }
          }
          if (nodeIds.has(`K:P:${z.id}`) && nodeIds.has(`K:T:${z.riskType}`)) edges.push({ from: `K:T:${z.riskType}`, to: `K:P:${z.id}` });
          for (const l of lessonByZone.get(z.id) ?? []) {
            if (nodeIds.has(`K:L:${l.id}`)) edges.push({ from: `K:P:${z.id}`, to: `K:L:${l.id}` });
          }
        }

        setGraph({ columns, edges });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to assemble knowledge graph.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const layout = React.useMemo(() => {
    if (!graph) return null;
    const rows = Math.max(...graph.columns.map((c) => c.length), 1);
    const h = Math.max(420, rows * 74 + 60);
    const pos = new Map<string, { x: number; y: number }>();
    graph.columns.forEach((col, li) => {
      col.forEach((node, i) => {
        pos.set(node.id, { x: COL_X[li], y: 34 + ((i + 0.5) * (h - 56)) / Math.max(col.length, 1) });
      });
    });
    return { pos, h };
  }, [graph]);

  const selNode = React.useMemo(() => {
    if (!graph || !selected) return null;
    return graph.columns.flat().find((n) => n.id === selected) ?? null;
  }, [graph, selected]);

  const isConnected = React.useCallback((edge: KGEdge) =>
    selected != null && (edge.from === selected || edge.to === selected), [selected]);

  const degree = React.useMemo(() => {
    const map = new Map<string, number>();
    if (!graph) return map;
    for (const e of graph.edges) {
      map.set(e.from, (map.get(e.from) ?? 0) + 1);
      map.set(e.to, (map.get(e.to) ?? 0) + 1);
    }
    return map;
  }, [graph]);

  function bezier(x1: number, y1: number, x2: number, y2: number): string {
    const dx = (x2 - x1) * 0.45;
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title="Knowledge Graph"
        description="Layered projection linking Field Alpha analogs to formations, hazard bands, registered problems and curated lessons."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Knowledge Base", href: "#/app/knowledge-base" }, { label: "Knowledge Graph" }]}
        actions={<AILabel kind="HISTORICAL_DATA" />}
      />

      <Panel
        title="Illustrative knowledge-graph projection"
        subtitle="Field → Analog Wells → Formations → Depth Bands → Event Types → Problems → Lessons"
        dense
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}><Minus className="h-3.5 w-3.5" /></Button>
            <span className="mono-num text-[10px] w-10 text-center text-muted-foreground">{Math.round(zoom * 100)}%</span>
            <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}><Plus className="h-3.5 w-3.5" /></Button>
            <Button variant="ghost" size="sm" className="text-[11px]" onClick={() => { setZoom(1); setSelected(null); }}><RotateCcw className="h-3 w-3 mr-1" />Reset</Button>
          </div>
        }
      >
        {loading ? (
          <div className="p-4"><StateBlock kind="loading" /></div>
        ) : error ? (
          <div className="p-4">
            <StateBlock kind="error" title="Graph failed to build" message={error}
              action={<Button variant="outline" size="sm" onClick={() => window.location.reload()}>Reload</Button>} />
          </div>
        ) : !layout || !graph ? (
          <div className="p-4"><StateBlock kind="empty" title="No graph data" /></div>
        ) : (
          <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-0">
            {/* pan surface */}
            <div className="overflow-auto scrollbar-thin p-3 max-h-[620px]" aria-label="Pan by scrolling; click nodes to trace connections">
              <svg
                role="img"
                aria-label={`Knowledge graph with ${graph.columns.flat().length} nodes and ${graph.edges.length} connections`}
                viewBox={`0 0 ${SVG_W} ${layout.h}`}
                width={SVG_W * zoom}
                height={layout.h * zoom}
                style={{ display: "block", minWidth: "100%", maxWidth: "none" }}
                onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
              >
                {/* layer captions */}
                {COL_X.map((x, i) => (
                  <text key={i} x={x} y={16} textAnchor="middle" fontSize={9.5} fill="rgb(148 163 184)" letterSpacing={1.5}>
                    {LAYER_NAMES[i]?.toUpperCase()}
                  </text>
                ))}

                {/* edges */}
                {graph.edges.map((e, i) => {
                  const a = layout.pos.get(e.from); const b = layout.pos.get(e.to);
                  if (!a || !b) return null;
                  const hot = isConnected(e);
                  return (
                    <path
                      key={`${e.from}->${e.to}-${i}`}
                      d={bezier(a.x + NODE_R, a.y, b.x - NODE_R, b.y)}
                      fill="none"
                      stroke={hot ? "#22d3eeaa" : "#22d3ee33"}
                      strokeWidth={hot ? 2 : 1}
                    />
                  );
                })}

                {/* nodes */}
                {graph.columns.map((col) =>
                  col.map((node) => {
                    const p = layout.pos.get(node.id);
                    if (!p) return null;
                    const layerColor = CHART_COLORS[node.layer % CHART_COLORS.length];
                    const active = selected === node.id;
                    const adjacent = selected != null && graph.edges.some((e) =>
                      (e.from === selected && e.to === node.id) || (e.to === selected && e.from === node.id));
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${p.x},${p.y})`}
                        onClick={(ev) => { ev.stopPropagation(); setSelected(active ? null : node.id); }}
                        className="cursor-pointer"
                        tabIndex={0}
                        role="button"
                        aria-label={`${LAYER_NAMES[node.layer]}: ${node.label}`}
                        onKeyDown={(ev) => { if (ev.key === "Enter") setSelected(active ? null : node.id); }}
                        opacity={selected && !active && !adjacent ? 0.42 : 1}
                      >
                        {active && <circle r={NODE_R + 6} fill="none" stroke="#22d3eeaa" strokeWidth={1.4} strokeDasharray="3 3" />}
                        <circle
                          r={NODE_R}
                          fill="oklch(0.28 0.03 253 / 62%)"
                          stroke={layerColor}
                          strokeWidth={active || adjacent ? 2.4 : 1.4}
                          strokeOpacity={adjacent ? 0.95 : 0.75}
                          className="backdrop-blur"
                        />
                        <text textAnchor="middle" dy="4.5" fontSize={11} fontWeight={700} fill={layerColor}>{node.initial}</text>
                        <text textAnchor="middle" y={NODE_R + 13} fontSize={9.8} fill="rgba(226,232,240,0.92)">
                          {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                        </text>
                        {node.sub && (
                          <text textAnchor="middle" y={NODE_R + 23} fontSize={8.4} fill="rgb(148 163 184)">{node.sub}</text>
                        )}
                        {(degree.get(node.id) ?? 0) > 0 && (
                          <circle cx={NODE_R - 3} cy={-NODE_R + 3} r={5} fill={layerColor} opacity={0.85}>
                            <title>{degree.get(node.id)} connection(s)</title>
                          </circle>
                        )}
                      </g>
                    );
                  }),
                )}
              </svg>
            </div>

            {/* details side panel */}
            <aside className="border-t xl:border-t-0 xl:border-l border-border/60 p-4 bg-secondary/20 max-h-[620px] overflow-y-auto scrollbar-thin fade-up" key={selected ?? "hint"}>
              {!selNode ? (
                <div className="h-full flex flex-col items-start gap-3 justify-center py-8">
                  <MousePointerClick className="h-7 w-7 text-cyan-300/70" />
                  <p className="text-xs font-medium">Inspect a node</p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Click any circle to highlight its connected paths and open its detail card here — wells, formations, bands, event types, registered problems and lessons are all live-backed by the API layer.
                  </p>
                  <p className="text-[10px] text-muted-foreground/80 mt-2 leading-relaxed">{DEMO_DATA_NOTICE}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[9px] uppercase tracking-wide" style={{ background: `${CHART_COLORS[selNode.layer % CHART_COLORS.length]}1c`, color: CHART_COLORS[selNode.layer % CHART_COLORS.length], borderColor: "transparent" }}>
                      {LAYER_NAMES[selNode.layer]}
                    </Badge>
                    {(degree.get(selNode.id) ?? 0) > 0 && <span className="ml-auto mono-num text-[10px] text-muted-foreground">{degree.get(selNode.id)} links</span>}
                  </div>
                  <h3 className="text-sm font-semibold leading-snug">{selNode.kind === "WELL" ? selNode.label : selNode.label}</h3>

                  <dl className="space-y-1.5 text-[11px]">
                    {selNode.meta.map(([k, v]) => (
                      <div key={k} className="flex gap-2 items-start">
                        <dt className="text-muted-foreground shrink-0 min-w-[86px]">{k}</dt>
                        <dd className={k === "Description" ? "leading-relaxed text-foreground/85" : "mono-num"}>{v}</dd>
                      </div>
                    ))}
                  </dl>

                  {selNode.kind === "PROBLEM" && (() => {
                    const sev = selNode.meta.find(([k]) => k === "Severity")?.[1];
                    return sev ? <RiskChip level={sev} /> : null;
                  })()}

                  <div className="pt-1 space-y-2">
                    {selNode.href && (
                      <Button size="sm" className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
                        onClick={() => navigateTo(selNode.href!)}>
                        Open linked view <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
                      </Button>
                    )}
                    {selNode.kind === "LESSON" && onOpenLessons && (
                      <Button size="sm" variant="outline" className="w-full" onClick={onOpenLessons}>
                        <Network className="h-3.5 w-3.5 mr-1" /> View in Lessons tab
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="w-full text-[11px]" onClick={() => setSelected(null)}>Clear selection</Button>
                  </div>
                  <p className="text-[9px] text-muted-foreground/80 leading-relaxed">{AI_DISCLAIMER}</p>
                </div>
              )}
            </aside>
          </div>
        )}
      </Panel>

      <p className="text-[10px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-2">
        <span className="inline-flex items-center gap-1"><Maximize2 className="h-3 w-3" /> Illustrative layered projection of live workspace entities ({DEMO_DATA_NOTICE.split("—")[0].trim()}).</span>
        <span>Built from /api/wells/stats + /api/formations + /api/risk-zones + /api/lessons.</span>
      </p>
    </div>
  );
}
