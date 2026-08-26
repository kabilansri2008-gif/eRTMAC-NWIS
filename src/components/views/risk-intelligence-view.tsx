"use client";

import * as React from "react";
import {
  BrainCircuit, MoveVertical, Layers, Grid3X3, ShieldAlert,
} from "lucide-react";
import { PageHeader } from "@/components/shared/ui-kit";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useApp } from "@/lib/store";
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import { PredictionsTab } from "@/components/views/risk/predictions-tab";
import { DepthTimelineTab } from "@/components/views/risk/depth-timeline-tab";
import { FormationsTab } from "@/components/views/risk/formations-tab";
import { HeatmapTab } from "@/components/views/risk/heatmap-tab";

type TabKey = "predictions" | "depth-timeline" | "formations" | "heatmap";

export default function RiskIntelligenceView() {
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const user = useApp((s) => s.user);
  const [tab, setTab] = React.useState<TabKey>("predictions");

  // Server enforces refresh rights; we only surface the button for roles allowed to trigger recompute.
  const canRefresh = user?.role === "DRILLING_ENGINEER" || user?.role === "ADMIN";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Risk Intelligence"
        description={`Explainable risk forecasts, depth hazard bands and formation analytics for planned well ${plannedWellCode} — every score traceable to documented offset-well history.`}
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Risk Intelligence" }]}
        actions={<AILabelBadge />}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <TabsList className="h-auto flex-wrap bg-secondary/45 border border-border/60 backdrop-blur p-1 gap-1">
          <TabsTrigger value="predictions" className="gap-1.5 text-xs px-3.5 h-8 data-[state=active]:bg-cyan-400/15 data-[state=active]:text-cyan-100">
            <BrainCircuit className="h-3.5 w-3.5" /> Predictions
          </TabsTrigger>
          <TabsTrigger value="depth-timeline" className="gap-1.5 text-xs px-3.5 h-8 data-[state=active]:bg-cyan-400/15 data-[state=active]:text-cyan-100">
            <MoveVertical className="h-3.5 w-3.5" /> Depth Timeline
          </TabsTrigger>
          <TabsTrigger value="formations" className="gap-1.5 text-xs px-3.5 h-8 data-[state=active]:bg-cyan-400/15 data-[state=active]:text-cyan-100">
            <Layers className="h-3.5 w-3.5" /> Formation Analysis
          </TabsTrigger>
          <TabsTrigger value="heatmap" className="gap-1.5 text-xs px-3.5 h-8 data-[state=active]:bg-cyan-400/15 data-[state=active]:text-cyan-100">
            <Grid3X3 className="h-3.5 w-3.5" /> Heatmap
          </TabsTrigger>
        </TabsList>

        <TabsContent value="predictions" className="mt-4">
          <PredictionsTab plannedWellCode={plannedWellCode} canRefresh={canRefresh} />
        </TabsContent>
        <TabsContent value="depth-timeline" className="mt-4">
          <DepthTimelineTab plannedWellCode={plannedWellCode} />
        </TabsContent>
        <TabsContent value="formations" className="mt-4">
          <FormationsTab />
        </TabsContent>
        <TabsContent value="heatmap" className="mt-4">
          <HeatmapTab />
        </TabsContent>
      </Tabs>

      <footer className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed flex gap-2">
        <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground/70" />
        <span>{DEMO_DATA_NOTICE} {AI_DISCLAIMER}</span>
      </footer>
    </div>
  );
}

function AILabelBadge() {
  // page-level provenance stamp
  return (
    <span className="ai-label prediction no-print">
      <ShieldAlert className="h-3 w-3" aria-hidden />
      PREDICTION SUITE · REVIEW REQUIRED
    </span>
  );
}
