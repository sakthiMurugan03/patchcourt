"""Semgrep config resolution + bundled ruleset (the no-config fix)."""
from pathlib import Path

import pytest

from patchcourt.sandbox.runner import sandbox_env
from patchcourt.tools.semgrep import (
    bundled_ruleset_path,
    build_scan_args,
    semgrep_config,
)

_MATCHER_KEYS = {
    "pattern",
    "patterns",
    "pattern-either",
    "pattern-regex",
    "pattern-sources",
    "pattern-sinks",
}


@pytest.fixture(autouse=True)
def _no_override(monkeypatch):
    monkeypatch.delenv("PATCHCOURT_SEMGREP_CONFIG", raising=False)


def test_bundled_ruleset_is_present():
    path = bundled_ruleset_path()
    assert path is not None and path.is_file()


def test_default_config_is_the_bundled_ruleset():
    bundled = bundled_ruleset_path()
    assert bundled is not None
    assert semgrep_config() == str(bundled)


def test_env_override_wins(monkeypatch):
    monkeypatch.setenv("PATCHCOURT_SEMGREP_CONFIG", "p/ci")
    assert semgrep_config() == "p/ci"


def test_build_scan_args_always_passes_config():
    args = build_scan_args("/tmp/app.py", config="/rules/semgrep.yml")
    assert "--config" in args
    assert args[args.index("--config") + 1] == "/rules/semgrep.yml"
    assert args[-1] == "/tmp/app.py"


def test_build_scan_args_defaults_to_resolved_config():
    args = build_scan_args("/tmp/app.py")
    assert args[args.index("--config") + 1] == semgrep_config()


def test_bundled_ruleset_is_valid_semgrep_yaml():
    yaml = pytest.importorskip("yaml")
    data = yaml.safe_load(Path(bundled_ruleset_path()).read_text(encoding="utf-8"))
    rules = data["rules"]
    assert rules
    for rule in rules:
        assert {"id", "languages", "severity", "message"} <= set(rule)
        assert _MATCHER_KEYS & set(rule), rule["id"]


def test_sandbox_env_stages_bundled_ruleset(tmp_path):
    flags = sandbox_env(str(tmp_path))
    assert flags[0] == "-e"
    assert flags[1] == "SEMGREP_CONFIG=/workspace/.patchcourt/semgrep.yml"
    staged = tmp_path / ".patchcourt" / "semgrep.yml"
    assert staged.is_file()
    assert staged.read_text(encoding="utf-8") == Path(bundled_ruleset_path()).read_text(
        encoding="utf-8"
    )


def test_sandbox_env_passes_through_explicit_override(monkeypatch, tmp_path):
    monkeypatch.setenv("PATCHCOURT_SEMGREP_CONFIG", "p/ci")
    flags = sandbox_env(str(tmp_path))
    assert flags[1] == "SEMGREP_CONFIG=p/ci"
    assert not (tmp_path / ".patchcourt").exists()
