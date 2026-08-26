"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  FileText, Sparkles, Printer, Download, Trash2, Search, RefreshCw, Loader2, Lock,
  ClipboardList, ShieldAlert, GitCompareArrows, GraduationCap, Telescope, Info,
} from "lucide-react";
import { PageHeader, Panel, StateBlock } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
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
import { AI_DISCLAIMER, DEMO_DATA_NOTICE } from "@/lib/constants";
import { canEdit, fmtDate, confColor } from "@/components/views/dataops/bits";

// ---------------------------------------------------------------- constants

const REPORT_TYPES = [
  { value: "PRE_DRILLING_INTELLIGENCE", label: "Pre-Drilling Intelligence", icon: Telescope },
  { value: "OFFSET_WELL", label: "Offset Well Analysis", icon: ClipboardList },
  { value: "RISK_ASSESSMENT", label: "Risk Assessment", icon: ShieldAlert },
  { value: "WELL_COMPARISON", label: "Well Comparison", icon: GitCompareArrows },
  { value: "LESSONS_LEARNED", label: "Lessons Learned Digest", icon: GraduationCap },
] as const;

type ReportType = (typeof REPORT_TYPES)[number]["value"];

function typeLabel(t: string): string {
  return REPORT_TYPES.find((r) => r.value === t)?.label ?? t;
}

// ---------------------------------------------------------------- types

interface ReportItem {
  id: string; reportType: string; title: string;
  plannedWellCode: string | null; summary: string; generatedBy: string;
  confidence: number; createdAt: string; sectionCount: number;
}

interface ReportSection {
  key: string; heading: string; body: string[];
  table?: { columns: string[]; rows: string[][] };
  classification?: string;
}

interface ReportDetail extends Omit<ReportItem, "sectionCount"> {
  dataQualityNote?: string | null;
  sections: ReportSection[];
  wellCodes: string[];
}

interface WellLite { id: string; code: string; name: string; fieldName: string }

// =================================================================== VIEW

