export type Evidence = {
  tier: number;
  text: string;
};

export type Claim = {
  agent: string;
  issue: string;
  file: string;
  line: number;
  severity: number;
  evidence: Evidence[];
  confidence: number;
  tier: number;
  corroborated: boolean;
  source: "tool" | "llm";
};

export type FileReport = {
  file: string;
  claims: Claim[];
  score: number;
};

export type Debate = {
  claim: {
    file: string;
    issue: string;
  };
  file: string;
  issue: string;
  supporting: string;
  opposing: string;
  rounds: number;
  code_snippet?: string;
  verdict_summary?: string;
};

export type Verdict = "MERGE" | "NEEDS_REVIEW" | "BLOCK";

export type PipelineTraceNode = {
  node: string;
  status: "ok" | "error" | string;
  seconds: number;
  output_counts?: Record<string, unknown>;
  details?: Record<string, unknown>;
  error?: string | null;
};

export type FindingAssessment = {
  tool: string;
  file: string;
  line: number;
  rule: string;
  message: string;
  severity: number;
  category: string;
  status: string;
  rationale: string;
  corroborated: boolean;
  corroborating_tools: string[];
  contextual_priority: string;
  contextual_action: string;
  fp_fn_root_cause?: string;
  fp_fn_explanation?: string;
  fault_correlation?: string;
  qa_verdict?: string;
  qa_note?: string;
  code_snippet?: string;
  introduced_by_pr?: boolean;
  pre_existing?: boolean;
  policies?: Array<{ id: string; title: string; source: string; excerpt: string }>;
  evidence?: Evidence[];
};

export type MergeGate = {
  decision?: "ALLOW" | "REQUIRE_HUMAN_REVIEW" | "BLOCK" | string;
  verdict?: string;
  score?: number;
  summary?: Record<string, number>;
  checks?: Array<{ id: string; name: string; passed: boolean; detail: string }>;
  reasons?: Array<{ code: string; severity: string; detail: string }>;
  blocking_items?: Array<Record<string, unknown>>;
};

export type RemediationItem = {
  priority: "P0" | "P1" | "P2" | string;
  status: string;
  severity: number;
  severity_label?: string;
  file: string;
  line: number;
  rule?: string;
  tool?: string;
  category?: string;
  problem: string;
  why?: string;
  recommended_action?: string;
  evidence_tiers?: number[];
  corroborated?: boolean;
  introduced_by_pr?: boolean;
  pre_existing?: boolean;
};

export type Report = {
  pr_url: string;
  overall_score: number;
  verdict: Verdict;
  files: FileReport[];
  claims: Claim[];
  debate_transcripts: Debate[];
  finding_assessments?: FindingAssessment[];
  correlations?: Array<{
    file: string;
    line: number;
    tools: string[];
    relationship: string;
    severity_range: number[];
    disputed: boolean;
  }>;
  contextual_summary?: ContextualSummary;
  baseline_report?: BaselineReport | null;
  pipeline_trace?: PipelineTraceNode[];
  run_manifest?: Record<string, unknown>;
  merge_gate?: MergeGate;
  remediations?: RemediationItem[];
};

export const VERDICT_META = {
  MERGE: { label: "MERGE", color: "#2dd4bf", blurb: "No material risk found" },
  NEEDS_REVIEW: { label: "NEEDS REVIEW", color: "#fbbf24", blurb: "Low-confidence concerns remain" },
  BLOCK: { label: "BLOCK", color: "#f87171", blurb: "Evidence-backed issues must be fixed" },
} as const;

export const AGENT_META: Record<string, { color: string; name: string }> = {
  security: { color: "#f87171", name: "Security" },
  quality: { color: "#2dd4bf", name: "Quality" },
  pragmatist: { color: "#fbbf24", name: "Pragmatist" },
  tools: { color: "#818cf8", name: "Static Analysis" },
};

export const TIER_INFO: Record<number, { name: string; weight: number; blurb: string }> = {
  1: { name: "T1 — Tool Flag", weight: 1.0, blurb: "Direct static-analysis finding on file:line" },
  2: { name: "T2 — Corroborated", weight: 0.8, blurb: "Two tools agree on the same line" },
  3: { name: "T3 — Repo Policy", weight: 0.5, blurb: "Retrieved from repository policy/standards" },
  4: { name: "T4 — Git Precedent", weight: 0.4, blurb: "Pattern from history / similar past PRs" },
  5: { name: "T5 — LLM Assertion", weight: 0.1, blurb: "Model reasoning, never blocks alone" },
};

export type SonarSeverity = "BLOCKER" | "CRITICAL" | "MAJOR" | "MINOR" | "INFO";

export type SonarIssue = {
  file: string;
  line: number;
  severity: SonarSeverity;
  type: "VULNERABILITY" | "BUG" | "CODE_SMELL";
  rule: string;
  message: string;
  in_pr: boolean;
  suggested_tier: number;
};

export type SonarSummary = {
  vulnerabilities: number;
  bugs: number;
  code_smells: number;
};

export type BaselineComparison = {
  verdict: Verdict;
  overall_score: number;
  counts: {
    raw: number;
    confirmed: number;
    suppressed: number;
    sonar_missed: number;
  };
  confirmed: SonarIssue[];
  down_tiered: SonarIssue[];
  sonar_missed: Array<{
    file: string;
    line: number;
    severity: number;
    agent: string;
    tier: number;
    issue: string;
  }>;
};

