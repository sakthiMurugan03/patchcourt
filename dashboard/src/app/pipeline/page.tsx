"use client";

import { useReview } from "@/lib/review-context";
import { LayoutWrapper } from "@/components/layout-wrapper";
import { ViewHeader } from "@/components/view-header";
import { EmptyState } from "@/components/empty-state";
import { PipelineTracePanel } from "@/components/pipeline-trace";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowDown, Shield, Search, GitPullRequest, Database, Bot, Swords, Gavel, FileCheck2 } from "lucide-react";

const FLOW = [
  { icon: GitPullRequest, name: "Ingest", tier: "Input", detail: "Fetches PR metadata, diff, changed files, and head/base file contents from GitHub (or uses demo PR)." },
  { icon: Database, name: "RAG Index", tier: "Context", detail: "Chunks and indexes PR code into Qdrant; retrieves relevant context for agent prompts." },
  { icon: Search, name: "Evidence Engine", tier: "T1/T2", detail: "Runs static tools (semgrep/bandit/gitleaks/radon) locally or in Docker sandbox. Normalizes raw findings into claims." },
  { icon: Shield, name: "Adjudication", tier: "T1-T3", detail: "Validates each finding against actual code lines, repo policies, and cross-tool correlation. Marks SUPPORTED/CONTRADICTED/UNCERTAIN/OUT_OF_SCOPE and PR-introduced vs pre-existing." },
  { icon: Bot, name: "3 Specialist Agents", tier: "T3-T5", detail: "Security, Quality, and Pragmatist agents run in parallel. They consume evidence + RAG context and emit structured claims with evidence tiers." },
  { icon: FileCheck2, name: "Merge + Corroborate", tier: "T1-T5", detail: "Merges tool and LLM claims; marks claims corroborated when independent sources agree." },
  { icon: Swords, name: "Conflict + Debate", tier: "Guarded", detail: "Detects conflicting claims. Runs bounded, code-context-aware debate (<=2 rounds) with deduplication; produces plain-English verdict summaries." },
  { icon: Gavel, name: "Deterministic Judge", tier: "Safety rule", detail: "Scores claims by severity x tier weight x corroboration x confidence x fault nudge. Hard rule: BLOCK cannot rest on T5-only evidence." },
];

export default function PipelinePage() {
  const { report } = useReview();
  return (
    <LayoutWrapper>
      <div className="flex flex-col gap-6">
        <ViewHeader title="Pipeline Internals" subtitle={report?.pr_url || "How PatchCourt reaches a verdict"} />
        <Card className="w-full">
          <CardHeader><CardTitle className="text-base">System Flow (what actually runs)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {FLOW.map((step, i) => {
              const Icon = step.icon;
              return (
                <div key={step.name}>
                  <div className="flex items-start gap-3 rounded-md border border-border bg-muted/10 p-3">
                    <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary"><Icon className="size-4" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{i + 1}. {step.name}</p>
                        <Badge variant="outline" className="text-[10px]">{step.tier}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{step.detail}</p>
                    </div>
                  </div>
                  {i < FLOW.length - 1 && <div className="flex justify-center py-1"><ArrowDown className="size-4 text-muted-foreground/40" /></div>}
                </div>
              );
            })}
            <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs">
              <p className="font-medium text-foreground">Trust tiers (evidence strength)</p>
              <p className="mt-1 text-muted-foreground font-mono">T1 Tool flag (1.0) · T2 Corroborated (0.8) · T3 Repo policy (0.5) · T4 Git precedent (0.4) · T5 LLM assertion (0.1)</p>
              <p className="mt-1 text-muted-foreground">Score formula: <span className="font-mono">severity x tier_weight x corroboration x confidence x fault_nudge</span>. T5-only claims can never force BLOCK.</p>
            </div>
          </CardContent>
        </Card>
        {!report ? (
          <EmptyState message="Run a review to see real per-stage timings and outputs" description="This page will show the actual trace captured from the LangGraph pipeline for the latest review." />
        ) : (
          <PipelineTracePanel report={report} />
        )}
      </div>
    </LayoutWrapper>
  );
}
