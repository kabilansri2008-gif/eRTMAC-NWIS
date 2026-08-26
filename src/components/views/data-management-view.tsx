"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Inbox, Cog, ScanLine, Sparkles, Network, Database, CheckCircle2, X, CloudUpload,
  Search, RefreshCw, Trash2, Play, ClipboardCheck, FileWarning, Wand2, EyeOff,
  Loader2, Plus, Lock, FileText, FileSpreadsheet, FileJson2, FileType2, AlertTriangle,
} from "lucide-react";
import { PageHeader, Panel, StateBlock, AILabel } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { api } from "@/components/shared/api";
import { useApp } from "@/lib/store";
import { EVENT_LABELS, SEVERITIES, DEMO_DATA_NOTICE, AI_DISCLAIMER } from "@/lib/constants";
import { canEdit, fmtBytes, fmtDate, ConfidenceDonut, FieldConfBar } from "@/components/views/dataops/bits";

// ---------------------------------------------------------------- constants

const DOC_TYPES = ["FINAL_REPORT", "DAILY_DRILLING", "WELL_LOG", "PORE_PRESSURE", "OTHER"] as const;
const DOC_TYPE_LABELS: Record<string, string> = {
  FINAL_REPORT: "Final Report",
  DAILY_DRILLING: "Daily Drilling",
  WELL_LOG: "Well Log",
  PORE_PRESSURE: "Pore Pressure",
  OTHER: "Other",
};

const STATUS_FILTERS = ["ALL", "PROCESSING", "OCR", "EXTRACTING", "STRUCTURING", "INDEXED", "COMPLETE"] as const;

const ACCEPT_RE = /\.(pdf|csv|xlsx|xls|txt|json)$/i;
const MAX_BYTES = 40 * 1024 * 1024;
const ACCEPTED_HINT = "PDF · CSV · Excel (.xlsx/.xls) · TXT · JSON — max 40 MB";

const STAGES = [
  { key: "RECEIVED", label: "Received", icon: Inbox },
  { key: "PROCESSING", label: "Processing", icon: Cog },
  { key: "OCR", label: "OCR", icon: ScanLine },
  { key: "EXTRACTING", label: "Extracting", icon: Sparkles },
  { key: "STRUCTURING", label: "Structuring", icon: Network },
  { key: "INDEXED", label: "Indexed", icon: Database },
  { key: "COMPLETE", label: "Complete", icon: CheckCircle2 },
] as const;

const STAGE_PROGRESS: Record<string, number> = {
  RECEIVED: 5, PROCESSING: 15, OCR: 38, EXTRACTING: 62, STRUCTURING: 78, INDEXED: 92, COMPLETE: 100,
};

// ---------------------------------------------------------------- types

interface DocListItem {
  id: string; filename: string; mimeType: string; sizeBytes: number;
  docType: string; status: string; progress: number; ocrApplied: boolean;
  pageCount: number | null; reviewState: string | null; error: string | null;
  wellCode: string | null; uploadedByName: string | null; createdAt: string;
  processedAt: string | null; hasExtraction: boolean;
}

interface QualityIssueLite {
  id: string; severity: string; field?: string; message: string;
  metric?: string; scope?: string; code?: string; fixableByNormalize?: boolean;
}

interface ExtractionJson {
  entities: {
    wellId?: string | null; formation?: string | null; bitType?: string | null;
    targetDepthM?: number | null; ropAvg?: number | null; wobAvg?: number | null;
    rpmAvg?: number | null; torqueAvg?: number | null; mudWeightPpg?: number | null;
    pressurePsi?: number | null; nptHours?: number | null;
    events?: Array<{ type: string; depthMdM: number; severity: string; description: string }> | null;
  };
  confidencePerField: Record<string, number>;
  overallConfidence: number;
  ocrApplied: boolean;
  detectedFields: string[];
  textSample: string;
}

interface DocDetail extends DocListItem {
  extractedJson: ExtractionJson | null;
  stagesLog: Array<{ stage: string; at: string }>;
  qualityIssues: QualityIssueLite[];
}

interface Pipeline {
  id: string; filename: string; mimeType: string;
  status: string; progress: number; done: boolean;
}

interface EventRow { type: string; depthMdM: string; severity: string; description: string }

interface ReviewFormState {
  wellId: string; formation: string; bitType: string;
  targetDepthM: string; ropAvg: string; wobAvg: string; rpmAvg: string; torqueAvg: string;
  mudWeightPpg: string; pressurePsi: string; nptHours: string; events: EventRow[];
}

interface DqData {
  issues: Array<QualityIssueLite & { wellCode?: string }>;
  summary: { high: number; medium: number; low: number; total: number };
  completenessByWell: Array<{ wellCode: string; completeness: number; missingMW: number; missingPressure: number }>;
}

// ---------------------------------------------------------------- helpers

const EVENT_OPTIONS = Object.keys(EVENT_LABELS);

