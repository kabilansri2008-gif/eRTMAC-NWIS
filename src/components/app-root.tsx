"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { AuthProvider, useAuth } from "@/components/auth/auth-context";
import { useHashRoute } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar, GlobalSearchDialog } from "@/components/shell/topbar";
import { Landing } from "@/components/landing/landing";
import { AuthScreen } from "@/components/auth/screens";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Bot } from "lucide-react";
import { StateBlock } from "@/components/shared/ui-kit";

// ---- View registry: each module owns exactly one file; agents may extend their own only ----
const viewLoader = (importer: () => Promise<any>) =>
  dynamic(importer, {
    ssr: false,
    loading: () => <div className="p-6"><StateBlock kind="loading" /></div>,
  });

const DashboardView = viewLoader(() => import("@/components/views/dashboard-view"));
const WellIntelligenceView = viewLoader(() => import("@/components/views/well-intelligence-view"));
const WellMapView = viewLoader(() => import("@/components/views/well-map-view"));
const OffsetWellsView = viewLoader(() => import("@/components/views/offset-wells-view"));
const AntiCollisionView = viewLoader(() => import("@/components/views/anti-collision-view"));
const BenchmarkingView = viewLoader(() => import("@/components/views/benchmarking-view"));
const ProgramsView = viewLoader(() => import("@/components/views/programs-view"));
const CostEstimatorView = viewLoader(() => import("@/components/views/cost-estimator-view"));
const RiskIntelligenceView = viewLoader(() => import("@/components/views/risk-intelligence-view"));
const DrillingAnalyticsView = viewLoader(() => import("@/components/views/drilling-analytics-view"));
const KnowledgeBaseView = viewLoader(() => import("@/components/views/knowledge-base-view"));
const AiAssistantView = viewLoader(() => import("@/components/views/ai-assistant-view"));
const ReportsView = viewLoader(() => import("@/components/views/reports-view"));
const DataManagementView = viewLoader(() => import("@/components/views/data-management-view"));
const ScenariosView = viewLoader(() => import("@/components/views/scenarios-view"));
const Visualization3DView = viewLoader(() => import("@/components/views/visualization-3d-view"));
const AlertsView = viewLoader(() => import("@/components/views/alerts-view"));
const ModelIntelligenceView = viewLoader(() => import("@/components/views/model-intelligence-view"));
const SettingsView = viewLoader(() => import("@/components/views/settings-view"));
const AdminView = viewLoader(() => import("@/components/views/admin-view"));

const ROUTE_VIEWS: Record<string, React.ComponentType> = {
  dashboard: DashboardView,
  "well-intelligence": WellIntelligenceView,
  "well-map": WellMapView,
  "offset-wells": OffsetWellsView,
  "anti-collision": AntiCollisionView,
  benchmarking: BenchmarkingView,
  programs: ProgramsView,
  "cost-estimator": CostEstimatorView,
  "risk-intelligence": RiskIntelligenceView,
  "drilling-analytics": DrillingAnalyticsView,
  "knowledge-base": KnowledgeBaseView,
  "ai-assistant": AiAssistantView,
  reports: ReportsView,
  "data-management": DataManagementView,
  scenarios: ScenariosView,
  "visualization-3d": Visualization3DView,
  alerts: AlertsView,
  "model-intelligence": ModelIntelligenceView,
  settings: SettingsView,
  admin: AdminView,
};

