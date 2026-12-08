"""A Gemini failure while reading documents must stop the run, never report documents as missing."""

import asyncio

import pytest

import agents.coordinator as coordinator
from tools.retrieval import DEFAULT_RULES_PATH


def test_document_read_failure_stops_the_pipeline(monkeypatch, tmp_path):
    async def quota_error(paths):
        raise RuntimeError("429 RESOURCE_EXHAUSTED")

    written = []

    async def report_writer(*args, **kwargs):  # must never be reached
        written.append(True)
        raise AssertionError("report writer ran after a failed extraction")

    monkeypatch.setattr(coordinator, "extract_documents_parallel", quota_error)
    monkeypatch.setattr(coordinator, "write_preflight_report", report_writer)
    monkeypatch.setattr(coordinator, "load_or_compute_rule_embeddings", lambda rules: None)
    doc = tmp_path / "nic.txt"
    doc.write_text("NIC 200012345678")

    with pytest.raises(coordinator.DocumentReadError):
        asyncio.run(
            coordinator.run_preflight_inputs(
                case_id="t1",
                service="passport",
                answers={"age": 30, "application_type": "first_time"},
                district="Colombo",
                file_paths=[doc],
                rules_path=DEFAULT_RULES_PATH,
            )
        )
    assert not written
