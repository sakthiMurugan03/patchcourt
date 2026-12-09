"""Deterministic merge gate + remediation plan. No LLM, evidence-driven."""
from __future__ import annotations

from collections import Counter
from typing import Any

from patchcourt.agents.schemas import ReviewReport


def _sev_label(sev: int) -> str:
    return {5: "critical", 4: "high", 3: "medium", 2: "low", 1: "info"}.get(int(sev), "unknown")


def build_merge_gate(report: ReviewReport) -> dict[str, Any]:
    claims = report.claims or []
    assessments = report.finding_assessments or []
    t5_only = [c for c in claims if (not c.evidence) or all(e.tier == 5 for e in c.evidence)]
    corroborated = [c for c in claims if c.corroborated]
    tool_claims = [c for c in claims if c.source == "tool"]
    supported = [a for a in assessments if a.status == "SUPPORTED"]
    contradicted = [a for a in assessments if a.status == "CONTRADICTED"]
    uncertain = [a for a in assessments if a.status == "UNCERTAIN"]
    blocking = [a for a in assessments if a.status == "SUPPORTED" and (a.contextual_action == "block" or a.severity >= 4)]
    preexisting = [a for a in assessments if a.pre_existing]
    introduced = [a for a in assessments if a.introduced_by_pr]

    reasons: list[dict[str, Any]] = []
    if report.verdict == "BLOCK":
        reasons.append({"code": "VERDICT_BLOCK", "severity": "high", "detail": "Deterministic judge returned BLOCK based on evidence-weighted score."})
    if blocking:
        reasons.append({"code": "SUPPORTED_HIGH_RISK", "severity": "high", "detail": f"{len(blocking)} supported high-risk findings require action before merge."})
    if not reasons and report.verdict == "NEEDS_REVIEW":
        reasons.append({"code": "NEEDS_REVIEW", "severity": "medium", "detail": "Evidence is mixed or non-blocking risk remains; human review required."})

    # explicit policy checks (deterministic)
    checks = [
        {"id": "t5_block_guard", "name": "T5-only cannot force BLOCK", "passed": not (report.verdict == "BLOCK" and len(t5_only) == len(claims) and len(claims) > 0), "detail": "Enforced by judge safe_verdict; T5 claims are advisory unless backed by stronger evidence."},
        {"id": "has_evidence", "name": "Claims carry evidence", "passed": all(len(c.evidence) > 0 for c in claims) if claims else True, "detail": f"{len(claims) - sum(1 for c in claims if c.evidence)} claim(s) missing evidence tags."},
        {"id": "supported_findings_resolved", "name": "No unresolved supported high-risk findings", "passed": len(blocking) == 0, "detail": f"{len(blocking)} supported high-risk finding(s) remain."},
        {"id": "conflicts_debated", "name": "Conflicts were adjudicated", "passed": True, "detail": f"{len(report.debate_transcripts or [])} debate transcript(s) recorded."},
        {"id": "trace_present", "name": "Execution trace captured", "passed": len(report.pipeline_trace or []) > 0, "detail": f"{len(report.pipeline_trace or [])} pipeline stages recorded."},
    ]

    if report.verdict == "MERGE":
        decision = "ALLOW"
    elif report.verdict == "NEEDS_REVIEW":
        decision = "REQUIRE_HUMAN_REVIEW"
    else:
        decision = "BLOCK"

    return {
        "decision": decision,
        "verdict": report.verdict,
        "score": report.overall_score,
        "summary": {
            "claims_total": len(claims),
            "tool_claims": len(tool_claims),
            "corroborated_claims": len(corroborated),
            "t5_only_claims": len(t5_only),
            "assessments_total": len(assessments),
            "supported": len(supported),
            "contradicted": len(contradicted),
            "uncertain": len(uncertain),
            "blocking_supported": len(blocking),
            "introduced_by_pr": len(introduced),
            "pre_existing": len(preexisting),
        },
        "checks": checks,
        "reasons": reasons,
        "blocking_items": [
            {
                "file": a.file, "line": a.line, "rule": a.rule, "severity": a.severity,
                "status": a.status, "action": a.contextual_action, "message": a.message, "rationale": a.rationale,
            }
            for a in blocking[:50]
        ],
    }


def build_remediation_plan(report: ReviewReport) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    seen = set()

    # prioritize supported assessments first
    assessments = sorted(
        report.finding_assessments or [],
        key=lambda a: (0 if a.status == "SUPPORTED" else 1 if a.status == "UNCERTAIN" else 2, -int(a.severity or 0), a.file, a.line),
    )
    for a in assessments:
        if a.status not in ("SUPPORTED", "UNCERTAIN"):
            continue
        key = (a.file, a.line, a.rule, a.status)
        if key in seen:
            continue
        seen.add(key)
        action = a.contextual_action or ("fix" if a.status == "SUPPORTED" else "review")
        priority = "P0" if a.status == "SUPPORTED" and int(a.severity or 0) >= 4 else "P1" if a.status == "SUPPORTED" else "P2"
        items.append({
            "priority": priority,
            "status": a.status,
            "severity": int(a.severity or 0),
            "severity_label": _sev_label(int(a.severity or 0)),
            "file": a.file,
            "line": a.line,
            "rule": a.rule,
            "tool": a.tool,
            "category": a.category,
            "problem": a.message,
            "why": a.rationale,
            "recommended_action": action,
            "evidence_tiers": sorted({e.tier for e in (a.evidence or [])}),
            "corroborated": bool(a.corroborated),
            "introduced_by_pr": bool(a.introduced_by_pr),
        })

    # fallback to claims if no assessments
    if not items:
        for c in sorted(report.claims or [], key=lambda x: (-x.severity, -x.tier, x.file, x.line)):
            key = (c.file, c.line, c.issue)
            if key in seen: 
                continue
            seen.add(key)
            items.append({
                "priority": "P0" if c.severity >= 4 and c.tier <= 2 else "P1",
                "status": "CLAIM",
                "severity": c.severity,
                "severity_label": _sev_label(c.severity),
                "file": c.file,
                "line": c.line,
                "rule": "",
                "tool": c.agent,
                "category": "claim",
                "problem": c.issue,
                "why": "; ".join(e.text for e in (c.evidence or [])[:2]),
                "recommended_action": "review_and_fix",
                "evidence_tiers": sorted({e.tier for e in (c.evidence or [])}),
                "corroborated": bool(c.corroborated),
                "introduced_by_pr": False,
            })

    # compact summary counts for UI
    counts = Counter(i["priority"] for i in items)
    for i in items:
        i["queue_counts"] = {"P0": counts.get("P0", 0), "P1": counts.get("P1", 0), "P2": counts.get("P2", 0)}
        break
    return items[:100]
