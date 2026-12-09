"""Versioned rules in the database. The JSON file seeds version 1; officers create every later version."""

from typing import Any

from sqlalchemy.engine import Engine
from sqlmodel import Session, func, select

from schemas.models import DOC_SUBTYPES, DocType, Rule
from schemas.policy import AuditEntry, ProposedChange, RuleVersion
from tools.retrieval import ConditionSyntaxError, evaluate_condition, load_rules

KNOWN_DOCS: set[str] = (set(DocType.__args__) - {"other"}) | DOC_SUBTYPES  # type: ignore[attr-defined]
_PROBE_ANSWERS = {"age": 30, "application_type": "first_time", "name_changed": False, "fee_ready": True, "appointment_booked": True}


class RuleChangeError(ValueError):
    """A proposed change would produce a rule the checks can't run."""


def seed_rules(engine: Engine) -> int:
    """Load data/rules into the database as version 1. Rules already there are left alone,
    so a newly published service file is picked up on the next start."""
    with Session(engine) as session:
        have = set(session.exec(select(RuleVersion.rule_id)).all())
        rules = [r for r in load_rules() if r.id not in have]
        for rule in rules:
            session.add(
                RuleVersion(
                    rule_id=rule.id,
                    version=rule.version,
                    data=rule.model_dump(mode="json"),
                    change_note="Initial draft rule set",
                    created_by="seed",
                )
            )
        session.commit()
        return len(rules)


def _latest_rows(session: Session) -> list[RuleVersion]:
    latest = (
        select(RuleVersion.rule_id, func.max(RuleVersion.version).label("v"))
        .group_by(RuleVersion.rule_id)
        .subquery()
    )
    rows = session.exec(
        select(RuleVersion).join(
            latest,
            (RuleVersion.rule_id == latest.c.rule_id) & (RuleVersion.version == latest.c.v),
        )
    ).all()
    return sorted(rows, key=lambda r: r.rule_id)


def active_rules(engine: Engine) -> list[Rule]:
    seed_rules(engine)
    with Session(engine) as session:
        return [Rule.model_validate(r.data) for r in _latest_rows(session)]


def original_rules(engine: Engine) -> list[Rule]:
    seed_rules(engine)
    with Session(engine) as session:
        rows = session.exec(select(RuleVersion).where(RuleVersion.version == 1)).all()
        return [Rule.model_validate(r.data) for r in sorted(rows, key=lambda r: r.rule_id)]


def rule_history(engine: Engine, rule_id: str) -> list[RuleVersion]:
    with Session(engine) as session:
        return list(
            session.exec(
                select(RuleVersion).where(RuleVersion.rule_id == rule_id).order_by(RuleVersion.version.desc())  # type: ignore[union-attr]
            ).all()
        )


def validate_change(rule: Rule, change: ProposedChange, mark_verified: bool = False) -> Rule:
    """Apply a change to a rule and check the result is something the rules engine can run."""
    patch: dict[str, Any] = change.model_dump(exclude_none=True)
    for key in ("title", "excerpt", "action"):
        if key in patch:
            patch[key] = str(patch[key]).strip()
            if not patch[key]:
                raise RuleChangeError(f"The {key} can't be empty.")
    if "required_docs" in patch:
        unknown = [d for d in patch["required_docs"] if d not in KNOWN_DOCS]
        if unknown:
            raise RuleChangeError(f"Unknown document type: {', '.join(unknown)}.")
    if "fields" in patch:
        patch["fields"] = [f.strip() for f in patch["fields"] if f.strip()]
    if "condition" in patch:
        try:
            evaluate_condition(patch["condition"], _PROBE_ANSWERS)
        except (ConditionSyntaxError, ValueError, TypeError) as exc:
            raise RuleChangeError(f"The condition can't be read: {exc}") from exc
    data = rule.model_dump(mode="json") | patch
    data["version"] = rule.version + 1
    data["status"] = "verified" if mark_verified else rule.status
    return Rule.model_validate(data)


def save_version(engine: Engine, rule: Rule, note: str, actor: str) -> RuleVersion:
    with Session(engine) as session:
        row = RuleVersion(rule_id=rule.id, version=rule.version, data=rule.model_dump(mode="json"), change_note=note, created_by=actor)
        session.add(row)
        session.add(AuditEntry(actor=actor, action="rule.version", target=rule.id, detail=f"v{rule.version}: {note}"[:500]))
        session.commit()
        session.refresh(row)
        return row


def audit(engine: Engine, actor: str, action: str, target: str, detail: str = "") -> None:
    with Session(engine) as session:
        session.add(AuditEntry(actor=actor, action=action, target=target, detail=detail[:500]))
        session.commit()


def reset_rules(engine: Engine) -> None:
    """Demo reset: drop every officer-made version so version 1 is active again."""
    with Session(engine) as session:
        for row in session.exec(select(RuleVersion).where(RuleVersion.version > 1)).all():
            session.delete(row)
        session.commit()
