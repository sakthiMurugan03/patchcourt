"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Search, ShieldQuestion, Swords, Trophy, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getHeadToHeadLatest, runHeadToHead } from "@/lib/api";
import type { HeadToHeadCase, HeadToHeadReport } from "@/lib/types";
import { cn } from "cn";

type MetricKey = "precision" | "recall" | "f1" | "false_positive_rate" | "status_accuracy";

const METRICS: Array<{ key: MetricKey; label: string; pct: boolean }> = [
  { key: "precision", label: "Precision", pct: false },
  { key: "recall", label: "Recall", pct: false },
  { key: "f1", label: "F1", pct: false },
  { key: "false_positive_rate", label: "False-positive rate", pct: true },
  { key: "status_accuracy", label: "Status accuracy", pct: true },
];

const OUTCOME_META: Record<string, { label: string; color: string; border: string }> = {
  confirmed_defect: { label: "Confirmed defect", color: "text-green-400", border: "border-l-green-500" },
  suppressed_false_positive: { label: "Suppressed false positive", color: "text-teal-400", border: "border-l-teal-500" },
  surfaced_false_positive: { label: "False positive surfaced", color: "text-red-400", border: "border-l-red-500" },
  missed_defect: { label: "Defect over-dismissed", color: "text-orange-400", border: "border-l-orange-500" },
  agree: { label: "Agree", color: "text-zinc-400", border: "border-l-zinc-600" },
};

function fmt(value: number, pct: boolean): string {
  return pct ? `${(value * 100).toFixed(1)}%` : value.toFixed(2);
}

function WinnerBadge({ winner }: { winner: string | undefined }) {
  if (winner === "patchcourt") {
    return (
      <Badge variant="outline" className="gap-1 border-green-500/40 text-green-400">
        <Trophy className="size-3" /> PatchCourt
      </Badge>
    );
  }
  if (winner === "sonarqube") {
    return <Badge variant="outline" className="border-red-500/40 text-red-400">SonarQube</Badge>;
  }
  return <Badge variant="outline" className="text-muted-foreground">Tie</Badge>;
}

function OutcomeCard({ label, value, valueClass }: { label: string; value: number; valueClass: string }) {
  return (
    <Card>
      <CardContent className="pt-4 pb-3">
        <div className={cn("text-2xl font-bold", valueClass)}>{value}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );
}

function CaseRow({ row }: { row: HeadToHeadCase }) {
  const meta = OUTCOME_META[row.outcome] ?? OUTCOME_META.agree;
  return (
    <div className={cn("rounded-r-lg border-l-4 bg-card p-4", meta.border)}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{row.id}</span>
        <span className="text-sm font-medium">{row.title}</span>
        <Badge variant="outline" className="font-mono text-[10px]">{row.tool}</Badge>
        {row.defect ? (
          <Badge variant="outline" className="border-red-500/40 text-red-400">ground-truth defect</Badge>
        ) : (
          <Badge variant="outline" className="text-muted-foreground">not a defect</Badge>
        )}
        <span className={cn("ml-auto text-xs font-semibold", meta.color)}>{meta.label}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs">
        <span className="text-muted-foreground">
          SonarQube:{" "}
          <strong className={row.sonarqube.actionable ? "text-foreground" : "text-muted-foreground"}>
            {row.sonarqube.actionable ? "actionable" : "not surfaced"}
          </strong>{" "}
          {row.sonarqube.correct
            ? <CheckCircle2 className="inline size-3.5 text-green-400" />
            : <XCircle className="inline size-3.5 text-red-400" />}
        </span>
        <span className="text-muted-foreground">
          PatchCourt:{" "}
          <strong className="text-foreground">{row.patchcourt.status}</strong>{" "}
          {row.patchcourt.correct
            ? <CheckCircle2 className="inline size-3.5 text-green-400" />
            : <XCircle className="inline size-3.5 text-red-400" />}
        </span>
      </div>
    </div>
  );
}

