"""Cost, time and office hours for a citizen's journey.

All figures come from data/estimates.json and data/offices/hours.json, which are DRAFT prototype
data and say so. Poya days are worked out from the mean lunar cycle, so they can be a day out;
the UI calls them approximate.
"""

import json
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from typing import Any

from tools.retrieval import REPO_ROOT

ESTIMATES_PATH = REPO_ROOT / "data" / "estimates.json"
HOURS_PATH = REPO_ROOT / "data" / "offices" / "hours.json"

# A known full moon (2000-01-21 04:40 UTC) and the mean synodic month.
_FULL_MOON_REF = datetime(2000, 1, 21, 4, 40, tzinfo=timezone.utc)
_SYNODIC_DAYS = 29.530588853
_SL_OFFSET = timedelta(hours=5, minutes=30)


@lru_cache
def load_estimates() -> dict[str, Any]:
    return json.loads(ESTIMATES_PATH.read_text(encoding="utf-8"))


@lru_cache
def load_hours() -> dict[str, Any]:
    return json.loads(HOURS_PATH.read_text(encoding="utf-8"))


def service_estimate(service: str) -> dict[str, Any] | None:
    """Fees and processing time for a service before any check is run."""
    data = load_estimates()
    svc = data["services"].get(service)
    if not svc:
        return None
    return {
        "status": data.get("status", "draft"),
        "fees": svc["fees"],
        "fee_total": sum(f["amount"] for f in svc["fees"]),
        "fee_note": svc.get("fee_note"),
        "processing": svc.get("processing"),
    }


def journey_estimate(service: str, stops: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The service's fees plus the time and travel cost of this journey's office visits."""
    base = service_estimate(service)
    if base is None:
        return None
    data = load_estimates()
    a = data["assumptions"]
    visits = [s for s in stops if s.get("office_type") != "online"]
    # There and back from the district centre for each in-person stop.
    km = round(sum(2 * (s.get("distance_km") or 0) for s in visits), 1)
    visit_hours = sum(data["visit_hours"].get(s.get("office_type", ""), 2) for s in stops)
    travel_hours = km / a["travel_kmh"] if a["travel_kmh"] else 0
    travel_cost = round(km * a["travel_rs_per_km"])
    return base | {
        "trips": len(visits),
        "online_steps": len(stops) - len(visits),
        "hours": round(visit_hours + travel_hours, 1),
        "travel_km": km,
        "travel_cost": travel_cost,
        "total_cost": base["fee_total"] + travel_cost,
        "assumptions": a,
    }


def poya_days(start: date, end: date) -> list[date]:
    """Approximate full-moon (Poya) days in Sri Lanka between start and end, inclusive."""
    first = datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)
    n = int((first - _FULL_MOON_REF).total_seconds() // (_SYNODIC_DAYS * 86400)) - 1
    out: list[date] = []
    while True:
        moment = _FULL_MOON_REF + timedelta(days=n * _SYNODIC_DAYS) + _SL_OFFSET
        day = moment.date()
        if day > end:
            return out
        if day >= start:
            out.append(day)
        n += 1


def closures(start: date, days: int = 30) -> list[dict[str, Any]]:
    """Public holidays (fixed dates and approximate Poya days) in the next `days` days."""
    data = load_hours()
    end = start + timedelta(days=days)
    out = [{"date": d.isoformat(), "name": data["poya_name"], "approximate": True} for d in poya_days(start, end)]
    for year in {start.year, end.year}:
        for h in data["fixed_holidays"]:
            d = date.fromisoformat(f"{year}-{h['date']}")
            if start <= d <= end:
                out.append({"date": d.isoformat(), "name": h["name"], "approximate": False})
    return sorted(out, key=lambda c: c["date"])


def office_hours(office_type: str) -> dict[str, Any] | None:
    return load_hours()["types"].get(office_type)


def next_open_day(office_type: str, start: date, closed: set[str] | None = None) -> date | None:
    """The first day from `start` on which this kind of office is open, skipping holidays."""
    hours = office_hours(office_type)
    if not hours:
        return None
    closed = closed if closed is not None else {c["date"] for c in closures(start, 21)}
    for i in range(21):
        d = start + timedelta(days=i)
        if d.weekday() in hours["days"] and d.isoformat() not in closed:
            return d
    return None


def visit_plan(stops: list[dict[str, Any]], today: date | None = None) -> dict[str, Any]:
    """Opening hours and the next open day for each stop, plus holidays in the next two weeks."""
    today = today or (datetime.now(timezone.utc) + _SL_OFFSET).date()
    upcoming = closures(today, 14)
    closed = {c["date"] for c in closures(today, 21)}
    return {
        "today": today.isoformat(),
        "closures": upcoming,
        "stops": [
            {
                "order": s.get("order"),
                "office_type": s.get("office_type"),
                "hours": office_hours(s.get("office_type", "")),
                "next_open": (n.isoformat() if (n := next_open_day(s.get("office_type", ""), today, closed)) else None),
            }
            for s in stops
        ],
    }
