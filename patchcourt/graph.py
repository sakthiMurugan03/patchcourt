"""LangGraph orchestration: ingest → RAG → evidence → parallel agents → corroborate → conflict → debate → judge."""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

logger = logging.getLogger("patchcourt.graph")

from langgraph.graph import END, START, StateGraph

from patchcourt.adjudication import (
    FindingValidator,
    correlate_findings,
    load_repository_policies,
)
from patchcourt.agents import PragmatistAgent, QualityAgent, SecurityAgent
from patchcourt.agents.schemas import GraphState, PRContext
from patchcourt.debate import detect_conflicts, run_debate
from patchcourt.evidence import EvidenceEngine, corroborate_claims, normalize_findings
from patchcourt.ingest import parse_pr_url, fetch_pr
from patchcourt.config import settings
from patchcourt.judge import build_report
from patchcourt.judge.scoring import claim_score, corroboration_factor, is_t5_only, TIER_WEIGHTS
from patchcourt.rag.store import clear, index_pr, query
from patchcourt.tools import run_enabled_tools
from patchcourt.runtime_llm_config import get_runtime_config

_INITIAL: dict[str, object] = {
    "pr": PRContext(),
    "rag_results": [],
    "raw_findings": [],
    "tool_claims": [],
    "correlations": [],
    "finding_assessments": [],
    "security_claims": [],
    "quality_claims": [],
    "pragmatist_claims": [],
    "all_claims": [],
    "conflicts": [],
    "debated_claims": [],
    "report": None,
}


def _evidence_runner():
    """Pick the tool runner: sandbox container when enabled, local tools otherwise."""
    from patchcourt.config import settings

    if settings.sandbox_enabled:
        from patchcourt.sandbox import run_tools_in_sandbox

        async def sandbox_runner(file_contents: dict[str, str]) -> list:
            return await asyncio.to_thread(run_tools_in_sandbox, file_contents)

        return sandbox_runner
    return run_enabled_tools


