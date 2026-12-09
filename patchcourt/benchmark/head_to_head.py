"""Head-to-head benchmark: the baseline scanner (SonarQube) vs PatchCourt.

Both reviewers see the *same* labeled findings and are scored against the same
independent ground-truth label (``ground_truth_defect``), so the comparison is
apples-to-apples. They differ only in adjudication:

* ``sonarqube`` — models a static-analysis tool **at report time**. It surfaces
  every issue it produces and has no per-finding adjudication, so all of its
  output is treated as actionable. Its recall is maximal by construction, but
  every false positive in the report set lands directly on the developer.
* ``patchcourt`` — runs each finding through the evidence-tiered finding
  validator and marks only ``SUPPORTED`` findings actionable. ``CONTRADICTED``
  and ``OUT_OF_SCOPE`` findings are suppressed; ``UNCERTAIN`` ones are surfaced
  for human review but not counted as actionable defects.

The delta therefore isolates exactly what PatchCourt adds: precision recovered
by suppressing false positives, minus any recall lost to over-dismissal, and the
net F1 movement. The headline is the precision/recall/F1 evidence that
PatchCourt outperforms raw scanner reporting.

This runs fully offline — no SonarQube server, Docker, or network is required.
"""
from __future__ import annotations

import datetime as _dt

from patchcourt.benchmark.cases import BenchmarkCase, builtin_cases
from patchcourt.benchmark.metrics import classify_failure, compute_metrics
from patchcourt.benchmark.runner import run_benchmark

# Metric direction: True ⇒ a higher value is better.
_HIGHER_IS_BETTER = {
    "precision": True,
    "recall": True,
    "f1": True,
    "status_accuracy": True,
    "false_positive_rate": False,
}
_DELTA_KEYS = ("precision", "recall", "f1", "false_positive_rate", "status_accuracy")

SONARQUBE_MODEL = {
    "key": "sonarqube",
    "name": "SonarQube (scanner reporting)",
    "description": (
        "Static-analysis tool at report time: every issue it produces is "
        "surfaced as actionable, with no per-finding adjudication."
    ),
}
PATCHCOURT_MODEL = {
    "key": "patchcourt",
    "name": "PatchCourt (evidence-tiered adjudication)",
    "description": (
        "Each finding is validated against code, corroborating tools, and "
        "repository policy; only SUPPORTED findings are actionable."
    ),
}


def _sonarqube_results(
    cases: list[BenchmarkCase], severity_gate: int | None = None
) -> list[dict]:
    """Model SonarQube's *reported* actionable set over the labeled findings.

    With ``severity_gate`` unset, every reported finding is actionable (raw
    reporting). With a gate, only findings at/above that scanner severity are
    surfaced — modelling a quality gate — which trades recall for precision.
    """
    results: list[dict] = []
    for case in cases:
        severity = int(case.finding.severity or 0)
        actionable = True if severity_gate is None else severity >= severity_gate
        predicted = "SUPPORTED" if actionable else "FILTERED"
        results.append(
            {
                "id": case.id,
                "predicted_status": predicted,
                "expected_status": case.expected_status,
                "predicted_actionable": actionable,
                "defect": case.ground_truth_defect,
                "failure": classify_failure(
                    predicted, case.expected_status, case.ground_truth_defect
                ),
            }
        )
    return results


def _case_outcome(defect: bool, sq_actionable: bool, pc_actionable: bool, pc_status: str) -> str:
    if defect and pc_actionable:
        return "confirmed_defect"
    if not defect and pc_actionable:
        return "surfaced_false_positive"
    if defect and not pc_actionable:
        return "missed_defect"
    if not defect and not pc_actionable and sq_actionable:
        return "suppressed_false_positive"
    return "agree"


