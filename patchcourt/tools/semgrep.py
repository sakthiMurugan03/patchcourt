"""Semgrep adapter — SAST rules over the changed files."""
from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path

from patchcourt.tools.base import Finding, _binary_available, materialize

logger = logging.getLogger("patchcourt.tools.semgrep")

_CONFIG_ENV = "PATCHCOURT_SEMGREP_CONFIG"
_BUNDLED_RULESET = Path(__file__).resolve().parent.parent / "rulesets" / "semgrep.yml"


def bundled_ruleset_path() -> Path | None:
    """Path to the ruleset shipped inside the package, or ``None`` if missing."""
    return _BUNDLED_RULESET if _BUNDLED_RULESET.is_file() else None


def semgrep_config() -> str:
    """Resolve the ``--config`` target for a semgrep scan.

    Precedence: ``PATCHCOURT_SEMGREP_CONFIG`` override → bundled offline ruleset
    → ``auto``. The bundled ruleset keeps scanning network-free, which matters
    because the sandbox runs with ``--network none``; registry packs (``p/...``)
    and ``auto`` fetch rules over the network and will fail there.
    """
    override = os.getenv(_CONFIG_ENV, "").strip()
    if override:
        return override
    bundled = bundled_ruleset_path()
    if bundled is not None:
        return str(bundled)
    return "auto"


def build_scan_args(target: str, config: str | None = None) -> list[str]:
    """Build the ``semgrep scan`` argv, always passing an explicit ``--config``."""
    return [
        "semgrep",
        "scan",
        "--quiet",
        "--json",
        "--config",
        config or semgrep_config(),
        target,
    ]


class SemgrepAdapter:
    name = "semgrep"
    binary = "semgrep"

    def available(self) -> bool:
        return _binary_available(self.binary)

    async def run(self, file_contents: dict[str, str]) -> list[Finding]:
        if not self.available():
            logger.info("semgrep not installed — skipping")
            return []
        findings: list[Finding] = []
        with materialize(file_contents) as d:
            proc = await asyncio.create_subprocess_exec(
                *build_scan_args(d),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )
            out, _ = await proc.communicate()
        try:
            data = json.loads(out or b"{}")
        except json.JSONDecodeError:
            return []
        sev_map = {"ERROR": 5, "WARNING": 4, "INFO": 2}
        for r in data.get("results", []):
            path = r.get("path", "")
            if not path.startswith(d):
                continue
            rel = os.path.relpath(path, d)
            extra = r.get("extra", {})
            findings.append(
                Finding(
                    tool="semgrep",
                    file=rel,
                    line=int(r.get("start", {}).get("line", 0)),
                    message=f"{extra.get('message', r.get('check_id', ''))}",
                    severity=sev_map.get(str(extra.get("severity")), 4),
                    rule=r.get("check_id", ""),
                )
            )
        return findings
