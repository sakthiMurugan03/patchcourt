"use client";

import { useMemo, useState } from "react";
import { Activity, CheckCircle2, Clock3, AlertCircle, ChevronDown, ChevronRight, Filter } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { PipelineTraceNode, Report } from "@/lib/types";
import { cn } from "cn";

const NODE_INFO: Record<string, { label: string; desc: string }> = {
  ingest: { label: "Ingest PR", desc: "Fetch PR metadata, diff, changed files, and head/base contents." },
  rag: { label: "RAG Index", desc: "Chunk/index PR code and retrieve context for review agents." },
  evidence: { label: "Evidence Engine", desc: "Run static tools/sandbox and normalize raw findings into tiered claims." },
  adjudicate: { label: "Adjudication", desc: "Validate findings against code/policies, correlate tools, mark PR-introduced vs pre-existing." },
  security: { label: "Security Agent", desc: "LLM security specialist reviews evidence and emits claims." },
  quality: { label: "Quality Agent", desc: "LLM quality specialist reviews maintainability/correctness risks." },
  pragmatist: { label: "Pragmatist Agent", desc: "LLM pragmatist balances severity/impact and noise." },
  merge_all: { label: "Merge + Corroborate", desc: "Combine agent/tool claims and mark corroboration." },
  detect: { label: "Conflict Detection", desc: "Find disputed claims that require debate." },
  debate: { label: "Debate", desc: "Bounded code-context debate for conflicts; deduped rounds + verdict summary." },
  judge: { label: "Judge", desc: "Deterministic scoring with tier weights and T5-block safety rule." },
  finalize: { label: "Finalize", desc: "Attach final report trace and totals." },
};

function fmtSeconds(s: number) {
  if (!Number.isFinite(s)) return "-";
  if (s < 1) return `${Math.round(s * 1000)}ms`;
  return `${s.toFixed(2)}s`;
}
function isObj(v: unknown): v is Record<string, unknown> { return !!v && typeof v === "object" && !Array.isArray(v); }
function isArr(v: unknown): v is unknown[] { return Array.isArray(v); }
function short(v: unknown, n = 120): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  if (!s) return "";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function Scalar({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined || value === "") return null;
  const s = typeof value === "object" ? short(value, 160) : String(value);
  return <div className="text-[11px]"><span className="text-muted-foreground">{label}:</span> <span className="font-mono text-foreground/90 break-all">{s}</span></div>;
}

