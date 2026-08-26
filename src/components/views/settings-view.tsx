"use client";

import * as React from "react";
import { toast } from "sonner";
import { useTheme } from "next-themes";
import {
  UserCog, SlidersHorizontal, BellRing, Cpu, ShieldCheck, Palette,
  KeyRound, LogOut, ScrollText, Ruler, Save, MonitorSmartphone, CheckCircle2,
} from "lucide-react";
import { PageHeader, Panel, StateBlock } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { api, mToFt } from "@/components/shared/api";
import { useApp } from "@/lib/store";

// ---------- Types ----------
interface NotificationsPrefs {
  riskApproaching: boolean;
  predictions: boolean;
  dataQuality: boolean;
  digest: boolean;
}

interface AiPrefs {
  showEvidenceDefault: boolean;
  boldLabels: boolean;
}

interface SettingsGetResponse {
  profile: {
    id: string;
    name: string;
    email: string;
    role: string;
    organization: string;
    jobTitle: string | null;
    createdAt: string;
    lastLoginAt?: string | null;
    preferences: {
      units?: string;
      notifications?: Partial<NotificationsPrefs>;
      ai?: Partial<AiPrefs>;
      theme?: string;
    };
  };
}

const ROLE_TONE: Record<string, string> = {
  ADMIN: "bg-emerald-400/12 text-emerald-300 border-emerald-400/35",
  DRILLING_ENGINEER: "bg-cyan-400/12 text-cyan-300 border-cyan-400/35",
  GEOLOGIST: "bg-violet-400/12 text-violet-300 border-violet-400/35",
  VIEWER: "bg-secondary/60 text-muted-foreground border-border",
};

const DEFAULT_NOTIF: NotificationsPrefs = { riskApproaching: true, predictions: true, dataQuality: true, digest: false };
const DEFAULT_AI: AiPrefs = { showEvidenceDefault: true, boldLabels: true };

const ENGINE_CHIPS = [
  { icon: Cpu, label: "NWIS Deterministic Assistant v1.2.0", sub: "intent-routed deterministic NLG over the local corpus" },
  { icon: KeyRound, label: "local-embeddings · hashed-BOW dim 96", sub: "retrieval vectors computed on-device, no external API calls" },
  { icon: ShieldCheck, label: "responseMode DETERMINISTIC_LOCAL_AI", sub: "identical question → identical cited answer, every time" },
];