export default function ReportsView() {
  const user = useApp((s) => s.user);
  const plannedWellCode = useApp((s) => s.plannedWellCode);
  const editor = canEdit(user);

  // ---- generator ----
  const [reportType, setReportType] = React.useState<ReportType>("PRE_DRILLING_INTELLIGENCE");
  const [plannedCode, setPlannedCode] = React.useState(plannedWellCode);
  const [wellCodes, setWellCodes] = React.useState<string[]>([]);
  const [wellSearch, setWellSearch] = React.useState("");
  const [wells, setWells] = React.useState<WellLite[]>([]);
  const [wellsLoading, setWellsLoading] = React.useState(false);
  const [generating, setGenerating] = React.useState(false);

  // ---- history ----
  const [items, setItems] = React.useState<ReportItem[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ReportItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // ---- preview ----
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<ReportDetail | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  // ------------------------------------------------------------ loaders

  const loadReports = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ items: ReportItem[] }>("/api/reports");
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void loadReports(); }, [loadReports]);

  // wells for comparison multi-select
  React.useEffect(() => {
    if (reportType !== "WELL_COMPARISON") return;
    let alive = true;
    setWellsLoading(true);
    const qs = wellSearch.trim() ? `?q=${encodeURIComponent(wellSearch.trim())}` : "";
    api.get<{ items: WellLite[] }>(`/api/wells${qs}`)
      .then((res) => { if (alive) setWells(res.items.slice(0, 12)); })
      .catch(() => undefined)
      .finally(() => { if (alive) setWellsLoading(false); });
    return () => { alive = false; };
  }, [reportType, wellSearch]);

  // ------------------------------------------------------------ actions

  async function generate() {
    if (!editor) return;
    setGenerating(true);
    try {
      const payload: Record<string, unknown> = { reportType };
      if (reportType === "WELL_COMPARISON") {
        payload.wellCodes = wellCodes;
      } else if (plannedCode.trim()) {
        payload.plannedWellCode = plannedCode.trim().toUpperCase();
      }
      const res = await api.post<{ id: string; title: string; sectionCount: number; confidence: number }>("/api/reports", payload);
      toast.success("Report generated", { description: `${res.title} · ${res.sectionCount} sections · confidence ${res.confidence}%` });
      setItems((prev) => [
        {
          id: res.id, reportType, title: res.title,
          plannedWellCode: reportType === "WELL_COMPARISON" ? null : plannedCode.trim().toUpperCase() || null,
          summary: "", generatedBy: user?.name ?? "-", confidence: res.confidence,
          createdAt: new Date().toISOString(), sectionCount: res.sectionCount,
        },
        ...(prev ?? []),
      ]);
      void openPreview(res.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  async function openPreview(id: string) {
    setPreviewId(id);
    setPreviewError(null);
    setPreviewLoading(true);
    setReport(null);
    try {
      const res = await api.get<{ report: ReportDetail }>(`/api/reports/${id}`);
      setReport(res.report);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Failed to load report.");
    } finally {
      setPreviewLoading(false);
    }
  }

  function exportReport(id: string, format: "csv" | "xlsx") {
    window.open(`${window.location.origin}/api/reports/${id}/export?format=${format}`, "_blank");
    toast.info(`Exporting ${format.toUpperCase()}…`, { description: "Check your downloads." });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.del(`/api/reports/${deleteTarget.id}`);
      toast.success("Report deleted", { description: deleteTarget.title });
      setDeleteTarget(null);
      setItems((prev) => prev?.filter((r) => r.id !== deleteTarget.id) ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  }

  const isComparison = reportType === "WELL_COMPARISON";
  const canGenerate =
    editor && !generating && (isComparison ? wellCodes.length >= 2 : plannedCode.trim().length > 0);

  // ============================================================ render

  return (
    <div className="space-y-4 fade-up">
      <PageHeader
        title="Intelligence Reports"
        description="Generate evidence-backed reports from the indexed corpus, preview them print-ready and export for distribution."
        breadcrumbs={[{ label: "Home", href: "#" }, { label: "Reports" }]}
        actions={<Button variant="outline" size="sm" onClick={() => void loadReports()} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>}
      />

      <div className="grid xl:grid-cols-3 gap-4 items-start">
        {/* ---------------- generator card ---------------- */}
        <Panel title="Report Generator" subtitle="deterministic engine · demo dataset" className="xl:col-span-1">
          <div className="space-y-3.5">
            {!editor && (
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <Lock className="h-3 w-3 shrink-0" /> Drilling Engineer role required to generate.
              </p>
            )}
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Report type</label>
              <Select value={reportType} onValueChange={(v) => setReportType(v as ReportType)}>
                <SelectTrigger className="w-full mt-1 h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REPORT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      <span className="flex items-center gap-2"><t.icon className="h-3.5 w-3.5 opacity-70" />{t.label}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* planned well (hidden logic for comparison) */}
            {isComparison ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Offset wells ({wellCodes.length} selected)</label>
                </div>
                <div className="relative mb-1.5">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                  <Input
                    value={wellSearch}
                    onChange={(e) => setWellSearch(e.target.value)}
                    placeholder="Filter wells…"
                    className="pl-7 h-8 text-xs"
                    aria-label="Filter wells"
                  />
                </div>
                <div className="rounded-lg border border-border/60 max-h-[178px] overflow-y-auto scrollbar-thin divide-y divide-border/40" role="group" aria-label="Selectable wells">
                  {wellsLoading && wells.length === 0 && (
                    <div className="p-3 space-y-1.5">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-6 rounded bg-secondary/50 shimmer" />)}</div>
                  )}
                  {!wellsLoading && wells.length === 0 && (
                    <p className="text-[11px] text-muted-foreground text-center py-4">No wells match.</p>
                  )}
                  {wells.map((w) => (
                    <label key={w.id} className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-secondary/50 cursor-pointer transition-colors text-xs">
                      <Checkbox
                        checked={wellCodes.includes(w.code)}
                        onCheckedChange={(v) =>
                          setWellCodes((prev) => (v ? [...prev, w.code] : prev.filter((c) => c !== w.code)))
                        }
                        aria-label={`Select ${w.code}`}
                      />
                      <span className="mono-num font-semibold w-14">{w.code}</span>
                      <span className="truncate text-muted-foreground text-[10.5px]">{w.name}</span>
                      <span className="ml-auto text-[9px] text-muted-foreground/70 truncate max-w-[70px]">{w.fieldName}</span>
                    </label>
                  ))}
                </div>
                {wellCodes.length > 0 && (
                  <button type="button" className="mt-1 text-[10px] text-muted-foreground hover:text-foreground underline underline-offset-2" onClick={() => setWellCodes([])}>
                    Clear selection
                  </button>
                )}
                {wellCodes.length < 2 && (
                  <p className="mt-1 text-[10px] text-amber-200/80">Comparisons require at least two wells.</p>
                )}
              </div>
            ) : (
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Planned / target well</label>
                <Input
                  value={plannedCode}
                  onChange={(e) => setPlannedCode(e.target.value)}
                  placeholder="W-501"
                  className="mt-1 h-9 mono-num text-xs"
                  aria-label="Planned well code"
                />
              </div>
            )}

            <Button
              size="sm"
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-background font-medium"
              disabled={!canGenerate}
              onClick={() => void generate()}
            >
              {generating ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1.5" />}
              {generating ? "Assembling sections…" : "Generate Report"}
            </Button>

            <p className="text-[10px] text-muted-leading text-muted-foreground leading-relaxed border-t border-border/40 pt-2.5">
              Sections are assembled from live similarity rankings, historical events, stored predictions and lessons — every claim stays traceable to the corpus.
            </p>
          </div>
        </Panel>

        {/* ---------------- history table ---------------- */}
        <Panel
          title="Reports History"
          subtitle={`${items?.length ?? "…"} generated report(s)`}
          className="xl:col-span-2"
        >
          {loading && !items ? (
            <StateBlock kind="loading" />
          ) : error ? (
            <StateBlock kind="error" title="History failed to load" message={error} action={<Button variant="outline" size="sm" onClick={() => void loadReports()}>Retry</Button>} />
          ) : !items || items.length === 0 ? (
            <StateBlock kind="empty" title="No reports yet" message="Generate your first intelligence report with the builder." />
          ) : (
            <div className="overflow-x-auto scrollbar-thin max-h-[520px] overflow-y-auto scrollbar-thin">
              <table className="w-full text-left text-xs" aria-label="Reports history">
                <thead className="sticky top-0 glass-strong z-10">
                  <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                    <th className="py-2 px-3">Title</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2 text-right">Conf.</th>
                    <th className="py-2 px-2">Created</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={r.id} className="border-b border-border/40 last:border-0 hover:bg-secondary/40 transition-colors">
                      <td className="py-2 px-3 min-w-[220px]">
                        <p className="font-medium truncate max-w-[300px]" title={r.title}>{r.title}</p>
                        {r.plannedWellCode && <p className="text-[9.5px] text-muted-foreground mono-num">target {r.plannedWellCode}</p>}
                      </td>
                      <td className="py-2 px-2">
                        <Badge variant="secondary" className="text-[9px] font-normal whitespace-nowrap">{typeLabel(r.reportType)}</Badge>
                      </td>
                      <td className="py-2 px-2 text-right">
                        <span className="mono-num text-[11px] font-semibold" style={{ color: confColor(r.confidence) }}>{Math.round(r.confidence)}%</span>
                      </td>
                      <td className="py-2 px-2 text-[10px] text-muted-foreground whitespace-nowrap">{fmtDate(r.createdAt)}</td>
                      <td className="py-2 px-3">
                        <div className="flex items-center justify-end gap-0.5 whitespace-nowrap">
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => void openPreview(r.id)}>
                            <FileText className="h-3 w-3 mr-1" /> Preview
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-muted-foreground" title="Export CSV" onClick={() => exportReport(r.id, "csv")}>
                            <Download className="h-3 w-3 mr-1" /> CSV
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-muted-foreground" title="Export XLS" onClick={() => exportReport(r.id, "xlsx")}>
                            <Download className="h-3 w-3 mr-1" /> XLS
                          </Button>
                          <Button
                            variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-red-300/90 hover:text-red-200 hover:bg-red-400/10"
                            disabled={!editor}
                            title={!editor ? "Requires Drilling Engineer role" : "Delete report"}
                            onClick={() => setDeleteTarget(r)}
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
      </div>

      {/* ---------------- preview dialog ---------------- */}
      <Dialog open={previewId != null} onOpenChange={(v) => { if (!v) { setPreviewId(null); setReport(null); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader className="no-print">
            <DialogTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /> Report Preview</DialogTitle>
            <DialogDescription className="text-[11px]">Rendered from persisted sections — use Print / Download PDF for a paper copy.</DialogDescription>
          </DialogHeader>

          {previewLoading ? (
            <div className="no-print"><StateBlock kind="loading" /></div>
          ) : previewError ? (
            <div className="no-print">
              <StateBlock
                kind="error" title="Report unavailable" message={previewError}
                action={<Button variant="outline" size="sm" onClick={() => previewId && void openPreview(previewId)}>Retry</Button>}
              />
            </div>
          ) : report ? (
            <>
              <div className="flex-1 overflow-y-auto scrollbar-thin pr-1 -mx-1 px-1">
                <div className="print-area rounded-xl border border-border/60 bg-background p-5 sm:p-7 space-y-5">
                  {/* header block */}
                  <header className="border-b-2 border-current/20 pb-4">
                    <p className="text-[9.5px] uppercase tracking-[0.22em] opacity-70">eRTMAC-NWIS · Nearby Wells Intelligence System</p>
                    <h1 className="text-xl font-bold leading-tight mt-1.5">{report.title}</h1>
                    <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 mt-3 text-[11px]">
                      <p><span className="opacity-60 uppercase tracking-wide text-[9.5px] block">Generated by</span>{report.generatedBy}</p>
                      <p><span className="opacity-60 uppercase tracking-wide text-[9.5px] block">Generated at</span>{new Date(report.createdAt).toLocaleString()}</p>
                      <p><span className="opacity-60 uppercase tracking-wide text-[9.5px] block">Data quality note</span>{report.dataQualityNote ?? "—"}</p>
                      <p>
                        <span className="opacity-60 uppercase tracking-wide text-[9.5px] block">Confidence</span>
                        <span className="inline-flex items-center gap-2">
                          <span className="mono-num font-bold">{Math.round(report.confidence)}%</span>
                          <span className="inline-block h-1.5 w-24 rounded-full bg-black/10 overflow-hidden align-middle">
                            <span className="block h-full rounded-full" style={{ width: `${Math.round(report.confidence)}%`, background: confColor(report.confidence) }} />
                          </span>
                        </span>
                      </p>
                    </div>
                  </header>

                  {/* DEMO + AI banners — prominent per contract */}
                  <div className="rounded-md border-2 border-black/25 bg-black/[0.04] px-3 py-2 text-[10.5px] leading-relaxed">
                    <strong>DEMO DATASET:</strong> {DEMO_DATA_NOTICE}
                  </div>
                  <div className="rounded-md border border-black/15 px-3 py-2 text-[10.5px] leading-relaxed italic">
                    <strong>AI disclaimer:</strong> {AI_DISCLAIMER}
                  </div>

                  {/* sections */}
                  {report.sections.map((sec) => (
                    <section key={sec.key}>
                      <h2 className="text-sm font-bold uppercase tracking-wide border-b border-current/15 pb-1 mb-2">{sec.heading}</h2>
                      {sec.body.map((para, pi) =>
                        para.split("\n\n").map((chunk, ci) => (
                          <p key={`${pi}-${ci}`} className="text-[12px] leading-relaxed mb-1.5 whitespace-pre-line">{chunk}</p>
                        )),
                      )}
                      {sec.table && sec.table.rows.length > 0 && (
                        <div className="overflow-x-auto mt-2">
                          <table className="w-full border-collapse text-[10.5px] mono-num">
                            <thead>
                              <tr>
                                {sec.table.columns.map((c) => (
                                  <th key={c} className="border border-black/30 bg-black/[0.05] px-2 py-1 text-left font-bold uppercase tracking-wide text-[9px]">{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sec.table.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td key={ci} className="border border-black/20 px-2 py-1 tabular-nums">{cell}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {sec.classification && (
                        <p className="text-[8.5px] uppercase tracking-[0.18em] opacity-50 mt-1">[{sec.classification}]</p>
                      )}
                    </section>
                  ))}

                  <footer className="border-t border-current/15 pt-2.5 text-[9px] leading-relaxed opacity-70">
                    Report id {report.id} · engine output over the NWIS demo corpus · {report.wellCodes?.length ?? 0} referenced wells · advisory only, not operational documentation.
                  </footer>
                </div>
              </div>

              <DialogFooter className="no-print pt-2 gap-2 sm:justify-between">
                <p className="hidden sm:flex items-center gap-1.5 text-[10.5px] text-muted-foreground mr-auto">
                  <Info className="h-3 w-3" /> Print uses the browser dialog — choose “Save as PDF” to download.
                </p>
                <div className="flex gap-2 ml-auto">
                  <Button variant="outline" size="sm" onClick={() => exportReport(report.id, "csv")}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => exportReport(report.id, "xlsx")}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> XLS
                  </Button>
                  <Button size="sm" className="bg-cyan-500 hover:bg-cyan-400 text-background font-medium" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5 mr-1.5" /> Print / Download PDF
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ---------------- delete confirm ---------------- */}
      <AlertDialog open={deleteTarget != null} onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this report?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” will be permanently removed. Exports already downloaded are unaffected.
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

    </div>
  );
}
