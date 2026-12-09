"""Head-to-head benchmark: SonarQube reporting vs PatchCourt adjudication."""
import importlib

from fastapi.testclient import TestClient

from patchcourt.benchmark import run_head_to_head
from patchcourt.benchmark.head_to_head import _sonarqube_results, markdown
from patchcourt.benchmark.cases import BenchmarkCase, FindingSpec, builtin_cases


def test_patchcourt_dominates_precision_and_f1():
    report = run_head_to_head()
    sq = report["models"]["sonarqube"]["metrics"]
    pc = report["models"]["patchcourt"]["metrics"]

    # Raw reporting keeps recall maximal but is precision-poor.
    assert sq["recall"] == 1.0
    assert sq["precision"] < 1.0

    # PatchCourt improves precision, F1 and FP-rate without losing recall here.
    assert pc["precision"] == 1.0
    assert pc["f1"] == 1.0
    assert report["delta"]["precision"] > 0
    assert report["delta"]["f1"] > 0
    assert report["delta"]["false_positive_rate"] < 0
    assert report["delta"]["recall"] == 0

    assert report["patchcourt_better"]["precision"] is True
    assert report["patchcourt_better"]["f1"] is True
    assert report["winner"]["recall"] == "tie"


def test_outcomes_account_for_every_case():
    report = run_head_to_head()
    o = report["outcomes"]
    assert o["suppressed_false_positive"] == 5
    assert o["missed_defect"] == 0
    assert o["surfaced_false_positive"] == 0
    assert o["confirmed_defect"] == 3
    total = sum(o.values())
    assert total == report["dataset"]["cases"]


def test_headline_reports_improvement():
    report = run_head_to_head()
    assert "precision 0.38" in report["headline"]
    assert "PatchCourt" in report["headline"]


def test_severity_gate_models_a_quality_gate():
    cases = builtin_cases()

    raw = _sonarqube_results(cases)
    assert all(r["predicted_actionable"] for r in raw)  # report-time: all actionable

    gated = _sonarqube_results(cases, severity_gate=5)
    assert any(not r["predicted_actionable"] for r in gated)  # low-severity filtered


def test_severity_gate_costs_recall_on_a_low_severity_defect():
    low = BenchmarkCase(
        id="low-sev-defect",
        title="low severity but real defect",
        files={"a.py": "x = 1\n"},
        finding=FindingSpec(tool="sonarqube", file="a.py", line=1, severity=1),
        expected_status="SUPPORTED",
        ground_truth_defect=True,
    )
    assert _sonarqube_results([low])[0]["predicted_actionable"] is True
    gated = _sonarqube_results([low], severity_gate=3)[0]
    assert gated["predicted_actionable"] is False
    assert gated["failure"] == "incorrectly_dismissed"


def test_markdown_renders_metrics_table():
    md = markdown(run_head_to_head())
    assert "# PatchCourt vs SonarQube" in md
    assert "| Precision |" in md
    assert "| F1 |" in md
    assert "False positives suppressed by PatchCourt" in md


def test_store_roundtrip(tmp_path, monkeypatch):
    from patchcourt.benchmark import store as store_module

    monkeypatch.setattr(store_module, "_reports_dir", lambda: tmp_path)
    report = run_head_to_head()
    store_module.save_head_to_head(report)
    assert store_module.latest_head_to_head()["headline"] == report["headline"]


def test_api_head_to_head_run_and_latest(tmp_path, monkeypatch):
    from patchcourt.benchmark import store as store_module

    monkeypatch.setattr(store_module, "_reports_dir", lambda: tmp_path)
    app_module = importlib.import_module("patchcourt.api.app")

    with TestClient(app_module.app) as c:
        run_resp = c.post("/api/benchmark/head-to-head/run")
        assert run_resp.status_code == 200
        body = run_resp.json()
        assert body["patchcourt_better"]["f1"] is True

        latest = c.get("/api/benchmark/head-to-head/latest")
        assert latest.status_code == 200
        assert latest.json()["headline"] == body["headline"]