export function HeadToHeadPanel() {
  const [report, setReport] = useState<HeadToHeadReport | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getHeadToHeadLatest();
        if (!cancelled) setReport(r);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load head-to-head report");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleRun() {
    setRunning(true);
    setError("");
    try {
      const r = await runHeadToHead();
      setReport(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Run failed");
    } finally {
      setRunning(false);
    }
  }

  const sq = report?.models.sonarqube.metrics;
  const pc = report?.models.patchcourt.metrics;
  const outcomes = report?.outcomes;
  const wins = report ? Object.values(report.patchcourt_better).filter(Boolean).length : 0;

  return (
    <Card className="w-full border-l-4" style={{ borderLeftColor: "var(--primary)" }}>
      <CardHeader className="pb-0">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Swords className="size-4 text-primary" />
            PatchCourt vs SonarQube — Head-to-Head
          </CardTitle>
          <Button
            variant="secondary"
            className="inline-flex items-center gap-2 text-xs"
            disabled={running}
            onClick={() => handleRun()}
          >
            <RefreshCw className={cn("size-3", running && "animate-spin")} />
            {running ? "Running…" : "Run benchmark"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 pt-4">
        {loading && (
          <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
            <Search className="size-3 animate-pulse" />
            Loading saved head-to-head report…
          </div>
        )}

        {error && !loading && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        {!loading && !report && (
          <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-muted/30 p-8 text-center">
            <ShieldQuestion className="size-10 text-muted-foreground/40" />
            <div>
              <p className="text-sm font-medium text-foreground">No head-to-head report yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Click <strong>Run benchmark</strong> above, or run from the terminal:
              </p>
              <code className="mt-2 block rounded-md bg-muted px-3 py-1.5 text-[11px] text-muted-foreground">
                python -m patchcourt head-to-head
              </code>
            </div>
          </div>
        )}

        {!loading && report && sq && pc && (
          <>
            {/* Headline banner */}
            <div className="flex items-start gap-3 rounded-md border border-primary/30 bg-primary/5 px-4 py-3">
              <Trophy className="mt-0.5 size-5 shrink-0 text-primary" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  PatchCourt wins {wins}/5 metrics on {report.dataset.cases} labeled findings
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{report.headline}</p>
              </div>
            </div>

            {/* Metric comparison table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-zinc-900">
                    <th className="border border-zinc-800 px-3 py-2 text-left font-semibold text-muted-foreground">Metric</th>
                    <th className="border border-zinc-800 px-3 py-2 text-right font-semibold text-muted-foreground">SonarQube (report)</th>
                    <th className="border border-zinc-800 px-3 py-2 text-right font-semibold text-muted-foreground">PatchCourt (adjudicated)</th>
                    <th className="border border-zinc-800 px-3 py-2 text-right font-semibold text-muted-foreground">Δ</th>
                    <th className="border border-zinc-800 px-3 py-2 text-left font-semibold text-muted-foreground">Winner</th>
                  </tr>
                </thead>
                <tbody>
                  {METRICS.map((m, i) => {
                    const sqVal = sq[m.key];
                    const pcVal = pc[m.key];
                    const delta = report.delta[m.key];
                    const better = report.patchcourt_better[m.key];
                    const worse = report.winner[m.key] === "sonarqube";
                    const arrow = better ? "▲" : worse ? "▼" : "=";
                    return (
                      <tr key={m.key} className={i % 2 === 0 ? "bg-zinc-950" : "bg-zinc-900/40"}>
                        <td className="border border-zinc-800 px-3 py-2 font-medium text-foreground">{m.label}</td>
                        <td className="border border-zinc-800 px-3 py-2 text-right font-mono text-zinc-400">{fmt(sqVal, m.pct)}</td>
                        <td className={cn("border border-zinc-800 px-3 py-2 text-right font-mono", better ? "font-bold text-green-400" : "text-foreground")}>
                          {fmt(pcVal, m.pct)}
                        </td>
                        <td className={cn("border border-zinc-800 px-3 py-2 text-right font-mono", better ? "text-green-400" : worse ? "text-red-400" : "text-muted-foreground")}>
                          {arrow} {m.pct ? `${Math.abs(delta * 100).toFixed(1)}%` : Math.abs(delta).toFixed(2)}
                        </td>
                        <td className="border border-zinc-800 px-3 py-2">
                          <WinnerBadge winner={report.winner[m.key]} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Outcome cards */}
            {outcomes && (
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
                  <AlertTriangle className="size-4 text-muted-foreground" />
                  Case outcomes
                </h4>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <OutcomeCard label="Defects confirmed" value={outcomes.confirmed_defect} valueClass="text-green-400" />
                  <OutcomeCard label="False positives suppressed" value={outcomes.suppressed_false_positive} valueClass="text-teal-400" />
                  <OutcomeCard label="False positives surfaced" value={outcomes.surfaced_false_positive} valueClass="text-red-400" />
                  <OutcomeCard label="Defects over-dismissed" value={outcomes.missed_defect} valueClass="text-orange-400" />
                </div>
              </div>
            )}

            {/* Per-case breakdown */}
            <div>
              <h4 className="mb-3 text-sm font-semibold text-foreground">Per-case breakdown</h4>
              {report.cases.length === 0 ? (
                <p className="text-xs italic text-muted-foreground">No cases in this dataset.</p>
              ) : (
                <div className="space-y-3">
                  {report.cases.map((row) => (
                    <CaseRow key={row.id} row={row} />
                  ))}
                </div>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              Generated <span className="font-mono">{report.generated_at}</span> · dataset{" "}
              <span className="font-mono">{report.dataset.name}</span> ({report.dataset.cases} cases
              {report.dataset.severity_gate != null ? `, severity gate ${report.dataset.severity_gate}` : ""}) · runs fully offline
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