function ToggleRow({ id, label, desc, checked, onChange }: {
  id: string; label: string; desc: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-xs font-medium cursor-pointer">{label}</Label>
        <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">{desc}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

export default function SettingsView() {
  const storeUser = useApp((s) => s.user);
  const setUser = useApp((s) => s.setUser);
  const storeUnits = useApp((s) => s.units);
  const setStoreUnits = useApp((s) => s.setUnits);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<SettingsGetResponse["profile"] | null>(null);

  // Profile form
  const [formName, setFormName] = React.useState("");
  const [formOrg, setFormOrg] = React.useState("");
  const [formTitle, setFormTitle] = React.useState("");
  const [savingProfile, setSavingProfile] = React.useState(false);

  // Preferences
  const [unitsChoice, setUnitsChoice] = React.useState<"METRIC" | "IMPERIAL">(storeUnits);
  const [notif, setNotif] = React.useState<NotificationsPrefs>(DEFAULT_NOTIF);
  const [aiToggles, setAiToggles] = React.useState<AiPrefs>(DEFAULT_AI);

  // Theme
  const { theme, resolvedTheme, setTheme } = useTheme();

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<SettingsGetResponse>("/api/settings");
      setProfile(res.profile);
      setFormName(res.profile.name ?? "");
      setFormOrg(res.profile.organization ?? "");
      setFormTitle(res.profile.jobTitle ?? "");
      setNotif({ ...DEFAULT_NOTIF, ...(res.profile.preferences?.notifications ?? {}) });
      setAiToggles({ ...DEFAULT_AI, ...(res.profile.preferences?.ai ?? {}) });
      setUnitsChoice(res.profile.preferences?.units === "IMPERIAL" ? "IMPERIAL" : "METRIC");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.patch("/api/settings", { name: formName.trim(), organization: formOrg.trim(), jobTitle: formTitle });
      setProfile((p) => (p ? { ...p, name: formName.trim(), organization: formOrg.trim(), jobTitle: formTitle || null } : p));
      if (storeUser) setUser({ ...storeUser, name: formName.trim(), organization: formOrg.trim() });
      toast.success("Profile saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function patchPreferences(patch: Record<string, unknown>): Promise<boolean> {
    try {
      await api.patch("/api/settings", { preferences: patch });
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preference could not be persisted.");
      return false;
    }
  }

  function chooseUnits(next: string) {
    const v = next === "IMPERIAL" ? "IMPERIAL" : "METRIC";
    const prev = unitsChoice;
    setUnitsChoice(v);
    setStoreUnits(v); // local persistence immediately
    void patchPreferences({ units: v }).then((ok) => { if (!ok) { setUnitsChoice(prev); setStoreUnits(prev); } });
  }

  function toggleNotif(key: keyof NotificationsPrefs, value: boolean) {
    const prev = notif;
    const next = { ...notif, [key]: value };
    setNotif(next);
    void patchPreferences({ notifications: next }).then((ok) => { if (!ok) setNotif(prev); });
  }

  function toggleAi(key: keyof AiPrefs, value: boolean) {
    const prev = aiToggles;
    const next = { ...aiToggles, [key]: value };
    setAiToggles(next);
    void patchPreferences({ ai: next }).then((ok) => { if (!ok) setAiToggles(prev); });
  }

  if (loading && !profile) {
    return (
      <div className="space-y-4 fade-up">
        <PageHeader title="Settings" breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Settings" }]} />
        <StateBlock kind="loading" />
      </div>
    );
  }
  if (error && !profile) {
    return (
      <div className="space-y-4 fade-up">
        <PageHeader title="Settings" breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Settings" }]} />
        <StateBlock kind="error" title="Settings failed to load" message={error} action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>} />
      </div>
    );
  }
  if (!profile) return null;

  const previewM = 3450;
  const previewFt = mToFt(previewM);

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Settings"
        description="Personal profile, workspace preferences, notification routing, AI explainability defaults and account security."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "App", href: "#/app/dashboard" }, { label: "Settings" }]}
      />

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className="flex flex-wrap h-auto w-full justify-start gap-1 bg-secondary/40 p-1 overflow-x-auto scrollbar-thin">
          <TabsTrigger value="profile" className="gap-1.5 text-xs"><UserCog className="h-3.5 w-3.5" /> Profile</TabsTrigger>
          <TabsTrigger value="preferences" className="gap-1.5 text-xs"><SlidersHorizontal className="h-3.5 w-3.5" /> Preferences</TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5 text-xs"><BellRing className="h-3.5 w-3.5" /> Notifications</TabsTrigger>
          <TabsTrigger value="ai" className="gap-1.5 text-xs"><Cpu className="h-3.5 w-3.5" /> AI</TabsTrigger>
          <TabsTrigger value="security" className="gap-1.5 text-xs"><ShieldCheck className="h-3.5 w-3.5" /> Security</TabsTrigger>
          <TabsTrigger value="theme" className="gap-1.5 text-xs"><Palette className="h-3.5 w-3.5" /> Theme</TabsTrigger>
        </TabsList>

        {/* ---------------- PROFILE ---------------- */}
        <TabsContent value="profile" className="mt-4">
          <Panel title="Profile" subtitle="identity fields shared across reports and audit trails">
            <form onSubmit={(e) => void saveProfile(e)} className="space-y-4 max-w-xl">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="setName">Full name</Label>
                  <Input id="setName" value={formName} onChange={(e) => setFormName(e.target.value)} maxLength={120} placeholder="Your name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="setOrg">Organization</Label>
                  <Input id="setOrg" value={formOrg} onChange={(e) => setFormOrg(e.target.value)} maxLength={160} placeholder="Company / team" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setTitle">Job title</Label>
                <Input id="setTitle" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} maxLength={120} placeholder="e.g. Senior Drilling Engineer" />
              </div>

              <div className="rounded-lg border border-border/70 bg-secondary/30 px-3 py-2.5 space-y-2">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Read-only identity</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="mono-num text-[11px]">{profile.email}</Badge>
                  <Badge variant="outline" className={`text-[10px] ${ROLE_TONE[profile.role] ?? ROLE_TONE.VIEWER}`}>{profile.role.replace(/_/g, " ")}</Badge>
                  {profile.organization && <span className="text-[11px] text-muted-foreground">{profile.organization}</span>}
                </div>
                <p className="text-[10px] text-muted-foreground">Email and role are managed through registration and ADMIN provisioning.</p>
              </div>

              <Button type="submit" size="sm" disabled={savingProfile || !formName.trim()} className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium">
                <Save className="h-3.5 w-3.5 mr-1.5" />{savingProfile ? "Saving…" : "Save profile"}
              </Button>
            </form>
          </Panel>
        </TabsContent>

        {/* ---------------- PREFERENCES ---------------- */}
        <TabsContent value="preferences" className="mt-4">
          <Panel title="Measurement units" subtitle="applied instantly to this device and persisted to your account">
            <RadioGroup value={unitsChoice} onValueChange={chooseUnits} className="grid sm:grid-cols-2 gap-2 max-w-xl">
              {(["METRIC", "IMPERIAL"] as const).map((u) => (
                <Label
                  key={u}
                  htmlFor={`unit-${u}`}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                    unitsChoice === u ? "border-cyan-400/50 bg-cyan-400/8" : "border-border/70 bg-secondary/25 hover:border-primary/30"
                  }`}
                >
                  <RadioGroupItem id={`unit-${u}`} value={u} className="mt-0.5" />
                  <span className="space-y-0.5">
                    <span className="block text-xs font-semibold">{u}</span>
                    <span className="block text-[10.5px] text-muted-foreground font-normal leading-relaxed">
                      {u === "METRIC" ? "metres · metres³ · bar — SI field convention" : "feet · barrels · psi — US field convention"}
                    </span>
                  </span>
                </Label>
              ))}
            </RadioGroup>

            <div className="mt-4 max-w-xl rounded-lg border border-border/70 bg-secondary/30 p-4">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mb-2">
                <Ruler className="h-3 w-3" /> Live conversion example
              </p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="mono-num text-2xl font-bold text-gradient-cyan">
                  {unitsChoice === "METRIC" ? `${previewM.toLocaleString("en-US")} m` : `${(previewFt ?? 0).toLocaleString("en-US")} ft`}
                </p>
                <p className="mono-num text-sm text-muted-foreground">
                  ⇄ {unitsChoice === "METRIC" ? `${(previewFt ?? 0).toLocaleString("en-US")} ft` : `${previewM.toLocaleString("en-US")} m`}
                </p>
              </div>
              <p className="text-[10px] text-muted-foreground mt-2">e.g. a planned TD of {previewM.toLocaleString("en-US")} m converts to {(previewFt ?? 0).toLocaleString("en-US")} ft ({mToFt(1)} ft per metre). Depth bands, NPT and parameter charts follow this preference across modules.</p>
            </div>
          </Panel>
        </TabsContent>

        {/* ---------------- NOTIFICATIONS ---------------- */}
        <TabsContent value="notifications" className="mt-4">
          <Panel title="Notification routing" subtitle="which detector channels reach you — saved to your account preferences">
            <div className="space-y-2 max-w-2xl">
              <ToggleRow
                id="ntf-risk" label="Risk zone approaching"
                desc="Fires when the planned trajectory enters a depth window with historical incidents."
                checked={notif.riskApproaching} onChange={(v) => toggleNotif("riskApproaching", v)}
              />
              <ToggleRow
                id="ntf-pred" label="High-risk predictions"
                desc="New CRITICAL/HIGH predictions raised by the offset-risk engine."
                checked={notif.predictions} onChange={(v) => toggleNotif("predictions", v)}
              />
              <ToggleRow
                id="ntf-dq" label="Data quality warnings"
                desc="Missing mud-weight or pressure series on analog wells that reduce confidence."
                checked={notif.dataQuality} onChange={(v) => toggleNotif("dataQuality", v)}
              />
              <ToggleRow
                id="ntf-digest" label="Daily digest"
                desc="Single consolidated summary instead of per-event alerts."
                checked={notif.digest} onChange={(v) => toggleNotif("digest", v)}
              />
              <p className="text-[10px] text-muted-foreground pt-1">Changes are patched optimistically and confirmed against the server; failures roll back automatically.</p>
            </div>
          </Panel>
        </TabsContent>

        {/* ---------------- AI ---------------- */}
        <TabsContent value="ai" className="mt-4">
          <div className="grid lg:grid-cols-2 gap-4">
            <Panel title="Local AI engine" subtitle="deterministic inference stack — no external model calls">
              <div className="space-y-2">
                {ENGINE_CHIPS.map((c) => (
                  <div key={c.label} className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
                    <c.icon className="h-4 w-4 text-cyan-300 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold mono-num">{c.label}</p>
                      <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">{c.sub}</p>
                    </div>
                  </div>
                ))}
                <p className="text-[10px] text-muted-foreground pt-1">Every assistant answer carries classification labels and citations produced by this engine; predictions are decision-support only.</p>
              </div>
            </Panel>

            <Panel title="Explainability defaults" subtitle="how evidence is presented in new answers">
              <div className="space-y-2 max-w-xl">
                <ToggleRow
                  id="ai-ev" label="Show evidence panel by default"
                  desc="Opens cited sources & depth references automatically under each answer."
                  checked={aiToggles.showEvidenceDefault} onChange={(v) => toggleAi("showEvidenceDefault", v)}
                />
                <ToggleRow
                  id="ai-bold" label="Bold classification labels"
                  desc="Emphasises HISTORICAL_DATA / PREDICTION markers inline for scanability."
                  checked={aiToggles.boldLabels} onChange={(v) => toggleAi("boldLabels", v)}
                />
                <p className="text-[10px] text-muted-foreground pt-1">Defaults apply to chat surfaces that read account preferences; they never suppress citations entirely.</p>
              </div>
            </Panel>
          </div>
        </TabsContent>

        {/* ---------------- SECURITY ---------------- */}
        <TabsContent value="security" className="mt-4">
          <div className="grid lg:grid-cols-2 gap-4">
            <Panel title="Session & credential posture" subtitle="informational overview of this deployment">
              <div className="space-y-2 text-xs">
                <div className="rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
                  <p className="font-medium">JWT sessions in httpOnly cookies</p>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">HS256-signed token stored in the <code className="mono-num">nwis_token</code> httpOnly cookie (7-day expiry) — inaccessible to page scripts.</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
                  <p className="font-medium">scrypt password hashing</p>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">Passwords are hashed with per-user random salt (<code className="mono-num">salt:hash</code>) using Node crypto.scrypt — plaintext never persists.</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-secondary/25 px-3 py-2.5">
                  <p className="font-medium">Suspended accounts blocked at session layer</p>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">Every API request re-validates account status; SUSPENDED users are rejected even with a valid cookie.</p>
                </div>
                <div className="rounded-lg border border-dashed border-border/70 px-3 py-2.5">
                  <p className="font-medium flex items-center gap-1.5"><LogOut className="h-3.5 w-3.5" /> Sign out everywhere</p>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">This build issues stateless JWTs, so remote session revocation requires rotating the server signing secret (an operations action). Use “Sign out” in the top bar to end the current device session.</p>
                </div>
                <a href="#/forgot" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline pt-0.5">
                  <KeyRound className="h-3.5 w-3.5" /> Change your password via reset flow
                </a>
              </div>
            </Panel>

            <Panel title="RBAC hierarchy" subtitle="ADMIN › DRILLING_ENGINEER › GEOLOGIST › VIEWER">
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left text-xs min-w-[420px]" aria-label="Role permission matrix">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/50">
                      <th className="py-2 px-2">Capability</th>
                      <th className="py-2 px-2 whitespace-nowrap">Minimum role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Browse dashboards, maps, analytics, knowledge base & reports", "VIEWER"],
                      ["Create wells · upload/process documents · review extractions", "DRILLING_ENGINEER"],
                      ["Run scenarios & prediction refresh · alert detector pass", "DRILLING_ENGINEER"],
                      ["Activate models · manage users, fields & system config", "ADMIN"],
                      ["View full audit trail (Admin Panel → Audit Log)", "ADMIN"],
                    ].map(([cap, role]) => (
                      <tr key={cap} className="border-b border-border/30 last:border-0 hover:bg-secondary/40 transition-colors">
                        <td className="py-2 px-2 leading-relaxed">{cap}</td>
                        <td className="py-2 px-2"><Badge variant="outline" className={`text-[9.5px] whitespace-nowrap ${ROLE_TONE[role] ?? ""}`}>{role.replace(/_/g, " ")}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {profile.role === "ADMIN" && (
                <a href="#/app/admin" className="mt-3 inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <ScrollText className="h-3.5 w-3.5" /> Open Admin Panel → Audit Log
                </a>
              )}
            </Panel>
          </div>
        </TabsContent>

        {/* ---------------- THEME ---------------- */}
        <TabsContent value="theme" className="mt-4">
          <Panel title="Appearance" subtitle="dark navy control-room palette or daylight counterpart">
            <RadioGroup value={theme ?? "dark"} onValueChange={(v) => v !== "system" && setTheme(v)} className="grid sm:grid-cols-2 gap-2 max-w-xl">
              <Label htmlFor="theme-dark" className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${(resolvedTheme ?? theme) === "dark" ? "border-cyan-400/50 bg-cyan-400/8" : "border-border/70 bg-secondary/25 hover:border-primary/30"}`}>
                <RadioGroupItem id="theme-dark" value="dark" className="mt-0.5" />
                <span>
                  <span className="block text-xs font-semibold">Dark</span>
                  <span className="block text-[10.5px] text-muted-foreground font-normal">Deep navy stage with cyan accents — default for rig-side displays.</span>
                </span>
              </Label>
              <Label htmlFor="theme-light" className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${(resolvedTheme ?? theme) === "light" ? "border-cyan-400/50 bg-cyan-400/8" : "border-border/70 bg-secondary/25 hover:border-primary/30"}`}>
                <RadioGroupItem id="theme-light" value="light" className="mt-0.5" />
                <span>
                  <span className="block text-xs font-semibold">Light</span>
                  <span className="block text-[10.5px] text-muted-foreground font-normal">Daylight palette tuned for printed reports and bright offices.</span>
                </span>
              </Label>
            </RadioGroup>

            <div className="mt-4 flex items-start gap-2.5 max-w-xl rounded-lg border border-dashed border-border/70 px-3 py-2.5">
              <MonitorSmartphone className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                A separate “follow operating system” mode is intentionally disabled in this build — themes apply class-based (attribute=&quot;class&quot;) so switching is instant and deterministic across all modules.
              </p>
            </div>

            <div className="mt-4 flex gap-2" aria-hidden>
              <span className={`h-8 flex-1 max-w-[140px] rounded-lg border border-border/60 grid place-items-center text-[9px] uppercase tracking-wider text-white/80`} style={{ background: "#0b1526" }}>Stage</span>
              <span className={`h-8 flex-1 max-w-[140px] rounded-lg border border-cyan-400/40 grid place-items-center text-[9px] uppercase tracking-wider`} style={{ background: "#164e63", color: "#67e8f9" }}>Accent</span>
              <span className="h-8 flex-1 max-w-[140px] rounded-lg border border-border/60 grid place-items-center text-[9px] uppercase tracking-wider bg-emerald-400/15 text-emerald-300"><CheckCircle2 className="h-3 w-3 mr-1 inline" />Nominal</span>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
