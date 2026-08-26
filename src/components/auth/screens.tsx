"use client";

import * as React from "react";
import { toast } from "sonner";
import { KeyRound, Mail, User, Building2, ArrowLeft, ShieldCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/components/auth/auth-context";
import { api } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";

type Screen = "login" | "register" | "forgot" | "reset";

interface DemoAccount { email: string; name: string; role: string; jobTitle?: string | null; organization?: string | null }

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  DRILLING_ENGINEER: "Drilling Engineer",
  GEOLOGIST: "Geologist",
  VIEWER: "Viewer",
};

export function AuthScreen({ screen }: { screen: Screen }) {
  const { login, register } = useAuth();
  const [busy, setBusy] = React.useState(false);
  const [accounts, setAccounts] = React.useState<DemoAccount[]>([]);

  // login fields
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");

  // register fields
  const [name, setName] = React.useState("");
  const [role, setRole] = React.useState("DRILLING_ENGINEER");
  const [org, setOrg] = React.useState("eRTMAC Energy");

  // forgot/reset
  const [resetToken, setResetToken] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [issuedToken, setIssuedToken] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (screen === "login") {
      fetch("/api/auth/demo-accounts")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setAccounts(d.accounts ?? []))
        .catch(() => undefined);
    }
  }, [screen]);

  async function handleLogin(e?: React.FormEvent, creds?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    try {
      const user = await login(creds?.email ?? email, creds?.password ?? password);
      toast.success(`Welcome back, ${user.name.split(" ")[0]}`, { description: `${ROLE_LABELS[user.role]} · Demo / Synthetic environment` });
      navigateTo("/app/dashboard");
    } catch (err) {
      toast.error("Sign-in failed", { description: err instanceof Error ? err.message : "Check your credentials." });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await register(name, email, password, role, org);
      toast.success("Account created", { description: `Signed in as ${ROLE_LABELS[role]}` });
      navigateTo("/app/dashboard");
    } catch (err) {
      toast.error("Registration failed", { description: err instanceof Error ? err.message : "Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post<{ message: string; resetToken: string | null; demoMode: boolean }>("/api/auth/forgot", { email });
      setIssuedToken(res.resetToken);
      if (res.resetToken) {
        toast.info("Demo reset token issued", { description: "In production this is emailed. Shown below for the prototype." });
        setResetToken(res.resetToken);
      } else {
        toast.message(res.message);
      }
    } catch (err) {
      toast.error("Request failed", { description: err instanceof Error ? err.message : "" });
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post<{ ok: boolean }>("/api/auth/reset", { token: resetToken, newPassword });
      toast.success("Password updated — you can sign in now.");
      navigateTo("/login");
    } catch (err) {
      toast.error("Reset failed", { description: err instanceof Error ? err.message : "" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.05fr]">
      {/* left brand panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-10 grid-bg border-r border-border/60 overflow-hidden">
        <div aria-hidden className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-cyan-500/8 blur-3xl" />
        <Brand />
        <div>
          <h2 className="text-2xl font-semibold tracking-tight max-w-sm">From Offset Wells to <span className="text-gradient-cyan">Intelligent Decisions.</span></h2>
          <ul className="mt-6 space-y-3 text-xs text-muted-foreground max-w-md">
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" />Role-based access control with full audit logging</li>
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" />All insights labeled by evidence type and confidence</li>
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" />Advisory-only system — never controls drilling equipment</li>
          </ul>
        </div>
        <p className="text-[10px] text-muted-foreground/70">Demo / Synthetic Dataset — not real field data.</p>
      </div>

      {/* right form panel */}
      <div className="flex flex-col items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8"><Brand /></div>

          {screen === "login" && (
            <>
              <AuthHeading title="Sign in to eRTMAC-NWIS" sub="Use a demo role account or your registered credentials." />
              <form onSubmit={handleLogin} className="space-y-4 mt-7">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="email" type="email" required autoComplete="email" placeholder="engineer@nwis.demo" className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="password" type="password" required autoComplete="current-password" placeholder="demo1234" className="pl-9" value={password} onChange={(e) => setPassword(e.target.value)} />
                  </div>
                </div>
                <Button type="submit" disabled={busy} className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-semibold h-11">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Sign in
                </Button>
              </form>

              {accounts.length > 0 && (
                <div className="mt-6 rounded-xl border border-border/70 bg-secondary/30 p-3.5">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2">Demo accounts · password demo1234</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {accounts.map((a) => (
                      <button
                        key={a.email}
                        type="button"
                        onClick={() => { setEmail(a.email); setPassword("demo1234"); void handleLogin(undefined, { email: a.email, password: "demo1234" }); }}
                        className="text-left rounded-lg border border-border/60 hover:border-primary/40 hover:bg-primary/5 transition-colors px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <p className="text-xs font-medium truncate">{ROLE_LABELS[a.role] ?? a.role}</p>
                        <p className="text-[10px] text-muted-foreground truncate">{a.email}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center justify-between text-xs">
                <LinkBtn onClick={() => navigateTo("/forgot")}>Forgot password?</LinkBtn>
                <span className="text-muted-foreground">
                  No account? <LinkBtn onClick={() => navigateTo("/register")}>Register</LinkBtn>
                </span>
              </div>
            </>
          )}

          {screen === "register" && (
            <>
              <AuthHeading title="Create your account" sub="Engineers can request elevated roles during onboarding." />
              <form onSubmit={handleRegister} className="space-y-4 mt-7">
                <Field id="name" label="Full name" icon={<User className="h-4 w-4 text-muted-foreground" />}>
                  <Input id="name" required minLength={2} placeholder="Jane Engineer" value={name} onChange={(e) => setName(e.target.value)} className="pl-9" />
                </Field>
                <Field id="remail" label="Email" icon={<Mail className="h-4 w-4 text-muted-foreground" />}>
                  <Input id="remail" type="email" required placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" />
                </Field>
                <Field id="rpass" label="Password (min 8 chars)" icon={<KeyRound className="h-4 w-4 text-muted-foreground" />}>
                  <Input id="rpass" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field id="role" label="Requested role">
                    <select id="role" className="w-full h-9 rounded-md border border-input bg-background/40 px-2.5 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                      <option value="DRILLING_ENGINEER">Drilling Engineer</option>
                      <option value="GEOLOGIST">Geologist</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                  </Field>
                  <Field id="org" label="Organization" icon={<Building2 className="h-4 w-4 text-muted-foreground" />}>
                    <Input id="org" value={org} onChange={(e) => setOrg(e.target.value)} className="pl-9" />
                  </Field>
                </div>
                <Button type="submit" disabled={busy} className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-semibold h-11">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Create account
                </Button>
                <p className="text-[11px] text-muted-foreground">Administrator accounts are provisioned internally.</p>
              </form>
              <div className="mt-5 text-xs text-muted-foreground">
                Already registered? <LinkBtn onClick={() => navigateTo("/login")}>Sign in</LinkBtn>
              </div>
            </>
          )}

          {screen === "forgot" && (
            <>
              <AuthHeading title="Reset your password" sub="Enter your account email to generate a reset token. In production this would be emailed." />
              <Badge variant="outline" className="mt-4 border-amber-400/40 text-amber-300">DEMO MODE — token returned inline</Badge>
              <form onSubmit={handleForgot} className="space-y-4 mt-6">
                <Field id="femail" label="Email" icon={<Mail className="h-4 w-4 text-muted-foreground" />}>
                  <Input id="femail" type="email" required placeholder="engineer@nwis.demo" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" />
                </Field>
                <Button type="submit" disabled={busy} className="w-full h-10">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Generate reset token"}</Button>
              </form>
              {issuedToken && (
                <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/5 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-300 mb-1">Issued token</p>
                  <code className="mono-num text-[11px] break-all select-all">{issuedToken}</code>
                </div>
              )}
              <div className="mt-6 flex items-center justify-between text-xs">
                <BackToLogin />
                <LinkBtn onClick={() => navigateTo("/reset")}>I have a token →</LinkBtn>
              </div>
            </>
          )}

          {screen === "reset" && (
            <>
              <AuthHeading title="Set a new password" sub="Paste the reset token and choose a new password (min 8 characters)." />
              <form onSubmit={handleReset} className="space-y-4 mt-7">
                <Field id="token" label="Reset token">
                  <Input id="token" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} placeholder="Paste token…" className="mono-num text-xs" />
                </Field>
                <Field id="npass" label="New password" icon={<KeyRound className="h-4 w-4 text-muted-foreground" />}>
                  <Input id="npass" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="pl-9" />
                </Field>
                <Button type="submit" disabled={busy} className="w-full h-10">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update password"}</Button>
              </form>
              <div className="mt-6"><BackToLogin /></div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-400 to-sky-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-background" fill="currentColor" aria-hidden>
          <path d="M12 2L4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4zm0 4.2c1.7 1.1 3 2.1 3 3.8s-1.3 3.4-3 4.5c-1.7-1.1-3-2.8-3-4.5s1.3-2.7 3-3.8z" />
        </svg>
      </div>
      <div>
        <p className="font-bold tracking-tight">eRTMAC-NWIS</p>
        <p className="text-[9px] tracking-[0.22em] uppercase text-muted-foreground">Nearby Wells Intelligence System</p>
      </div>
    </div>
  );
}

function AuthHeading({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="text-xs text-muted-foreground mt-1.5">{sub}</p>
    </div>
  );
}

function Field({ id, label, children, icon }: { id: string; label: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="space-y-1.5 relative">
      <Label htmlFor={id}>{label}</Label>
      {icon && <span className="absolute left-3 top-[34px] z-10">{icon}</span>}
      {children}
    </div>
  );
}

function LinkBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-cyan-300 hover:text-cyan-200 transition-colors underline-offset-4 hover:underline focus-visible:outline-none">
      {children}
    </button>
  );
}

function BackToLogin() {
  return (
    <LinkBtn onClick={() => navigateTo("/login")}>
      <ArrowLeft className="inline h-3 w-3 mr-1" /> Back to sign in
    </LinkBtn>
  );
}
