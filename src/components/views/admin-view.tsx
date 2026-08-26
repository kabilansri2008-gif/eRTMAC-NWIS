"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Users2, ScrollText, ServerCog, MapPinned, Settings2, RefreshCw,
  UserPlus, ShieldAlert, Database, HardDrive, Lock, Plus, Trash2, Activity,
} from "lucide-react";
import { PageHeader, Panel, StateBlock } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";

// ---------- Types ----------
interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "DRILLING_ENGINEER" | "GEOLOGIST" | "VIEWER" | string;
  status: "ACTIVE" | "SUSPENDED" | string;
  organization?: string | null;
  jobTitle?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
}

interface LogItem {
  id: string;
  userEmail: string;
  userName: string;
  role?: string;
  action: string;
  resource: string;
  details?: string | null;
  ip?: string | null;
  createdAt: string;
}

interface SystemResponse {
  counts: Record<string, number>;
  config: {
    orgName: string;
    defaultUnits: string;
    features: Partial<{ liveMode: boolean; scenarioAnalysis: boolean; knowledgeGraph: boolean }> & Record<string, unknown>;
    ai: Partial<{ localEngine: string; llmEnabled: boolean; minConfidenceWarn: number }> & Record<string, unknown>;
    updatedAt: string;
  } | null;
  database: { provider: string; vectorIndex: string; path: string };
  storageEstimateMb: number;
}

interface FieldRow {
  id: string;
  code: string;
  name: string;
  centerLat: number;
  centerLng: number;
  areaKm2: number;
  basin?: string | null;
  operator?: string | null;
  country?: string | null;
  wellCount?: number;
}

const ROLES = ["ADMIN", "DRILLING_ENGINEER", "GEOLOGIST", "VIEWER"] as const;

const ROLE_TONE: Record<string, string> = {
  ADMIN: "bg-emerald-400/12 text-emerald-300 border-emerald-400/35",
  DRILLING_ENGINEER: "bg-cyan-400/12 text-cyan-300 border-cyan-400/35",
  GEOLOGIST: "bg-violet-400/12 text-violet-300 border-violet-400/35",
  VIEWER: "bg-secondary/60 text-muted-foreground border-border",
};

function roleLabel(r: string): string {
  return r.replace(/_/g, " ");
}

function actionTone(action: string): { dot: string; text: string } {
  const a = action.toUpperCase();
  if (a.startsWith("LOGIN")) return { dot: "#34d399", text: "text-emerald-300" };
  if (a.startsWith("DELETE")) return { dot: "#ef4444", text: "text-red-300" };
  if (a.startsWith("CREATE")) return { dot: "#22d3ee", text: "text-cyan-300" };
  if (a.startsWith("UPDATE")) return { dot: "#fbbf24", text: "text-amber-300" };
  if (a.startsWith("GENERATE")) return { dot: "#a78bfa", text: "text-violet-300" };
  return { dot: "#94a3b8", text: "text-slate-300" };
}

