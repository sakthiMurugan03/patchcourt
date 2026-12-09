"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calculator } from "lucide-react";
import type { Report } from "@/lib/types";

const TIER_W: Record<number, number> = {1:1.0,2:0.8,3:0.5,4:0.4,5:0.1};
function score(c:any){ const corr = c.corroborated ? 1.25 : 1.0; return (Number(c.severity||0) * (TIER_W[Number(c.tier)]||0.1) * corr * Number(c.confidence||0)); }

export function ScoreExplainPanel({ report }: { report: Report }) {
  const claims = [...(report.claims||[])].map(c => ({...c, _score: score(c)})).sort((a,b)=>b._score-a._score).slice(0,12);
  const t5Only = (report.claims||[]).filter(c => !c.evidence?.length || c.evidence.every(e=>e.tier===5)).length;
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><Calculator className="size-4 text-primary" />Score Explainability</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-xs text-muted-foreground">
          Formula: <span className="font-mono text-foreground/90">severity × tier_weight × corroboration × confidence × fault_nudge</span>. Tier weights: T1=1.0 T2=0.8 T3=0.5 T4=0.4 T5=0.1. <span className="text-foreground">T5-only claims cannot force BLOCK.</span> Current T5-only claims: <span className="font-mono">{t5Only}</span>.
        </div>
        <div className="overflow-x-auto rounded border border-border/60">
          <table className="w-full text-[11px]">
            <thead><tr className="bg-muted/40 border-b border-border/60 text-left text-muted-foreground"><th className="px-2 py-1">Claim</th><th className="px-2 py-1">Sev</th><th className="px-2 py-1">Tier</th><th className="px-2 py-1">Conf</th><th className="px-2 py-1">Corr</th><th className="px-2 py-1">Score</th></tr></thead>
            <tbody>{claims.map((c:any,i:number)=>(<tr key={i} className="border-b border-border/30 last:border-0"><td className="px-2 py-1"><div className="font-mono text-muted-foreground">{c.file}:{c.line||'-'}</div><div className="text-foreground">{c.issue}</div></td><td className="px-2 py-1">{c.severity}</td><td className="px-2 py-1">T{c.tier}</td><td className="px-2 py-1">{Number(c.confidence||0).toFixed(2)}</td><td className="px-2 py-1">{c.corroborated?'yes':'no'}</td><td className="px-2 py-1 font-mono">{c._score.toFixed(2)}</td></tr>))}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-1.5">{(report.finding_assessments||[]).slice(0,8).map((a:any,i:number)=>(<Badge key={i} variant="outline" className="text-[10px]">{a.status}:{a.file}:{a.line||'-'}</Badge>))}</div>
      </CardContent>
    </Card>
  );
}
