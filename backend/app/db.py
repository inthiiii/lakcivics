from functools import lru_cache
from typing import Iterable

from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

from app.config import get_settings
from schemas.models import CheckResult, FrictionEvent
from schemas.checks import PreflightCheck  # noqa: F401  (registers the table)
from schemas.policy import AuditEntry, Conflict, RuleVersion  # noqa: F401  (registers the tables)
from schemas.users import UserProfile  # noqa: F401  (registers the table)


@lru_cache
def get_engine(database_url: str | None = None) -> Engine:
    url = database_url or get_settings().database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args)
    SQLModel.metadata.create_all(engine)
    return engine


def record_friction_events(
    *,
    service: str,
    district: str,
    checks: Iterable[CheckResult],
    engine: Engine | None = None,
) -> list[FrictionEvent]:
    """Persist one anonymous FrictionEvent per blocker or review finding."""
    events = [
        FrictionEvent(
            service=service,
            blocker_type=check.result,
            rule_id=check.rule_id,
            district=district,
        )
        for check in checks
        if check.result in ("blocker", "review")
    ]
    if not events:
        return []

    target_engine = engine or get_engine()
    with Session(target_engine) as session:
        for event in events:
            session.add(event)
        session.commit()
        for event in events:
            session.refresh(event)
    return events