function errMsg(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export default function AdminView() {
  const user = useApp((s) => s.user);

  // ---- Guard: ADMIN only ----
  if (!user || user.role !== "ADMIN") {
    return (
      <div className="space-y-4 fade-up">
        <PageHeader
          title="Admin Panel"
          description="Restricted control surface for user provisioning, audit review and system configuration."
          breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Admin" }]}
        />
        <StateBlock kind="error" title="Administrator role required" message="Your account does not carry the ADMIN role, so this panel is unavailable. All data views remain accessible from the sidebar." />
      </div>
    );
  }

  return <AdminPanelInner selfEmail={user.email} />;
}

function AdminPanelInner({ selfEmail }: { selfEmail: string }) {
  const [tab, setTab] = React.useState("users");

  // ---------- Users ----------
  const [users, setUsers] = React.useState<AdminUser[] | null>(null);
  const [usersLoading, setUsersLoading] = React.useState(true);
  const [usersError, setUsersError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  // ---------- Audit ----------
  const [logs, setLogs] = React.useState<LogItem[] | null>(null);
  const [logsLoading, setLogsLoading] = React.useState(true);
  const [logsError, setLogsError] = React.useState<string | null>(null);
  const [logQuery, setLogQuery] = React.useState("");
  const [actionFilter, setActionFilter] = React.useState("ALL");

  // ---------- System ----------
  const [sys, setSys] = React.useState<SystemResponse | null>(null);
  const [sysLoading, setSysLoading] = React.useState(true);
  const [sysError, setSysError] = React.useState<string | null>(null);

  // ---------- Fields ----------
  const [fields, setFields] = React.useState<FieldRow[] | null>(null);
  const [fieldsLoading, setFieldsLoading] = React.useState(true);
  const [fieldsError, setFieldsError] = React.useState<string | null>(null);
  const [fieldDialogOpen, setFieldDialogOpen] = React.useState(false);
  const [creatingField, setCreatingField] = React.useState(false);

  // ---------- Config drafts ----------
  const [orgName, setOrgName] = React.useState("");
  const [defaultUnits, setDefaultUnits] = React.useState("METRIC");
  const [features, setFeatures] = React.useState<Partial<{ liveMode: boolean; scenarioAnalysis: boolean; knowledgeGraph: boolean }>>({});
  const [savingConfig, setSavingConfig] = React.useState(false);

  // ---------- Confirm dialog ----------
  type Pending =
    | { kind: "role"; user: AdminUser; value: string }
    | { kind: "status"; user: AdminUser }
    | { kind: "delete"; user: AdminUser }
    | null;
  const [pending, setPending] = React.useState<Pending>(null);
  const [pendingBusy, setPendingBusy] = React.useState(false);

  const loadedRef = React.useRef<Record<string, boolean>>({});

  async function loadUsers(silent = false) {
    if (!silent) setUsersLoading(!users);
    try {
      const res = await api.get<{ items: AdminUser[] }>("/api/admin/users");
      setUsers(res.items);
      setUsersError(null);
      loadedRef.current.users = true;
    } catch (err) {
      setUsersError(errMsg(err, "Failed to load users."));
    } finally {
      setUsersLoading(false);
    }
  }

  async function loadLogs() {
    if (!logs) setLogsLoading(true);
    try {
      const res = await api.get<{ items: LogItem[] }>("/api/admin/logs?limit=200");
      setLogs(res.items);
      setLogsError(null);
      loadedRef.current.logs = true;
    } catch (err) {
      setLogsError(errMsg(err, "Failed to load audit log."));
    } finally {
      setLogsLoading(false);
    }
  }

  async function loadSystem() {
    if (!sys) setSysLoading(true);
    try {
      const res = await api.get<SystemResponse>("/api/admin/system");
      setSys(res);
      if (res.config) {
        setOrgName(res.config.orgName ?? "");
        setDefaultUnits(res.config.defaultUnits === "IMPERIAL" ? "IMPERIAL" : "METRIC");
        setFeatures({ ...res.config.features });
      }
      setSysError(null);
      loadedRef.current.system = true;
    } catch (err) {
      setSysError(errMsg(err, "Failed to load system info."));
    } finally {
      setSysLoading(false);
    }
  }

  async function loadFields() {
    if (!fields) setFieldsLoading(true);
    try {
      const res = await api.get<{ fields: FieldRow[] }>("/api/fields");
      setFields(res.fields);
      setFieldsError(null);
      loadedRef.current.fields = true;
    } catch (err) {
      setFieldsError(errMsg(err, "Failed to load fields."));
    } finally {
      setFieldsLoading(false);
    }
  }

  React.useEffect(() => {
    // Load lazily once per tab visit (users immediately).
    if (tab === "users" && !loadedRef.current.users) void loadUsers();
    if (tab === "audit" && !loadedRef.current.logs) void loadLogs();
    if ((tab === "system" || tab === "config") && !loadedRef.current.system) void loadSystem();
    if (tab === "fields" && !loadedRef.current.fields) void loadFields();
  }, [tab]);

  // ---------------- Mutations ----------------
  async function executePending() {
    if (!pending) return;
    setPendingBusy(true);
    try {
      if (pending.kind === "role") {
        await api.patch(`/api/admin/users/${pending.user.id}`, { role: pending.value });
        toast.success(`${pending.user.name} is now ${roleLabel(pending.value)}.`);
      } else if (pending.kind === "status") {
        const next = pending.user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
        await api.patch(`/api/admin/users/${pending.user.id}`, { status: next });
        toast.success(`${pending.user.name} ${next === "ACTIVE" ? "re-activated" : "suspended"}.`);
      } else if (pending.kind === "delete") {
        await api.del(`/api/admin/users/${pending.user.id}`);
        toast.success(`${pending.user.name}'s account deleted.`);
      }
      await loadUsers(true);
    } catch (err) {
      toast.error(errMsg(err, "Operation failed.")); // API errors (self-demote, self-delete…) surfaced verbatim
    } finally {
      setPendingBusy(false);
      setPending(null);
    }
  }

  async function createUser(payload: { email: string; name: string; password: string; role: string; organization: string }) {
    setCreating(true);
    try {
      await api.post("/api/admin/users", payload);
      toast.success(`Account created for ${payload.email}.`);
      setCreateOpen(false);
      await loadUsers(true);
    } catch (err) {
      toast.error(errMsg(err, "Could not create user."));
    } finally {
      setCreating(false);
    }
  }

  async function saveOrgConfig() {
    setSavingConfig(true);
    try {
      await api.patch("/api/admin/system", { orgName, defaultUnits });
      toast.success("Organization defaults saved.");
      void loadSystem();
    } catch (err) {
      toast.error(errMsg(err, "Could not save configuration."));
    } finally {
      setSavingConfig(false);
    }
  }

  async function toggleFeature(key: string, value: boolean) {
    if (!sys?.config) return;
    const prev = features;
    const next = { ...prev, [key]: value };
    setFeatures(next);
    try {
      await api.patch("/api/admin/system", { features: next });
      toast.success(`Feature “${key}” ${value ? "enabled" : "disabled"}.`);
    } catch (err) {
      setFeatures(prev);
      toast.error(errMsg(err, "Feature flag change rejected."));
    }
  }

  // ---------------- Derived ----------------
  const filteredLogs = React.useMemo(() => {
    let out = logs ?? [];
    if (actionFilter !== "ALL") out = out.filter((l) => l.action.startsWith(actionFilter));
    const q = logQuery.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          l.userName.toLowerCase().includes(q) ||
          l.userEmail.toLowerCase().includes(q) ||
          (l.resource ?? "").toLowerCase().includes(q) ||
          (l.details ?? "").toLowerCase().includes(q),
      );
    }
    return out;
  }, [logs, actionFilter, logQuery]);

  const knownActions = React.useMemo(() => Array.from(new Set((logs ?? []).map((l) => l.action.split("_")[0]))).sort(), [logs]);

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Admin Panel"
        description="User provisioning, immutable audit trail, system telemetry, field registry and workspace configuration."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Admin" }]}
        actions={
          <>
            <Badge variant="outline" className="gap-1 text-[10px]"><ShieldAlert className="h-3 w-3" />ADMIN session</Badge>
            <Button variant="ghost" size="sm" aria-label="Reload current tab" onClick={() => {
              if (tab === "users") void loadUsers();
              else if (tab === "audit") void loadLogs();
              else if (tab === "system" || tab === "config") void loadSystem();
              else if (tab === "fields") void loadFields();
            }}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="flex flex-wrap h-auto w-full justify-start gap-1 bg-secondary/40 p-1">
          <TabsTrigger value="users" className="gap-1.5 text-xs"><Users2 className="h-3.5 w-3.5" /> Users</TabsTrigger>
          <TabsTrigger value="audit" className="gap-1.5 text-xs"><ScrollText className="h-3.5 w-3.5" /> Audit Log</TabsTrigger>
          <TabsTrigger value="system" className="gap-1.5 text-xs"><ServerCog className="h-3.5 w-3.5" /> System</TabsTrigger>
          <TabsTrigger value="fields" className="gap-1.5 text-xs"><MapPinned className="h-3.5 w-3.5" /> Fields</TabsTrigger>
          <TabsTrigger value="config" className="gap-1.5 text-xs"><Settings2 className="h-3.5 w-3.5" /> Config</TabsTrigger>
        </TabsList>

        {/* ================= USERS ================= */}
        <TabsContent value="users" className="mt-4">
          <Panel
            title={`Workspace accounts${users ? ` · ${users.length}` : ""}`}
            subtitle="inline role & status edits are guard-railed with confirmation dialogs"
            dense
            actions={
              <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium h-7" onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-3.5 w-3.5 mr-1" /> New user
              </Button>
            }
          >
            {usersLoading && !users ? (
              <div className="p-4"><StateBlock kind="loading" /></div>
            ) : usersError && !users ? (
              <div className="p-4">
                <StateBlock kind="error" title="Users failed to load" message={usersError} action={<Button size="sm" variant="outline" onClick={() => void loadUsers()}>Retry</Button>} />
              </div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left text-xs min-w-[860px]" aria-label="Workspace accounts">
                  <thead className="glass-strong sticky top-0 z-10">
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">Organization</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Last login</th>
                      <th className="py-2.5 px-3">Created</th>
                      <th className="py-2.5 px-3 text-right">Danger zone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(users ?? []).map((u) => {
                      const self = u.email.toLowerCase() === selfEmail.toLowerCase();
                      return (
                        <tr key={u.id} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                          <td className="py-2.5 px-3 mono-num whitespace-nowrap">
                            {u.email}
                            {self && <Badge variant="outline" className="ml-1.5 text-[9px] px-1 py-0">you</Badge>}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{u.name}</td>
                          <td className="py-2.5 px-3">
                            <Select value={String(u.role)} onValueChange={(v) => v !== u.role && setPending({ kind: "role", user: u, value: v })}>
                              <SelectTrigger className="h-7 w-[172px] text-[11px] border-border/60 bg-secondary/30" aria-label={`Role for ${u.email}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ROLES.map((r) => (
                                  <SelectItem key={r} value={r}><span className={ROLE_TONE[r].split(" ")[1]}>{roleLabel(r)}</span></SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="py-2.5 px-3 max-w-[160px] truncate text-muted-foreground">{u.organization ?? "—"}</td>
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => !self && setPending({ kind: "status", user: u })}
                              disabled={self}
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide border transition-opacity ${
                                u.status === "ACTIVE"
                                  ? "bg-emerald-400/12 text-emerald-300 border-emerald-400/35 hover:bg-emerald-400/20"
                                  : "bg-red-400/12 text-red-300 border-red-400/40 hover:bg-red-400/20"
                              } ${self ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                              title={self ? "You cannot suspend your own account" : "Toggle ACTIVE/SUSPENDED"}
                            >
                              {u.status}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 mono-num text-muted-foreground whitespace-nowrap">{u.lastLoginAt ? new Date(u.lastLoginAt).toISOString().slice(0, 16).replace("T", " ") : "never"}</td>
                          <td className="py-2.5 px-3 mono-num text-muted-foreground whitespace-nowrap">{(u.createdAt ?? "").slice(0, 10)}</td>
                          <td className="py-2.5 px-3 text-right">
                            <Button
                              variant="ghost" size="sm" disabled={self}
                              className="h-7 px-2 text-red-300 hover:text-red-200 hover:bg-red-400/10 disabled:opacity-50"
                              onClick={() => setPending({ kind: "delete", user: u })}
                            >
                              <Trash2 className="h-3.5 w-3.5" /><span className="sr-only">Delete {u.email}</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {/* create-user dialog */}
          <CreateUserDialog open={createOpen} busy={creating} onClose={() => setCreateOpen(false)} onSubmit={(p) => void createUser(p)} />
        </TabsContent>

        {/* ================= AUDIT LOG ================= */}
        <TabsContent value="audit" className="mt-4">
          <Panel
            title={`Audit trail${logs ? ` · latest ${logs.length}` : ""}`}
            subtitle="every mutation writes an immutable row — LOGIN emerald · CREATE cyan · UPDATE amber · GENERATE violet · DELETE red"
            dense
            actions={
              <Input
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
                placeholder="Search user / resource…"
                className="h-7 w-[190px] text-xs bg-secondary/40"
                aria-label="Search audit log"
              />
            }
          >
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-border/50">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Action prefix</span>
              <div role="tablist" aria-label="Action filter" className="flex flex-wrap gap-1">
                {["ALL", ...(knownActions.length > 0 ? knownActions : ["USER", "SYSTEM", "MODEL", "FIELD", "ALERTS"])].map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="tab"
                    aria-selected={actionFilter === a}
                    onClick={() => setActionFilter(a)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                      actionFilter === a ? "border-cyan-400/40 bg-cyan-400/12 text-cyan-200" : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
              <span className="ml-auto text-[10px] text-muted-foreground mono-num">{filteredLogs.length} rows</span>
            </div>

            {logsLoading && !logs ? (
              <div className="p-4"><StateBlock kind="loading" /></div>
            ) : logsError && !logs ? (
              <div className="p-4">
                <StateBlock kind="error" title="Audit log failed to load" message={logsError} action={<Button size="sm" variant="outline" onClick={() => void loadLogs()}>Retry</Button>} />
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="p-6"><StateBlock kind="empty" title="No matching audit rows" message="Adjust the prefix filter or search query." /></div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin max-h-[calc(100vh-320px)] overflow-y-auto">
                <table className="w-full text-left text-xs min-w-[760px]" aria-label="Audit trail entries">
                  <thead className="glass-strong sticky top-0 z-10">
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 px-3">Actor</th>
                      <th className="py-2 px-3">Action</th>
                      <th className="py-2 px-3">Resource</th>
                      <th className="py-2 px-3">Details</th>
                      <th className="py-2 px-3">IP</th>
                      <th className="py-2 px-3 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((l) => {
                      const tone = actionTone(l.action);
                      return (
                        <tr key={l.id} className="border-t border-border/30 hover:bg-secondary/40 transition-colors align-top">
                          <td className="py-2 px-3 whitespace-nowrap">
                            <p className="font-medium">{l.userName}</p>
                            <p className="text-[10px] text-muted-foreground mono-num">{l.userEmail}</p>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: tone.dot }} />
                              <span className={tone.text}>{l.action}</span>
                            </span>
                          </td>
                          <td className="py-2 px-3 mono-num max-w-[170px] truncate">{l.resource}</td>
                          <td className="py-2 px-3 max-w-[220px] truncate text-muted-foreground" title={l.details ?? undefined}>{l.details ?? "—"}</td>
                          <td className="py-2 px-3 mono-num text-muted-foreground">{l.ip ?? "—"}</td>
                          <td className="py-2 px-3 text-right mono-num text-muted-foreground whitespace-nowrap">{new Date(l.createdAt).toISOString().slice(0, 19).replace("T", " ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </TabsContent>

        {/* ================= SYSTEM ================= */}
        <TabsContent value="system" className="mt-4">
          {sysLoading && !sys ? (
            <StateBlock kind="loading" />
          ) : sysError && !sys ? (
            <StateBlock kind="error" title="System info failed to load" message={sysError} action={<Button size="sm" variant="outline" onClick={() => void loadSystem()}>Retry</Button>} />
          ) : sys ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 stagger">
                {[
                  ["Users", sys.counts.users],
                  ["Wells", sys.counts.wells],
                  ["Drilling events", sys.counts.events],
                  ["NPT records", sys.counts.nptEvents],
                  ["Documents", sys.counts.documents],
                  ["Vector chunks", sys.counts.chunks],
                  ["Reports", sys.counts.reports],
                  ["Alerts", sys.counts.alerts],
                  ["Scenarios", sys.counts.scenarios],
                  ["Audit rows", sys.counts.auditLogs],
                ].map(([label, val]) => (
                  <div key={String(label)} className="glass-panel rounded-xl p-3.5 relative overflow-hidden before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px] before:bg-cyan-400/70">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</p>
                    <p className="mono-num text-xl font-semibold mt-1 leading-none">{fmtNum(Number(val))}</p>
                  </div>
                ))}
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                <Panel title="Storage estimate" subtitle="vector index + document payloads">
                  <div className="flex items-center gap-3">
                    <HardDrive className="h-7 w-7 text-cyan-300 shrink-0" />
                    <div>
                      <p className="mono-num text-2xl font-bold">{fmtNum(sys.storageEstimateMb)} MB</p>
                      <p className="text-[10.5px] text-muted-foreground mt-0.5">rough footprint of {fmtNum(sys.counts.chunks)} chunks and {fmtNum(sys.counts.documents)} staged documents</p>
                    </div>
                  </div>
                </Panel>

                <Panel title="Database" subtitle="demo deployment topology">
                  <ul className="space-y-1.5 text-xs">
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Provider</span><span className="mono-num">{sys.database.provider}</span></li>
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Vector approach</span><span className="mono-num">{sys.database.vectorIndex.replace("Local hashed-BoW", "hashed-BoW")}</span></li>
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Path</span><span className="mono-num">{sys.database.path}</span></li>
                  </ul>
                </Panel>

                <Panel title="AI runtime" subtitle="deterministic stack posture">
                  <ul className="space-y-1.5 text-xs">
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Engine</span><span className="mono-num">{sys.config?.ai?.localEngine ?? "nwis-deterministic"}</span></li>
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">External LLM</span><span className="mono-num">{sys.config?.ai?.llmEnabled ? "enabled" : "disabled (offline)"}</span></li>
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Min confidence warn</span><span className="mono-num">{sys.config?.ai?.minConfidenceWarn ?? 60}%</span></li>
                    <li className="flex justify-between gap-3"><span className="text-muted-foreground">Embeddings</span><span className="mono-num">hashed-BOW dim 96</span></li>
                  </ul>
                  <div className="mt-3 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Lock className="h-3 w-3" /> No outbound AI calls — inference stays on-box.
                  </div>
                </Panel>
              </div>
            </div>
          ) : null}
        </TabsContent>

        {/* ================= FIELDS ================= */}
        <TabsContent value="fields" className="mt-4">
          <Panel
            title={`Field registry${fields ? ` · ${fields.length}` : ""}`}
            subtitle="operating areas available across map, analytics and nearby-wells modules"
            dense
            actions={
              <Button size="sm" variant="outline" className="h-7" onClick={() => setFieldDialogOpen(true)}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add field
              </Button>
            }
          >
            {fieldsLoading && !fields ? (
              <div className="p-4"><StateBlock kind="loading" /></div>
            ) : fieldsError && !fields ? (
              <div className="p-4">
                <StateBlock kind="error" title="Fields failed to load" message={fieldsError} action={<Button size="sm" variant="outline" onClick={() => void loadFields()}>Retry</Button>} />
              </div>
            ) : (fields ?? []).length === 0 ? (
              <div className="p-6"><StateBlock kind="empty" title="No fields registered" /></div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left text-xs min-w-[680px]" aria-label="Field registry">
                  <thead className="glass-strong sticky top-0 z-10">
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">Basin</th>
                      <th className="py-2.5 px-3 text-right">Center lat/lng</th>
                      <th className="py-2.5 px-3 text-right">Area km²</th>
                      <th className="py-2.5 px-3 text-right">Wells</th>
                      <th className="py-2.5 px-3 text-right">Map</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(fields ?? []).map((f) => (
                      <tr key={f.id} className="border-t border-border/40 hover:bg-secondary/40 transition-colors">
                        <td className="py-2.5 px-3 mono-num font-semibold">{f.code}</td>
                        <td className="py-2.5 px-3">{f.name}</td>
                        <td className="py-2.5 px-3 text-muted-foreground">{f.basin ?? "—"}</td>
                        <td className="py-2.5 px-3 text-right mono-num text-muted-foreground whitespace-nowrap">{f.centerLat.toFixed(3)}, {f.centerLng.toFixed(3)}</td>
                        <td className="py-2.5 px-3 text-right mono-num">{fmtNum(f.areaKm2)}</td>
                        <td className="py-2.5 px-3 text-right mono-num">{f.wellCount != null ? fmtNum(f.wellCount) : "—"}</td>
                        <td className="py-2.5 px-3 text-right">
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => navigateTo(`/app/well-map`)}>
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <CreateFieldDialog open={fieldDialogOpen} busy={creatingField} onClose={() => setFieldDialogOpen(false)} onSubmit={(payload) => {
            setCreatingField(true);
            api.post("/api/admin/fields", payload)
              .then(() => { toast.success(`Field “${payload.name}” created.`); setFieldDialogOpen(false); void loadFields(); })
              .catch((err: unknown) => toast.error(errMsg(err, "Could not create field.")))
              .finally(() => setCreatingField(false));
          }} />
        </TabsContent>

        {/* ================= CONFIG ================= */}
        <TabsContent value="config" className="mt-4">
          {sysLoading && !sys ? (
            <StateBlock kind="loading" />
          ) : (
            <div className="grid lg:grid-cols-2 gap-4">
              <Panel title="Workspace defaults" subtitle="applied to new sessions and export headers">
                <div className="space-y-4 max-w-md">
                  <div className="space-y-1.5">
                    <Label htmlFor="cfg-org">Organization name</Label>
                    <Select value={orgName} onValueChange={setOrgName}>
                      <SelectTrigger id="cfg-org" className="w-full bg-secondary/30" aria-label="Organization name">
                        <SelectValue placeholder="Select organization" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from(new Set(["eRTMAC Energy", orgName].filter(Boolean))).map((o) => (
                          <SelectItem key={o} value={o}>{o}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cfg-units">Default units for new sessions</Label>
                    <Select value={defaultUnits} onValueChange={(v) => setDefaultUnits(v === "IMPERIAL" ? "IMPERIAL" : "METRIC")}>
                      <SelectTrigger id="cfg-units" className="w-full bg-secondary/30" aria-label="Default units">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="METRIC">METRIC (m · bar)</SelectItem>
                        <SelectItem value="IMPERIAL">IMPERIAL (ft · psi)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" disabled={savingConfig || !orgName.trim()} onClick={() => void saveOrgConfig()}>
                    Save defaults
                  </Button>
                  {sys?.config?.updatedAt && (
                    <p className="text-[10px] text-muted-foreground mono-num">last updated {new Date(sys.config.updatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC</p>
                  )}
                </div>
              </Panel>

              <Panel title="Feature flags" subtitle="toggled live — patches write through instantly">
                <div className="space-y-2 max-w-xl">
                  {([
                    ["liveMode", "Live telemetry mode", "Simulated sensor feed with analog pattern matching on the operations surface."],
                    ["scenarioAnalysis", "Scenario analysis", "What-if A/B/C drilling parameter analyzer exposed to engineer roles."],
                    ["knowledgeGraph", "Knowledge graph links", "Cross-entity citation linking between lessons, events and documents."],
                  ] as const).map(([key, label, desc]) => (
                    <div key={key} className="flex items-start justify-between gap-4 rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-medium">{label}</p>
                        <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">{desc}</p>
                      </div>
                      <Switch checked={!!features[key]} onCheckedChange={(v) => void toggleFeature(key, v)} aria-label={label} />
                    </div>
                  ))}
                  <p className="text-[10px] text-muted-foreground pt-1">Flags feed every module read path; failures roll back the switch optimistically.</p>
                </div>
              </Panel>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* ====== Confirm dialogs ====== */}
      <Dialog open={!!pending} onOpenChange={(o) => !o && !pendingBusy && setPending(null)}>
        <DialogContent className="max-w-sm">
          {pending?.kind === "role" && (
            <>
              <DialogHeader>
                <DialogTitle>Change role to {roleLabel(pending.value)}?</DialogTitle>
                <DialogDescription>
                  {pending.user.email} will immediately gain or lose capabilities tied to the RBAC hierarchy. If this is your own account the server will refuse demotion attempts that lock you out.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                <Button className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" disabled={pendingBusy} onClick={() => void executePending()}>
                  {pendingBusy ? "Applying…" : "Apply role"}
                </Button>
              </DialogFooter>
            </>
          )}
          {pending?.kind === "status" && (
            <>
              <DialogHeader>
                <DialogTitle>{pending.user.status === "ACTIVE" ? "Suspend account?" : "Re-activate account?"}</DialogTitle>
                <DialogDescription>
                  Suspended users are rejected at the session layer on every request — {pending.user.email} will be locked out instantly even with a valid cookie.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                <Button variant={pending.user.status === "ACTIVE" ? "destructive" : "default"} disabled={pendingBusy} onClick={() => void executePending()}>
                  {pendingBusy ? "Working…" : pending.user.status === "ACTIVE" ? "Suspend" : "Re-activate"}
                </Button>
              </DialogFooter>
            </>
          )}
          {pending?.kind === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle>Delete this account permanently?</DialogTitle>
                <DialogDescription>
                  {pending.user.email} will lose access immediately and the deletion is written to the audit trail. Past audit rows authored by this user are preserved.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                <Button variant="destructive" disabled={pendingBusy} onClick={() => void executePending()}>
                  {pendingBusy ? "Deleting…" : "Delete permanently"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ================= Create-user dialog =================
function CreateUserDialog({ open, busy, onClose, onSubmit }: {
  open: boolean; busy: boolean; onClose: () => void;
  onSubmit: (p: { email: string; name: string; password: string; role: string; organization: string }) => void;
}) {
  const [email, setEmail] = React.useState("");
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<string>("VIEWER");
  const [organization, setOrganization] = React.useState("eRTMAC Energy");

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && name.trim().length > 1 && password.length >= 8;

  React.useEffect(() => {
    if (open) { setEmail(""); setName(""); setPassword(""); setRole("VIEWER"); setOrganization("eRTMAC Energy"); }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Provision new account</DialogTitle>
          <DialogDescription>The invitee signs in with the password you set; share it over a secure channel.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nu-email">Email</Label>
            <Input id="nu-email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="engineer@company.com" autoComplete="off" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="nu-name">Full name</Label>
              <Input id="nu-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-pass">Password (min 8)</Label>
              <Input id="nu-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="nu-role">Role</Label>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger id="nu-role" className="bg-secondary/30"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => <SelectItem key={r} value={r}>{roleLabel(r)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-org">Organization</Label>
              <Input id="nu-org" value={organization} onChange={(e) => setOrganization(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" disabled={!valid || busy} onClick={() => onSubmit({ email: email.trim().toLowerCase(), name: name.trim(), password, role, organization: organization.trim() })}>
            {busy ? "Creating…" : "Create account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================= Create-field dialog =================
function CreateFieldDialog({ open, busy, onClose, onSubmit }: {
  open: boolean; busy: boolean; onClose: () => void;
  onSubmit: (p: { name: string; centerLat: number; centerLng: number; basin: string; areaKm2: number }) => void;
}) {
  const [name, setName] = React.useState("");
  const [centerLat, setCenterLat] = React.useState("24.48");
  const [centerLng, setCenterLng] = React.useState("54.65");
  const [basin, setBasin] = React.useState("");
  const [areaKm2, setAreaKm2] = React.useState("250");

  React.useEffect(() => {
    if (open) { setName(""); setCenterLat("24.48"); setCenterLng("54.65"); setBasin(""); setAreaKm2("250"); }
  }, [open]);

  const latN = Number(centerLat);
  const lngN = Number(centerLng);
  const areaN = Number(areaKm2);
  const valid = name.trim().length > 1 && Number.isFinite(latN) && Math.abs(latN) <= 90 && Number.isFinite(lngN) && Math.abs(lngN) <= 180 && Number.isFinite(areaN) && areaN > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Register operating field</DialogTitle>
          <DialogDescription>The center anchors radius queries in Nearby Wells and map scoping.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nf-name">Field name</Label>
            <Input id="nf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Field Zeta" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="nf-lat">Center latitude</Label>
              <Input id="nf-lat" inputMode="decimal" value={centerLat} onChange={(e) => setCenterLat(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nf-lng">Center longitude</Label>
              <Input id="nf-lng" inputMode="decimal" value={centerLng} onChange={(e) => setCenterLng(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="nf-basin">Basin</Label>
              <Input id="nf-basin" value={basin} onChange={(e) => setBasin(e.target.value)} placeholder="Synthetic Basin" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nf-area">Area (km²)</Label>
              <Input id="nf-area" inputMode="decimal" value={areaKm2} onChange={(e) => setAreaKm2(e.target.value)} />
            </div>
          </div>
          {!valid && (
            <p className="text-[10.5px] text-amber-300 flex items-center gap-1.5"><Activity className="h-3 w-3" /> Name, coordinate ranges (-90..90 / -180..180) and positive area are required.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" disabled={!valid || busy} onClick={() => onSubmit({ name: name.trim(), centerLat: latN, centerLng: lngN, basin: basin.trim() || "Synthetic Basin", areaKm2: areaN })}>
            {busy ? <Database className="h-3.5 w-3.5 animate-pulse mr-1.5" /> : <MapPinned className="h-3.5 w-3.5 mr-1.5" />}
            {busy ? "Saving…" : "Create field"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
