from datetime import date

from schemas.models import ExtractedDocument, ExtractedField, Rule
from tools.checks import (
    check_date_validity,
    compare_dates_of_birth,
    compare_names,
    evaluate_rule,
    run_all_checks,
)


def _make_rule(**overrides) -> Rule:
    base = {
        "id": "TEST-RULE-01",
        "service": "passport",
        "title": "Test Rule",
        "condition": "always",
        "requirement_type": "document",
        "required_docs": ["birth_certificate"],
        "fields": [],
        "source_id": "SRC-DIE-01",
        "excerpt": "DRAFT: Test excerpt.",
        "status": "draft",
        "version": 1,
        "prerequisites": [],
    }
    base.update(overrides)
    return Rule(**base)


def _make_doc(doc_type: str, fields: list[tuple[str, str | None, float]], filename: str = "doc.txt") -> ExtractedDocument:
    return ExtractedDocument(
        doc_type=doc_type,
        language_detected="en",
        source_filename=filename,
        fields=[
            ExtractedField(
                name=name,
                value=val,
                evidence_text=f"{name}: {val}" if val is not None else None,
                confidence=conf,
            )
            for name, val, conf in fields
        ],
    )


# --- Document presence checks ---


def test_document_presence_ready() -> None:
    rule = _make_rule(required_docs=["birth_certificate"], fields=["full_name"])
    doc = _make_doc("birth_certificate", [("full_name", "Nimal Sample Bandara", 0.98)])
    res = evaluate_rule(rule, [doc], {})
    assert res.result == "ready"
    assert any("SRC-DIE-01" in e for e in res.evidence)
    assert any("full_name" in e for e in res.evidence)


def test_document_presence_missing_is_blocker() -> None:
    rule = _make_rule(required_docs=["nic"])
    doc = _make_doc("birth_certificate", [("full_name", "Nimal Sample Bandara", 0.98)])
    res = evaluate_rule(rule, [doc], {})
    assert res.result == "blocker"
    assert "nic" in res.reason
    assert any("SRC-DIE-01" in e for e in res.evidence)


def test_document_presence_other_subtype_match() -> None:
    rule = _make_rule(required_docs=["marriage_certificate"], fields=["full_name"])
    doc = _make_doc(
        "other",
        [
            ("document_subtype", "Marriage Certificate", 0.95),
            ("full_name", "Kasuni Example Perera", 0.96),
        ],
        filename="marriage.txt",
    )
    res = evaluate_rule(rule, [doc], {})
    assert res.result == "ready"


def test_document_presence_low_confidence_field_is_unknown() -> None:
    rule = _make_rule(required_docs=["birth_certificate"], fields=["full_name"])
    doc = _make_doc("birth_certificate", [("full_name", "Nimal", 0.35)])
    res = evaluate_rule(rule, [doc], {})
    assert res.result == "unknown"


def test_document_presence_null_field_is_unknown() -> None:
    rule = _make_rule(required_docs=["birth_certificate"], fields=["full_name"])
    doc = _make_doc("birth_certificate", [("full_name", None, 0.0)])
    res = evaluate_rule(rule, [doc], {})
    assert res.result == "unknown"


# --- Name comparison checks ---


def test_name_match_exact_normalized_ready() -> None:
    outcome, _ = compare_names(["  Nimal Sample Bandara ", "nimal   sample  bandara"])
    assert outcome == "ready"


def test_name_match_initials_expansion_is_review() -> None:
    outcome, reason = compare_names(["Kasuni Example Perera", "K. E. Perera"])
    assert outcome == "review"
    assert "initial" in reason.lower()
    assert "fraud" not in reason.lower()


def test_name_match_different_scripts_is_review() -> None:
    outcome, reason = compare_names(["Nimal Bandara", "නිමල් බණ්ඩාර"])
    assert outcome == "review"
    assert "script" in reason.lower()
    assert "fraud" not in reason.lower()


def test_name_match_different_spelling_is_review_neutral() -> None:
    outcome, reason = compare_names(["Kasuni Perera", "Kasuni Fernando"])
    assert outcome == "review"
    assert "fraud" not in reason.lower()


