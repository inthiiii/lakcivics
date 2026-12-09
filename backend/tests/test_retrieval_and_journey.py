from pathlib import Path
import pytest

from schemas.models import CheckResult, ExtractedDocument, ExtractedField, Rule
from tools.journey import build_journey_plan
from tools.retrieval import (
    ConditionSyntaxError,
    evaluate_condition,
    filter_applicable_rules,
    load_or_compute_rule_embeddings,
    load_rules,
    load_sources,
    retrieve_related_rules_for_documents,
)


def test_safe_condition_evaluator() -> None:
    assert evaluate_condition("always", {}) is True
    assert evaluate_condition("never", {}) is False
    assert evaluate_condition("age < 16", {"age": 12}) is True
    assert evaluate_condition("age < 16", {"age": 28}) is False
    assert evaluate_condition("age >= 16", {"age": 16}) is True
    assert evaluate_condition("application_type == 'renewal'", {"application_type": "renewal"}) is True
    assert evaluate_condition("application_type == 'renewal'", {"application_type": "first_time"}) is False
    assert evaluate_condition("name_changed == true and age >= 18", {"name_changed": True, "age": 31}) is True
    assert evaluate_condition("not (age < 16)", {"age": 20}) is True
    # Missing variable evaluates safely to False
    assert evaluate_condition("age < 16", {}) is False

    with pytest.raises(ConditionSyntaxError):
        evaluate_condition("__import__('os').system('echo hi')", {})


def test_seed_rules_and_sources_integrity() -> None:
    rules = load_rules()
    sources = load_sources()
    by_service: dict[str, int] = {}
    for rule in rules:
        by_service[rule.service] = by_service.get(rule.service, 0) + 1
    assert by_service["passport"] == 12
    assert set(by_service) == {"passport", "nic", "driving_licence", "certificate_copy", "police_clearance"}
    assert len({r.id for r in rules}) == len(rules)
    for rule in rules:
        assert rule.status == "draft"
        assert rule.source_id in sources
        assert "DRAFT" in sources[rule.source_id].title

    minor_rules = filter_applicable_rules(
        rules,
        "passport",
        {"age": 12, "application_type": "first_time", "name_changed": False},
    )
    minor_ids = {r.id for r in minor_rules}
    assert "PP-DOC-05" in minor_ids
    assert "PP-DOC-02" not in minor_ids


def test_embedding_cache_and_retrieval(tmp_path: Path) -> None:
    rules = [r for r in load_rules() if r.service == "passport"][:3]
    cache_file = tmp_path / ".embeddings.json"
    calls = 0

    def fake_embed(texts: list[str]) -> list[list[float]]:
        nonlocal calls
        calls += 1
        vectors: list[list[float]] = []
        for t in texts:
            low = t.lower()
            vectors.append(
                [
                    1.0 if "birth" in low else 0.0,
                    1.0 if "nic" in low or "identity" in low else 0.0,
                    1.0 if "application" in low else 0.0,
                ]
            )
        return vectors

    vecs_first = load_or_compute_rule_embeddings(rules, cache_path=cache_file, embed_fn=fake_embed)
    assert calls == 1
    assert cache_file.exists()
    assert len(vecs_first) == 3

    # Second call hits cache and does not invoke embed_fn again
    vecs_second = load_or_compute_rule_embeddings(rules, cache_path=cache_file, embed_fn=fake_embed)
    assert calls == 1
    assert vecs_second == vecs_first

    doc = ExtractedDocument(
        doc_type="birth_certificate",
        language_detected="en",
        source_filename="bc.txt",
        fields=[ExtractedField(name="full_name", value="Nimal", evidence_text="Full Name: Nimal", confidence=0.99)],
    )
    related = retrieve_related_rules_for_documents(
        rules, [doc], top_k=2, cache_path=cache_file, embed_fn=fake_embed
    )
    assert "bc.txt" in related
    assert related["bc.txt"][0][0] == "PP-DOC-01"


def test_journey_ordering_and_office_grouping() -> None:
    rules = [
        Rule(
            id="R1",
            service="passport",
            title="Birth Cert",
            requirement_type="document",
            source_id="SRC-DIE-01",
            excerpt="DRAFT",
            office_type="registrar",
            action="Get Birth Certificate.",
        ),
        Rule(
            id="R2",
            service="passport",
            title="DOB Fix",
            requirement_type="field_match",
            source_id="SRC-DIE-01",
            excerpt="DRAFT",
            prerequisites=["R1"],
            office_type="registrar",
            action="Fix DOB on Birth Certificate.",
        ),
        Rule(
            id="R3",
            service="passport",
            title="NIC",
            requirement_type="document",
            source_id="SRC-DIE-01",
            excerpt="DRAFT",
            prerequisites=["R2"],
            office_type="divisional_secretariat",
            action="Obtain NIC.",
        ),
    ]
    checks = [
        CheckResult(rule_id="R1", result="blocker", reason="missing"),
        CheckResult(rule_id="R2", result="review", reason="mismatch"),
        CheckResult(rule_id="R3", result="blocker", reason="missing"),
    ]
    plan = build_journey_plan(rules, checks)
    assert plan.error is None
    # R1 and R2 share registrar consecutively -> grouped into 1 visit, followed by R3 at divisional_secretariat
    assert len(plan.steps) == 2
    assert plan.trips_needed == 2
    assert plan.steps[0].office_type == "registrar"
    assert plan.steps[0].rule_ids == ["R1", "R2"]
    assert plan.steps[1].office_type == "divisional_secretariat"
    assert plan.steps[1].rule_ids == ["R3"]


def test_journey_detects_prerequisite_cycle() -> None:
    rules = [
        Rule(
            id="A",
            service="passport",
            title="Rule A",
            requirement_type="document",
            source_id="SRC-DIE-01",
            excerpt="DRAFT",
            prerequisites=["B"],
            office_type="registrar",
        ),
        Rule(
            id="B",
            service="passport",
            title="Rule B",
            requirement_type="document",
            source_id="SRC-DIE-01",
            excerpt="DRAFT",
            prerequisites=["A"],
            office_type="divisional_secretariat",
        ),
    ]
    checks = [
        CheckResult(rule_id="A", result="blocker", reason="missing"),
        CheckResult(rule_id="B", result="blocker", reason="missing"),
    ]
    plan = build_journey_plan(rules, checks)
    assert plan.error is not None
    assert "Cycle detected" in plan.error
    assert plan.steps == []
    assert plan.trips_needed == 0
