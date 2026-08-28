"use client";

import * as React from "react";
import { toast } from "sonner";
import { Search, BellRing, Bot, Moon, Sun, LogOut, UserRound, ChevronDown, RefreshCw } from "lucide-react";
import { useTheme } from "next-themes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApp } from "@/lib/store";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { cn } from "@/lib/utils";

interface FieldRow { id: string; code: string; name: string; wellCount?: number }
interface AlertRow { id: string; priority: string; title: string; message: string; isRead: boolean; isDismissed?: boolean }

const PRIORITY_DOT: Record<string, string> = { CRITICAL: "bg-red-400", HIGH: "bg-orange-400", MEDIUM: "bg-amber-300", LOW: "bg-emerald-300" };

export function Topbar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { user, currentFieldId, setCurrentField, plannedWellCode, setPlannedWellCode, setAssistantOpen } = useApp();
  const { theme, setTheme } = useTheme();
  const [fields, setFields] = React.useState<FieldRow[]>([]);
  const [plannedWells, setPlannedWells] = React.useState<Array<{ code: string; name: string }>>([]);
  const [alerts, setAlerts] = React.useState<AlertRow[]>([]);
  const [bellOpen, setBellOpen] = React.useState(false);

  const loadAlerts = React.useCallback(() => {
    api.get<{ items: AlertRow[] }>("/api/alerts")
      .then((d) => setAlerts(d.items.filter((a) => !a.isDismissed)))
      .catch(() => undefined);
  }, []);

  React.useEffect(() => {
    api.get<{ fields: FieldRow[] }>("/api/fields").then((d) => setFields(d.fields)).catch(() => undefined);
    api.get<{ items: Array<{ code: string; name: string; type: string; isPlanned: boolean }> }>("/api/wells?includePlanned=true")
      .then((d) => {
        const planned = d.items.filter((w) => w.type === "PLANNED" || w.isPlanned);
        setPlannedWells(planned.length ? planned : [{ code: "BARMER-P501", name: "Barmer Pioneer 501" }]);
      })
      .catch(() => undefined);
    loadAlerts();
  }, [loadAlerts]);

  const unread = alerts.filter((a) => !a.isRead).length;

  return (
    <header className="h-14 sticky top-0 z-30 w-full border-b border-border/70 bg-background/80 backdrop-blur-xl flex items-center gap-2 sm:gap-3 px-3 sm:px-5 no-print">
      {/* Mobile nav trigger */}
      <Button
        variant="ghost" size="icon" className="h-9 w-9 md:hidden shrink-0"
        aria-label="Open navigation menu"
        onClick={() => window.dispatchEvent(new Event("nwis:open-sidebar"))}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <path d="M2 4.5h14M2 9h14M2 13.5h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </Button>
      {/* Global search trigger */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="group flex items-center gap-2 h-9 rounded-lg border border-input bg-background/40 pl-3 pr-2 text-sm text-muted-foreground hover:border-primary/40 transition-colors w-full max-w-[380px] min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Open global search"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="truncate hidden sm:inline">Search wells, formations, events…</span>
        <span className="ml-auto hidden sm:inline-flex mono-num text-[10px] border border-border rounded px-1.5 py-0.5 bg-secondary">Ctrl K</span>
      </button>

      {/* Field selector */}
      <div className="hidden md:block">
        <Select value={currentFieldId ?? ""} onValueChange={(v) => setCurrentField(v === "ALL" ? null : v)}>
          <SelectTrigger size="sm" className="h-9 text-xs w-[150px]" aria-label="Current field">
            <ChevronDownHalf />
            <SelectValue placeholder="Field — All" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All fields</SelectItem>
            {fields.map((f) => (
              <SelectItem key={f.id} value={f.id}>{f.name}{f.wellCount ? ` (${f.wellCount})` : ""}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Planned well selector */}
      <div className="hidden lg:block">
        <Select value={plannedWellCode} onValueChange={(v) => setPlannedWellCode(v)}>
          <SelectTrigger size="sm" className="h-9 text-xs w-[160px]" aria-label="Selected well">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 pulse-dot shrink-0" aria-hidden />
            <SelectValue placeholder="BARMER-P501" />
          </SelectTrigger>
          <SelectContent>
            {plannedWells.map((w) => (
              <SelectItem key={w.code} value={w.code}>{w.code}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {/* AI assistant shortcut */}
        <Button variant="outline" size="sm" className="h-9 border-cyan-400/30 hover:bg-cyan-400/10 text-cyan-200 hidden sm:inline-flex" onClick={() => setAssistantOpen(true)}>
          <Bot className="h-4 w-4 mr-1.5" /> Ask AI
        </Button>

        {/* Notifications */}
        <Popover open={bellOpen} onOpenChange={setBellOpen}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
              <BellRing className="h-4 w-4" />
              {unread > 0 && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-red-400 pulse-dot text-red-400" />}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 p-0 glass-strong">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/60">
              <p className="text-xs font-semibold">Notifications</p>
              <Button variant="ghost" size="sm" className="h-7 text-[11px]" onClick={() => loadAlerts()}>
                <RefreshCw className="h-3 w-3 mr-1" /> Refresh
              </Button>
            </div>
            <div className="max-h-80 overflow-y-auto scrollbar-thin">
              {alerts.length === 0 && <p className="text-xs text-muted-foreground text-center py-8">No notifications.</p>}
              {alerts.slice(0, 12).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={cn("w-full text-left px-3.5 py-2.5 border-b border-border/40 last:border-0 hover:bg-secondary/60 transition-colors", !a.isRead && "bg-primary/[0.04]")}
                  onClick={() => { void api.patch(`/api/alerts/${a.id}`, { isRead: true }).then(loadAlerts); navigateTo("/app/alerts"); setBellOpen(false); }}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", PRIORITY_DOT[a.priority] ?? "bg-muted-foreground")} />
                    <p className="text-xs font-medium truncate">{a.title}</p>
                    {!a.isRead && <Badge variant="secondary" className="ml-auto text-[9px] px-1 py-0">NEW</Badge>}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{a.message}</p>
                </button>
              ))}
            </div>
            <div className="border-t border-border/60 p-2">
              <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => { navigateTo("/app/alerts"); setBellOpen(false); }}>
                Open Alert Center
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        {/* Theme toggle */}
        <Button
          variant="ghost" size="icon" className="h-9 w-9"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>

        {/* Profile menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="flex items-center gap-2 h-9 rounded-lg px-1.5 hover:bg-secondary transition-colors focus-visible:outline-none" aria-label="Account menu">
              <span className="h-7 w-7 rounded-full bg-gradient-to-br from-cyan-500/70 to-sky-700/70 flex items-center justify-center text-[10px] font-bold text-background">
                {(user?.name ?? "?").split(" ").map((p) => p[0]).slice(0, 2).join("")}
              </span>
              <ChevronDown className="hidden sm:inline h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p className="text-xs font-semibold">{user?.name}</p>
              <p className="text-[11px] font-normal text-muted-foreground">{user?.email}</p>
              <Badge variant="outline" className="mt-1.5 text-[9px] border-cyan-400/40 text-cyan-300">{user?.role?.replace("_", " ")}</Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigateTo("/app/settings")}><UserRound className="mr-2 h-3.5 w-3.5" />Profile & settings</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => { void api.post("/api/auth/logout").finally(() => window.location.reload()); toast.success("Signed out."); }}
            >
              <LogOut className="mr-2 h-3.5 w-3.5" />Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function ChevronDownHalf() {
  // visual sugar for select triggers
  return (
    <svg width="10" height="6" viewBox="0 0 10 6" className="opacity-50" aria-hidden>
      <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function GlobalSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = React.useState("");
  const [data, setData] = React.useState<Record<string, Array<{ title: string; sub: string; href: string }>> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 60);
    else { setQ(""); setData(null); }
  }, [open]);

  React.useEffect(() => {
    if (!open || q.trim().length < 2) { setData(null); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get<{ groups: Record<string, Array<{ title: string; sub: string; href: string }>> }>(`/api/search?q=${encodeURIComponent(q)}`);
        setData(res.groups);
      } catch { setData(null); }
      finally { setBusy(false); }
    }, 240);
    return () => clearTimeout(t);
  }, [q, open]);

  if (!open) return null;
  const groups = data
    ? Object.entries(data).filter(([, rows]) => rows.length > 0)
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4 no-print" role="dialog" aria-modal="true" aria-label="Global search" onClick={onClose}>
      <div className="glass-strong rounded-xl border border-border shadow-2xl w-full max-w-xl overflow-hidden fade-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2.5 border-b border-border/70 px-4">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter") {
                const first = groups[0]?.[1]?.[0];
                if (first) { onClose(); navigateTo(first.href.replace(/^#/, "")); }
              }
            }}
            placeholder='Try "stuck pipe 2800 m", W-103, Zubair…'
            className="w-full h-12 bg-transparent outline-none text-sm placeholder:text-muted-foreground/70"
            aria-label="Search query"
          />
          {busy && <RefreshCw className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <kbd className="mono-num text-[10px] border border-border rounded px-1.5 py-0.5 text-muted-foreground">ESC</kbd>
        </div>
        <div className="max-h-[52vh] overflow-y-auto scrollbar-thin">
          {q.trim().length >= 2 && groups.length === 0 && !busy && (
            <p className="text-xs text-muted-foreground text-center py-8">No matches in this workspace for “{q}”.</p>
          )}
          {q.trim().length < 2 && (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-muted-foreground">Search wells · formations · events · documents · lessons · risk zones</p>
              <p className="text-[11px] text-muted-foreground/60">Semantic retrieval kicks in for natural-language queries.</p>
            </div>
          )}
          {groups.map(([kind, rows]) => (
            <div key={kind}>
              <p className="sticky top-0 bg-popover/95 backdrop-blur px-4 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground font-semibold">{kind}</p>
              {rows.map((row, i) => (
                <button
                  key={`${kind}-${i}`}
                  type="button"
                  onClick={() => { onClose(); navigateTo(row.href.replace(/^#/, "")); }}
                  className="w-full text-left px-4 py-2.5 hover:bg-primary/8 transition-colors flex items-center gap-3 focus-visible:outline-none"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium truncate">{row.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{row.sub}</p>
                  </div>
                  <ChevronDown className="ml-auto -rotate-90 h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
