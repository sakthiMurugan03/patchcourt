"use client";

import { EvidencePanel } from "@/components/evidence-panel";
import { AssessmentDetailsPanel } from "@/components/assessment-details";
import { useReview } from "@/lib/review-context";
import { EmptyState } from "@/components/empty-state";
import { LayoutWrapper } from "@/components/layout-wrapper";
import { ViewHeader } from "@/components/view-header";

export default function EvidencePage() {
  const { report, phase } = useReview();

  if (phase === "loading") {
    return (
      <LayoutWrapper>
        <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-10">
          <div className="flex items-center gap-2">
            <svg className="animate-spin size-5 text-primary" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
            <span className="text-sm text-muted-foreground">Loading review…</span>
          </div>
        </div>
      </LayoutWrapper>
    );
  }

  return (
    <LayoutWrapper>
      <div className="flex flex-col gap-6">
        <ViewHeader
          title="Evidence Docket"
          subtitle={report?.pr_url}
        />
        {!report ? <EmptyState message="Run a review to see the Evidence Docket" /> : (
          <>
            <EvidencePanel claims={report.claims} />
            <AssessmentDetailsPanel assessments={report.finding_assessments || []} />
          </>
        )}
      </div>
    </LayoutWrapper>
  );
}