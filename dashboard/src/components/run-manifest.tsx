"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileClock } from "lucide-react";
import type { Report } from "@/lib/types";

export function RunManifestPanel({ report }: { report: Report }) {
  const m = report.run_manifest || {};
  if (!Object.keys(m).length) return null;
  const llm = (m.llm as any) || {};
  const repo = (m.repo as any) || {};
  const thresholds = (m.thresholds as any) || {};
  const tools = (m.tools as any) || [];
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><FileClock className="size-4 text-primary" />Run Manifest (Reproducibility)</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-xs md:grid-cols-2">
        <div className="rounded border border-border bg-muted/20 p-2"><div className="text-muted-foreground">Review mode</div><div className="font-mono text-foreground">{String(m.review_mode || "standard")}</div></div>
        <div className="rounded border border-border bg-muted/20 p-2"><div className="text-muted-foreground">Repository / PR</div><div className="font-mono text-foreground">{repo.owner ? `${repo.owner}/${repo.repo}#${repo.pr_number}` : "-"}</div></div>
        <div className="rounded border border-border bg-muted/20 p-2"><div className="text-muted-foreground">LLM runtime</div><div className="font-mono text-foreground">{String(llm.provider || "-")} / {String(llm.model || "-")} {llm.use_mock_llm ? "(mock)" : ""}</div></div>
        <div className="rounded border border-border bg-muted/20 p-2"><div className="text-muted-foreground">Thresholds</div><div className="font-mono text-foreground">BLOCK ≥ {String(thresholds.block ?? "-")} · NEEDS_REVIEW ≥ {String(thresholds.needs_review ?? "-")}</div></div>
        <div className="rounded border border-border bg-muted/20 p-2 md:col-span-2"><div className="text-muted-foreground mb-1">Evidence tools / sandbox</div><div className="flex flex-wrap gap-1.5">{tools.map((t:string)=><Badge key={t} variant="outline" className="font-mono text-[10px]">{t}</Badge>)}<Badge variant="outline" className="text-[10px]">{m.sandbox_enabled ? "sandbox:on" : "sandbox:off"}</Badge></div></div>
      </CardContent>
    </Card>
  );
}
