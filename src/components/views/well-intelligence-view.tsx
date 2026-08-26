"use client";

/** Well Intelligence — master-detail well profile explorer. Task 7-a. */

import * as React from "react";
import { toast } from "sonner";
import {
  Activity, ChevronDown, Clock3, Compass, FileStack, RefreshCw, Search, ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader, Panel, StatCard, RiskChip, StateBlock } from "@/components/shared/ui-kit";
import { api, fmtNum, fmtHours } from "@/components/shared/api";
import { useHashRoute, navigateTo } from "@/components/shared/router";
import { DEMO_DATA_NOTICE } from "@/lib/constants";
import type { WellListItem } from "./wells/shared";
import { WI_TAB_ORDER, WI_TAB_LABELS, sanitizeTab, riskDotTone, isPlannedWell } from "./wells/shared";
import {
  OverviewTab, TrajectoryTab, ParamsTab, MudPressureTab, CasingBitsTab,
  EventsTab, NptTab, DocumentsTab, LessonsTab, RiskTab, type WiPayload,
} from "./wells/intel-tabs";

export default function WellIntelligenceView() {
  const [route] = useHashRoute();
  const initialWell = React.useMemo(() => (route.query.get("well") ?? "").toUpperCase(), [route.query]);
  const initialTab = React.useMemo(() => sanitizeTab(route.query.get("tab")), [route.query]);

  const [wells, setWells] = React.useState<WellListItem[] | null>(null);
  const [listError, setListError] = React.useState<string | null>(null);

  const [selected, setSelected] = React.useState<string | null>(() => initialWell || null);
  const [tab, setTab] = React.useState<string>(initialTab);

  const [data, setData] = React.useState<WiPayload | null>(null);
  const [loadingProfile, setLoadingProfile] = React.useState(false);
  const [profileError, setProfileError] = React.useState<string | null>(null);

  // ---- well list (rail source)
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

  // ---- full profile for selected well
  React.useEffect(() => {
    let alive = true;
    setData(null);
    setProfileError(null);
    if (!selected) {
      setLoadingProfile(false);
      return () => { alive = false; };
    }
    setLoadingProfile(true);
    api.get<WiPayload>(`/api/wells/${encodeURIComponent(selected)}`)
      .then((res) => {
        if (!alive) return;
        setData(res);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : "Failed to load the well profile.";
        setProfileError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (alive) setLoadingProfile(false);
      });
    return () => { alive = false; };
  }, [selected]);

  const pickWell = React.useCallback((code: string) => {
    setSelected((cur) => (cur === code ? cur : code));
  }, []);

  const profile = data?.profile ?? null;

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Well Intelligence"
        description={profile
          ? `${profile.code} · ${profile.name} — full drilling profile across ${profile.fieldName}.`
          : "Master-detail explorer for every indexed offset and planned well. Pick a well to load its complete intelligence profile."}
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Well Intelligence" }]}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadList()} disabled={!wells && !listError}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh index
            </Button>
            <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" onClick={() => navigateTo("/app/offset-wells")}>
              <Compass className="h-4 w-4 mr-1.5" /> Offset Finder
            </Button>
          </>
        }
      />

      {/* Mobile searchable dropdown (replaces left rail on small screens) */}
      <div className="lg:hidden">
        <WellMobilePicker wells={wells} error={listError} selected={selected} onPick={pickWell} />
      </div>

      <div className="grid lg:grid-cols-[250px_minmax(0,1fr)] gap-4 items-start">
        {/* Desktop rail */}
        <aside className="hidden lg:block sticky top-[76px]" aria-label="Well list">
          <WellRail wells={wells} error={listError} selected={selected} onPick={pickWell} />
        </aside>

        {/* Detail column */}
        <section className="min-w-0 space-y-4">
          {!selected && (
            <StateBlock
              kind="empty"
              title="Select a well"
              message="Choose a well from the list to load its trajectory, parameters, events, NPT, documents, lessons and risk context."
            />
          )}

          {selected && loadingProfile && !data && <DetailSkeleton code={selected} />}

          {selected && profileError && !data && (
            <StateBlock
              kind="error"
              title={`Could not load ${selected}`}
              message={profileError}
              action={<Button variant="outline" size="sm" onClick={() => pickWell(selected)}>Retry</Button>}
            />
          )}

          {data && profile && (
            <>
              {/* ---- Well header */}
              <Panel dense>
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold mono-num">{profile.code}</h2>
                        <Badge variant="secondary" className="text-[10px] font-normal">{profile.type}</Badge>
                        <Badge variant="secondary" className="text-[10px] font-normal">{profile.status}</Badge>
                        <RiskChip level={profile.riskLevel} />
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-md">{profile.name}</p>
                    </div>
                    <div className="ml-auto grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-1 text-[11px] mono-num text-muted-foreground">
                      <span><span className="opacity-60">Spud</span> {fmtDateSafe(profile.spudDate)}</span>
                      <span><span className="opacity-60">TD</span> {fmtNum(profile.tdM)} m · {fmtFt(profile.tdM)} ft</span>
                      {!isPlannedWell(profile) && profile.distanceToPlannedKm != null && (
                        <span><span className="opacity-60">→ W-501</span> {profile.distanceToPlannedKm} km</span>
                      )}
                      <span><span className="opacity-60">Field</span> {profile.fieldName}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1 border-t border-border/50">
                    <StatCard label="Events" value={fmtNum(profile.totals.events)} sub={`${fmtNum(profile.totals.highEvents)} high severity`} icon={<Activity className="h-3.5 w-3.5" />} onClick={() => setTab("events")} />
                    <StatCard label="Critical" value={fmtNum(profile.totals.criticalEvents)} sub="critical incidents" tone={profile.totals.criticalEvents > 0 ? "red" : "green"} icon={<ShieldAlert className="h-3.5 w-3.5" />} onClick={() => setTab("events")} />
                    <StatCard label="NPT Hours" value={fmtHours(profile.totals.nptHours)} sub="non-productive time" tone="amber" icon={<Clock3 className="h-3.5 w-3.5" />} onClick={() => setTab("npt")} />
                    <StatCard label="Documents" value={fmtNum(profile.totals.documents)} sub="linked artifacts" icon={<FileStack className="h-3.5 w-3.5" />} onClick={() => setTab("documents")} />
                  </div>
                </div>
              </Panel>

              {/* ---- Tabs */}
              <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="h-auto flex-wrap justify-start gap-1 w-full p-1 bg-secondary/40">
                  {WI_TAB_ORDER.map((t) => (
                    <TabsTrigger key={t} value={t} className="text-[11.5px] px-2.5 py-1 whitespace-nowrap h-7 flex-none">
                      {WI_TAB_LABELS[t]}
                    </TabsTrigger>
                  ))}
                </TabsList>

                <TabsContent value="overview" className="mt-3"><OverviewTab data={data} /></TabsContent>
                <TabsContent value="trajectory" className="mt-3"><TrajectoryTab data={data} /></TabsContent>
                <TabsContent value="params" className="mt-3"><ParamsTab data={data} /></TabsContent>
                <TabsContent value="mud" className="mt-3"><MudPressureTab data={data} /></TabsContent>
                <TabsContent value="casing" className="mt-3"><CasingBitsTab data={data} /></TabsContent>
                <TabsContent value="events" className="mt-3"><EventsTab data={data} /></TabsContent>
                <TabsContent value="npt" className="mt-3"><NptTab data={data} /></TabsContent>
                <TabsContent value="documents" className="mt-3"><DocumentsTab data={data} /></TabsContent>
                <TabsContent value="lessons" className="mt-3"><LessonsTab data={data} /></TabsContent>
                <TabsContent value="risk" className="mt-3"><RiskTab data={data} /></TabsContent>
              </Tabs>
            </>
          )}
        </section>
      </div>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- rail & picker

