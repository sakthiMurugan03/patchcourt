"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Radar } from "lucide-react";
import type { Report } from "@/lib/types";

export function ChangeImpactPanel({ report }: { report: Report }) {
  const assessments = report.finding_assessments || [];
  const files = report.files || [];
  const byFile = new Map<string, {introduced:number; preexisting:number; supported:number; uncertain:number; contradicted:number; maxSev:number}>();
  for (const a of assessments) {
    const k = a.file || "(unknown)";
    const v = byFile.get(k) || {introduced:0,preexisting:0,supported:0,uncertain:0,contradicted:0,maxSev:0};
    if (a.introduced_by_pr) v.introduced++; else if (a.pre_existing) v.preexisting++;
    if (a.status==="SUPPORTED") v.supported++; else if (a.status==="UNCERTAIN") v.uncertain++; else if (a.status==="CONTRADICTED") v.contradicted++;
    v.maxSev = Math.max(v.maxSev, Number(a.severity||0));
    byFile.set(k, v);
  }
  const rows = files.map(f => ({ file: f.file, score: f.score, claims: f.claims?.length||0, ...(byFile.get(f.file)||{introduced:0,preexisting:0,supported:0,uncertain:0,contradicted:0,maxSev:0}) }))
    .sort((a,b)=> (b.introduced-a.introduced) || (b.score-a.score) || (b.maxSev-a.maxSev));
  const intro = assessments.filter(a=>a.introduced_by_pr).length;
  const pre = assessments.filter(a=>a.pre_existing).length;

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Radar className="size-4 text-primary" />PR Change Impact / Diff Focus</CardTitle>
        <div className="flex gap-1.5"><Badge variant="outline" className="text-[10px]">introduced: {intro}</Badge><Badge variant="outline" className="text-[10px]">pre-existing: {pre}</Badge></div>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-muted-foreground">Focuses review on changed PR surface. Findings are attributed as <span className="text-foreground">introduced by this PR</span> vs <span className="text-foreground">pre-existing</span> when base content is available.</p>
        <div className="overflow-x-auto rounded border border-border/60">
          <table className="w-full text-[11px]">
            <thead><tr className="bg-muted/40 border-b border-border/60 text-left text-muted-foreground"><th className="px-2 py-1">Changed file</th><th className="px-2 py-1">Risk score</th><th className="px-2 py-1">Introduced</th><th className="px-2 py-1">Pre-existing</th><th className="px-2 py-1">Supported</th><th className="px-2 py-1">Uncertain</th><th className="px-2 py-1">Contradicted</th></tr></thead>
            <tbody>{rows.map((r,i)=>(<tr key={i} className="border-b border-border/30 last:border-0"><td className="px-2 py-1 font-mono">{r.file}</td><td className="px-2 py-1 font-mono">{r.score.toFixed(2)}</td><td className="px-2 py-1">{r.introduced}</td><td className="px-2 py-1">{r.preexisting}</td><td className="px-2 py-1">{r.supported}</td><td className="px-2 py-1">{r.uncertain}</td><td className="px-2 py-1">{r.contradicted}</td></tr>))}</tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
