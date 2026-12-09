"""Office load forecast: expected check volume per district for the next 7 days.

Deterministic and explainable: the average for each weekday over the last 4 weeks, scaled by the
recent trend (last 2 weeks against the 2 before). Built only from anonymous check events."""

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable
from zoneinfo import ZoneInfo

COLOMBO = ZoneInfo("Asia/Colombo")
WEEKS = 4
BUSY = 1.25  # a day this far above the district's daily average is busy
QUIET = 0.75


def _local(dt: datetime) -> datetime:
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(COLOMBO)


def forecast(times: Iterable[datetime], *, today: date | None = None, days: int = 7) -> dict[str, Any]:
    """Forecast from one district's event times."""
    today = today or datetime.now(COLOMBO).date()
    start = today - timedelta(days=WEEKS * 7)
    local = [_local(t).date() for t in times]
    window = [d for d in local if start <= d < today]
    by_weekday = Counter(d.weekday() for d in window)
    recent = sum(d >= today - timedelta(days=14) for d in window)
    earlier = len(window) - recent
    trend = min(1.5, max(0.7, recent / earlier)) if earlier else 1.0
    daily_mean = len(window) / (WEEKS * 7) if window else 0.0

    out = []
    for i in range(1, days + 1):
        day = today + timedelta(days=i)
        expected = by_weekday[day.weekday()] / WEEKS * trend
        level = "normal"
        if daily_mean and expected >= daily_mean * trend * BUSY:
            level = "busy"
        elif daily_mean and expected <= daily_mean * trend * QUIET:
            level = "quiet"
        out.append({"date": day.isoformat(), "weekday": day.weekday(), "expected": round(expected, 1), "level": level})
    return {"basis_events": len(window), "trend": round(trend, 2), "daily_mean": round(daily_mean, 2), "days": out}