function ArrayTable({ items }: { items: unknown[] }) {
  const rows = items.filter(isObj).slice(0, 50) as Record<string, unknown>[];
  if (!rows.length) return <div className="space-y-1">{items.slice(0, 30).map((it, i) => <div key={i} className="font-mono text-[10px] text-muted-foreground break-all">{short(it, 220)}</div>)}</div>;
  const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r)))).filter(c => c !== "code_snippet").slice(0, 8);
  return (
    <div className="overflow-x-auto rounded border border-border/60">
      <table className="w-full text-[10px]">
        <thead><tr className="bg-muted/40 border-b border-border/60">{cols.map(c => <th key={c} className="px-2 py-1 text-left font-medium text-muted-foreground">{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/30 last:border-0 align-top">
              {cols.map(c => <td key={c} className="px-2 py-1 font-mono text-muted-foreground break-all">{short(r[c], 140)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {items.length > rows.length && <div className="px-2 py-1 text-[10px] text-muted-foreground">+{items.length - rows.length} more</div>}
    </div>
  );
}

function DetailBlock({ name, value, depth = 0 }: { name: string; value: unknown; depth?: number }) {
  const [open, setOpen] = useState(depth < 1);
  if (value === null || value === undefined) return null;
  if (!isObj(value) && !isArr(value)) return <Scalar label={name} value={value} />;
  const count = isArr(value) ? value.length : Object.keys(value).length;
  return (
    <div className={cn("rounded border border-border/50 bg-background/30", depth > 0 && "ml-2")}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-accent/20">
        {open ? <ChevronDown className="size-3 text-muted-foreground" /> : <ChevronRight className="size-3 text-muted-foreground" />}
        <span className="text-[11px] font-medium text-foreground/90">{name}</span>
        <span className="text-[10px] text-muted-foreground">{isArr(value) ? `[${count}]` : `{${count}}`}</span>
      </button>
      {open && (
        <div className="px-2 pb-2 space-y-1.5">
          {isArr(value) ? <ArrayTable items={value} /> : Object.entries(value).map(([k, v]) => (
            (isObj(v) || isArr(v)) ? <DetailBlock key={k} name={k} value={v} depth={depth + 1} /> : <Scalar key={k} label={k} value={v} />
          ))}
        </div>
      )}
    </div>
  );
}

function countSummary(counts?: Record<string, unknown>) {
  if (!counts) return [];
  return Object.entries(counts).filter(([, v]) => v !== undefined && v !== null).slice(0, 8).map(([k, v]) => `${k}: ${typeof v === "number" ? v : String(v)}`);
}

export function PipelineTracePanel({ report }: { report: Report }) {
  const trace = (report.pipeline_trace || []) as PipelineTraceNode[];
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(true);
  const total = trace.reduce((a, n) => a + (n.seconds || 0), 0);
  const max = Math.max(0.001, ...trace.map((n) => n.seconds || 0));

  const stages = useMemo(() => trace.map((n, i) => ({ ...n, _k: `${n.node}-${i}` })), [trace]);

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2">
          <Activity className="size-4 text-primary" />
          Pipeline Internals (Full Trace)
        </CardTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock3 className="size-3.5" />
          <span>Total traced: {fmtSeconds(total)}</span>
          <Badge variant="outline" className="font-mono text-[10px]">{trace.length} stages</Badge>
          <button onClick={() => setShowAll(s => !s)} className="ml-2 inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[10px] hover:bg-accent">
            <Filter className="size-3" />{showAll ? "Collapse details" : "Expand details"}
          </button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {stages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pipeline trace captured for this report. Run a new review after the backend update.</p>
        ) : (
          <div className="space-y-2">
            {stages.map((n, i) => {
              const info = NODE_INFO[n.node] || { label: n.node, desc: "Pipeline stage." };
              const ok = n.status === "ok";
              const width = Math.max(4, Math.round(((n.seconds || 0) / max) * 100));
              const chips = countSummary(n.output_counts);
              const details = n.details && isObj(n.details) ? n.details : null;
              const isOpen = showAll || !!expanded[n._k];
              return (
                <div key={n._k} className="rounded-md border border-border bg-muted/20 p-3">
                  <div className="flex items-start gap-3">
                    <div className={cn("mt-0.5 rounded-full p-1", ok ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400")}>
                      {ok ? <CheckCircle2 className="size-3.5" /> : <AlertCircle className="size-3.5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{i + 1}. {info.label}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">{n.node}</Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">{fmtSeconds(n.seconds)}</span>
                        <Badge variant="outline" className={cn("text-[10px]", ok ? "text-green-300" : "text-red-300")}>{n.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{info.desc}</p>
                      <div className="mt-2 h-1.5 w-full rounded bg-muted overflow-hidden">
                        <div className={cn("h-full rounded", ok ? "bg-primary/70" : "bg-red-400/70")} style={{ width: `${width}%` }} />
                      </div>
                      {chips.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {chips.map((c) => <span key={c} className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground border border-border/60">{c}</span>)}
                        </div>
                      )}
                      {n.error && <p className="mt-2 text-xs text-red-400">{n.error}</p>}

                      {details && (
                        <div className="mt-3">
                          <button onClick={() => setExpanded(p => ({ ...p, [n._k]: !p[n._k] }))} className="text-[11px] text-primary hover:underline">
                            {isOpen ? "Hide internal details" : "Show internal details"}
                          </button>
                          {isOpen && (
                            <div className="mt-2 space-y-1.5">
                              {Object.entries(details).filter(([k]) => k !== "stage").map(([k, v]) => (
                                <DetailBlock key={k} name={k} value={v} />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="rounded-md border border-border/70 bg-background/40 p-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">What this shows: </span>
          real per-node execution trace from the backend graph run (timing, status, outputs, and captured stage details like findings, adjudication decisions, agent claims, conflicts, debate transcripts, and judge scoring). The hard safety rule remains: <span className="font-mono">BLOCK cannot rest on T5-only evidence</span>.
        </div>
      </CardContent>
    </Card>
  );
}