function matchQuery(w: WellListItem, q: string): boolean {
  if (!q) return true;
  const lq = q.toLowerCase();
  return (
    w.code.toLowerCase().includes(lq) ||
    w.name.toLowerCase().includes(lq) ||
    w.fieldName.toLowerCase().includes(lq) ||
    w.type.toLowerCase().includes(lq)
  );
}

function RailRow({ w, active, onPick }: { w: WellListItem; active: boolean; onPick: (code: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(w.code)}
      aria-current={active ? "true" : undefined}
      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors focus-visible:outline-none ${
        active ? "border-cyan-400/40 bg-cyan-400/10" : "border-transparent hover:bg-secondary/50 hover:border-border/60"
      }`}
    >
      <span className="h-2 w-2 rounded-full shrink-0" style={{ background: riskDotTone(w.riskLevel) }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={`block text-xs mono-num font-semibold ${active ? "text-cyan-200" : ""}`}>{w.code}</span>
        <span className="block text-[9.5px] text-muted-foreground truncate">{w.name}</span>
      </span>
      <span className="mono-num text-[9px] text-muted-foreground/70 shrink-0">{fmtNum(w.tdM)} m</span>
    </button>
  );
}

function WellRail({ wells, error, selected, onPick }: {
  wells: WellListItem[] | null; error: string | null; selected: string | null; onPick: (code: string) => void;
}) {
  const [query, setQuery] = React.useState("");
  const shown = React.useMemo(() => (wells ?? []).filter((w) => matchQuery(w, query)), [wells, query]);

  return (
    <Panel dense className="overflow-hidden">
      <div className="p-2.5 pb-2 border-b border-border/50">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search wells…"
            aria-label="Search well index"
            className="h-8 pl-8 text-xs bg-background/40"
          />
        </div>
        <p className="text-[9.5px] text-muted-foreground mt-1.5 px-0.5">
          {wells ? `${shown.length} of ${wells.length} wells` : "Loading index…"}
        </p>
      </div>
      <div className="max-h-[calc(100vh-220px)] overflow-y-auto scrollbar-thin p-1.5">
        {error && !wells && <StateBlock kind="error" title="Index unavailable" message={error} />}
        {shown.map((w) => (
          <RailRow key={w.id} w={w} active={w.code === selected} onPick={onPick} />
        ))}
        {wells !== null && shown.length === 0 && (
          <p className="text-center text-[11px] text-muted-foreground py-6">No wells match “{query}”.</p>
        )}
      </div>
    </Panel>
  );
}

function WellMobilePicker({ wells, error, selected, onPick }: {
  wells: WellListItem[] | null; error: string | null; selected: string | null; onPick: (code: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const shown = React.useMemo(() => (wells ?? []).filter((w) => matchQuery(w, query)), [wells, query]);
  const current = (wells ?? []).find((w) => w.code === selected);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="w-full justify-between h-9 font-normal" aria-label="Choose a well">
          <span className="flex items-center gap-2 min-w-0">
            {current ? (
              <>
                <RiskChip level={current.riskLevel} />
                <span className="mono-num text-xs font-semibold truncate">{current.code}</span>
                <span className="text-[10px] text-muted-foreground truncate hidden sm:inline">{current.name}</span>
              </>
            ) : (
              <span className="text-xs text-muted-foreground truncate">{wells ? "Select a well…" : "Loading well index…"}</span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] p-2 space-y-2" onKeyDown={(e) => e.stopPropagation()}>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search wells…"
            aria-label="Search well index"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <div className="max-h-64 overflow-y-auto scrollbar-thin space-y-0.5">
          {error && !wells && <StateBlock kind="error" title="Index unavailable" message={error} />}
          {shown.map((w) => (
            <RailRow key={w.id} w={w} active={w.code === selected} onPick={(code) => { onPick(code); setOpen(false); }} />
          ))}
          {wells !== null && shown.length === 0 && (
            <p className="text-center text-[11px] text-muted-foreground py-6">No wells match “{query}”.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- misc helpers

function DetailSkeleton({ code }: { code: string }) {
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label={`Loading profile for ${code}`}>
      <div className="glass-panel rounded-xl p-4 space-y-3">
        <Skeleton className="h-7 w-56 shimmer" />
        <Skeleton className="h-4 w-80 shimmer" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px] shimmer rounded-xl" />)}
        </div>
      </div>
      <Skeleton className="h-9 w-full shimmer rounded-lg" />
      <div className="grid md:grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-48 shimmer rounded-xl" />)}
      </div>
    </div>
  );
}

function fmtDateSafe(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 10);
}

function fmtFt(m: number): number {
  return Math.round(m * 3.28084);
}
