"use client";

import * as React from "react";
import { toast } from "sonner";
import { Layers, Info } from "lucide-react";
import { Panel, RiskChip, AILabel, StateBlock, riskColor } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtNum, fmtHours } from "@/components/shared/api";
import { useApp } from "@/lib/store";
import { EVENT_LABELS, SEVERITIES } from "@/lib/constants";

// ---------- types ----------
interface FormationStat {
  id: string;
  name: string;
  lithology: string;
  colorHex: string | null;
  description?: string | null;
  typicalTopM: number | null;
  typicalBottomM: number | null;
  wellsEncountered: number;
  totalEvents: number;
  problemsByType: Record<string, number>;
  nptHours: number;
  avgRop: number | null;
  riskScore: number; // 0..1
  severity: string;
}

export function FormationsTab() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const [formations, setFormations] = React.useState<FormationStat[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [sevFilter, setSevFilter] = React.useState("ALL");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ formations: FormationStat[] }>(`/api/formations${currentFieldId ? `?fieldId=${currentFieldId}` : ""}`);
      setFormations(res.formations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load formation analytics.");
      toast.error("Formation data failed", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [currentFieldId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !formations) return <StateBlock kind="loading" />;
  if (error && !formations) {
    return (
      <StateBlock
        kind="error" title="Formations unavailable" message={error}
        action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
      />
    );
  }
  if (!formations) return null;

  const filtered = sevFilter === "ALL" ? formations : formations.filter((f) => f.severity === sevFilter);

  return (
    <div className="space-y-3 fade-up">
      <Panel
        title="Formation Risk Analysis"
        subtitle={currentFieldId ? "aggregated problem density per horizon · scoped to selected field" : "aggregated problem density per horizon · all fields"}
        actions={
          <div className="flex items-center gap-1.5">
            <AILabel kind="HISTORICAL_DATA" />
            <Select value={sevFilter} onValueChange={setSevFilter}>
              <SelectTrigger className="w-[132px] h-8 text-xs" aria-label="Filter formations by severity">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All severities</SelectItem>
                {SEVERITIES.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <StateBlock kind="empty" title="No formations match" message={`No horizons classified ${sevFilter} in this scope.`} />
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 stagger">
            {filtered.map((f) => (
              <FormationCard key={f.id} f={f} />
            ))}
          </div>
        )}
      </Panel>

      <p className="text-[10px] text-muted-foreground flex items-center gap-1.5 px-1">
        <Info className="h-3 w-3" /> riskScore blends severity-weighted historical events with NPT accumulation inside each horizon.
      </p>
    </div>
  );
}

function FormationCard({ f }: { f: FormationStat }) {
  const tone = riskColor(f.severity);
  const problems = Object.entries(f.problemsByType ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <article className="glass-panel rounded-xl p-4 relative overflow-hidden transition-all duration-200 hover:border-primary/30 hover:-translate-y-0.5">
      <div className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: f.colorHex ?? tone }} />

      <header className="flex items-start gap-2">
        <span className="h-2.5 w-2.5 rounded-full shrink-0 mt-1 border border-white/20" style={{ background: f.colorHex ?? tone }} />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-tight truncate">{f.name}</h3>
          <p className="text-[10.5px] text-muted-foreground truncate">{f.lithology}</p>
        </div>
        <RiskChip level={f.severity} className="ml-auto shrink-0" />
      </header>

      <dl className="grid grid-cols-3 gap-x-2 gap-y-1 mt-3 text-center">
        <div className="rounded-md bg-secondary/35 py-1.5">
          <dt className="text-[9px] uppercase tracking-wide text-muted-foreground">Wells</dt>
          <dd className="mono-num text-sm font-semibold">{fmtNum(f.wellsEncountered)}</dd>
        </div>
        <div className="rounded-md bg-secondary/35 py-1.5">
          <dt className="text-[9px] uppercase tracking-wide text-muted-foreground">Events</dt>
          <dd className="mono-num text-sm font-semibold">{fmtNum(f.totalEvents)}</dd>
        </div>
        <div className="rounded-md bg-secondary/35 py-1.5">
          <dt className="text-[9px] uppercase tracking-wide text-muted-foreground">NPT</dt>
          <dd className="mono-num text-sm font-semibold">{fmtHours(f.nptHours)}</dd>
        </div>
      </dl>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <div>
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Interval</p>
          <p className="mono-num">
            {f.typicalTopM != null && f.typicalBottomM != null ? `${fmtNum(f.typicalTopM)}–${fmtNum(f.typicalBottomM)} m` : "—"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Avg ROP</p>
          <p className="mono-num">{f.avgRop != null ? `${fmtNum(f.avgRop, 1)} m/h` : "—"}</p>
        </div>
      </div>

      {/* risk score bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between mb-1">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Risk score</p>
          <p className="mono-num text-[11px] font-semibold" style={{ color: tone }}>{Math.round(f.riskScore * 100)}%</p>
        </div>
        <div className="h-2 w-full rounded-full bg-secondary overflow-hidden" role="img" aria-label={`Formation risk score ${Math.round(f.riskScore * 100)} percent`}>
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.round(f.riskScore * 100))}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 50%, transparent), ${tone})` }} />
        </div>
      </div>

      {/* problems by type */}
      <div className="mt-3">
        <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1"><Layers className="h-2.5 w-2.5" /> Problem types</p>
        {problems.length === 0 ? (
          <p className="text-[10.5px] text-muted-foreground/80 italic">No indexed problems — clean horizon.</p>
        ) : (
          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto scrollbar-thin">
            {problems.map(([type, count]) => (
              <Badge key={type} variant="secondary" className="text-[9px] font-normal whitespace-nowrap">
                {EVENT_LABELS[type] ?? type} <span className="mono-num ml-0.5 opacity-80">×{count}</span>
              </Badge>
            ))}
          </div>
        )}
      </div>

      {f.description && <p className="mt-2.5 text-[10px] text-muted-foreground line-clamp-2 leading-relaxed">{f.description}</p>}
    </article>
  );
}