def build_graph(trace: list[dict] | None = None) -> StateGraph:
    """Wire the PatchCourt review pipeline as a LangGraph state graph."""
    if trace is None:
        trace = []

    async def ingest(state: dict) -> dict[str, Any]:
        pr: PRContext = state["pr"]
        if pr.file_contents:
            return {"pr": pr}  # offline/demo mode �?" PR already provided
        fetched = await fetch_pr((pr.owner, pr.repo, pr.pr_number))
        return {"pr": fetched}

    async def rag_index(state: dict) -> dict[str, Any]:
        pr: PRContext = state["pr"]
        clear()
        index_pr(pr.file_contents)
        mode = (getattr(pr, "review_mode", "standard") or "standard").lower()
        n = {"quick": 4, "standard": 8, "deep": 12, "audit": 12}.get(mode, 8)
        rag_results = query(pr.rag_query, n_results=n)
        return {"rag_results": rag_results}

    async def evidence(state: dict) -> dict[str, Any]:
        pr, rag = state["pr"], state["rag_results"]
        engine = EvidenceEngine(runner=_evidence_runner())
        raw = await engine.run_findings(pr.file_contents)
        rag_files = {r.get("metadata", {}).get("file", "") for r in rag}
        tool_claims = normalize_findings(raw, rag_files=rag_files) if raw else []
        return {"tool_claims": tool_claims, "raw_findings": raw}

    async def adjudicate(state: dict) -> dict[str, Any]:
        pr: PRContext = state["pr"]
        raw = state.get("raw_findings", [])
        correlations = correlate_findings(raw)
        policies = load_repository_policies(pr.file_contents)
        assessments = FindingValidator(policies=policies).validate(
            raw,
            file_contents=pr.file_contents,
            correlations=correlations,
            patches=pr.patches or None,
            base_file_contents=pr.base_file_contents or None,
        )
        # Taint inference: find flows the static analyzers missed (IRIS-inspired)
        try:
            from patchcourt.taint import infer_missed_findings
            taint_findings = await infer_missed_findings(pr.file_contents, assessments)
            assessments = assessments + taint_findings
        except Exception:
            logger.debug("taint inference skipped", exc_info=True)
        return {"correlations": correlations, "finding_assessments": assessments}

    async def security(state: dict) -> dict[str, Any]:
        pr, rag, tools = state["pr"], state["rag_results"], state["tool_claims"]
        return {"security_claims": await SecurityAgent().run(pr, rag, tools)}

    async def quality(state: dict) -> dict[str, Any]:
        pr, rag, tools = state["pr"], state["rag_results"], state["tool_claims"]
        return {"quality_claims": await QualityAgent().run(pr, rag, tools)}

    async def pragmatist(state: dict) -> dict[str, Any]:
        pr, rag, tools = state["pr"], state["rag_results"], state["tool_claims"]
        return {"pragmatist_claims": await PragmatistAgent().run(pr, rag, tools)}

    async def merge_all(state: dict) -> dict[str, Any]:
        llm = state["security_claims"] + state["quality_claims"] + state["pragmatist_claims"]
        all_claims = corroborate_claims(state.get("tool_claims", []), llm)
        return {"all_claims": all_claims}

    async def detect(state: dict) -> dict[str, Any]:
        conflicts = detect_conflicts(state["all_claims"])
        return {"conflicts": conflicts}

    def has_conflicts(state: dict) -> str:
        return "debate" if state.get("conflicts") else "judge"

    async def debate(state: dict) -> dict[str, Any]:
        pr: PRContext = state.get("pr", PRContext())
        mode = (getattr(pr, "review_mode", "standard") or "standard").lower()
        conflicts = state.get("conflicts", [])
        if mode == "quick":
            conflicts = conflicts[:1]  # keep it fast but still show adjudication signal
        debated = await run_debate(
            conflicts,
            pr,
            assessments=state.get("finding_assessments", []),
        )
        # QA-Checker: validate debate conclusions and assessment consistency
        try:
            from patchcourt.qa_checker import run_qa_checks
            debated, assessments = run_qa_checks(
                debated, state.get("finding_assessments", [])
            )
            return {"debated_claims": debated, "finding_assessments": assessments}
        except Exception:
            logger.debug("QA-Checker skipped", exc_info=True)
        return {"debated_claims": debated}

    async def judge(state: dict) -> dict[str, Any]:
        pr: PRContext = state.get("pr", PRContext())
        url = f"https://github.com/{pr.owner}/{pr.repo}/pull/{pr.pr_number}"
        report = build_report(
            url,
            state.get("all_claims", []),
            state.get("debated_claims", []),
            assessments=state.get("finding_assessments", []),
            correlations=state.get("correlations", []),
        )
        cfg = get_runtime_config()
        report.run_manifest = {
            "review_mode": getattr(pr, "review_mode", "standard"),
            "llm": {"provider": cfg.provider, "model": cfg.model, "use_mock_llm": cfg.use_mock_llm},
            "sandbox_enabled": settings.sandbox_enabled,
            "tools": [t.strip() for t in settings.enabled_tools.split(",") if t.strip()],
            "thresholds": {"block": settings.block_threshold, "needs_review": settings.needs_review_threshold},
            "repo": {"owner": pr.owner, "repo": pr.repo, "pr_number": pr.pr_number},
        }
        try:
            from patchcourt.governance import build_merge_gate, build_remediation_plan
            report.merge_gate = build_merge_gate(report)
            report.remediations = build_remediation_plan(report)
        except Exception:
            logger.debug("governance enrichment skipped", exc_info=True)
        # pipeline_trace is attached by wrapper/run_review finalization
        return {"report": report}

    def _safe(obj: Any, depth: int = 0) -> Any:
        if depth > 3:
            return str(obj)
        if obj is None or isinstance(obj, (str, int, float, bool)):
            return obj
        if isinstance(obj, list):
            return [_safe(x, depth + 1) for x in obj[:60]]
        if isinstance(obj, dict):
            out = {}
            for i, (k, v) in enumerate(obj.items()):
                if i > 60:
                    out["..."] = f"+{len(obj)-60} more"
                    break
                out[str(k)] = _safe(v, depth + 1)
            return out
        if hasattr(obj, "model_dump"):
            try:
                return _safe(obj.model_dump(), depth + 1)
            except Exception:
                return str(obj)
        return str(obj)

    def _claim_brief(c: Any) -> dict:
        d = c.model_dump() if hasattr(c, "model_dump") else dict(c)
        return {
            "agent": d.get("agent"),
            "source": d.get("source"),
            "severity": d.get("severity"),
            "tier": d.get("tier"),
            "confidence": d.get("confidence"),
            "corroborated": d.get("corroborated"),
            "file": d.get("file"),
            "line": d.get("line"),
            "issue": d.get("issue"),
            "evidence": [{"tier": e.get("tier"), "text": e.get("text")} for e in (d.get("evidence") or [])],
        }

    def _finding_brief(f: Any) -> dict:
        d = f.model_dump() if hasattr(f, "model_dump") else (f.__dict__ if hasattr(f, "__dict__") else {"value": str(f)})
        return {
            "tool": d.get("tool"), "file": d.get("file"), "line": d.get("line"),
            "rule": d.get("rule"), "severity": d.get("severity"),
            "category": d.get("category", ""), "message": d.get("message"),
        }

    def _assessment_brief(a: Any) -> dict:
        d = a.model_dump() if hasattr(a, "model_dump") else dict(a)
        return {
            "tool": d.get("tool"), "file": d.get("file"), "line": d.get("line"),
            "rule": d.get("rule"), "severity": d.get("severity"), "category": d.get("category"),
            "status": d.get("status"), "corroborated": d.get("corroborated"),
            "corroborating_tools": d.get("corroborating_tools") or [],
            "contextual_priority": d.get("contextual_priority"), "contextual_action": d.get("contextual_action"),
            "introduced_by_pr": d.get("introduced_by_pr"), "pre_existing": d.get("pre_existing"),
            "fault_correlation": d.get("fault_correlation"),
            "fp_fn_root_cause": d.get("fp_fn_root_cause"), "fp_fn_explanation": d.get("fp_fn_explanation"),
            "qa_verdict": d.get("qa_verdict"), "qa_note": d.get("qa_note"),
            "rationale": d.get("rationale"), "message": d.get("message"),
            "policies": [_safe(p) for p in (d.get("policies") or [])],
            "evidence": [{"tier": e.get("tier"), "text": e.get("text")} for e in (d.get("evidence") or [])],
            "code_snippet": d.get("code_snippet") or "",
        }

    def _node_details(name: str, result: dict, state: dict) -> dict:
        details: dict[str, Any] = {"stage": name}
        try:
            pr = result.get("pr") or state.get("pr") or PRContext()
            if name == "ingest":
                details.update({
                    "pr": {"owner": pr.owner, "repo": pr.repo, "pr_number": pr.pr_number, "title": pr.title, "url": f"https://github.com/{pr.owner}/{pr.repo}/pull/{pr.pr_number}"},
                    "changed_files": [ (f.get("filename") if isinstance(f, dict) else str(f)) for f in (pr.changed_files or []) ],
                    "file_content_sizes": {k: len(v or "") for k, v in (pr.file_contents or {}).items()},
                    "base_file_content_sizes": {k: len(v or "") for k, v in (pr.base_file_contents or {}).items()},
                    "patch_files": list((pr.patches or {}).keys()),
                    "patch_previews": {k: (v or "")[:500] for k, v in list((pr.patches or {}).items())[:10]},
                    "diff_preview": (pr.diff or "")[:1200],
                    "diff_chars": len(pr.diff or ""),
                    "rag_query": (pr.rag_query or "")[:500],
                })
            elif name == "rag":
                rag = result.get("rag_results") or []
                details["indexed_files"] = list((pr.file_contents or {}).keys())
                details["indexed_chars_total"] = sum(len(v or "") for v in (pr.file_contents or {}).values())
                details["query"] = (pr.rag_query or "")[:500]
                details["results"] = [
                    {"file": (r.get("metadata") or {}).get("file"), "score": r.get("score"), "chunk": (r.get("text") or "")[:600], "metadata": _safe(r.get("metadata"))}
                    for r in rag[:30]
                ]
            elif name == "evidence":
                raw = result.get("raw_findings") or []
                tool_claims = result.get("tool_claims") or []
                details["config"] = {
                    "sandbox_enabled": settings.sandbox_enabled,
                    "enable_synthetic_tools": settings.enable_synthetic_tools,
                    "runner": "sandbox" if settings.sandbox_enabled else "local_tools",
                }
                details["raw_findings"] = [_finding_brief(f) for f in raw]
                details["tool_claims"] = [_claim_brief(c) for c in tool_claims]
                details["by_tool"] = {}
                details["by_severity"] = {}
                for f in raw:
                    d = f.model_dump() if hasattr(f, "model_dump") else (f if isinstance(f, dict) else {})
                    t = d.get("tool", "unknown"); s = str(d.get("severity", "?"))
                    details["by_tool"][t] = details["by_tool"].get(t, 0) + 1
                    details["by_severity"][s] = details["by_severity"].get(s, 0) + 1
            elif name == "adjudicate":
                assessments = result.get("finding_assessments") or []
                corrs = result.get("correlations") or []
                details["assessments"] = [_assessment_brief(a) for a in assessments]
                details["correlations"] = [_safe(c) for c in corrs]
                details["status_counts"] = {}
                details["category_counts"] = {}
                details["priority_counts"] = {}
                details["introduced_vs_preexisting"] = {"introduced_by_pr": 0, "pre_existing": 0, "unknown": 0}
                for a in assessments:
                    d = a.model_dump() if hasattr(a, "model_dump") else dict(a)
                    details["status_counts"][d.get("status","?")] = details["status_counts"].get(d.get("status","?"),0)+1
                    details["category_counts"][d.get("category","?")] = details["category_counts"].get(d.get("category","?"),0)+1
                    p = d.get("contextual_priority") or "unset"
                    details["priority_counts"][p] = details["priority_counts"].get(p,0)+1
                    if d.get("introduced_by_pr"): details["introduced_vs_preexisting"]["introduced_by_pr"] += 1
                    elif d.get("pre_existing"): details["introduced_vs_preexisting"]["pre_existing"] += 1
                    else: details["introduced_vs_preexisting"]["unknown"] += 1
            elif name in ("security", "quality", "pragmatist"):
                key = f"{name}_claims"
                claims = result.get(key) or []
                rcfg = get_runtime_config()
                details["agent"] = name
                details["llm_runtime"] = {"provider": rcfg.provider, "model": rcfg.model, "use_mock_llm": rcfg.use_mock_llm}
                details["input_context"] = {
                    "rag_results": len(state.get("rag_results") or []),
                    "tool_claims": len(state.get("tool_claims") or []),
                    "files": list((pr.file_contents or {}).keys()),
                }
                details["claims"] = [_claim_brief(c) for c in claims]
                details["by_tier"] = {}
                details["by_severity"] = {}
                for c in claims:
                    d = c.model_dump() if hasattr(c, "model_dump") else dict(c)
                    t = f"T{d.get('tier',0)}"; s = str(d.get("severity","?"))
                    details["by_tier"][t] = details["by_tier"].get(t,0)+1
                    details["by_severity"][s] = details["by_severity"].get(s,0)+1
            elif name == "merge_all":
                claims = result.get("all_claims") or []
                details["all_claims"] = [_claim_brief(c) for c in claims]
                by_agent = {}
                for c in claims:
                    a = getattr(c, "agent", "unknown")
                    by_agent[a] = by_agent.get(a, 0) + 1
                details["summary"] = {
                    "total": len(claims),
                    "corroborated": sum(1 for c in claims if getattr(c, "corroborated", False)),
                    "tool": sum(1 for c in claims if getattr(c, "source", "") == "tool"),
                    "llm": sum(1 for c in claims if getattr(c, "source", "") == "llm"),
                    "by_agent": by_agent,
                    "by_tier": {f"T{i}": sum(1 for c in claims if getattr(c,'tier',0)==i) for i in range(1,6)},
                }
            elif name == "detect":
                conflicts = result.get("conflicts") or []
                details["conflict_count"] = len(conflicts)
                details["conflicts"] = []
                for cf in conflicts:
                    a = cf.get("a"); b = cf.get("b")
                    details["conflicts"].append({
                        "file": getattr(a, "file", None), "line": getattr(a, "line", None),
                        "a": _claim_brief(a) if a else None,
                        "b": _claim_brief(b) if b else None,
                    })
            elif name == "debate":
                debated = result.get("debated_claims") or []
                details["debated_claims"] = []
                for d in debated:
                    claim = getattr(d, "claim", None)
                    details["debated_claims"].append({
                        "claim": _claim_brief(claim) if claim else None,
                        "rounds": getattr(d, "rounds", None),
                        "verdict_summary": getattr(d, "verdict_summary", ""),
                        "supporting": (getattr(d, "supporting", "") or "")[:2000],
                        "opposing": (getattr(d, "opposing", "") or "")[:2000],
                        "code_snippet": (getattr(d, "code_snippet", "") or "")[:2000],
                    })
            elif name == "judge":
                report = result.get("report")
                if report:
                    details["verdict"] = report.verdict
                    details["overall_score"] = report.overall_score
                    details["score_formula"] = "severity * tier_weight * corroboration * confidence * fault_nudge"
                    details["tier_weights"] = {str(k): v for k, v in TIER_WEIGHTS.items()}
                    details["t5_block_rule"] = "BLOCK cannot rest on T5-only evidence (enforced by safe_verdict)."
                    file_scores = []
                    for fr in (report.files or []):
                        file_scores.append({"file": fr.file, "score": fr.score, "claims": len(fr.claims or [])})
                    details["file_scores"] = file_scores
                    scored = []
                    for c in (report.claims or []):
                        cf = corroboration_factor(report.claims, c)
                        scored.append({
                            **_claim_brief(c),
                            "corroboration_factor": round(cf, 3),
                            "claim_score": round(claim_score(c, cf), 4),
                            "is_t5_only": is_t5_only(c),
                        })
                    scored.sort(key=lambda x: x.get("claim_score", 0), reverse=True)
                    details["scored_claims"] = scored
                    details["totals"] = {
                        "claims": len(report.claims or []),
                        "assessments": len(report.finding_assessments or []),
                        "debates": len(report.debate_transcripts or []),
                        "correlations": len(report.correlations or []),
                    }
                    details["contextual_summary"] = _safe(report.contextual_summary)
            else:
                for k, v in (result or {}).items():
                    if isinstance(v, list):
                        details[k] = [_safe(x) for x in v[:30]]
                    else:
                        details[k] = _safe(v)
        except Exception as e:
            details["detail_error"] = str(e)
        return details

    def _traced(name: str, fn):
        """Log entry/exit + wall time per node and record a trace entry."""

        async def wrapped(state: dict) -> dict[str, Any]:
            t0 = time.monotonic()
            logger.info("node %s: start", name)
            error = None
            result: dict[str, Any] = {}
            try:
                result = await fn(state) or {}
            except Exception as exc:
                error = str(exc)
                raise
            finally:
                elapsed = round(time.monotonic() - t0, 3)
                counts: dict[str, Any] = {}
                for k, v in (result or {}).items():
                    if isinstance(v, list):
                        counts[k] = len(v)
                    elif k == "report" and v is not None:
                        counts["verdict"] = getattr(v, "verdict", None)
                        counts["claims"] = len(getattr(v, "claims", []) or [])
                        counts["assessments"] = len(getattr(v, "finding_assessments", []) or [])
                    elif k == "pr" and v is not None:
                        counts["files"] = len(getattr(v, "file_contents", {}) or {})
                        counts["changed_files"] = len(getattr(v, "changed_files", []) or [])
                details = _node_details(name, result, state)
                trace.append({
                    "node": name,
                    "status": "error" if error else "ok",
                    "seconds": elapsed,
                    "output_counts": counts,
                    "details": details,
                    "error": error,
                })
                logger.info("node %s: done in %.1fs", name, elapsed)
            return result

        return wrapped

    g = StateGraph(GraphState)
    g.add_node("ingest", _traced("ingest", ingest))
    g.add_node("rag", _traced("rag", rag_index))
    g.add_node("evidence", _traced("evidence", evidence))
    g.add_node("adjudicate", _traced("adjudicate", adjudicate))
    g.add_node("security", _traced("security", security))
    g.add_node("quality", _traced("quality", quality))
    g.add_node("pragmatist", _traced("pragmatist", pragmatist))
    g.add_node("merge_all", _traced("merge_all", merge_all))
    g.add_node("detect", _traced("detect", detect))
    g.add_node("debate", _traced("debate", debate))
    g.add_node("judge", _traced("judge", judge))

    g.add_edge(START, "ingest")
    g.add_edge("ingest", "rag")
    g.add_edge("rag", "evidence")
    g.add_edge("evidence", "adjudicate")
    g.add_edge("adjudicate", "security")
    g.add_edge("adjudicate", "quality")
    g.add_edge("adjudicate", "pragmatist")
    g.add_edge("security", "merge_all")
    g.add_edge("quality", "merge_all")
    g.add_edge("pragmatist", "merge_all")
    g.add_edge("merge_all", "detect")
    g.add_conditional_edges(
        "detect",
        has_conflicts,
        {"debate": "debate", "judge": "judge"},
    )
    g.add_edge("debate", "judge")
    g.add_edge("judge", END)
    g = g.compile()
    return g