def run_head_to_head(
    cases: list[BenchmarkCase] | None = None,
    severity_gate: int | None = None,
) -> dict:
    """Score SonarQube's raw report vs PatchCourt's adjudication on one dataset."""
    cases = list(cases) if cases is not None else builtin_cases()

    sq_results = _sonarqube_results(cases, severity_gate)
    pc_report = run_benchmark(cases)

    sq_metrics = compute_metrics(sq_results)
    pc_metrics = pc_report["metrics"]

    delta = {k: round(pc_metrics[k] - sq_metrics[k], 4) for k in _DELTA_KEYS}
    winner = {
        k: "patchcourt" if (delta[k] > 0) == _HIGHER_IS_BETTER[k] and delta[k] != 0
        else ("sonarqube" if delta[k] != 0 else "tie")
        for k in _DELTA_KEYS
    }

    sq_by_id = {r["id"]: r for r in sq_results}
    rows: list[dict] = []
    suppressed = missed = surfaced = confirmed = 0
    for case, pc in zip(cases, pc_report["cases"]):
        sq = sq_by_id[case.id]
        outcome = _case_outcome(
            case.ground_truth_defect,
            sq["predicted_actionable"],
            pc["predicted_actionable"],
            pc["predicted_status"],
        )
        suppressed += outcome == "suppressed_false_positive"
        missed += outcome == "missed_defect"
        surfaced += outcome == "surfaced_false_positive"
        confirmed += outcome == "confirmed_defect"
        rows.append(
            {
                "id": case.id,
                "title": case.title,
                "tool": case.finding.tool,
                "defect": case.ground_truth_defect,
                "expected_status": case.expected_status,
                "sonarqube": {
                    "actionable": sq["predicted_actionable"],
                    "correct": sq["predicted_actionable"] == case.ground_truth_defect,
                },
                "patchcourt": {
                    "status": pc["predicted_status"],
                    "actionable": pc["predicted_actionable"],
                    "correct": pc["predicted_actionable"] == case.ground_truth_defect,
                },
                "outcome": outcome,
            }
        )

    patchcourt_better = {
        k: winner[k] == "patchcourt" for k in _DELTA_KEYS
    }
    headline = (
        f"PatchCourt precision {sq_metrics['precision']:.2f}->{pc_metrics['precision']:.2f}, "
        f"recall {sq_metrics['recall']:.2f}->{pc_metrics['recall']:.2f}, "
        f"F1 {sq_metrics['f1']:.2f}->{pc_metrics['f1']:.2f} "
        f"(suppressed {suppressed} false positive(s), missed {missed} defect(s))."
    )

    return {
        "generated_at": _dt.datetime.now(_dt.timezone.utc).isoformat(),
        "dataset": {"name": "builtin", "cases": len(cases), "severity_gate": severity_gate},
        "models": {
            "sonarqube": {**SONARQUBE_MODEL, "metrics": sq_metrics},
            "patchcourt": {**PATCHCOURT_MODEL, "metrics": pc_metrics},
        },
        "delta": delta,
        "winner": winner,
        "patchcourt_better": patchcourt_better,
        "outcomes": {
            "confirmed_defect": confirmed,
            "suppressed_false_positive": suppressed,
            "surfaced_false_positive": surfaced,
            "missed_defect": missed,
        },
        "headline": headline,
        "cases": rows,
    }


def markdown(report: dict) -> str:
    """Render a head-to-head report as a Markdown document."""
    sq = report["models"]["sonarqube"]["metrics"]
    pc = report["models"]["patchcourt"]["metrics"]
    delta = report["delta"]
    outcomes = report["outcomes"]

    def _delta_cell(key: str) -> str:
        d = delta[key]
        arrow = "▲" if (d > 0) == _HIGHER_IS_BETTER[key] and d != 0 else ("▼" if d != 0 else "=")
        return f"{d:+.2f} {arrow}"

    wins = sum(1 for v in report["patchcourt_better"].values() if v)
    lines = [
        "# PatchCourt vs SonarQube — head-to-head",
        "",
        f"- **Dataset**: `{report['dataset']['name']}` ({report['dataset']['cases']} labeled findings)",
        f"- **Generated**: `{report['generated_at']}`",
        "",
        "Both models are scored against the same independently-labeled ground truth.",
        "",
        "| Metric | SonarQube (report) | PatchCourt (adjudicated) | Δ (PatchCourt − SonarQube) |",
        "|--------|-------------------:|-------------------------:|---------------------------:|",
        f"| Precision | {sq['precision']:.2f} | **{pc['precision']:.2f}** | {_delta_cell('precision')} |",
        f"| Recall | {sq['recall']:.2f} | {pc['recall']:.2f} | {_delta_cell('recall')} |",
        f"| F1 | {sq['f1']:.2f} | **{pc['f1']:.2f}** | {_delta_cell('f1')} |",
        f"| False-positive rate | {sq['false_positive_rate']:.1%} | **{pc['false_positive_rate']:.1%}** | {_delta_cell('false_positive_rate')} |",
        f"| Status accuracy | {sq['status_accuracy']:.1%} | {pc['status_accuracy']:.1%} | {_delta_cell('status_accuracy')} |",
        "",
        f"**PatchCourt wins {wins}/5 metrics.**",
        "",
        f"> {report['headline']}",
        "",
        "## Outcomes",
        "",
        f"- Confirmed defects: {outcomes['confirmed_defect']}",
        f"- **False positives suppressed by PatchCourt: {outcomes['suppressed_false_positive']}**",
        f"- False positives that slipped through: {outcomes['surfaced_false_positive']}",
        f"- Defects over-dismissed (recall cost): {outcomes['missed_defect']}",
        "",
        "## Per-case",
        "",
        "| Case | Defect | SonarQube | PatchCourt | Outcome |",
        "|------|--------|-----------|------------|---------|",
    ]
    for row in report["cases"]:
        lines.append(
            "| `{}` | {} | {} | {} | {} |".format(
                row["id"],
                "yes" if row["defect"] else "no",
                "actionable" if row["sonarqube"]["actionable"] else "—",
                row["patchcourt"]["status"],
                row["outcome"],
            )
        )
    return "\n".join(lines)
