"""Benchmark harness — labeled adjudication dataset + metrics (Enhancement 6)."""
from patchcourt.benchmark.cases import BenchmarkCase, FindingSpec, builtin_cases
from patchcourt.benchmark.head_to_head import markdown as head_to_head_markdown
from patchcourt.benchmark.head_to_head import run_head_to_head
from patchcourt.benchmark.metrics import compute_metrics
from patchcourt.benchmark.runner import run_benchmark
from patchcourt.benchmark.store import (
    latest_benchmark,
    latest_head_to_head,
    save_benchmark,
    save_head_to_head,
)

__all__ = [
    "BenchmarkCase",
    "FindingSpec",
    "builtin_cases",
    "compute_metrics",
    "run_benchmark",
    "run_head_to_head",
    "head_to_head_markdown",
    "latest_benchmark",
    "save_benchmark",
    "latest_head_to_head",
    "save_head_to_head",
]