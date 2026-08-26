"use client";

/** Offset Wells — AI Nearby-Well Finder + Well Comparison (two tabs). Task 7-a. */

import * as React from "react";
import { toast } from "sonner";
import { GitMerge, Radar, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader, StateBlock } from "@/components/shared/ui-kit";
import { api } from "@/components/shared/api";
import { useHashRoute } from "@/components/shared/router";
import type { WellListItem } from "./wells/shared";
import { FinderTab } from "./wells/finder-tab";
import { CompareTab } from "./wells/compare-tab";

const MAX_COMPARE = 10;

export default function OffsetWellsView() {
  const [route] = useHashRoute();
  const [tab, setTab] = React.useState(() => (route.query.get("tab") === "compare" ? "compare" : "finder"));
  const [wells, setWells] = React.useState<WellListItem[] | null>(null);
  const [listError, setListError] = React.useState<string | null>(null);

  const loadList = React.useCallback(async () => {
    setListError(null);
    try {
      const res = await api.get<{ total: number; items: WellListItem[] }>("/api/wells");
      setWells(res.items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load the well index.";
      setListError(msg);
      toast.error(msg);
    }
  }, []);

  React.useEffect(() => {
    void loadList();
  }, [loadList]);

  const [compareSel, setCompareSelState] = React.useState<string[]>([]);
  const byCode = React.useMemo(() => new Map((wells ?? []).map((w) => [w.code, w])), [wells]);

  /** Cross-tab quick-add used by Finder cards ("compare +") and Compare checkboxes. */
  const toggleCompare = React.useCallback((code: string) => {
    setCompareSelState((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= MAX_COMPARE) {
        toast.info(`Comparison is limited to ${MAX_COMPARE} wells — deselect one first.`);
        return prev;
      }
      toast.success(`${code} added to comparison.`, {
        description: "Open the Well Comparison tab to see the side-by-side table.",
      });
      return [...prev, code];
    });
  }, []);

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Offset Wells"
        description="AI analog finder around any planned location plus a multi-well parameter comparison workbench."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Offset Wells" }]}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadList()} disabled={!wells && !listError}>
            <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh index
          </Button>
        }
      />

      {!wells && !listError && <StateBlock kind="loading" title="Loading well index…" />}

      {listError && !wells && (
        <StateBlock
          kind="error"
          title="Well index failed to load"
          message={listError}
          action={<Button variant="outline" size="sm" onClick={() => void loadList()}>Retry</Button>}
        />
      )}

      {wells && (
        <Tabs value={tab} onValueChange={setTab} className="gap-3">
          <TabsList className="h-auto w-full justify-start gap-1 p-1 bg-secondary/40 flex-wrap">
            <TabsTrigger value="finder" className="text-[11.5px] px-3 py-1 h-7 whitespace-nowrap">
              <Radar className="h-3.5 w-3.5 mr-1" /> Nearby Well Finder
            </TabsTrigger>
            <TabsTrigger value="compare" className="text-[11.5px] px-3 py-1 h-7 whitespace-nowrap">
              <GitMerge className="h-3.5 w-3.5 mr-1" />
              Well Comparison{compareSel.length > 0 ? ` (${compareSel.length})` : ""}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="finder" className="mt-1">
            <FinderTab byCode={byCode} onQuickCompare={toggleCompare} />
          </TabsContent>

          <TabsContent value="compare" className="mt-1">
            <CompareTab
              wells={wells}
              listError={listError}
              selected={compareSel}
              onChange={(codes) => setCompareSelState(codes)}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
