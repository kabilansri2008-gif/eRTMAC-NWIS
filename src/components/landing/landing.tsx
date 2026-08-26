"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  ArrowRight, ChevronDown, Database, Brain, Radar, ShieldAlert, Compass,
  FileSearch, Layers, MapPinned, GitCompareArrows, LineChart, Bot, Sparkles,
  Lock, ServerCog, CircleCheck, Cpu, Workflow, Globe2, Activity, Users,
  FileText, BellRing, Boxes, ScanLine, Network, BookOpenText, PlayCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DEMO_DATA_NOTICE } from "@/lib/constants";

const fade = {
  hidden: { opacity: 0, y: 24 },
  show: (i: number = 0) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.55, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

const PIPELINE = [
  { icon: Database, label: "Historical Wells", desc: "50 offset wells · 229 events" },
  { icon: ScanLine, label: "AI Data Extraction", desc: "OCR · entities · validation" },
  { icon: Layers, label: "Offset Intelligence", desc: "Multi-factor similarity ranking" },
  { icon: Radar, label: "Risk Prediction", desc: "Evidence-weighted hazard zones" },
  { icon: Compass, label: "Decision Support", desc: "Explainable reports & alerts" },
];

const FEATURES = [
  { icon: MapPinned, title: "Nearby Well Finder", desc: "Rank offsets around any planned location by distance, formation, depth, trajectory, pressure and drilling behavior." },
  { icon: Brain, title: "Similarity Engine", desc: "Weighted multi-factor scoring with plain-language explanations for every selection." },
  { icon: GitCompareArrows, title: "Well Comparison", desc: "Side-by-side comparison of up to 10 wells across ROP, WOB, mud program, NPT and incident history." },
  { icon: ShieldAlert, title: "Risk Intelligence", desc: "Depth-annotated risk zones by formation — stuck pipe, losses, kick, instability and more." },
  { icon: FileSearch, title: "RAG Search", desc: "Ask in natural language; retrieve cited historical evidence from documents and daily reports." },
  { icon: Bot, title: "Drilling Assistant", desc: "Evidence-backed Q&A that separates historical facts from AI inference and predictions." },
  { icon: LineChart, title: "Drilling Analytics", desc: "ROP/WOB/RPM/torque vs depth benchmarking, NPT breakdowns, trend & anomaly detection." },
  { icon: FileText, title: "Auto Reports", desc: "Pre-drilling intelligence, risk assessment and comparison reports with one click export." },
  { icon: Boxes, title: "Scenario Analysis", desc: "What-if simulation of depth, mud weight and parameters — labeled decision support, never guarantees." },
];

const CAPABILITIES = [
  "Deterministic extraction pipeline with simulated OCR for scanned PDFs",
  "Local hashed-BoW embeddings + hybrid keyword-vector retrieval (RAG)",
  "Evidence-weighted ML risk scoring across 8 drilling hazard types",
  "Explainable AI panels: probability · confidence · evidence wells · factors",
  "Every output labeled: Historical Data / AI Analysis / Prediction / Recommendation",
  "Future-ready WebSocket-ready architecture for real-time WITSML feeds",
];

export function Landing({ onExplore, onDemo }: { onExplore: () => void; onDemo: () => void }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ================= HERO ================= */}
      <header className="relative overflow-hidden grid-bg border-b border-border/60">
        <div aria-hidden className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 left-1/3 h-[480px] w-[720px] rounded-full bg-cyan-500/10 blur-[120px]" />
          <div className="absolute bottom-0 right-10 h-72 w-96 rounded-full bg-sky-600/8 blur-[100px]" />
        </div>

        <nav className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between" aria-label="Main navigation">
          <Logo />
          <div className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">Features</a>
            <a href="#how" className="hover:text-foreground transition-colors">How it works</a>
            <a href="#ai" className="hover:text-foreground transition-colors">AI</a>
            <a href="#tech" className="hover:text-foreground transition-colors">Technology</a>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onExplore}>Sign in</Button>
            <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-semibold" onClick={onExplore}>
              Launch Platform <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </nav>

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-14 pb-16 sm:pt-20 sm:pb-20 text-center">
          <motion.div variants={fade} initial="hidden" animate="show" custom={0}>
            <Badge variant="outline" className="mb-5 border-cyan-400/40 text-cyan-300 bg-cyan-400/5 tracking-wider uppercase text-[11px]">
              <Sparkles className="h-3 w-3 mr-1.5" /> AI-Powered Offset Well Knowledge & Decision Support
            </Badge>
          </motion.div>
          <motion.h1
            variants={fade} initial="hidden" animate="show" custom={1}
            className="text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tighter leading-[1.02]"
          >
            Turn Historical Wells Into
            <span className="block text-gradient-cyan pb-2">Drilling Intelligence.</span>
          </motion.h1>
          <motion.p
            variants={fade} initial="hidden" animate="show" custom={2}
            className="mt-5 max-w-2xl mx-auto text-muted-foreground text-sm sm:text-base leading-relaxed"
          >
            From Offset Wells to Intelligent Decisions. eRTMAC-NWIS transforms fragmented
            drilling history into AI-powered, explainable intelligence for safer and smarter well planning.
          </motion.p>
          <motion.div variants={fade} initial="hidden" animate="show" custom={3} className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" className="bg-cyan-500 hover:bg-cyan-400 text-background font-semibold px-6 shadow-lg shadow-cyan-500/25" onClick={onExplore}>
              Explore Platform <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            <Button size="lg" variant="outline" className="border-border hover:bg-secondary" onClick={onDemo}>
              <PlayCircle className="mr-2 h-4 w-4" /> View Demo
            </Button>
          </motion.div>
          <p className="mt-4 text-[11px] text-muted-foreground/70">{DEMO_DATA_NOTICE}</p>

          {/* Animated pipeline */}
          <motion.div variants={fade} initial="hidden" animate="show" custom={4} className="mt-12 max-w-5xl mx-auto">
            <PipelineFlow />
          </motion.div>
        </div>
      </header>

      <main>
        {/* ================= PROBLEM / SOLUTION ================= */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20 grid md:grid-cols-2 gap-6">
          <ProblemCard />
          <SolutionCard />
        </section>

        {/* ================= FEATURES ================= */}
        <section id="features" className="border-y border-border/60 bg-secondary/20">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
            <SectionHeading eyebrow="Core Features" title="A complete intelligence workflow" sub="Every module a drilling engineer needs to de-risk the next well — from document ingestion to explainable predictions." />
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-10 stagger">
              {FEATURES.map((f) => (
                <div key={f.title} className="glass-panel rounded-xl p-5 hover:border-primary/30 hover:-translate-y-0.5 transition-all duration-200 group">
                  <div className="h-9 w-9 rounded-lg bg-cyan-400/10 border border-cyan-400/20 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                    <f.icon className="h-4.5 w-4.5 text-cyan-300" />
                  </div>
                  <h3 className="font-semibold text-sm">{f.title}</h3>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= HOW IT WORKS ================= */}
        <section id="how" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <SectionHeading eyebrow="How It Works" title="Nineteen steps, one fluid workflow" sub="From login to exported PDF report — here is the golden path engineers follow on the platform." />
          <ol className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {[
              "Sign in", "Select field", "Open planned well W-501", "Upload historical reports",
              "AI extracts data", "Review extractions", "Explore well map", "Find nearby wells",
              "Rank similar offsets", "Compare wells side-by-side", "Analyze historical events", "Generate risk zones",
              "Review depth-based alerts", "Ask the drilling assistant", "Run scenario analysis", "Generate intelligence report",
              "Export evidence-backed PDF", "Track model performance", "Feed lessons back to the team",
            ].map((step, i) => (
              <li key={i} className="flex items-center gap-3 glass-panel rounded-lg px-3.5 py-3">
                <span className="mono-num text-[11px] font-semibold text-cyan-300 w-6 shrink-0">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-xs text-foreground/85">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* ================= AI CAPABILITIES ================= */}
        <section id="ai" className="border-y border-border/60 bg-gradient-to-b from-cyan-500/[0.04] to-transparent">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20 grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <SectionHeading align="left" eyebrow="AI Capabilities" title="Transparent AI you can interrogate" sub="Not a black box: every prediction cites its historical evidence and separates fact from inference." />
              <ul className="mt-8 space-y-3">
                {CAPABILITIES.map((c) => (
                  <li key={c} className="flex gap-3 text-sm text-foreground/85">
                    <CircleCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
              <div className="flex items-center gap-2 mb-4 text-[11px] uppercase tracking-widest text-muted-foreground">
                <Bot className="h-4 w-4 text-cyan-300" /> Explainable prediction sample
              </div>
              <div className="rounded-xl border border-red-400/25 bg-red-400/5 p-4">
                <div className="flex items-baseline justify-between">
                  <p className="font-mono text-sm font-semibold text-red-300">STUCK PIPE RISK</p>
                  <p className="mono-num text-3xl font-bold text-red-400">78%</p>
                </div>
                <div className="h-1.5 rounded-full bg-background/60 mt-3 overflow-hidden">
                  <motion.div initial={{ width: 0 }} whileInView={{ width: "78%" }} viewport={{ once: true }} transition={{ duration: 1.1, ease: "easeOut" }} className="h-full rounded-full bg-gradient-to-r from-amber-400 to-red-500" />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                  <div><dt className="text-muted-foreground">Confidence</dt><dd className="mono-num mt-0.5">91%</dd></div>
                  <div><dt className="text-muted-foreground">Depth window</dt><dd className="mono-num mt-0.5">2750–2900 m</dd></div>
                  <div><dt className="text-muted-foreground">Formation similarity</dt><dd className="mono-num mt-0.5">93%</dd></div>
                  <div><dt className="text-muted-foreground">Evidence</dt><dd className="mt-0.5">4 of 6 similar wells</dd></div>
                </dl>
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {["W-101", "W-103", "W-108", "W-110"].map((w) => (
                    <span key={w} className="text-[10px] mono-num px-2 py-0.5 rounded-md border border-border bg-secondary/60">{w}</span>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed">{DEMO_DATA_NOTICE}</p>
            </div>
          </div>
        </section>

        {/* ================= DASHBOARD PREVIEW ================= */}
        <DashboardPreview />

        {/* ================= ROADMAP / SECURITY / TECH ================= */}
        <section id="tech" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20 space-y-16">
          <div>
            <SectionHeading eyebrow="Future Roadmap" title="Built for real-time integration" sub="The prototype runs on a simulated feed today; the same surfaces will bind to live streams when instrumentation is connected." />
            <div className="grid sm:grid-cols-3 gap-4 mt-8">
              {[
                { icon: Activity, t: "Live Mode (simulated)", d: "Sensor snapshot engine already pattern-matches against analog history every tick." },
                { icon: Network, t: "Streaming architecture", d: "WebSocket-ready gateway prepared for WITSML / OPC-UA drill-site telemetry." },
                { icon: BookOpenText, t: "Continuous learning", d: "Engineer-reviewed extractions and accepted reports enrich the knowledge base." },
              ].map((x) => (
                <div key={x.t} className="glass-panel rounded-xl p-5">
                  <x.icon className="h-5 w-5 text-cyan-300 mb-2.5" />
                  <h3 className="font-semibold text-sm">{x.t}</h3>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{x.d}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <SecurityCard />
            <TechCard />
          </div>
        </section>

        {/* ================= CTA ================= */}
        <section className="relative overflow-hidden border-t border-border/60">
          <div aria-hidden className="absolute inset-0 grid-bg opacity-60" />
          <div className="absolute inset-0 bg-[radial-gradient(600px_240px_at_50%_120%,rgba(34,211,238,0.14),transparent)]" aria-hidden />
          <div className="relative max-w-3xl mx-auto px-5 py-20 text-center">
            <Workflow className="mx-auto h-10 w-10 text-cyan-300 mb-4" />
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">From Offset Wells to Intelligent Decisions.</h2>
            <p className="mt-4 text-muted-foreground text-sm sm:text-base">
              Explore the full platform with the synthetic demo dataset — 51 wells, hundreds of events,
              an indexed knowledge base and a live AI assistant, ready in seconds.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="bg-cyan-500 hover:bg-cyan-400 text-background font-semibold px-7 shadow-xl shadow-cyan-500/25" onClick={onExplore}>
                Launch eRTMAC-NWIS <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" onClick={onDemo}>One-click demo login</Button>
            </div>
            <p className="mt-6 text-[11px] text-muted-foreground/70 flex items-center justify-center gap-1.5">
              <Lock className="h-3 w-3" /> AI-generated insights are decision-support information and must be reviewed by qualified drilling professionals.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 bg-sidebar mt-auto">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Logo compact />
          <p className="text-[11px] text-muted-foreground text-center">
            Software-only prototype for drilling decision support · {DEMO_DATA_NOTICE}
          </p>
          <p className="text-[11px] text-muted-foreground">© {new Date().getFullYear()} eRTMAC-NWIS</p>
        </div>
      </footer>
    </div>
  );
}

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400 to-sky-600 flex items-center justify-center shadow-md shadow-cyan-500/25 shrink-0">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-background" fill="currentColor" aria-hidden>
          <path d="M12 2L4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4zm0 4.2c1.7 1.1 3 2.1 3 3.8s-1.3 3.4-3 4.5c-1.7-1.1-3-2.8-3-4.5s1.3-2.7 3-3.8z" />
        </svg>
      </div>
      <div className="leading-tight">
        <p className="font-bold tracking-tight text-sm">eRTMAC-NWIS</p>
        {!compact && <p className="text-[9px] tracking-[0.2em] uppercase text-muted-foreground">Nearby Wells Intelligence System</p>}
      </div>
    </div>
  );
}

function PipelineFlow() {
  const icons = [Database, ScanLine, Layers, Radar, Compass];
  return (
    <div className="glass-panel rounded-2xl p-5 sm:p-7">
      <div className="flex flex-col lg:flex-row items-stretch gap-2">
        {PIPELINE.map((stage, i) => {
          const Icon = icons[i];
          return (
            <React.Fragment key={stage.label}>
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.12, duration: 0.5 }}
                className="flex-1 min-w-0 rounded-xl border border-border/80 bg-secondary/40 px-3.5 py-4 flex lg:flex-col items-center gap-3 lg:text-center hover:border-cyan-400/35 transition-colors"
              >
                <span className="h-9 w-9 rounded-lg bg-cyan-400/10 border border-cyan-400/25 flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4 text-cyan-300" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{stage.label}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{stage.desc}</p>
                </div>
              </motion.div>
              {i < PIPELINE.length - 1 && (
                <div className="flex lg:flex-col items-center justify-center px-0.5" aria-hidden>
                  <svg width="20" height="20" viewBox="0 0 20 20" className="rotate-90 lg:rotate-0 text-cyan-400/70">
                    <line x1="4" y1="10" x2="13" y2="10" stroke="currentColor" strokeWidth="1.6" className="flow-line" />
                    <path d="M11 6l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function ProblemCard() {
  return (
    <motion.div variants={fade} initial="hidden" whileInView="show" viewport={{ once: true }} className="rounded-2xl border border-red-400/20 bg-red-400/[0.04] p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-red-300/90 font-semibold flex items-center gap-2"><ShieldAlert className="h-3.5 w-3.5" /> The Problem</p>
      <h2 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight">Offset-well experience is fragmented and unsearchable.</h2>
      <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
        {[
          "Years of end-of-well reports sit as scanned PDFs with no structure.",
          "Lessons learned live in engineers' heads or scattered spreadsheets.",
          "Risk exposure near a new location is evaluated manually, under time pressure.",
          "The same stuck-pipe zone is rediscovered — expensively — well after well.",
        ].map((t) => (
          <li key={t} className="flex gap-2.5"><span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-red-400/70 shrink-0" />{t}</li>
        ))}
      </ul>
    </motion.div>
  );
}

function SolutionCard() {
  return (
    <motion.div variants={fade} initial="hidden" whileInView="show" viewport={{ once: true }} custom={1} className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-emerald-300/90 font-semibold flex items-center gap-2"><Sparkles className="h-3.5 w-3.5" /> The Solution</p>
      <h2 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight">An AI knowledge layer over your entire drilling history.</h2>
      <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
        {[
          "Automated extraction turns reports into structured, searchable knowledge.",
          "Similarity engine surfaces the most relevant offsets with ranked evidence.",
          "Risk zones are predicted per depth band with confidence and citations.",
          "Every answer distinguishes historical fact, inference and recommendation.",
        ].map((t) => (
          <li key={t} className="flex gap-2.5"><CircleCheck className="h-4 w-4 text-emerald-400/90 shrink-0 mt-0.5" />{t}</li>
        ))}
      </ul>
    </motion.div>
  );
}

function DashboardPreview() {
  return (
    <section className="border-y border-border/60 bg-secondary/20 overflow-hidden">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
        <SectionHeading eyebrow="Platform Preview" title="A command center for subsurface decisions" sub="High-density dashboards, GIS mapping, depth-linked risk timelines and an always-available copilot." />
        <motion.div
          initial={{ opacity: 0, y: 32 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }}
          className="mt-10 rounded-2xl border border-border/70 bg-sidebar shadow-2xl shadow-black/40 overflow-hidden"
        >
          {/* fake window chrome */}
          <div className="h-9 border-b border-border/60 flex items-center gap-1.5 px-4">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
            <span className="ml-3 text-[10px] text-muted-foreground mono-num">eRTMAC-NWIS · Field Alpha · Planned Well W-501</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-border/40">
            {[
              { l: "Total Wells", v: "51", i: Globe2 }, { l: "Historical Events", v: "229", i: Activity },
              { l: "Similarity Top Analog", v: "95.6%", i: Radar }, { l: "Indexed Knowledge Chunks", v: "289", i: Database },
            ].map((c) => (
              <div key={c.l} className="bg-sidebar p-4 sm:p-5">
                <div className="flex items-center justify-between text-muted-foreground">
                  <p className="text-[10px] uppercase tracking-wider">{c.l}</p>
                  <c.i className="h-3.5 w-3.5 text-cyan-300/70" />
                </div>
                <p className="mono-num text-2xl font-semibold mt-2">{c.v}</p>
              </div>
            ))}
          </div>
          <div className="grid md:grid-cols-3 gap-px bg-border/40 border-t border-border/40">
            <FakeChart title="Stuck-Pipe Probability" big="78%" tone="danger" width="78%" />
            <FakeChart title="Analog Coverage" big="91%" tone="cyan" width="91%" />
            <FakeChart title="Parameter Completeness" big="87%" tone="green" width="87%" />
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function FakeChart({ title, big, tone, width }: { title: string; big: string; tone: "danger" | "cyan" | "green"; width: string }) {
  const barColor = tone === "danger" ? "from-amber-400 to-red-500" : tone === "green" ? "from-emerald-400 to-teal-500" : "from-cyan-400 to-sky-500";
  return (
    <div className="bg-sidebar p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{title}</p>
        <BellRing className="h-3 w-3 text-muted-foreground/50" />
      </div>
      <p className="mono-num text-xl font-semibold mt-2">{big}</p>
      <div className="h-1.5 rounded-full bg-secondary mt-2.5 overflow-hidden">
        <motion.div initial={{ width: 0 }} whileInView={{ width }} viewport={{ once: true }} transition={{ duration: 1.2 }} className={`h-full rounded-full bg-gradient-to-r ${barColor}`} />
      </div>
      <div className="mt-3 space-y-1.5">
        {[64, 46].map((h) => (
          <div key={h} className="flex items-center gap-2">
            <Users className="h-2.5 w-2.5 text-muted-foreground/40" />
            <div className="h-1.5 flex-1 rounded-full bg-secondary overflow-hidden"><div style={{ width: `${h}%` }} className={`h-full rounded-full bg-gradient-to-r ${barColor} opacity-45`} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SecurityCard() {
  return (
    <div className="glass-panel rounded-2xl p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-cyan-300 font-semibold flex items-center gap-2"><Lock className="h-3.5 w-3.5" /> Security & Trust</p>
      <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
        {[
          "JWT authentication with httpOnly cookies & scrypt password hashing",
          "Role-based access control — Admin, Drilling Engineer, Geologist, Viewer",
          "Full audit trail: user · action · resource · timestamp",
          "File-type validation on ingestion; data-quality engine guards the corpus",
          "Strict advisory-only posture: NWIS never issues equipment commands",
        ].map((s) => <li key={s} className="flex gap-2.5"><CircleCheck className="h-4 w-4 text-cyan-300/80 shrink-0 mt-0.5" />{s}</li>)}
      </ul>
    </div>
  );
}

function TechCard() {
  const stack = [
    ["Frontend", "React 19 · Next.js App Router · TypeScript · Tailwind CSS · shadcn/ui"],
    ["Visualization", "Recharts analytics · Leaflet GIS map · Three.js well trajectories"],
    ["Intelligence", "Similarity engine · Evidence-weighted risk models · Local RAG embeddings · Deterministic NLG"],
    ["Data", "Prisma ORM · SQLite knowledge store · Document chunk indexing · Audit logs"],
  ];
  return (
    <div className="glass-panel rounded-2xl p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-cyan-300 font-semibold flex items-center gap-2"><Cpu className="h-3.5 w-3.5" /> Technology</p>
      <dl className="mt-4 space-y-4">
        {stack.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-semibold text-foreground/90">{k}</dt>
            <dd className="text-xs text-muted-foreground mt-1 leading-relaxed">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex items-center gap-2 text-[10px] text-muted-foreground border-t border-border/60 pt-4">
        <ServerCog className="h-3.5 w-3.5" /> Deployable fully offline — local deterministic AI requires no external API keys.
      </div>
    </div>
  );
}

export function SectionHeading({ eyebrow, title, sub, align = "center" }: { eyebrow: string; title: string; sub?: string; align?: "center" | "left" }) {
  return (
    <div className={align === "center" ? "text-center max-w-2xl mx-auto" : "max-w-xl"}>
      <p className="text-[11px] uppercase tracking-[0.2em] text-cyan-300/90 font-semibold">{eyebrow}</p>
      <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight">{title}</h2>
      {sub && <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{sub}</p>}
    </div>
  );
}
