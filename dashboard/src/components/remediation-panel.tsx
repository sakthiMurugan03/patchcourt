"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Wrench, AlertTriangle } from "lucide-react";
import type { Report } from "@/lib/types";

const pTone: Record<string,string> = { P0:"bg-red-500/10 text-red-300 border-red-500/30", P1:"bg-amber-500/10 text-amber-300 border-amber-500/30", P2:"bg-blue-500/10 text-blue-300 border-blue-500/30" };

export function RemediationPanel({ report }: { report: Report }) {
  const items = report.remediations || [];
  if (!items.length) return null;
  const counts = items.reduce((acc, i) => { acc[i.priority] = (acc[i.priority]||0)+1; return acc; }, {} as Record<string,number>);
  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Wrench className="size-4 text-primary" />Actionable Remediation Plan</CardTitle>
        <div className="flex gap-1.5">{(["P0","P1","P2"] as const).map(p => <Badge key={p} variant="outline" className={pTone[p]}>{p} {counts[p]||0}</Badge>)}</div>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-muted-foreground">Prioritized by evidence-backed status/severity. P0 = supported high-risk issues that should be fixed before merge.</p>
        <div className="overflow-x-auto rounded border border-border/60">
          <table className="w-full text-[11px]">
            <thead><tr className="bg-muted/40 border-b border-border/60 text-left text-muted-foreground">
              <th className="px-2 py-1">Pri</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">Location</th><th className="px-2 py-1">Problem</th><th className="px-2 py-1">Recommended action</th><th className="px-2 py-1">Evidence</th>
            </tr></thead>
            <tbody>
              {items.slice(0,50).map((it, i) => (
                <tr key={i} className="border-b border-border/30 last:border-0 align-top">
                  <td className="px-2 py-1"><Badge variant="outline" className={pTone[it.priority]||""}>{it.priority}</Badge></td>
                  <td className="px-2 py-1 font-mono">{it.status}{it.introduced_by_pr ? <span className="ml-1 text-red-300">· new</span> : it.pre_existing ? <span className="ml-1 text-zinc-400">· pre-existing</span> : ""}</td>
                  <td className="px-2 py-1 font-mono text-muted-foreground">{it.file}:{it.line || "-"}</td>
                  <td className="px-2 py-1"><div className="text-foreground">{it.problem}</div>{it.why && <div className="text-muted-foreground mt-0.5">{it.why}</div>}</td>
                  <td className="px-2 py-1 text-muted-foreground">{it.recommended_action}</td>
                  <td className="px-2 py-1 font-mono text-muted-foreground">T{(it.evidence_tiers||[]).join("/T")||"?"}{it.corroborated?" · corroborated":""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