def test_field_match_rule_name_missing_or_low_confidence_is_unknown() -> None:
    rule = _make_rule(
        requirement_type="field_match",
        required_docs=["birth_certificate", "nic"],
        fields=["full_name"],
    )
    bc = _make_doc("birth_certificate", [("full_name", "Nimal Sample Bandara", 0.99)])
    nic = _make_doc("nic", [("full_name", None, 0.2)])
    res = evaluate_rule(rule, [bc, nic], {})
    assert res.result == "unknown"


# --- Date of birth checks ---


def test_dob_match_across_formats_ready() -> None:
    outcome, _ = compare_dates_of_birth(["1998-04-12", "12/04/1998", "12 Apr 1998"])
    assert outcome == "ready"


def test_dob_mismatch_is_review() -> None:
    outcome, reason = compare_dates_of_birth(["1998-04-12", "1998-04-13"])
    assert outcome == "review"
    assert "fraud" not in reason.lower()


def test_dob_unparseable_is_unknown() -> None:
    outcome, _ = compare_dates_of_birth(["1998-04-12", "not-a-date"])
    assert outcome == "unknown"


def test_field_match_rule_dob_ready() -> None:
    rule = _make_rule(
        id="PP-MATCH-02",
        requirement_type="field_match",
        required_docs=["birth_certificate", "nic"],
        fields=["date_of_birth"],
    )
    bc = _make_doc("birth_certificate", [("date_of_birth", "1998-04-12", 0.99)])
    nic = _make_doc("nic", [("date_of_birth", "12/04/1998", 0.95)])
    res = evaluate_rule(rule, [bc, nic], {})
    assert res.result == "ready"


# --- Validity / expiry checks ---


def test_validity_ready_far_future() -> None:
    outcome, _ = check_date_validity("2030-01-01", 0.95, reference_date=date(2026, 6, 1))
    assert outcome == "ready"


def test_validity_expiring_soon_is_review() -> None:
    outcome, _ = check_date_validity("2026-09-01", 0.95, reference_date=date(2026, 6, 1))
    assert outcome == "review"


def test_validity_expired_is_blocker() -> None:
    outcome, _ = check_date_validity("2025-12-31", 0.95, reference_date=date(2026, 6, 1))
    assert outcome == "blocker"


def test_validity_low_confidence_or_unparseable_is_unknown() -> None:
    assert check_date_validity("2030-01-01", 0.4, reference_date=date(2026, 6, 1))[0] == "unknown"
    assert check_date_validity(None, 0.0, reference_date=date(2026, 6, 1))[0] == "unknown"
    assert check_date_validity("invalid", 0.99, reference_date=date(2026, 6, 1))[0] == "unknown"


def test_validity_rule_end_to_end() -> None:
    rule = _make_rule(
        id="PP-VAL-01",
        requirement_type="validity",
        required_docs=["old_passport"],
        fields=["expiry_date"],
    )
    old_pp = _make_doc("old_passport", [("expiry_date", "2024-01-01", 0.97)])
    res = evaluate_rule(rule, [old_pp], {}, reference_date=date(2026, 6, 1))
    assert res.result == "blocker"
    assert any("2024-01-01" in e for e in res.evidence)


# --- Fee & appointment answer checks ---


def test_fee_and_appointment_branches() -> None:
    fee_rule = _make_rule(
        id="PP-FEE-01",
        requirement_type="fee",
        required_docs=[],
        fields=["fee_ready"],
    )
    apt_rule = _make_rule(
        id="PP-APT-01",
        requirement_type="appointment",
        required_docs=[],
        fields=["appointment_booked"],
    )

    assert evaluate_rule(fee_rule, [], {"fee_ready": True}).result == "ready"
    assert evaluate_rule(fee_rule, [], {"fee_ready": False}).result == "blocker"
    assert evaluate_rule(fee_rule, [], {}).result == "unknown"

    results = run_all_checks([fee_rule, apt_rule], [], {"fee_ready": True, "appointment_booked": False})
    assert [r.result for r in results] == ["ready", "blocker"]
