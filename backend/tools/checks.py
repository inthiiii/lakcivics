from datetime import date, datetime
import re
from typing import Any

from schemas.models import CheckOutcome, CheckResult, ExtractedDocument, ExtractedField, Rule

CONFIDENCE_THRESHOLD = 0.5
EXPIRY_REVIEW_DAYS = 180

_DATE_FORMATS = (
    "%Y-%m-%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%Y/%m/%d",
    "%d %B %Y",
    "%d %b %Y",
    "%B %d, %Y",
)


def _rule_evidence(rule: Rule) -> str:
    return f"Rule {rule.id} (source: {rule.source_id}, status: {rule.status}): {rule.excerpt}"


def _field_evidence(doc: ExtractedDocument, field: ExtractedField) -> str:
    source_name = doc.source_filename or doc.doc_type
    return (
        f"{doc.doc_type} ({source_name}): {field.name}={field.value!r} "
        f"[evidence: {field.evidence_text!r}, confidence: {field.confidence:.2f}]"
    )


def get_field(doc: ExtractedDocument, field_name: str) -> ExtractedField | None:
    target = field_name.strip().lower()
    for field in doc.fields:
        if field.name.strip().lower() == target:
            return field
    return None


def _doc_matches_required(doc: ExtractedDocument, required_doc: str) -> bool:
    req = required_doc.strip().lower()
    if doc.doc_type.lower() == req:
        return True
    if doc.doc_type == "other":
        subtype = get_field(doc, "document_subtype")
        if subtype and subtype.value and subtype.confidence >= CONFIDENCE_THRESHOLD:
            norm = re.sub(r"[\s\-]+", "_", subtype.value.strip().lower())
            if norm == req:
                return True
    return False


def find_matching_documents(
    documents: list[ExtractedDocument],
    required_doc: str,
) -> list[ExtractedDocument]:
    return [doc for doc in documents if _doc_matches_required(doc, required_doc)]


def detect_script(text: str) -> str:
    """Classify the primary writing script of a name string."""
    scripts: set[str] = set()
    for ch in text:
        code = ord(ch)
        if 0x0D80 <= code <= 0x0DFF:
            scripts.add("sinhala")
        elif 0x0B80 <= code <= 0x0BFF:
            scripts.add("tamil")
        elif ch.isalpha() and code < 0x0250:
            scripts.add("latin")
    if not scripts:
        return "other"
    if len(scripts) == 1:
        return next(iter(scripts))
    return "mixed"


