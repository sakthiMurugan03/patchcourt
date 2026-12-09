"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FindingAssessment } from "@/lib/types";
import { cn } from "cn";
import { ChevronDown, ChevronRight, ShieldCheck, Bug, FileCode2 } from "lucide-react";

const STATUS_STYLE: Record<string, string> = {
  SUPPORTED: "bg-red-500/10 text-red-300 border-red-500/30",
  CONTRADICTED: "bg-green-500/10 text-green-300 border-green-500/30",
  UNCERTAIN: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  OUT_OF_SCOPE: "bg-zinc-500/10 text-zinc-300 border-zinc-500/30",
};

export function AssessmentDetailsPanel({ assessments }: { assessments: FindingAssessment[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!assessments.length) return null;
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="size-4 text-primary" />Adjudication Internals (per finding)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {assessments.map((a, i) => {
          const key = `${a.file}:${a.line}:${a.rule}:${i}`;
          const isOpen = !!open[key];
          return (
            <div key={key} className="rounded-md border border-border bg-muted/10">
              <button onClick={() => setOpen((p) => ({ ...p, [key]: !p[key] }))} className="w-full p-3 text-left flex items-start gap-2 hover:bg-accent/20">
                {isOpen ? <ChevronDown className="size-4 mt-0.5 text-muted-foreground" /> : <ChevronRight className="size-4 mt-0.5 text-muted-foreground" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={cn("text-[10px]", STATUS_STYLE[a.status] || "")}>{a.status}</Badge>
                    <Badge variant="outline" className="text-[10px] font-mono">{a.tool}</Badge>
                    {a.fault_correlation && <Badge variant="outline" className="text-[10px]">fault:{a.fault_correlation}</Badge>}
                    {a.qa_verdict && <Badge variant="outline" className="text-[10px]">QA:{a.qa_verdict}</Badge>}
                    {a.introduced_by_pr ? <Badge className="text-[10px] bg-red-500/15 text-red-300">introduced by PR</Badge> : a.pre_existing ? <Badge className="text-[10px] bg-zinc-500/15 text-zinc-300">pre-existing</Badge> : null}
                    <span className="font-mono text-[11px] text-muted-foreground">{a.file}:{a.line || "-"}</span>
                  </div>
                  <p className="mt-1 text-xs text-foreground line-clamp-2">{a.message || a.rule}</p>
                </div>
              </button>
              {isOpen && (
                <div className="px-3 pb-3 pl-9 space-y-2 text-xs">
                  <p><span className="text-muted-foreground">Rule:</span> <span className="font-mono">{a.rule || "(none)"}</span> <span className="text-muted-foreground ml-2">Category:</span> {a.category} <span className="text-muted-foreground ml-2">Severity:</span> {a.severity}</p>
                  <p><span className="text-muted-foreground">Rationale:</span> {a.rationale}</p>
                  {a.contextual_action && <p><span className="text-muted-foreground">Action:</span> {a.contextual_action} {a.contextual_priority ? `(priority ${a.contextual_priority})` : ""}</p>}
                  {a.corroborating_tools?.length > 0 && <p><span className="text-muted-foreground">Corroborated by:</span> {a.corroborating_tools.join(", ")}</p>}
                  {a.fp_fn_root_cause && <p><span className="text-muted-foreground">FP/FN root cause:</span> {a.fp_fn_root_cause} — {a.fp_fn_explanation}</p>}
                  {a.qa_note && <p><span className="text-muted-foreground">QA note:</span> {a.qa_note}</p>}
                  {a.policies?.length ? (
                    <div><span className="text-muted-foreground">Matched policies:</span>
                      <ul className="mt-1 list-disc pl-4 text-muted-foreground">{a.policies.map((p) => <li key={p.id}><span className="font-mono text-foreground/90">{p.id}</span> {p.title}</li>)}</ul>
                    </div>
                  ) : null}
                  {a.code_snippet && (
                    <div>
                      <div className="flex items-center gap-1 text-muted-foreground mb-1"><FileCode2 className="size-3.5" /> Code context</div>
                      <pre className="overflow-x-auto rounded border border-border bg-background/60 p-2 font-mono text-[11px] leading-relaxed"><code>{a.code_snippet}</code></pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
