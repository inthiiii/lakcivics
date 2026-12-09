"""Synthetic friction events so the officer dashboard has something to show in a demo.

Runs once per database (recorded in the audit log) when DEMO_SEED is on. Every seeded event is
synthetic; the dashboard labels the data as including demo events.
"""

import random
from datetime import datetime, timedelta, timezone

from sqlalchemy.engine import Engine
from sqlmodel import Session, func, select

from schemas.models import FrictionEvent
from schemas.policy import AuditEntry

# events per district over 4 weeks; a few stay under 5 to show small-number suppression
_DISTRICT_VOLUME = {
    "Colombo": 95, "Gampaha": 70, "Kandy": 58, "Kurunegala": 44, "Jaffna": 52, "Galle": 33, "Kalutara": 30,
    "Matara": 24, "Batticaloa": 26, "Vavuniya": 18, "Anuradhapura": 21, "Ratnapura": 19, "Badulla": 14,
    "Kegalle": 15, "Trincomalee": 13, "Puttalam": 11, "Matale": 9, "Ampara": 12, "Hambantota": 10,
    "Nuwara Eliya": 8, "Polonnaruwa": 7, "Mannar": 4, "Kilinochchi": 3, "Mullaitivu": 2, "Monaragala": 0,
}
# (rule, outcome, weight); minors' consent is heavier in the north and east
_BASE = [
    ("PP-MATCH-01", "review", 30), ("PP-DOC-07", "blocker", 16), ("PP-APT-01", "blocker", 14),
    ("PP-DOC-05", "blocker", 12), ("PP-DOC-04", "blocker", 9), ("PP-MATCH-02", "review", 8),
    ("PP-FEE-01", "blocker", 6), ("PP-DOC-02", "blocker", 5),
]
_MINOR_HEAVY = {"Jaffna", "Vavuniya", "Batticaloa", "Trincomalee", "Kilinochchi", "Mannar"}


def seed_friction(engine: Engine, *, seed: int = 2026) -> int:
    with Session(engine) as session:
        if session.exec(select(func.count()).select_from(AuditEntry).where(AuditEntry.action == "demo.seed")).one() > 0:
            return 0
        rng = random.Random(seed)
        now = datetime.now(timezone.utc)
        count = 0
        for district, volume in _DISTRICT_VOLUME.items():
            weights = [(r, o, w * (4 if r == "PP-DOC-05" and district in _MINOR_HEAVY else 1)) for r, o, w in _BASE]
            for _ in range(volume):
                rule_id, outcome, _w = rng.choices(weights, weights=[w for *_, w in weights])[0]
                session.add(
                    FrictionEvent(
                        service="passport",
                        blocker_type=outcome,
                        rule_id=rule_id,
                        district=district,
                        created_at=now - timedelta(days=rng.uniform(0, 28)),
                    )
                )
                count += 1
        session.add(AuditEntry(actor="system", action="demo.seed", target="friction", detail=f"{count} synthetic friction events"))
        session.commit()
        return count


# Other services, added later: weekday-weighted (offices are busiest early in the week, closed on Sunday)
# so the office load forecast has a realistic shape. (rule, outcome, weight) per service.
_SERVICE_BASE = {
    "nic": [("NIC-PHOTO-01", "blocker", 10), ("NIC-DOC-02", "blocker", 8), ("NIC-MATCH-01", "review", 7), ("NIC-DOC-01", "blocker", 4)],
    "driving_licence": [("DL-DOC-02", "blocker", 12), ("DL-EXAM-01", "blocker", 7), ("DL-MATCH-01", "review", 6), ("DL-FEE-01", "blocker", 3)],
    "certificate_copy": [("CC-REL-01", "blocker", 7), ("CC-INFO-01", "blocker", 6), ("CC-DOC-02", "blocker", 2)],
    "police_clearance": [("PC-DOC-03", "blocker", 6), ("PC-APP-01", "blocker", 5), ("PC-MATCH-01", "review", 4)],
}
_WEEKDAY_WEIGHT = [1.6, 1.3, 1.0, 1.0, 1.15, 0.45, 0.05]  # Monday … Sunday


def seed_service_friction(engine: Engine, *, seed: int = 2027) -> int:
    with Session(engine) as session:
        if session.exec(select(func.count()).select_from(AuditEntry).where(AuditEntry.action == "demo.seed.services")).one() > 0:
            return 0
        rng = random.Random(seed)
        now = datetime.now(timezone.utc)
        days = [now - timedelta(days=d, hours=rng.uniform(0, 8)) for d in range(28)]
        day_weights = [_WEEKDAY_WEIGHT[(d + timedelta(hours=5, minutes=30)).weekday()] for d in days]
        count = 0
        for district, volume in _DISTRICT_VOLUME.items():
            for service, base in _SERVICE_BASE.items():
                n = round(volume * {"nic": 0.6, "driving_licence": 0.5, "certificate_copy": 0.3, "police_clearance": 0.25}[service])
                for _ in range(n):
                    rule_id, outcome, _w = rng.choices(base, weights=[w for *_, w in base])[0]
                    when = rng.choices(days, weights=day_weights)[0]
                    session.add(FrictionEvent(service=service, blocker_type=outcome, rule_id=rule_id, district=district, created_at=when))
                    count += 1
        session.add(AuditEntry(actor="system", action="demo.seed.services", target="friction", detail=f"{count} synthetic friction events for other services"))
        session.commit()
        return count