def _initial_state(pr: PRContext | None = None) -> dict:
    base = dict(_INITIAL)
    if pr is not None:
        base["pr"] = pr
    return base


def _final_report(state: dict) -> Any:
    report = state.get("report")
    if report is None:
        raise RuntimeError("review graph did not produce a report")
    return report


async def run_review(pr_url: str, pr: PRContext | None = None) -> Any:
    """Run a full review. If ``pr`` is given, the fetch step is skipped
    (used for offline/demo runs). Returns the final ReviewReport."""
    if pr is None:
        owner, repo, num = parse_pr_url(pr_url)
        pr = PRContext(owner=owner, repo=repo, pr_number=num)
    trace: list[dict] = []
    graph = build_graph(trace)
    state: dict = _initial_state(pr)
    final_state: dict = state
    async for step in graph.astream(state, stream_mode="values"):
        if isinstance(step, dict):
            final_state = dict(step)
    report = _final_report(final_state)
    report.pipeline_trace = list(trace) + [
        {"node": "finalize", "status": "ok", "seconds": 0.0,
         "output_counts": {"verdict": report.verdict, "overall_score": report.overall_score, "claims": len(report.claims),
                           "assessments": len(report.finding_assessments), "debates": len(report.debate_transcripts)},
         "details": {
             "verdict": report.verdict,
             "overall_score": report.overall_score,
             "file_scores": [{"file": f.file, "score": f.score, "claims": len(f.claims or [])} for f in (report.files or [])],
             "totals": {
                 "claims": len(report.claims or []),
                 "tool_claims": sum(1 for c in (report.claims or []) if c.source == "tool"),
                 "llm_claims": sum(1 for c in (report.claims or []) if c.source == "llm"),
                 "corroborated_claims": sum(1 for c in (report.claims or []) if c.corroborated),
                 "assessments": len(report.finding_assessments or []),
                 "debates": len(report.debate_transcripts or []),
                 "correlations": len(report.correlations or []),
             },
             "contextual_summary": (report.contextual_summary or {}),
             "safety_rule": "BLOCK cannot rest on T5-only evidence (safe_verdict enforced in judge).",
         },
         "error": None}
    ]
    _persist_audit(report)
    return report


def _persist_audit(report) -> None:
    from patchcourt.config import settings

    if not settings.database_url:
        return
    try:
        from patchcourt.db import store_audit

        store_audit(report)
    except Exception:
        logging.getLogger("patchcourt.graph").exception("could not persist audit record")