function statusTone(status: string): string {
  switch (status) {
    case "COMPLETE": return "text-emerald-300 border-emerald-400/35 bg-emerald-400/10";
    case "FAILED": return "text-red-300 border-red-400/40 bg-red-400/10";
    case "OCR": return "text-amber-200 border-amber-400/35 bg-amber-400/10";
    case "EXTRACTING": return "text-violet-200 border-violet-400/35 bg-violet-400/10";
    case "STRUCTURING": return "text-sky-200 border-sky-400/35 bg-sky-400/10";
    case "INDEXED": return "text-teal-200 border-teal-400/35 bg-teal-400/10";
    default: return "text-cyan-200 border-cyan-400/35 bg-cyan-400/10";
  }
}

function reviewTone(state: string | null): string {
  switch (state) {
    case "ACCEPTED": return "text-emerald-300 border-emerald-400/35 bg-emerald-400/10";
    case "EDITED": return "text-cyan-200 border-cyan-400/35 bg-cyan-400/10";
    case "REJECTED": return "text-red-300 border-red-400/40 bg-red-400/10";
    default: return "text-amber-200 border-amber-400/35 bg-amber-400/10";
  }
}

function sevColor(sev: string): string {
  return sev === "HIGH" || sev === "CRITICAL" ? "#fb7185" : sev === "MEDIUM" ? "#fbbf24" : "#34d399";
}