def normalize_name_tokens(name: str) -> list[str]:
    """Normalize case, dots, punctuation, and whitespace into clean tokens."""
    cleaned = re.sub(r"[.,]+", " ", name.strip().lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return [tok for tok in cleaned.split(" ") if tok]


def _tokens_match_with_initials(tokens_a: list[str], tokens_b: list[str]) -> bool:
    """Return True if two token lists represent the same name with one using initials."""
    if not tokens_a or not tokens_b:
        return False
    if len(tokens_a) != len(tokens_b):
        return False
    # Surname (last token) must match exactly.
    if tokens_a[-1] != tokens_b[-1]:
        return False
    used_initial_expansion = False
    for ta, tb in zip(tokens_a[:-1], tokens_b[:-1]):
        if ta == tb:
            continue
        if len(ta) == 1 and tb.startswith(ta):
            used_initial_expansion = True
            continue
        if len(tb) == 1 and ta.startswith(tb):
            used_initial_expansion = True
            continue
        return False
    return used_initial_expansion


def compare_names(names: list[str]) -> tuple[CheckOutcome, str]:
    """Compare names across documents deterministically.

    - Exact match after case/whitespace/dot normalization -> 'ready'
    - Different scripts -> 'review' (neutral)
    - Match only after expanding initials -> 'review' (neutral)
    - Any other difference -> 'review' (neutral, never treated as fraud)
    """
    if len(names) < 2:
        return "ready", "Name is present on the provided document."

    scripts = {detect_script(n) for n in names}
    if len(scripts) > 1:
        return (
            "review",
            "Name appears in different scripts across documents; please verify transliteration with supporting documentation.",
        )

    token_lists = [normalize_name_tokens(n) for n in names]
    first = token_lists[0]
    if all(tokens == first for tokens in token_lists[1:]):
        return "ready", "Name matches consistently across all provided documents."

    all_initial_compatible = True
    for i in range(len(token_lists)):
        for j in range(i + 1, len(token_lists)):
            ti, tj = token_lists[i], token_lists[j]
            if ti != tj and not _tokens_match_with_initials(ti, tj):
                all_initial_compatible = False
                break
        if not all_initial_compatible:
            break

    if all_initial_compatible:
        return (
            "review",
            "Name matches after expanding initials; one document uses initials while another has the full name, so verification may be requested.",
        )

    return (
        "review",
        "Name spelling differs across documents; please review and bring supporting documentation to confirm.",
    )


def parse_date(value: str | None) -> date | None:
    if not value:
        return None
    cleaned = value.strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    return None


def compare_dates_of_birth(raw_dates: list[str]) -> tuple[CheckOutcome, str]:
    """Compare date-of-birth values across documents."""
    parsed = [parse_date(d) for d in raw_dates]
    if any(p is None for p in parsed):
        return (
            "unknown",
            "One or more date-of-birth values could not be parsed reliably.",
        )
    unique_dates = set(parsed)
    if len(unique_dates) == 1:
        return "ready", "Date of birth matches consistently across all provided documents."
    return (
        "review",
        "Date of birth differs across documents; please verify and reconcile the records before submission.",
    )


def check_date_validity(
    expiry_value: str | None,
    confidence: float,
    reference_date: date | None = None,
) -> tuple[CheckOutcome, str]:
    """Check whether an expiry date is valid, expiring soon, expired, or unreadable."""
    if expiry_value is None or confidence < CONFIDENCE_THRESHOLD:
        return (
            "unknown",
            "Expiry date could not be read with sufficient confidence.",
        )
    parsed = parse_date(expiry_value)
    if parsed is None:
        return (
            "unknown",
            f"Expiry date {expiry_value!r} could not be parsed as a valid date.",
        )
    ref = reference_date or date.today()
    days_remaining = (parsed - ref).days
    if days_remaining < 0:
        return (
            "blocker",
            f"Document expired on {parsed.isoformat()} (before {ref.isoformat()}).",
        )
    if days_remaining <= EXPIRY_REVIEW_DAYS:
        return (
            "review",
            f"Document expires within {EXPIRY_REVIEW_DAYS} days (on {parsed.isoformat()}); confirm renewal requirements.",
        )
    return "ready", f"Document is valid until {parsed.isoformat()}."


def check_document_rule(rule: Rule, documents: list[ExtractedDocument]) -> CheckResult:
    """Check presence of required documents and readability of any required fields."""
    evidence = [_rule_evidence(rule)]
    missing_docs: list[str] = []
    matched_docs: list[ExtractedDocument] = []

    for req_doc in rule.required_docs:
        found = find_matching_documents(documents, req_doc)
        if not found:
            missing_docs.append(req_doc)
        else:
            matched_docs.extend(found)

    if missing_docs:
        return CheckResult(
            rule_id=rule.id,
            result="blocker",
            reason=f"Missing required document(s): {', '.join(missing_docs)}.",
            evidence=evidence,
        )

    if rule.fields:
        unreadable_fields: list[str] = []
        for field_name in rule.fields:
            field_found_and_confident = False
            for doc in matched_docs:
                field = get_field(doc, field_name)
                if field is not None:
                    evidence.append(_field_evidence(doc, field))
                    if field.value is not None and field.confidence >= CONFIDENCE_THRESHOLD:
                        field_found_and_confident = True
                        break
            if not field_found_and_confident:
                unreadable_fields.append(field_name)

        if unreadable_fields:
            return CheckResult(
                rule_id=rule.id,
                result="unknown",
                reason=(
                    f"Required document is present, but field(s) could not be read reliably: "
                    f"{', '.join(unreadable_fields)}."
                ),
                evidence=evidence,
            )

    reason = (
        f"Required document(s) present and readable ({', '.join(rule.required_docs)})."
        if rule.required_docs
        else "No document to bring for this rule. Follow the step in person at the office."
    )
    return CheckResult(rule_id=rule.id, result="ready", reason=reason, evidence=evidence)


def check_field_match_rule(rule: Rule, documents: list[ExtractedDocument]) -> CheckResult:
    """Compare a shared field (e.g. full_name or date_of_birth) across present documents."""
    evidence = [_rule_evidence(rule)]
    if not rule.fields:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason="Rule does not specify any fields to compare.",
            evidence=evidence,
        )

    target_field = rule.fields[0].strip().lower()
    relevant_docs: list[ExtractedDocument] = []
    for req_doc in rule.required_docs:
        relevant_docs.extend(find_matching_documents(documents, req_doc))

    if not relevant_docs:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason=f"No relevant documents available to compare {target_field}.",
            evidence=evidence,
        )

    values: list[str] = []
    unreadable_docs: list[str] = []
    for doc in relevant_docs:
        field = get_field(doc, target_field)
        if field is None:
            unreadable_docs.append(doc.doc_type)
            continue
        evidence.append(_field_evidence(doc, field))
        if field.value is None or field.confidence < CONFIDENCE_THRESHOLD:
            unreadable_docs.append(doc.doc_type)
        else:
            values.append(field.value)

    if unreadable_docs:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason=(
                f"Field '{target_field}' could not be read reliably on: "
                f"{', '.join(unreadable_docs)}."
            ),
            evidence=evidence,
        )

    if target_field == "full_name":
        outcome, reason = compare_names(values)
    elif target_field == "date_of_birth":
        outcome, reason = compare_dates_of_birth(values)
    else:
        normalized = {v.strip().lower() for v in values}
        if len(normalized) <= 1:
            outcome, reason = "ready", f"Field '{target_field}' matches across documents."
        else:
            outcome, reason = (
                "review",
                f"Field '{target_field}' differs across documents; please verify.",
            )

    return CheckResult(
        rule_id=rule.id,
        result=outcome,
        reason=reason,
        evidence=evidence,
    )


