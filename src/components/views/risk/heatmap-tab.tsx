"use client";

import * as React from "react";
import { toast } from "sonner";
import { Grid3X3, Info } from "lucide-react";
import { Panel, AILabel, StateBlock } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum } from "@/components/shared/api";
import { EVENT_LABELS, DEMO_DATA_NOTICE } from "@/lib/constants";

// ---------- types ----------
interface HeatCell {
  band: string;
  from: number;
  to: number;
  intensity: number; // 0..100
  events: number;
}
interface HeatRow {
  riskType: string;
  cells: HeatCell[];
}
interface HeatmapResponse {
  bands: string[];
  matrix: HeatRow[];
  totalsByType: Record<string, number>;
  eventCount: number;
}
interface FieldLite {
  id: string;
  code: string;
  name: string;
}

// emerald → amber → red ramp matching app palette
function heatColor(intensity: number): string {
  if (!Number.isFinite(intensity) || intensity <= 0) return "transparent";
  const t = Math.min(1, intensity / 100);
  const EMERALD = [52, 211, 153];
  const AMBER = [251, 191, 36];
  const RED = [239, 68, 68];
  let c: number[];
  if (t < 0.5) {
    const k = t / 0.5;
    c = EMERALD.map((v, i) => Math.round(v + (AMBER[i] - v) * k));
  } else {
    const k = (t - 0.5) / 0.5;
    c = AMBER.map((v, i) => Math.round(v + (RED[i] - v) * k));
  }
  const alpha = 0.14 + t * 0.74;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha.toFixed(2)})`;
}

export function HeatmapTab() {
  const [fields, setFields] = React.useState<FieldLite[]>([]);
  const [fieldCode, setFieldCode] = React.useState("FIELD_ALPHA");
  const [data, setData] = React.useState<HeatmapResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // field catalog fetched once
  React.useEffect(() => {
    let alive = true;
    api.get<{ fields: FieldLite[] }>("/api/fields")
      .then((f) => alive && setFields(f.fields ?? []))
      .catch(() => undefined); // non-fatal: code still selectable manually
    return () => {
      alive = false;
    };
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = fieldCode && fieldCode !== "ALL" ? `?fieldCode=${encodeURIComponent(fieldCode)}` : "";
      setData(await api.get<HeatmapResponse>(`/api/risks/heatmap${qs}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load heatmap.");
      toast.error("Heatmap load failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [fieldCode]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <StateBlock kind="loading" />;
  if (error && !data) {
    return (
      <StateBlock
        kind="error" title="Heatmap unavailable" message={error}
        action={
          <button type="button" onClick={() => void load()} className="inline-flex h-8 items-center rounded-md border border-border bg-secondary/40 px-3 text-xs font-medium hover:bg-secondary/70 transition-colors">
            Retry
          </button>
        }
      />
    );
  }
  if (!data) return null;

  const colCount = Math.max(1, data.bands.length);
  const fieldName = fieldCode === "ALL" ? "All fields" : fields.find((f) => f.code === fieldCode)?.name ?? fieldCode;

  return (
    <div className="space-y-3 fade-up">
      <Panel
        title="Depth × Risk-Type Heatmap"
        subtitle={`${fieldName} · ${fmtNum(data.eventCount)} historical events weighted by severity`}
        actions={
          <div className="flex items-center gap-1.5">
            <AILabel kind="HISTORICAL_DATA" />
            <Select value={fieldCode} onValueChange={setFieldCode}>
              <SelectTrigger className="w-[168px] h-8 text-xs" aria-label="Select field for heatmap">
                <SelectValue placeholder="Field" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="ALL">All fields</SelectItem>
                {fields.map((f) => (
                  <SelectItem key={f.id} value={f.code}>
                    {f.name} ({f.code.replace("FIELD_", "")})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      >
        {data.matrix.length === 0 ? (
          <StateBlock kind="empty" title="No events in this scope" message={`No historical drilling events indexed for ${fieldName}.`} />
        ) : (
          <>
            {/* Legend */}
            <div className="flex flex-wrap items-center gap-3 mb-3 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                Low
                <span
                  aria-hidden
                  className="h-2.5 w-44 rounded-full border border-border/60 inline-block"
                  style={{ background: `linear-gradient(90deg, rgba(52,211,153,0.16), rgba(251,191,36,0.85), rgb(239,68,68))` }}
                />
                High · hover a cell for counts
              </span>
              <span>intensity = Σ severity weights normalized to 100</span>
            </div>

            <div className="overflow-x-auto pb-1 -mx-1 px-1">
              <div
                role="img"
                aria-label="Heatmap matrix of risk types versus depth bands"
                className="grid min-w-[780px]"
                style={{
                  gridTemplateColumns: `minmax(150px, 200px) repeat(${colCount}, minmax(34px, 52px)) minmax(48px, 64px)`,
                  gap: "3px",
                }}
              >
                {/* header row */}
                <div className="h-14 flex items-end pb-1">
                  <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Risk type \ depth band (m)</span>
                </div>
                {data.bands.map((b) => (
                  <div key={b} className="h-14 relative overflow-hidden" title={`${b} m MD`}>
                    <span className="absolute bottom-0 left-full origin-bottom-left -rotate-45 translate-x-1 whitespace-nowrap mono-num text-[9px] text-muted-foreground">{b}</span>
                  </div>
                ))}
                <div className="h-14 flex items-end justify-end pb-1">
                  <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Σ</span>
                </div>

                {/* data rows */}
                {data.matrix.map((row) => {
                  const label = EVENT_LABELS[row.riskType] ?? row.riskType;
                  return (
                    <React.Fragment key={row.riskType}>
                      <div className="flex items-center pr-2">
                        <span className="text-[10.5px] font-medium truncate" title={label}>{label}</span>
                      </div>
                      {row.cells.map((cell) => (
                        <div
                          key={cell.band}
                          title={`${label} · ${cell.from}–${cell.to} m · ${cell.events} event(s) · intensity ${cell.intensity}`}
                          className="relative rounded-[4px] border border-border/25 flex items-center justify-center h-9 transition-transform hover:scale-[1.06] hover:border-border/70"
                          style={{ background: heatColor(cell.intensity) }}
                        >
                          {cell.events > 0 && (
                            <span className="mono-num text-[9px] font-semibold mix-blend-difference text-white/90 select-none">{cell.events}</span>
                          )}
                        </div>
                      ))}
                      <div className="flex items-center justify-end pr-1" title={`${label} total events`}>
                        <Badge variant="secondary" className="mono-num text-[9px] font-normal">{fmtNum(data.totalsByType?.[row.riskType] ?? 0)}</Badge>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 text-[9.5px] leading-relaxed text-muted-foreground flex items-start gap-1.5">
              <Info className="h-3 w-3 mt-px shrink-0" />
              <span>{DEMO_DATA_NOTICE} Counts aggregate all documented events inside each 400 m band — purely factual history.</span>
            </p>

            <div className="mt-2 flex items-center gap-1.5">
              <Grid3X3 className="h-3 w-3 text-muted-foreground" />
              <span className="text-[9.5px] text-muted-foreground">{data.matrix.length} risk types × {colCount} depth bands</span>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
