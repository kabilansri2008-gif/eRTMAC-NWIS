"use client";

import * as React from "react";
import {
  LayoutDashboard, DatabaseZap, MapPinned, Radar, ShieldAlert, LineChart,
  BookOpenText, Bot, FileText, HardDriveDownload, FlaskConical, Box,
  BellRing, BrainCircuit, Settings2, UserCog, ChevronLeft, LogOut, UserRound,
  Spline, Trophy, Layers, Calculator,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/store";

export interface NavItem {
  key: string;
  route: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  minRole?: "ADMIN" | "DRILLING_ENGINEER" | "GEOLOGIST" | "VIEWER";
}

export const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", route: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "well-intelligence", route: "/app/well-intelligence", label: "Well Intelligence", icon: DatabaseZap },
  { key: "well-map", route: "/app/well-map", label: "Well Map", icon: MapPinned },
  { key: "offset-wells", route: "/app/offset-wells", label: "Offset Wells", icon: Radar },
  { key: "anti-collision", route: "/app/anti-collision", label: "Anti-Collision", icon: Spline },
  { key: "risk-intelligence", route: "/app/risk-intelligence", label: "Risk Intelligence", icon: ShieldAlert },
  { key: "drilling-analytics", route: "/app/drilling-analytics", label: "Drilling Analytics", icon: LineChart },
  { key: "benchmarking", route: "/app/benchmarking", label: "Performance Benchmarking", icon: Trophy },
  { key: "programs", route: "/app/programs", label: "Drilling Programs", icon: Layers },
  { key: "knowledge-base", route: "/app/knowledge-base", label: "Knowledge Base", icon: BookOpenText },
  { key: "ai-assistant", route: "/app/ai-assistant", label: "AI Drilling Assistant", icon: Bot },
  { key: "reports", route: "/app/reports", label: "Reports", icon: FileText },
  { key: "data-management", route: "/app/data-management", label: "Data Management", icon: HardDriveDownload },
  { key: "scenarios", route: "/app/scenarios", label: "Scenarios", icon: FlaskConical },
  { key: "cost-estimator", route: "/app/cost-estimator", label: "Time & Cost Estimator", icon: Calculator },
  { key: "visualization-3d", route: "/app/visualization-3d", label: "3D Visualization", icon: Box },
  { key: "alerts", route: "/app/alerts", label: "Alerts", icon: BellRing },
  { key: "model-intelligence", route: "/app/model-intelligence", label: "Model Intelligence", icon: BrainCircuit },
  { key: "settings", route: "/app/settings", label: "Settings", icon: Settings2 },
];

const ROLE_RANK: Record<string, number> = { VIEWER: 1, GEOLOGIST: 2, DRILLING_ENGINEER: 3, ADMIN: 4 };

export function Sidebar({ activeRoute, onNavigate, unreadAlerts }: {
  activeRoute: string;
  onNavigate: (route: string) => void;
  unreadAlerts: number;
}) {
  const user = useApp((s) => s.user);
  const [collapsed, setCollapsed] = React.useState(false);

  const canSee = React.useCallback(
    (min?: string) => {
      if (!min) return true;
      if (!user) return false;
      return (ROLE_RANK[user.role] ?? 0) >= (ROLE_RANK[min] ?? 0);
    },
    [user],
  );

  return (
    <aside
      className={cn(
        "z-40 flex flex-col h-screen sticky top-0 border-r border-sidebar-border bg-sidebar/95 backdrop-blur-xl transition-[width] duration-200 no-print",
        collapsed ? "w-[68px]" : "w-60",
      )}
      aria-label="Primary navigation"
    >
      {/* Logo */}
      <div className="h-14 flex items-center gap-2.5 px-4 border-b border-sidebar-border shrink-0">
        <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400 to-sky-600 flex items-center justify-center shadow-md shadow-cyan-500/25 shrink-0">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-background" fill="currentColor" aria-hidden>
            <path d="M12 2L4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4zm0 4.2c1.7 1.1 3 2.1 3 3.8s-1.3 3.4-3 4.5c-1.7-1.1-3-2.8-3-4.5s1.3-2.7 3-3.8z" />
          </svg>
        </div>
        {!collapsed && (
          <div className="leading-tight min-w-0">
            <p className="font-bold tracking-tight text-[13px] truncate">eRTMAC-NWIS</p>
            <p className="text-[8px] tracking-[0.18em] uppercase text-muted-foreground">Well Intelligence</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="ml-auto hidden lg:flex h-7 w-7 items-center justify-center rounded-md hover:bg-secondary transition-colors text-muted-foreground"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronLeft className={cn("h-4 w-4 transition-transform duration-200", collapsed && "rotate-180")} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto scrollbar-thin px-2.5 py-3 space-y-0.5">
        {NAV_ITEMS.filter((i) => canSee(i.minRole)).map((item) => {
          const active = activeRoute === item.route || activeRoute.startsWith(item.route + "/");
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.route)}
              aria-current={active ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(
                "group w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary/12 text-primary font-medium border border-primary/20 shadow-sm shadow-cyan-500/10"
                  : "text-sidebar-foreground/75 hover:bg-secondary hover:text-sidebar-foreground border border-transparent",
              )}
            >
              <item.icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && item.key === "alerts" && unreadAlerts > 0 && (
                <span className="ml-auto mono-num text-[10px] font-semibold bg-red-500/15 text-red-300 border border-red-400/30 rounded-full px-1.5 py-px min-w-5 text-center">
                  {unreadAlerts > 99 ? "99+" : unreadAlerts}
                </span>
              )}
              {collapsed && item.key === "alerts" && unreadAlerts > 0 && (
                <span className="absolute left-11 h-2 w-2 rounded-full bg-red-400" />
              )}
            </button>
          );
        })}

        {canSee("ADMIN") && (
          <>
            <div className={cn("my-2 border-t border-sidebar-border/70", collapsed && "mx-auto")} />
            <NavItemBtn
              collapsed={collapsed} icon={<UserCog className="h-4 w-4 shrink-0" />} label="Admin Panel"
              onClick={() => onNavigate("/app/admin")}
            />
          </>
        )}
      </nav>

      {/* Footer profile */}
      <div className="border-t border-sidebar-border p-2.5 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate("/app/settings")}
          className={cn("w-full flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-secondary transition-colors text-left focus-visible:outline-none")}
          title={collapsed ? `${user?.name ?? ""} (${user?.role})` : undefined}
        >
          <span className="h-8 w-8 rounded-full bg-gradient-to-br from-cyan-500/70 to-sky-700/70 flex items-center justify-center text-[11px] font-bold text-background shrink-0">
            {(user?.name ?? "?").split(" ").map((p) => p[0]).slice(0, 2).join("")}
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium truncate">{user?.name}</p>
              <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">{user?.role?.replace("_", " ")}</p>
            </div>
          )}
          {!collapsed && <LogOut className="h-3.5 w-3.5 text-muted-foreground rotate-180" aria-hidden />}
        </button>
      </div>
    </aside>
  );
}

function NavItemBtn({ collapsed, icon, label, onClick }: { collapsed: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-sidebar-foreground/75 hover:bg-secondary hover:text-sidebar-foreground transition-colors border border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {icon}
      {!collapsed && <span>{label}</span>}
    </button>
  );
}
