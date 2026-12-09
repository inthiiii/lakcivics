"""Services are data: each one's questions, rules and samples load and fit together."""

import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from schemas.models import ExtractedDocument, ExtractedField
from tools.checks import run_all_checks
from tools.retrieval import REPO_ROOT, filter_applicable_rules, load_rules, load_sources
from tools.rule_store import KNOWN_DOCS
from tools.services import AnswerError, clean_answers, get_service, load_services


def test_every_service_has_questions_rules_and_a_sample():
    rules = load_rules()
    sources = load_sources()
    cases = [json.loads(p.read_text()) for p in (REPO_ROOT / "data" / "synthetic").glob("case_*/case.json")]
    for svc in load_services().values():
        assert svc.questions and svc.name["si"] and svc.name["ta"]
        svc_rules = [r for r in rules if r.service == svc.id]
        assert svc_rules, svc.id
        for r in svc_rules:
            assert r.source_id in sources
            assert all(d in KNOWN_DOCS for d in r.required_docs), r.id
            if r.related_service:
                assert r.related_service in load_services()
        samples = [c for c in cases if c.get("service", "passport") == svc.id]
        assert samples, svc.id
        for c in samples:
            clean_answers(svc, c["answers"])  # every sample answers every question


def test_answers_are_checked_against_the_service_questions():
    nic = get_service("nic")
    ok = clean_answers(nic, {"age": 16, "application_type": "first_time", "photos_ready": True, "fee_ready": True, "extra": 1})
    assert "extra" not in ok
    with pytest.raises(AnswerError):
        clean_answers(nic, {"age": 16, "application_type": "renewal", "photos_ready": True, "fee_ready": True})
    with pytest.raises(AnswerError):
        clean_answers(nic, {"age": "16", "application_type": "first_time", "photos_ready": True, "fee_ready": True})


def test_eligibility_rule_blocks_only_when_its_condition_holds():
    rules = load_rules()
    young = filter_applicable_rules(rules, "driving_licence", {"age": 16, "application_type": "first_time"})
    adult = filter_applicable_rules(rules, "driving_licence", {"age": 30, "application_type": "first_time"})
    assert "DL-ELIG-01" in {r.id for r in young}
    assert "DL-ELIG-01" not in {r.id for r in adult}
    result = {c.rule_id: c for c in run_all_checks(young, [], {"age": 16})}
    assert result["DL-ELIG-01"].result == "blocker"


def test_answer_rule_uses_the_citizens_yes_or_no():
    rule = next(r for r in load_rules() if r.id == "NIC-PHOTO-01")
    assert run_all_checks([rule], [], {"photos_ready": False})[0].result == "blocker"
    assert run_all_checks([rule], [], {"photos_ready": True})[0].result == "ready"


def test_subtype_documents_match_rules():
    rule = next(r for r in load_rules() if r.id == "CC-REL-01")
    doc = ExtractedDocument(
        doc_type="other",
        language_detected="en",
        fields=[ExtractedField(name="document_subtype", value="proof of relationship", confidence=0.9)],
    )
    assert run_all_checks([rule], [doc], {"own_certificate": False})[0].result == "ready"
    assert run_all_checks([rule], [], {"own_certificate": False})[0].result == "blocker"


def test_services_endpoint_is_public():
    body = TestClient(app).get("/services").json()
    ids = [s["id"] for s in body]
    assert ids[0] == "passport" and "police_clearance" in ids
    assert all(s["rule_count"] > 0 for s in body)
