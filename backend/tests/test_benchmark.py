import asyncio
import importlib.util
import sys
from pathlib import Path

import pytest

SPEC = importlib.util.spec_from_file_location("benchmark", Path(__file__).resolve().parents[2] / "evaluation" / "benchmark.py")
benchmark = importlib.util.module_from_spec(SPEC)
sys.modules["benchmark"] = benchmark  # dataclasses need the module registered
SPEC.loader.exec_module(benchmark)


def check(rule, result):
    return {"rule_id": rule, "result": result, "reason": "", "evidence": []}


def test_labels_load_for_the_demo_cases():
    cases = {c.id: c for c in benchmark.load_cases()}
    assert {"case_01", "case_02", "case_03"} <= set(cases)
    assert cases["case_03"].blockers == {"PP-DOC-05"}
    assert cases["case_02"].reviews == {"PP-MATCH-01"}
    assert all(c.files for c in cases.values())


def test_scoring_counts_hits_misses_and_failures():
    Case = benchmark.Case
    cases = [
        Case("a", {}, blockers={"R1"}, reviews=set()),
        Case("b", {}, blockers={"R2"}, reviews={"R3"}, split="holdout"),
        Case("c", {}, blockers=set(), reviews=set()),
    ]
    runs = {
        "a": {"checks": [check("R1", "blocker"), check("R9", "blocker")], "journey": [], "latency_ms": 1000},
        "b": {"error": "429", "checks": [], "journey": []},
        "c": {"checks": [check("R1", "ready")], "journey": [], "latency_ms": 3000},
    }
    s = benchmark.score(cases, runs)
    assert s["blocker_precision"] == 0.5 and s["blocker_recall"] == 0.5
    assert s["review_recall"] == 0.0
    assert s["exact_cases"] == 1  # only "c"; "a" has an extra blocker, "b" failed
    assert s["blocker_cases_caught"] == 1 and s["blocker_cases"] == 2
    assert s["failed_runs"] == 1 and s["latency_ms_median"] == 2000


def test_journey_order_check():
    good = [{"order": 1, "rule_ids": ["A"], "prerequisites": []}, {"order": 2, "rule_ids": ["B"], "prerequisites": ["A"]}]
    bad = [{"order": 1, "rule_ids": ["B"], "prerequisites": ["A"]}, {"order": 2, "rule_ids": ["A"], "prerequisites": []}]
    assert benchmark.journey_ok(good) and not benchmark.journey_ok(bad)


def test_failed_runs_are_saved_and_retried(tmp_path, monkeypatch):
    monkeypatch.setattr(benchmark, "RESULTS", tmp_path)
    calls = []

    async def flaky(case):
        calls.append(case.id)
        if len(calls) == 1:
            raise RuntimeError("429 RESOURCE_EXHAUSTED")
        return {"checks": [], "journey": [], "latency_ms": 5, "calls": 1, "failed_calls": 0, "input_tokens": 1, "output_tokens": 1}

    monkeypatch.setitem(benchmark.RUNNERS, "baseline", flaky)
    case = benchmark.Case("x", {}, blockers=set(), reviews=set())
    first = asyncio.run(benchmark.run_case("baseline", case, fresh=False))
    assert "error" in first and (tmp_path / "raw" / "baseline" / "x.json").is_file()
    second = asyncio.run(benchmark.run_case("baseline", case, fresh=False))  # error → retried
    third = asyncio.run(benchmark.run_case("baseline", case, fresh=False))  # success → cached
    assert "error" not in second and second == third and len(calls) == 2


@pytest.mark.parametrize("v,expected", [(None, "–"), (0.5, "50%")])
def test_pct(v, expected):
    assert benchmark._pct(v) == expected