function AppInner() {
  const [route, navigate] = useHashRoute();
  const auth = useAuth();
  const user = useApp((s) => s.user);
  const assistantOpen = useApp((s) => s.assistantOpen);
  const setAssistantOpen = useApp((s) => s.setAssistantOpen);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [unreadAlerts, setUnreadAlerts] = React.useState(0);

  // ---- Keyboard shortcut Ctrl/Cmd+K
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // alert badge count
  React.useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () =>
      fetch("/api/alerts?unread=1")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => alive && d && setUnreadAlerts(d.unread ?? 0))
        .catch(() => undefined);
    load();
    const iv = setInterval(load, 30000);
    return () => { alive = false; clearInterval(iv); };
  }, [user, route.raw]);

  const seg0 = route.path[0] ?? "";

  // ---------- landing ----------
  if (!seg0 && !user) return <Landing onExplore={() => navigate("/login")} onDemo={() => navigate("/login")} />;

  // ---------- auth screens ----------
  if ((seg0 === "login" || seg0 === "register" || seg0 === "forgot" || seg0 === "reset") && !user) {
    return <AuthScreen screen={seg0 as "login"} />;
  }

  if (!seg0 && user) navigate("/app/dashboard");

  // ---------- loading / guard ----------
  if (auth.loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <StateBlock kind="loading" className="w-72" />
      </div>
    );
  }
  if (!user) {
    // not signed-in hitting protected hash → login
    return (
      <div ref={(el) => { void el; setTimeout(() => navigate("/login"), 0); }}>
        <AuthScreen screen="login" />
      </div>
    );
  }

  // ---------- application shell ----------
  const basePath = `/app/${route.path[1] ?? "dashboard"}`;
  const key = route.path[1] ?? "dashboard";
  const View = ROUTE_VIEWS[key] ?? ROUTE_VIEWS.dashboard;

  return (
    <div className="flex min-h-screen">
      {/* Mobile sidebar */}
      <MobileSidebar activeRoute={basePath} onNavigate={navigate} unreadAlerts={unreadAlerts} />
      <DesktopSidebarWrapper activeRoute={basePath} onNavigate={navigate} unreadAlerts={unreadAlerts} />

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar onOpenSearch={() => setSearchOpen(true)} />
        <main className="flex-1 px-4 sm:px-6 py-5 w-full max-w-[1800px] mx-auto">
          <View key={key + "?" + route.query.toString()} />
        </main>
        <footer className="mt-auto border-t border-border/60 px-6 py-2.5 no-print">
          <div className="max-w-[1768px] mx-auto flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
            <span>eRTMAC-NWIS · Nearby Wells Intelligence System</span>
            <span className="hidden sm:inline">AI-generated insights are decision-support information and must be reviewed by qualified drilling professionals. Predictions are not guarantees.</span>
            <span>Demo / Synthetic Dataset</span>
          </div>
        </footer>
      </div>

      {/* Floating AI quick chat */}
      <Sheet open={assistantOpen} onOpenChange={setAssistantOpen}>
        <SheetContent side="right" className="p-0 w-full sm:max-w-lg bg-background border-l border-border">
          <SheetHeaderCustom onClose={() => setAssistantOpen(false)} />
          <div className="h-[calc(100%-52px)]">
            <QuickChat />
          </div>
        </SheetContent>
      </Sheet>

      <GlobalSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}

function SheetHeaderCustom({ onClose }: { onClose: () => void }) {
  return (
    <div className="h-[52px] px-4 border-b border-border/70 flex items-center gap-2 shrink-0">
      <Bot className="h-4 w-4 text-cyan-300" />
      <p className="text-sm font-semibold">NWIS Drilling Assistant</p>
      <button onClick={onClose} className="ml-auto text-xs text-muted-foreground hover:text-foreground transition-colors" aria-label="Close assistant">Close</button>
    </div>
  );
}

const QuickChat = dynamic(() => import("@/components/views/ai-assistant-view").then((m) => m.ChatPanel), {
  ssr: false,
  loading: () => <StateBlock kind="loading" className="p-4" />,
});

function DesktopSidebarWrapper({ activeRoute, onNavigate, unreadAlerts }: { activeRoute: string; onNavigate: (r: string) => void; unreadAlerts: number }) {
  return (
    <div className="hidden md:block sticky top-0 h-screen">
      <Sidebar activeRoute={activeRoute} onNavigate={onNavigate} unreadAlerts={unreadAlerts} />
    </div>
  );
}

function MobileSidebar({ activeRoute, onNavigate, unreadAlerts }: { activeRoute: string; onNavigate: (r: string) => void; unreadAlerts: number }) {
  const [open, setOpen] = React.useState(false);
  // expose hamburger through topbar replacement on small screens
  React.useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("nwis:open-sidebar", handler);
    return () => window.removeEventListener("nwis:open-sidebar", handler);
  }, []);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="left" className="p-0 border-r border-border w-[260px]" aria-label="Navigation menu">
        <Sidebar
          activeRoute={activeRoute}
          unreadAlerts={unreadAlerts}
          onNavigate={(r) => { setOpen(false); onNavigate(r); }}
        />
      </SheetContent>
    </Sheet>
  );
}

export default function AppRoot() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  );
}
