"use client";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Copy, Download, CheckCircle2, FileText } from "lucide-react";
import type { Report } from "@/lib/types";

function mdEscape(s: string) { return (s || "").replace(/\r/g, ""); }

function buildMarkdown(report: Report): string {
  const gate = report.merge_gate || {};
  const lines: string[] = [];
  lines.push(`# PatchCourt Review`);
  lines.push("");
  lines.push(`- PR: ${report.pr_url}`);
  lines.push(`- Verdict: **${report.verdict}**`);
  lines.push(`- Risk score: **${report.overall_score.toFixed(2)}**`);
  lines.push(`- Merge gate: **${String(gate.decision || "")}**`);
  lines.push("");
  lines.push(`## Evidence Summary`);
  const s: any = gate.summary || {};
  lines.push(`- Claims: ${report.claims?.length || 0} (tool: ${s.tool_claims ?? "?"}, corroborated: ${s.corroborated_claims ?? "?"}, T5-only: ${s.t5_only_claims ?? "?"})`);
  lines.push(`- Assessments: ${report.finding_assessments?.length || 0} (supported: ${s.supported ?? "?"}, contradicted: ${s.contradicted ?? "?"}, uncertain: ${s.uncertain ?? "?"})`);
  lines.push(`- Introduced by PR: ${s.introduced_by_pr ?? "?"}, Pre-existing: ${s.pre_existing ?? "?"}`);
  lines.push("");
  lines.push(`## Blocking / Priority Items`);
  const items = (report.remediations || []).slice(0, 20);
  if (!items.length) lines.push("- No blocking remediation items.");
  for (const it of items) {
    lines.push(`- [${it.priority}] ${it.file}:${it.line || "-"} — ${it.problem}`);
    if (it.why) lines.push(`  - Why: ${it.why}`);
    if (it.recommended_action) lines.push(`  - Action: ${it.recommended_action}`);
    lines.push(`  - Evidence: T${(it.evidence_tiers||[]).join("/T")||"?"}${it.corroborated?" (corroborated)":""}${it.introduced_by_pr?" (introduced by PR)":""}`);
  }
  lines.push("");
  lines.push(`## Policy Checks`);
  for (const c of (gate.checks || [])) lines.push(`- ${c.passed ? "PASS" : "FAIL"}: ${c.name} — ${c.detail}`);
  lines.push("");
  lines.push(`## Audit`);
  lines.push(`- Pipeline stages traced: ${report.pipeline_trace?.length || 0}`);
  lines.push(`- T5-only evidence cannot force BLOCK (deterministic rule).`);
  return lines.join("\n");
}

function buildPrComment(report: Report): string {
  const gate = report.merge_gate || {};
  const top = (report.remediations || []).slice(0, 8);
  const lines: string[] = [];
  lines.push(`## PatchCourt Evidence Review`);
  lines.push(`**Verdict:** ${report.verdict}  |  **Risk score:** ${report.overall_score.toFixed(2)}  |  **Merge gate:** ${String(gate.decision || "")}`);
  lines.push("");
  if (!top.length) {
    lines.push("No evidence-backed blocking issues found. Remaining items (if any) are advisory/uncertain and should be reviewed by a human.");
  } else {
    lines.push("### Findings (evidence-backed)");
    top.forEach((it, idx) => {
      lines.push(`${idx + 1}. **[${it.priority}] ${it.problem}**`);
      lines.push(`   - Location: \`${it.file}:${it.line || "-"}\``);
      if (it.why) lines.push(`   - Trigger/Why: ${it.why}`);
      if (it.recommended_action) lines.push(`   - Fix: ${it.recommended_action}`);
      lines.push(`   - Proof: T${(it.evidence_tiers||[]).join("/T")||"?"}${it.corroborated ? ", corroborated" : ""}${it.introduced_by_pr ? ", introduced by this PR" : ""}`);
    });
  }
  lines.push("");
  lines.push(`_Deterministic gate: T5-only claims cannot force BLOCK. Full trace/audit available in PatchCourt._`);
  return lines.join("\n");
}

export function ReviewPacketPanel({ report }: { report: Report }) {
  const [copied, setCopied] = useState<string>("");
  const md = useMemo(() => buildMarkdown(report), [report]);
  const comment = useMemo(() => buildPrComment(report), [report]);

  async function copy(text: string, key: string) {
    await navigator.clipboard.writeText(text);
    setCopied(key); setTimeout(()=>setCopied(""), 1200);
  }
  function download(name: string, content: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><FileText className="size-4 text-primary" />Review Packet (Export / Share)</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => copy(comment, "comment")}>{copied==="comment"?<CheckCircle2 className="size-3.5 mr-1"/>:<Copy className="size-3.5 mr-1"/>}Copy PR comment</Button>
          <Button size="sm" variant="outline" onClick={() => copy(md, "md")}>{copied==="md"?<CheckCircle2 className="size-3.5 mr-1"/>:<Copy className="size-3.5 mr-1"/>}Copy Markdown</Button>
          <Button size="sm" variant="outline" onClick={() => download(`patchcourt-review.json`, JSON.stringify(report, null, 2), "application/json")}><Download className="size-3.5 mr-1"/>JSON</Button>
          <Button size="sm" variant="outline" onClick={() => download(`patchcourt-review.md`, md, "text/markdown")}><Download className="size-3.5 mr-1"/>Markdown</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">Evidence-cited</Badge>
          <Badge variant="outline">Deterministic gate</Badge>
          <Badge variant="outline">Audit trace included</Badge>
          <Badge variant="outline">PR-scoped findings</Badge>
        </div>
        <div>
          <p className="text-xs font-medium mb-1">PR comment preview</p>
          <pre className="max-h-56 overflow-auto rounded-md border border-border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap font-mono text-muted-foreground">{comment}</pre>
        </div>
      </CardContent>
    </Card>
  );
}