function numStr(v: unknown): string {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

function strOr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function optNum(s: string): number | undefined {
  if (s.trim() === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function fileTypeIcon(name: string) {
  if (/\.pdf$/i.test(name)) return <FileType2 className="h-3.5 w-3.5" />;
  if (/\.(xlsx|xls|csv)$/i.test(name)) return <FileSpreadsheet className="h-3.5 w-3.5" />;
  if (/\.json$/i.test(name)) return <FileJson2 className="h-3.5 w-3.5" />;
  return <FileText className="h-3.5 w-3.5" />;
}

// =================================================================== VIEW

export default function DataManagementView() {
  const user = useApp((s) => s.user);
  const editor = canEdit(user);

  // ---- queue ----
  const [docs, setDocs] = React.useState<DocListItem[] | null>(null);
  const [docsLoading, setDocsLoading] = React.useState(true);
  const [docsError, setDocsError] = React.useState<string | null>(null);
  const [qInput, setQInput] = React.useState("");
  const [q, setQ] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");

  // ---- upload ----
  const [file, setFile] = React.useState<File | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [docType, setDocType] = React.useState<string>("FINAL_REPORT");
  const [wellCode, setWellCode] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // ---- pipeline ----
  const [pipelines, setPipelines] = React.useState<Pipeline[]>([]);
  const pipelinesRef = React.useRef<Pipeline[]>([]);
  pipelinesRef.current = pipelines;

  // ---- review dialog ----
  const [reviewId, setReviewId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<DocDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<ReviewFormState | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // ---- delete ----
  const [deleteTarget, setDeleteTarget] = React.useState<DocListItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // ---- data quality ----
  const [dq, setDq] = React.useState<DqData | null>(null);
  const [dqLoading, setDqLoading] = React.useState(true);
  const [dqError, setDqError] = React.useState<string | null>(null);
  const [dqScanning, setDqScanning] = React.useState(false);
  const [normalizing, setNormalizing] = React.useState(false);
  const [ignoredIds, setIgnoredIds] = React.useState<Set<string>>(new Set());

  // ------------------------------------------------------------ loaders

  const loadDocs = React.useCallback(async () => {
    setDocsLoading(true);
    setDocsError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (q.trim()) params.set("q", q.trim());
      const qs = params.toString();
      const res = await api.get<{ items: DocListItem[] }>(`/api/documents${qs ? `?${qs}` : ""}`);
      setDocs(res.items);
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      setDocsLoading(false);
    }
  }, [q, statusFilter]);

  const loadQuality = React.useCallback(async () => {
    setDqLoading(true);
    setDqError(null);
    try {
      const res = await api.get<DqData>("/api/data-quality");
      setDq(res);
    } catch (err) {
      setDqError(err instanceof Error ? err.message : "Failed to run quality scan.");
    } finally {
      setDqLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  React.useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  React.useEffect(() => {
    void loadQuality();
  }, [loadQuality]);

  // ------------------------------------------------------------ pipeline poll

  const openReview = React.useCallback(async (id: string) => {
    setReviewId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await api.get<{ document: DocDetail }>(`/api/documents/${id}`);
      setDetail(res.document);
      const ex = res.document.extractedJson?.entities ?? {};
      setForm({
        wellId: strOr(ex.wellId), formation: strOr(ex.formation), bitType: strOr(ex.bitType),
        targetDepthM: numStr(ex.targetDepthM), ropAvg: numStr(ex.ropAvg), wobAvg: numStr(ex.wobAvg),
        rpmAvg: numStr(ex.rpmAvg), torqueAvg: numStr(ex.torqueAvg),
        mudWeightPpg: numStr(ex.mudWeightPpg), pressurePsi: numStr(ex.pressurePsi),
        nptHours: numStr(ex.nptHours),
        events: (ex.events ?? []).map((ev) => ({
          type: ev.type, depthMdM: numStr(ev.depthMdM), severity: ev.severity ?? "MEDIUM",
          description: ev.description ?? "",
        })),
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Failed to load extraction.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const active = pipelines.some((p) => !p.done);
    if (!active) return;
    const iv = setInterval(async () => {
      const cur = pipelinesRef.current.filter((p) => !p.done);
      for (const p of cur) {
        try {
          const res = await api.get<{ document: DocDetail }>(`/api/documents/${p.id}`);
          const d = res.document;
          if (d.status === "COMPLETE") {
            setPipelines((prev) =>
              prev.map((x) => (x.id === p.id ? { ...x, status: "COMPLETE", progress: 100, done: true } : x)),
            );
            window.setTimeout(() => setPipelines((prev) => prev.filter((x) => x.id !== p.id)), 2800);
            toast.success("Document indexed", { description: `${d.filename || "File"} is ready for review.` });
            void loadDocs();
            void loadQuality();
            if (d.extractedJson && d.reviewState === "PENDING") void openReview(p.id);
          } else {
            setPipelines((prev) =>
              prev.map((x) => (x.id === p.id ? { ...x, status: d.status, progress: d.progress } : x)),
            );
          }
        } catch {
          /* transient poll failure — retry next tick */
        }
      }
    }, 700);
    return () => clearInterval(iv);
  }, [pipelines, loadDocs, loadQuality, openReview]);

  // ------------------------------------------------------------ actions

  function acceptFile(f: File | null | undefined) {
    if (!f) return;
    if (!ACCEPT_RE.test(f.name)) {
      toast.error(`Unsupported extension ".${f.name.split(".").pop()}". ${ACCEPTED_HINT}`);
      return;
    }
    if (f.size > MAX_BYTES) {
      toast.error("File exceeds the 40 MB limit.", { description: `${fmtBytes(f.size)} selected — split or compress before ingest.` });
      return;
    }
    setFile(f);
  }

  async function startPipeline(id: string, name: string, mime: string) {
    setPipelines((prev) => [
      ...prev.filter((p) => p.id !== id),
      { id, filename: name, mimeType: mime, status: "PROCESSING", progress: 8, done: false },
    ]);
  }

  async function processDoc(d: DocListItem) {
    if (!editor) return;
    try {
      await api.post(`/api/documents/${d.id}/process`);
      await startPipeline(d.id, d.filename, d.mimeType);
      toast.info("Re-processing document", { description: d.filename });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Processing failed.");
    }
  }

  async function doUpload() {
    if (!file || !editor) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("docType", docType);
      if (wellCode.trim()) fd.append("wellCode", wellCode.trim().toUpperCase());
      const res = await api.post<{ documentId: string }>("/api/documents", fd);
      // begin the staged pipeline immediately; poll via GET /documents/{id}
      void api.post(`/api/documents/${res.documentId}/process`).catch(() => undefined);
      void startPipeline(res.documentId, file.name, file.type || "application/octet-stream");
      toast.info("Upload received", { description: `${file.name} — pipeline running.` });
      setFile(null);
      setWellCode("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function submitReview(decision: "ACCEPTED" | "EDITED" | "REJECTED") {
    if (!detail || !editor) return;
    setSubmitting(true);
    try {
      const edits =
        decision === "EDITED"
          ? {
              wellId: form?.wellId.trim() || undefined,
              formation: form?.formation.trim() || undefined,
              bitType: form?.bitType.trim() || undefined,
              targetDepthM: optNum(form?.targetDepthM ?? ""),
              ropAvg: optNum(form?.ropAvg ?? ""),
              wobAvg: optNum(form?.wobAvg ?? ""),
              rpmAvg: optNum(form?.rpmAvg ?? ""),
              torqueAvg: optNum(form?.torqueAvg ?? ""),
              mudWeightPpg: optNum(form?.mudWeightPpg ?? ""),
              pressurePsi: optNum(form?.pressurePsi ?? ""),
              nptHours: optNum(form?.nptHours ?? ""),
              events: (form?.events ?? []).map((ev) => ({
                type: ev.type,
                depthMdM: optNum(ev.depthMdM) ?? 0,
                severity: ev.severity,
                description: ev.description,
              })),
            }
          : undefined;
      await api.patch(`/api/documents/${detail.id}/review`, { decision, edits });
      toast.success(
        decision === "REJECTED" ? "Extraction rejected." : "Structured facts persisted to wells/events",
        { description: decision === "REJECTED" ? detail.filename : "Entities written to operational tables." },
      );
      setReviewId(null);
      void loadDocs();
      if (decision !== "REJECTED") void loadQuality();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Review submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.del(`/api/documents/${deleteTarget.id}`);
      toast.success("Document deleted", { description: deleteTarget.filename });
      setDeleteTarget(null);
      void loadDocs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  }

  async function autoNormalize() {
    setNormalizing(true);
    try {
      const res = await api.post<{ fixedSamples: number; message?: string }>("/api/data-quality", { action: "AUTO_NORMALIZE" });
      toast.success("Auto-normalize complete", { description: `${res.fixedSamples} sample(s) repaired.` });
      void loadQuality();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Normalize failed.");
    } finally {
      setNormalizing(false);
    }
  }

  async function ignoreIssue(issueId: string) {
    try {
      await api.post("/api/data-quality", { action: "IGNORE", issueId });
      setIgnoredIds((prev) => new Set(prev).add(issueId));
      toast.success("Issue acknowledged — hidden from priority list.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not ignore issue.");
    }
  }

  async function runFullScan() {
    setDqScanning(true);
    setIgnoredIds(new Set());
    await loadQuality();
    setDqScanning(false);
  }

  // ------------------------------------------------------------ derived

  const visibleIssues = (dq?.issues ?? []).filter((i) => !ignoredIds.has(i.id));
  const grouped = (["HIGH", "MEDIUM", "LOW"] as const)
    .map((sev) => ({ sev, list: visibleIssues.filter((i) => i.severity === sev) }))
    .filter((g) => g.list.length > 0);
  const worst12 = (dq?.completenessByWell ?? []).slice(0, 12);

  // ============================================================ render

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Data Management"
        description="Ingest documents, run the AI extraction pipeline, review structured facts and keep the corpus healthy."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Data Management" }]}
        actions={
          <>
            <AILabel kind="AI_ANALYSIS" />
            <Button variant="outline" size="sm" onClick={() => { void loadDocs(); void loadQuality(); }} disabled={docsLoading}>
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${docsLoading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </>
        }
      />

      {/* ------------------------- A · UPLOAD ------------------------- */}
      <Panel title="Ingest Document" subtitle={ACCEPTED_HINT} dense>
        <div className="grid lg:grid-cols-3 gap-0">
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload file dropzone"
            onClick={() => editor && fileInputRef.current?.click()}
            onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && editor) fileInputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); if (editor) setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (editor) acceptFile(e.dataTransfer.files?.[0]); }}
            className={`lg:col-span-2 m-3 rounded-xl border-2 border-dashed transition-all cursor-pointer px-6 py-8 text-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              dragOver ? "border-primary bg-primary/10 scale-[1.005]" : "border-border/70 hover:border-primary/40 hover:bg-secondary/30"
            } ${!editor ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,.csv,.xlsx,.xls,.txt,.json"
              onChange={(e) => acceptFile(e.target.files?.[0])}
            />
            <CloudUpload className={`mx-auto h-9 w-9 mb-3 ${dragOver ? "text-primary" : "text-muted-foreground/70"}`} />
            {file ? (
              <div className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5">
                {fileTypeIcon(file.name)}
                <span className="text-xs font-medium max-w-[240px] truncate">{file.name}</span>
                <span className="mono-num text-[10px] text-muted-foreground">{fmtBytes(file.size)}</span>
                <button
                  type="button"
                  aria-label="Remove selected file"
                  onClick={(e) => { e.stopPropagation(); setFile(null); }}
                  className="ml-1 rounded p-0.5 hover:bg-destructive/20 focus-visible:outline-none"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium">Drag &amp; drop a file here, or click to browse</p>
                <p className="text-[11px] text-muted-foreground mt-1">{ACCEPTED_HINT}</p>
              </>
            )}
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-border/60 p-4 space-y-3">
            {!editor && (
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <Lock className="h-3 w-3 shrink-0" /> Requires Drilling Engineer role or higher.
              </p>
            )}
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Document type</label>
              <Select value={docType} onValueChange={setDocType} disabled={!editor}>
                <SelectTrigger className="w-full mt-1 h-8 text-xs" size="sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{DOC_TYPE_LABELS[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Link to well (optional)</label>
              <Input
                value={wellCode}
                onChange={(e) => setWellCode(e.target.value)}
                placeholder="W-103"
                disabled={!editor}
                className="mt-1 h-8 text-xs mono-num"
              />
            </div>
            <Button
              size="sm"
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
              disabled={!file || uploading || !editor}
              onClick={() => void doUpload()}
            >
              {uploading ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <CloudUpload className="h-4 w-4 mr-1.5" />}
              {uploading ? "Uploading…" : "Upload & Process"}
            </Button>
          </div>
        </div>

        {/* pipeline cards */}
        {pipelines.length > 0 && (
          <div className="px-3 pb-3 space-y-2 stagger">
            {pipelines.map((p) => {
              const idx = Math.max(0, STAGES.findIndex((s) => s.key === p.status));
              const prog = p.done ? 100 : p.progress || STAGE_PROGRESS[p.status] || 8;
              return (
                <div key={p.id} className="rounded-xl border border-border/70 bg-secondary/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {fileTypeIcon(p.filename)}
                    <p className="text-xs font-semibold truncate max-w-[320px]">{p.filename}</p>
                    {p.done ? (
                      <span className="text-[10px] text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Indexed successfully
                      </span>
                    ) : (
                      <span className="mono-num text-[10px] text-muted-foreground">{prog}%</span>
                    )}
                  </div>
                  {/* stage stepper */}
                  <div className="flex items-center gap-0 mt-3 mb-3 overflow-x-auto scrollbar-thin pb-1">
                    {STAGES.map((s, i) => {
                      const state = i < idx ? "done" : i === idx ? "current" : "pending";
                      const Icon = s.icon;
                      const isOcrPdf = s.key === "OCR" && state === "current" && /pdf/i.test(p.mimeType);
                      return (
                        <React.Fragment key={s.key}>
                          {i > 0 && (
                            <div className={`h-px flex-1 min-w-[14px] ${i <= idx ? "bg-primary/60" : "bg-border"}`} />
                          )}
                          <div
                            className="fade-up flex flex-col items-center gap-1 shrink-0 px-1"
                            style={{ animationDelay: `${i * 45}ms` }}
                            title={s.label}
                          >
                            <span
                              className={`grid place-items-center h-7 w-7 rounded-full border transition-colors ${
                                state === "done"
                                  ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
                                  : state === "current"
                                    ? "border-primary/60 bg-primary/15 text-primary shadow-[0_0_10px_rgba(34,211,238,0.25)]"
                                    : "border-border bg-secondary/40 text-muted-foreground/50"
                              }`}
                            >
                              <Icon className={`h-3.5 w-3.5 ${state === "current" ? (isOcrPdf ? "animate-pulse drop-shadow-[0_0_7px_rgba(34,211,238,0.85)]" : "animate-pulse") : ""}`} />
                            </span>
                            <span className={`text-[8.5px] uppercase tracking-wide whitespace-nowrap ${state === "pending" ? "text-muted-foreground/40" : "text-foreground/75"}`}>
                              {s.label}
                            </span>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <Progress value={prog} className="h-1.5" aria-label={`Pipeline progress ${prog}%`} />
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* --------------------- B + C/D grid -------------------- */}
      <div className="grid xl:grid-cols-5 gap-4 items-start">
        {/* B · queue */}
        <Panel
          title="Document Queue"
          subtitle={`${docs?.length ?? "…"} document(s)${statusFilter !== "ALL" ? ` · ${statusFilter.toLowerCase()}` : ""}`}
          className="xl:col-span-3"
          actions={
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                <Input
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder="Search filename / well…"
                  className="pl-7 h-8 w-44 text-xs"
                  aria-label="Search documents"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-[118px] text-xs" size="sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUS_FILTERS.map((s) => (
                    <SelectItem key={s} value={s}>{s === "ALL" ? "All statuses" : s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          }
        >
          {docsLoading && !docs ? (
            <StateBlock kind="loading" />
          ) : docsError ? (
            <StateBlock kind="error" title="Queue failed to load" message={docsError} action={<Button variant="outline" size="sm" onClick={() => void loadDocs()}>Retry</Button>} />
          ) : !docs || docs.length === 0 ? (
            <StateBlock
              kind="empty"
              title={q || statusFilter !== "ALL" ? "No matching documents" : "No documents yet"}
              message={q || statusFilter !== "ALL" ? "Adjust search or filters." : "Upload a report above to kick off ingestion."}
              action={q || statusFilter !== "ALL" ? <Button variant="outline" size="sm" onClick={() => { setQInput(""); setStatusFilter("ALL"); }}>Clear filters</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs" aria-label="Document queue">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                    <th className="py-2 px-3">Filename</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Pages</th>
                    <th className="py-2 px-2">Well</th>
                    <th className="py-2 px-2">Review</th>
                    <th className="py-2 px-2">Uploaded</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id} className="border-b border-border/40 last:border-0 hover:bg-secondary/40 transition-colors align-middle">
                      <td className="py-2 px-3 max-w-[210px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-muted-foreground shrink-0">{fileTypeIcon(d.filename)}</span>
                          <div className="min-w-0">
                            <p className="truncate font-medium" title={d.filename}>{d.filename}</p>
                            <p className="text-[9.5px] text-muted-foreground mono-num">{fmtBytes(d.sizeBytes)}{d.ocrApplied ? " · OCR" : ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[10.5px] text-muted-foreground">{DOC_TYPE_LABELS[d.docType] ?? d.docType}</td>
                      <td className="py-2 px-2">
                        <div className="space-y-1 min-w-[86px]">
                          <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium tracking-wide ${statusTone(d.status)}`}>
                            {d.status}
                          </span>
                          {d.status !== "COMPLETE" && (
                            <Progress value={d.progress || 4} className="h-1" aria-label={`${d.progress}%`} />
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right mono-num text-muted-foreground">{d.pageCount ?? "—"}</td>
                      <td className="py-2 px-2 mono-num text-[11px]">{d.wellCode ?? <span className="text-muted-foreground/50">—</span>}</td>
                      <td className="py-2 px-2">
                        {d.reviewState ? (
                          <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium ${reviewTone(d.reviewState)}`}>{d.reviewState}</span>
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-[10px] text-muted-foreground whitespace-nowrap">{fmtDate(d.createdAt)}</td>
                      <td className="py-2 px-3">
                        <div className="flex items-center justify-end gap-1">
                          {d.status !== "COMPLETE" && (
                            <Button
                              variant="ghost" size="sm" className="h-7 px-2 text-[11px]"
                              disabled={!editor}
                              title={!editor ? "Requires Drilling Engineer role" : "Re-run processing pipeline"}
                              onClick={() => void processDoc(d)}
                            >
                              <Play className="h-3 w-3 mr-1" /> Process
                            </Button>
                          )}
                          {d.status === "COMPLETE" && d.hasExtraction && d.reviewState === "PENDING" && (
                            <Button
                              variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-cyan-200 hover:text-cyan-100"
                              title="Review extracted entities"
                              onClick={() => void openReview(d.id)}
                            >
                              <ClipboardCheck className="h-3 w-3 mr-1" /> Review
                            </Button>
                          )}
                          <Button
                            variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-red-300/90 hover:text-red-200 hover:bg-red-400/10"
                            disabled={!editor}
                            title={!editor ? "Requires Drilling Engineer role" : "Delete document"}
                            onClick={() => setDeleteTarget(d)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* D · data quality engine */}
        <Panel
          title="Data Quality Engine"
          subtitle="missing values · unit drift · duplicates"
          className="xl:col-span-2"
          actions={
            <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void runFullScan()} disabled={dqLoading || dqScanning}>
              <RefreshCw className={`h-3 w-3 mr-1 ${dqLoading || dqScanning ? "animate-spin" : ""}`} /> Run Full Scan
            </Button>
          }
        >
          <div className="max-h-[560px] overflow-y-auto scrollbar-thin pr-0.5 space-y-3">
            {dqLoading && !dq ? (
              <StateBlock kind="loading" />
            ) : dqError ? (
              <StateBlock kind="error" title="Scan failed" message={dqError} action={<Button variant="outline" size="sm" onClick={() => void loadQuality()}>Retry scan</Button>} />
            ) : dq ? (
              <>
                {/* summary chips */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["High", dq.summary.high, "#fb7185"],
                      ["Medium", dq.summary.medium, "#fbbf24"],
                      ["Low", dq.summary.low, "#34d399"],
                    ] as Array<[string, number, string]>
                  ).map(([label, count, color]) => (
                    <div key={label} className="rounded-lg border border-border/70 bg-secondary/30 px-2.5 py-2 flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
                      <span className="mono-num text-base font-bold" style={{ color }}>{count}</span>
                    </div>
                  ))}
                </div>

                {/* completeness worst 12 */}
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">Parameter Completeness — Worst 12 Wells</p>
                  <div className="rounded-lg border border-border/60 overflow-x-auto scrollbar-thin">
                    <table className="w-full text-left text-[11px]" aria-label="Completeness by well">
                      <thead>
                        <tr className="text-[9.5px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                          <th className="py-1.5 px-2">Well</th>
                          <th className="py-1.5 px-2">Complete</th>
                          <th className="py-1.5 px-2 text-right">Miss MW</th>
                          <th className="py-1.5 px-2 text-right">Miss Press.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {worst12.length === 0 && (
                          <tr><td colSpan={4} className="py-3 px-2 text-center text-muted-foreground">No wells sampled yet.</td></tr>
                        )}
                        {worst12.map((w) => (
                          <tr key={w.wellCode} className="border-b border-border/30 last:border-0">
                            <td className="py-1.5 px-2 mono-num font-medium">{w.wellCode}</td>
                            <td className="py-1.5 px-2 w-[38%]">
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 flex-1 rounded-full bg-secondary overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.max(2, w.completeness)}%`,
                                      background: w.completeness >= 80 ? "#34d399" : w.completeness >= 60 ? "#fbbf24" : "#fb7185",
                                    }}
                                  />
                                </div>
                                <span className="mono-num text-[10px] w-7 text-right tabular-nums">{w.completeness}%</span>
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-right mono-num">
                              <span className={w.missingMW > 0 ? "text-amber-300" : "text-muted-foreground/50"}>{w.missingMW}%</span>
                            </td>
                            <td className="py-1.5 px-2 text-right mono-num">
                              <span className={w.missingPressure > 0 ? "text-amber-300" : "text-muted-foreground/50"}>{w.missingPressure}%</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* grouped issues */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Issues ({visibleIssues.length})</p>
                    {dq.summary.total > visibleIssues.length && (
                      <span className="text-[9.5px] text-muted-foreground">{dq.summary.total - visibleIssues.length} acknowledged</span>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {grouped.length === 0 && <StateBlock kind="empty" title="Corpus healthy" message="No open data-quality issues." />}
                    {grouped.map((g) => (
                      <div key={g.sev}>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: sevColor(g.sev) }} />
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{g.sev} ({g.list.length})</span>
                        </div>
                        <div className="space-y-1.5">
                          {g.list.map((i) => (
                            <div key={i.id} className="rounded-lg border border-border/60 bg-secondary/25 px-2.5 py-2">
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" style={{ color: sevColor(i.severity) }} />
                                <p className="text-[11px] leading-snug flex-1">{i.message}{i.metric ? <span className="mono-num text-muted-foreground"> ({i.metric})</span> : null}</p>
                              </div>
                              <div className="flex items-center justify-end gap-1 mt-1.5">
                                {!!i.fixableByNormalize && i.field === "mudWeightPpg" && (
                                  <Button variant="outline" size="sm" className="h-6 px-2 text-[10px]" disabled={!editor || normalizing} onClick={() => void autoNormalize()}>
                                    {normalizing ? <Loader2 className="h-2.5 w-2.5 mr-1 animate-spin" /> : <Wand2 className="h-2.5 w-2.5 mr-1" />}
                                    Auto-normalize
                                  </Button>
                                )}
                                <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px] text-muted-foreground" disabled={!editor} onClick={() => void ignoreIssue(i.id)}>
                                  <EyeOff className="h-2.5 w-2.5 mr-1" /> Ignore
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-[9.5px] text-muted-leading text-muted-foreground leading-relaxed border-t border-border/40 pt-2">
                  {DEMO_DATA_NOTICE} Auto-normalize applies a conservative kg/l → ppg heuristic to out-of-envelope mud weights.
                </p>
              </>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* --------------------- C · review dialog -------------------- */}
      <Dialog open={reviewId != null} onOpenChange={(v) => { if (!v) { setReviewId(null); setDetail(null); } }}>
        <DialogContent className="max-w-5xl max-h-[88vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-sm flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              Extraction Review {detail ? <span className="text-muted-foreground font-normal">· {detail.filename}</span> : null}
            </DialogTitle>
            <DialogDescription className="text-[11px]">
              Verify AI-extracted entities before they are persisted into wells &amp; events. Edit anything wrong, then Save Edits.
            </DialogDescription>
          </DialogHeader>

          {detailLoading ? (
            <StateBlock kind="loading" />
          ) : detailError ? (
            <StateBlock
              kind="error" title="Extraction unavailable" message={detailError}
              action={<Button variant="outline" size="sm" onClick={() => reviewId && void openReview(reviewId)}>Retry</Button>}
            />
          ) : detail && detail.extractedJson && form ? (
            <div className="grid md:grid-cols-2 gap-4 overflow-y-auto scrollbar-thin pr-1 flex-1 min-h-0">
              {/* LEFT — editable entities */}
              <div className="space-y-2.5">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Extracted Entities</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["Well ID", "wellId", "W-103"],
                      ["Formation", "formation", "Zubair Sandstone"],
                      ["Target Depth (m)", "targetDepthM", "2950"],
                      ["Avg ROP (m/h)", "ropAvg", "22.5"],
                      ["Avg WOB (klb)", "wobAvg", "26"],
                      ["Avg RPM", "rpmAvg", "130"],
                      ["Torque (klb·ft)", "torqueAvg", "21"],
                      ["Mud Weight (ppg)", "mudWeightPpg", "12.2"],
                      ["Pressure (psi)", "pressurePsi", "4800"],
                      ["NPT (hours)", "nptHours", "18"],
                      ["Bit Type", "bitType", "PDC 6-blade"],
                    ] as Array<[string, keyof Omit<ReviewFormState, "events">, string]>
                  ).map(([label, key, ph]) => (
                    <div key={key}>
                      <label className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</label>
                      <Input
                        value={form[key]}
                        placeholder={ph}
                        onChange={(e) => setForm({ ...form, [key]: e.target.value } as ReviewFormState)}
                        className={`mt-0.5 h-7 text-xs ${key === "wellId" ? "mono-num" : ""}`}
                      />
                    </div>
                  ))}
                </div>

                {/* events editor */}
                <div className="pt-1">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Events ({form.events.length})</p>
                    <Button
                      variant="outline" size="sm" className="h-6 px-2 text-[10px]" disabled={!editor}
                      onClick={() => setForm({ ...form, events: [...form.events, { type: "STUCK_PIPE", depthMdM: "", severity: "MEDIUM", description: "" }] })}
                    >
                      <Plus className="h-3 w-3 mr-1" /> Add event
                    </Button>
                  </div>
                  <div className="space-y-2 max-h-[230px] overflow-y-auto scrollbar-thin pr-0.5">
                    {form.events.length === 0 && <p className="text-[11px] text-muted-foreground italic px-1">No events extracted.</p>}
                    {form.events.map((ev, ei) => (
                      <div key={ei} className="rounded-lg border border-border/60 bg-secondary/25 p-2 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <Select value={ev.type} onValueChange={(v) => setForm({ ...form, events: form.events.map((x, xi) => xi === ei ? { ...x, type: v } : x) })} disabled={!editor}>
                            <SelectTrigger className="h-7 flex-1 text-[11px]" size="sm"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {EVENT_OPTIONS.map((t) => <SelectItem key={t} value={t}>{EVENT_LABELS[t] ?? t}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Input
                            type="number"
                            value={ev.depthMdM}
                            placeholder="Depth m MD"
                            onChange={(e) => setForm({ ...form, events: form.events.map((x, xi) => xi === ei ? { ...x, depthMdM: e.target.value } : x) })}
                            className="h-7 w-28 mono-num text-[11px]"
                            disabled={!editor}
                          />
                          <Select value={ev.severity} onValueChange={(v) => setForm({ ...form, events: form.events.map((x, xi) => xi === ei ? { ...x, severity: v } : x) })} disabled={!editor}>
                            <SelectTrigger className="h-7 w-[104px] text-[11px]" size="sm"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <button
                            type="button"
                            aria-label="Remove event row"
                            disabled={!editor}
                            onClick={() => setForm({ ...form, events: form.events.filter((_, xi) => xi !== ei) })}
                            className="rounded p-1 hover:bg-destructive/20 text-muted-foreground hover:text-red-300 disabled:opacity-40 shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <Textarea
                          value={ev.description}
                          placeholder="Event description…"
                          rows={2}
                          onChange={(e) => setForm({ ...form, events: form.events.map((x, xi) => xi === ei ? { ...x, description: e.target.value } : x) })}
                          className="min-h-0 text-[11px]"
                          disabled={!editor}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT — confidence & provenance */}
              <div className="space-y-3">
                <div className="rounded-xl border border-border/60 bg-secondary/20 p-3">
                  <div className="flex items-start gap-4">
                    <ConfidenceDonut value={detail.extractedJson.overallConfidence} caption="Overall" />
                    <div className="flex-1 space-y-1 max-h-[150px] overflow-y-auto scrollbar-thin pr-1">
                      {Object.entries(detail.extractedJson.confidencePerField)
                        .sort((a, b) => b[1] - a[1])
                        .map(([k, v]) => <FieldConfBar key={k} label={k} value={v} />)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium ${detail.extractedJson.ocrApplied ? "text-amber-200 border-amber-400/40 bg-amber-400/10" : "text-emerald-300 border-emerald-400/35 bg-emerald-400/10"}`}>
                    <ScanLine className="h-2.5 w-2.5" /> OCR {detail.extractedJson.ocrApplied ? "applied" : "not needed"}
                  </span>
                  {detail.extractedJson.detectedFields.slice(0, 6).map((f) => (
                    <Badge key={f} variant="secondary" className="text-[9px] font-normal">{f}</Badge>
                  ))}
                </div>

                {detail.qualityIssues?.length > 0 && (
                  <div className="rounded-xl border border-border/60 p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Extraction Issues</p>
                    <ul className="space-y-1">
                      {detail.qualityIssues.slice(0, 6).map((qi) => (
                        <li key={qi.id} className="flex items-start gap-1.5 text-[11px] leading-snug">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full shrink-0" style={{ background: sevColor(qi.severity) }} />
                          {qi.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Source Text Sample</p>
                  <pre className="mono-num whitespace-pre-wrap break-words text-[10px] leading-relaxed rounded-lg border border-border/60 bg-background/40 p-2.5 max-h-[110px] overflow-y-auto scrollbar-thin text-muted-foreground">
                    {detail.extractedJson.textSample || "(no text captured)"}
                  </pre>
                </div>

                <div className="rounded-lg border border-dashed border-amber-400/40 bg-amber-400/5 px-2.5 py-2 text-[10px] text-amber-200/90 leading-relaxed">
                  <strong className="font-semibold">DEMO:</strong> {DEMO_DATA_NOTICE} Entities are produced by a deterministic local extraction engine — engineer review is mandatory.
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 pt-1 sm:justify-between">
            {!editor && <p className="flex items-center gap-1.5 text-[11px] text-amber-200 mr-auto"><Lock className="h-3 w-3" /> Drilling Engineer role required to act.</p>}
            <div className="flex flex-wrap gap-2 ml-auto">
              <Button variant="destructive" size="sm" disabled={!detail || submitting || !editor} onClick={() => void submitReview("REJECTED")} className="bg-red-500/80 hover:bg-red-500">
                {submitting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <FileWarning className="h-3.5 w-3.5 mr-1.5" />} Reject
              </Button>
              <Button variant="outline" size="sm" disabled={!detail || submitting || !editor} onClick={() => void submitReview("EDITED")}>
                <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" /> Save Edits
              </Button>
              <Button size="sm" className="bg-emerald-500 hover:bg-emerald-400 text-background font-medium" disabled={!detail || submitting || !editor} onClick={() => void submitReview("ACCEPTED")}>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Accept All
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------------------- delete confirm -------------------- */}
      <AlertDialog open={deleteTarget != null} onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.filename}” and its indexed chunks will be permanently removed from the workspace.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-500 text-white"
              disabled={deleting}
              onClick={(e) => { e.preventDefault(); void confirmDelete(); }}
            >
              {deleting ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Trash2 className="h-4 w-4 mr-1.5" />}
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="rounded-xl border border-dashed border-border/60 px-4 py-3 text-[10px] text-muted-foreground leading-relaxed">
        {DEMO_DATA_NOTICE} {AI_DISCLAIMER}
      </div>
    </div>
  );
}