def check_validity_rule(
    rule: Rule,
    documents: list[ExtractedDocument],
    reference_date: date | None = None,
) -> CheckResult:
    """Check expiry/validity of a date field on required documents."""
    evidence = [_rule_evidence(rule)]
    target_field = rule.fields[0].strip().lower() if rule.fields else "expiry_date"
    relevant_docs: list[ExtractedDocument] = []
    for req_doc in rule.required_docs:
        relevant_docs.extend(find_matching_documents(documents, req_doc))

    if not relevant_docs:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason="Required document is not present to check validity.",
            evidence=evidence,
        )

    doc = relevant_docs[0]
    field = get_field(doc, target_field)
    if field is None:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason=f"Validity field '{target_field}' was not found on {doc.doc_type}.",
            evidence=evidence,
        )

    evidence.append(_field_evidence(doc, field))
    outcome, reason = check_date_validity(
        field.value, field.confidence, reference_date=reference_date
    )
    return CheckResult(
        rule_id=rule.id,
        result=outcome,
        reason=reason,
        evidence=evidence,
    )


def check_answer_flag_rule(rule: Rule, answers: dict[str, Any]) -> CheckResult:
    """Check fee or appointment readiness from user-provided answers."""
    evidence = [_rule_evidence(rule)]
    if not rule.fields:
        return CheckResult(
            rule_id=rule.id,
            result="unknown",
            reason="No answer field configured for this rule.",
            evidence=evidence,
        )
    flag_name = rule.fields[0]
    val = answers.get(flag_name)
    evidence.append(f"Applicant answer: {flag_name}={val!r}")
    if val is True:
        return CheckResult(
            rule_id=rule.id,
            result="ready",
            reason=f"Applicant confirmed '{flag_name}' is ready.",
            evidence=evidence,
        )
    if val is False:
        return CheckResult(
            rule_id=rule.id,
            result="blocker",
            reason=f"Applicant indicated '{flag_name}' is not yet completed.",
            evidence=evidence,
        )
    return CheckResult(
        rule_id=rule.id,
        result="unknown",
        reason=f"No confirmation provided for '{flag_name}'.",
        evidence=evidence,
    )


def evaluate_rule(
    rule: Rule,
    documents: list[ExtractedDocument],
    answers: dict[str, Any],
    reference_date: date | None = None,
) -> CheckResult:
    """Evaluate a single rule deterministically."""
    if rule.requirement_type == "document":
        return check_document_rule(rule, documents)
    if rule.requirement_type == "field_match":
        return check_field_match_rule(rule, documents)
    if rule.requirement_type == "validity":
        return check_validity_rule(rule, documents, reference_date=reference_date)
    if rule.requirement_type in ("fee", "appointment", "answer"):
        return check_answer_flag_rule(rule, answers)
    if rule.requirement_type == "eligibility":
        # Only applicable when its condition holds, which is exactly the case that blocks.
        return CheckResult(
            rule_id=rule.id,
            result="blocker",
            reason=f"Not eligible yet: {rule.title}.",
            evidence=[_rule_evidence(rule)],
        )
    return CheckResult(
        rule_id=rule.id,
        result="unknown",
        reason=f"Unsupported requirement type: {rule.requirement_type}",
        evidence=[_rule_evidence(rule)],
    )


def run_all_checks(
    rules: list[Rule],
    documents: list[ExtractedDocument],
    answers: dict[str, Any],
    reference_date: date | None = None,
) -> list[CheckResult]:
    """Run all deterministic checks over applicable rules."""
    return [
        evaluate_rule(rule, documents, answers, reference_date=reference_date)
        for rule in rules
    ]
