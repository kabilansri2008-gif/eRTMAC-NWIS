"use client";

import * as React from "react";
import { Layers3, Radar, BookOpenCheck, Network, Sparkles, MessagesSquare } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { navigateTo, useHashRoute } from "@/components/shared/router";
import { FormationsPanel } from "./knowledge/formations-panel";
import { EventsExplorer } from "./knowledge/events-explorer";
import { LessonsPanel } from "./knowledge/lessons-panel";
import { KnowledgeGraph } from "./knowledge/kg-graph";
import { SemanticSearch } from "./knowledge/rag-search";

const TAB_KEYS = ["formations", "events", "lessons", "graph", "search"] as const;
type TabKey = (typeof TAB_KEYS)[number];

const TAB_META: Record<TabKey, { label: string; icon: React.ReactNode }> = {
  formations: { label: "Formations", icon: <Layers3 className="h-3.5 w-3.5" /> },
  events: { label: "Events Explorer", icon: <Radar className="h-3.5 w-3.5" /> },
  lessons: { label: "Lessons Learned", icon: <BookOpenCheck className="h-3.5 w-3.5" /> },
  graph: { label: "Knowledge Graph", icon: <Network className="h-3.5 w-3.5" /> },
  search: { label: "Semantic Search", icon: <Sparkles className="h-3.5 w-3.5" /> },
};

export default function KnowledgeBaseView() {
  const [route] = useHashRoute();

  // deep-linkable tab state (?tab=events …); unknown or missing -> formations
  const rawTab = route.query.get("tab");
  const active: TabKey = TAB_KEYS.includes(rawTab as TabKey) ? (rawTab as TabKey) : "formations";

  const switchTab = React.useCallback((key: TabKey) => {
    navigateTo(key === "formations" ? "/app/knowledge-base" : `/app/knowledge-base?tab=${key}`);
  }, []);

  return (
    <div className="space-y-3 fade-up">
      {/* workspace ribbon */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
        <Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Demo / Synthetic Dataset</Badge>
        <p className="text-[11px] text-muted-foreground">
          Unified knowledge surface: stratigraphy, incident forensics, curated lessons, entity graph and semantic retrieval over the indexed well corpus.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto shrink-0"
          onClick={() => navigateTo("/app/ai-assistant")}
        >
          <MessagesSquare className="h-3.5 w-3.5 mr-1.5" /> Ask the Assistant
        </Button>
      </div>

      <Tabs value={active} onValueChange={(v) => switchTab(v as TabKey)} className="gap-4">
        <div className="overflow-x-auto scrollbar-thin pb-1">
          <TabsList className="h-9 min-w-max">
            {TAB_KEYS.map((k) => (
              <TabsTrigger key={k} value={k} className="text-xs px-3 gap-1.5" aria-label={`${TAB_META[k].label} tab`}>
                {TAB_META[k].icon}
                {TAB_META[k].label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="formations" className="mt-1 outline-none">
          <FormationsPanel />
        </TabsContent>
        <TabsContent value="events" className="mt-1 outline-none">
          <EventsExplorer />
        </TabsContent>
        <TabsContent value="lessons" className="mt-1 outline-none">
          <LessonsPanel />
        </TabsContent>
        <TabsContent value="graph" className="mt-1 outline-none">
          <KnowledgeGraph onOpenLessons={() => switchTab("lessons")} />
        </TabsContent>
        <TabsContent value="search" className="mt-1 outline-none">
          <SemanticSearch />
        </TabsContent>
      </Tabs>
    </div>
  );
}