export type FindingAssessmentView = {
  status: string;
  contextual_priority: string;
  contextual_action: string;
  category: string;
  rationale: string;
  corroborated: boolean;
  corroborating_tools: string[];
  policies: Array<{ id: string; title: string; source: string; excerpt: string }>;
  // FP/FN root cause tagging (empirical FN/FP study)
  fp_fn_root_cause?: string;
  fp_fn_explanation?: string;
  // Fault-proneness badge (SonarQube empirical fault study)
  fault_correlation?: "high" | "medium" | "low" | string;
  // QA-Checker result (CodeAgent-inspired)
  qa_verdict?: "VALID" | "INCONSISTENT" | "NEEDS_REWORK" | string;
  qa_note?: string;
  // Inline code snippet around the flagged line
  code_snippet?: string;
  // PR-introduction classification
  introduced_by_pr?: boolean;
  pre_existing?: boolean;
};

export type FindingComparisonRow = {
  sonar: {
    issue_key: string;
    rule: string;
    severity: string;
    type: string;
    message: string;
    file: string;
    line: number;
    status: string;
  };
  patchcourt: FindingAssessmentView | null;
  group: "confirmed" | "contradicted" | "out_of_scope" | "uncertain" | "unmatched";
  traceable: boolean;
  scenario?: string;
};

export type FindingComparison = {
  verdict: Verdict | string;
  overall_score: number;
  counts: {
    confirmed: number;
    contradicted: number;
    out_of_scope: number;
    uncertain: number;
    unmatched: number;
  };
  total_in_pr: number;
  adjudicated: number;
  coverage: number;
  findings: FindingComparisonRow[];
};

export type ContextualSummary = {
  total?: number;
  blocking?: number;
  by_status?: Record<string, number>;
};

export type BaselineReport = {
  generated_at: string;
  pr_url: string;
  component: string;
  server_url: string;
  total_open_issues: number;
  issues_touching_pr: number;
  summary: SonarSummary;
  issues: SonarIssue[];
  patchcourt?: {
    verdict: Verdict;
    overall_score: number;
    comparison: BaselineComparison;
    finding_comparison?: FindingComparison;
    contextual_summary?: ContextualSummary;
    assessment_count?: number;
  };
};

export type SonarQualityGate = {
  available: boolean;
  project_key?: string;
  status?: "OK" | "ERROR" | "WARN" | "UNKNOWN";
  conditions?: Array<{
    metric: string;
    status: "OK" | "ERROR" | "WARN";
    value: string;
    error_threshold: string | null;
    warning_threshold: string | null;
  }>;
  error?: string;
};

export type SonarMeasures = {
  available: boolean;
  project_key?: string;
  bugs?: string;
  vulnerabilities?: string;
  code_smells?: string;
  security_hotspots?: string;
  coverage?: string;
  duplicated_lines_density?: string;
  reliability_rating?: string;
  security_rating?: string;
  sqale_rating?: string;
  error?: string;
};

export type SonarIssueLive = {
  key: string;
  rule: string;
  severity: "BLOCKER" | "CRITICAL" | "MAJOR" | "MINOR" | "INFO";
  type: "BUG" | "VULNERABILITY" | "CODE_SMELL";
  component: string;
  file: string;
  line: number | null;
  message: string;
  status: string;
  tags: string[];
};

export type SonarIssuesResponse = {
  available: boolean;
  project_key?: string;
  total: number;
  page: number;
  page_size: number;
  issues: SonarIssueLive[];
  error?: string;
};

export type SonarHealth = {
  available: boolean;
  error?: string;
};

export type HeadToHeadMetrics = {
  total_cases: number;
  status_accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  false_positive_rate: number;
  incorrect_dismissals: number;
  confusion_matrix: { tp: number; fp: number; fn: number; tn: number };
  failures: number;
};

export type HeadToHeadModel = {
  key: string;
  name: string;
  description: string;
  metrics: HeadToHeadMetrics;
};

export type HeadToHeadCase = {
  id: string;
  title: string;
  tool: string;
  defect: boolean;
  expected_status: string;
  sonarqube: { actionable: boolean; correct: boolean };
  patchcourt: { status: string; actionable: boolean; correct: boolean };
  outcome:
    | "confirmed_defect"
    | "suppressed_false_positive"
    | "surfaced_false_positive"
    | "missed_defect"
    | "agree"
    | string;
};

export type HeadToHeadReport = {
  generated_at: string;
  dataset: { name: string; cases: number; severity_gate: number | null };
  models: { sonarqube: HeadToHeadModel; patchcourt: HeadToHeadModel };
  delta: { precision: number; recall: number; f1: number; false_positive_rate: number; status_accuracy: number };
  winner: Record<string, "patchcourt" | "sonarqube" | "tie">;
  patchcourt_better: Record<string, boolean>;
  outcomes: {
    confirmed_defect: number;
    suppressed_false_positive: number;
    surfaced_false_positive: number;
    missed_defect: number;
  };
  headline: string;
  cases: HeadToHeadCase[];
};