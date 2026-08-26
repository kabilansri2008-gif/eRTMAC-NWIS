"use client";

import * as React from "react";
import { Layers, Info } from "lucide-react";
import { PageHeader, Panel, StateBlock, RiskChip, riskColor } from "@/components/shared/ui-kit";
import { Badge } from "@/components/ui/badge";
import { api, fmtNum, fmtHours } from "@/components/shared/api";
import { navigateTo } from "@/components/shared/router";
import { useApp } from "@/lib/store";
import { EVENT_LABELS } from "@/lib/constants";

interface FormationRow {
  id: string;
  name: string;
  lithology: string;
  colorHex: string;
  description: string | null;
  typicalTopM: number;
  typicalBottomM: number;
  wellsEncountered: number;
  totalEvents: number;
  problemsByType: Record<string, number>;
  nptHours: number;
  avgRop: number | null;
  riskScore: number;
  severity: string;
}

export function FormationsPanel() {
  const currentFieldId = useApp((s) => s.currentFieldId);
  const [formations, setFormations] = React.useState<FormationRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const qs = currentFieldId ? `?fieldId=${encodeURIComponent(currentFieldId)}` : "";
      const res = await api.get<{ formations: FormationRow[] }>(`/api/formations${qs}`);
      setFormations(res.formations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load formations.");
    }
  }, [currentFieldId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Formation Intelligence"
        description="Stratigraphic risk register aggregated across the corpus — click any horizon to open Well Intelligence."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "Knowledge Base", href: "#/app/knowledge-base" }, { label: "Formations" }]}
        actions={<Badge variant="outline" className="text-[9px] text-muted-foreground border-border">Demo / Synthetic Dataset</Badge>}
      />

      <Panel
        title="Stratigraphic column — problem density"
        subtitle={formations ? `${formations.length} horizons · ranked by formation-level risk score` : undefined}
      >
        {!formations && !error ? (
          <StateBlock kind="loading" />
        ) : error ? (
          <StateBlock
            kind="error" title="Formations failed to load" message={error}
            action={
              <button type="button" className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/40" onClick={() => void load()}>
                Retry
              </button>
            }
          />
        ) : (formations?.length ?? 0) === 0 ? (
          <StateBlock kind="empty" title="No formations indexed" message="Upload final reports to populate the stratigraphic register." />
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs min-w-[860px]" aria-label="Formation risk register">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                  <th className="py-2 px-2 font-medium">Horizon</th>
                  <th className="py-2 px-2 font-medium">Lithology</th>
                  <th className="py-2 px-2 text-right font-medium">Wells</th>
                  <th className="py-2 px-2 text-right font-medium">Events</th>
                  <th className="py-2 px-2 font-medium">Problems by type</th>
                  <th className="py-2 px-2 text-right font-medium">NPT</th>
                  <th className="py-2 px-2 text-right font-medium">Avg ROP</th>
                  <th className="py-2 px-2 font-medium">Risk score</th>
                </tr>
              </thead>
              <tbody>
                {(formations ?? []).map((f) => (
                  <tr
                    key={f.id}
                    tabIndex={0}
                    aria-label={`Open Well Intelligence near ${f.name}`}
                    onClick={() => navigateTo("/app/well-intelligence")}
                    onKeyDown={(e) => { if (e.key === "Enter") navigateTo("/app/well-intelligence"); }}
                    className="border-b border-border/40 hover:bg-secondary/40 focus-visible:bg-secondary/50 cursor-pointer transition-colors align-middle"
                  >
                    <td className="py-2.5 px-2">
                      <span className="inline-flex items-center gap-2" title={f.description ?? f.name}>
                        <span className="h-6 w-2 rounded-sm shrink-0 border border-white/10" style={{ background: f.colorHex }} aria-hidden />
                        <span className="min-w-0">
                          <span className="font-medium block max-w-[180px] truncate">{f.name}</span>
                          <span className="text-[9.5px] text-muted-foreground mono-num">{fmtNum(f.typicalTopM)}–{fmtNum(f.typicalBottomM)} m MD</span>
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-muted-foreground max-w-[150px] truncate" title={f.description ?? undefined}>
                      <span className="inline-flex items-center gap-1">
                        {f.lithology}
                        {f.description && <Info className="h-3 w-3 opacity-60 shrink-0" />}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right mono-num">{f.wellsEncountered}</td>
                    <td className="py-2.5 px-2 text-right mono-num">{fmtNum(f.totalEvents)}</td>
                    <td className="py-2.5 px-2">
                      <span className="flex flex-wrap gap-1 max-w-[260px]">
                        {Object.entries(f.problemsByType).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => (
                          <Badge key={t} variant="secondary" className="text-[9px] font-normal whitespace-nowrap">
                            {(EVENT_LABELS[t] ?? t).replace("Wellbore Instability", "Instability")} ×{n}
                          </Badge>
                        ))}
                        {Object.keys(f.problemsByType).length > 4 && (
                          <Badge variant="outline" className="text-[9px] text-muted-foreground">+{Object.keys(f.problemsByType).length - 4}</Badge>
                        )}
                        {Object.keys(f.problemsByType).length === 0 && <span className="text-muted-foreground/60">—</span>}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right mono-num">{fmtHours(f.nptHours)}</td>
                    <td className="py-2.5 px-2 text-right mono-num">{f.avgRop != null ? `${fmtNum(f.avgRop, 1)} m/h` : "—"}</td>
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden shrink-0" role="img" aria-label={`Risk score ${Math.round(f.riskScore * 100)}%`}>
                          <div className="h-full rounded-full" style={{ width: `${Math.round(f.riskScore * 100)}%`, background: riskColor(f.severity) }} />
                        </div>
                        <RiskChip level={f.severity} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="text-[10px] text-muted-foreground flex items-center gap-1.5 px-1 pb-2">
        <Layers className="h-3 w-3" /> Source: GET /api/formations — computed live from drilling events, NPT records and parameter samples (Historical Data).
      </p>
    </div>
  );
}

export type { FormationRow };
