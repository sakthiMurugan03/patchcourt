"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, ShieldAlert, ShieldX, CheckCircle2, XCircle } from "lucide-react";
import type { Report } from "@/lib/types";
import { cn } from "cn";

export function MergeGatePanel({ report }: { report: Report }) {
  const gate = report.merge_gate;
  if (!gate) return null;
  const decision = gate.decision || (report.verdict === "MERGE" ? "ALLOW" : report.verdict === "BLOCK" ? "BLOCK" : "REQUIRE_HUMAN_REVIEW");
  const tone = decision === "ALLOW" ? "text-green-300 border-green-500/30 bg-green-500/10" : decision === "BLOCK" ? "text-red-300 border-red-500/30 bg-red-500/10" : "text-amber-300 border-amber-500/30 bg-amber-500/10";
  const Icon = decision === "ALLOW" ? ShieldCheck : decision === "BLOCK" ? ShieldX : ShieldAlert;
  const checks = gate.checks || [];
  const reasons = gate.reasons || [];
  const blocking = gate.blocking_items || [];
  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Icon className="size-4 text-primary" />Evidence Merge Gate</CardTitle>
        <Badge variant="outline" className={cn("font-mono", tone)}>{decision}</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          {Object.entries(gate.summary || {}).map(([k,v]) => (
            <div key={k} className="rounded border border-border bg-muted/20 p-2"><div className="text-muted-foreground">{k.replaceAll('_',' ')}</div><div className="font-mono text-sm text-foreground">{String(v)}</div></div>
          ))}
        </div>
        {reasons.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium">Decision reasons</p>
            {reasons.map((r,i)=>(<div key={i} className="text-xs text-muted-foreground"><span className="font-mono text-foreground/90">{r.code}</span> — {r.detail}</div>))}
          </div>
        )}
        <div className="space-y-2">
          <p className="text-xs font-medium">Policy checks</p>
          {checks.map((c)=> (
            <div key={c.id} className="flex items-start gap-2 text-xs">
              {c.passed ? <CheckCircle2 className="size-3.5 mt-0.5 text-green-400"/> : <XCircle className="size-3.5 mt-0.5 text-red-400"/>}
              <div><span className="text-foreground">{c.name}</span> <span className="text-muted-foreground">— {c.detail}</span></div>
            </div>
          ))}
        </div>
        {blocking.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium">Blocking items ({blocking.length})</p>
            <div className="overflow-x-auto rounded border border-border/60">
              <table className="w-full text-[11px]"><thead><tr className="bg-muted/40 border-b border-border/60 text-left text-muted-foreground"><th className="px-2 py-1">File</th><th className="px-2 py-1">Line</th><th className="px-2 py-1">Rule</th><th className="px-2 py-1">Sev</th><th className="px-2 py-1">Message</th></tr></thead>
              <tbody>{blocking.slice(0,20).map((b:any,i:number)=>(<tr key={i} className="border-b border-border/30 last:border-0"><td className="px-2 py-1 font-mono">{String(b.file||"")}</td><td className="px-2 py-1 font-mono">{String(b.line||"")}</td><td className="px-2 py-1 font-mono">{String(b.rule||"")}</td><td className="px-2 py-1">{String(b.severity||"")}</td><td className="px-2 py-1 text-muted-foreground">{String(b.message||"")}</td></tr>))}</tbody></table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
