"""Office load forecast and the source watcher."""

import asyncio
from datetime import date, datetime, timedelta, timezone

from sqlmodel import Session, select

from app.db import get_engine
from schemas.policy import Conflict, ConflictAnalysis
from tools.forecast import forecast
from tools.source_watcher import SeenCircular, reset_watch, run_watch, watch_status


def test_forecast_finds_the_busy_weekday():
    today = date(2026, 12, 13)  # a Sunday, so four full weeks are in the window
    times = []
    for week in range(4):
        monday = datetime(2026, 11, 16, 4, tzinfo=timezone.utc) + timedelta(weeks=week)
        times += [monday] * 10 + [monday + timedelta(days=d) for d in range(1, 5) for _ in range(3)]
    out = forecast(times, today=today)
    monday = next(d for d in out["days"] if d["weekday"] == 0)
    sunday = next(d for d in out["days"] if d["weekday"] == 6)
    assert monday["level"] == "busy" and monday["expected"] == 10.0
    assert sunday["level"] == "quiet" and sunday["expected"] == 0
    assert out["basis_events"] == 88 and len(out["days"]) == 7


def test_new_circular_starts_a_comparison_once(tmp_path, monkeypatch):
    engine = get_engine(f"sqlite:///{tmp_path / 'w.db'}")
    calls = []

    async def fake_analyze(rule, a, b):
        calls.append((a.id, b.id))
        from app.gemini import GeminiUsage

        return (
            ConflictAnalysis(has_conflict=True, headline="Only NTMI certificates now", date_note="B is newer", scope_note="Same", recommendation="Update"),
            GeminiUsage(model="gemini-3.5-flash", latency_ms=10),
        )

    monkeypatch.setattr("agents.policy_agent.analyze_conflict", fake_analyze)
    first = asyncio.run(run_watch(engine))
    assert [c["rule_id"] for c in first["new_circulars"]] == ["DL-DOC-02"]
    assert calls == [("RULE-DL-DOC-02", "CIRC-DMT-2026-11")]
    with Session(engine) as session:
        conflict = session.exec(select(Conflict)).one()
        assert conflict.status == "open" and conflict.trace["trigger"] == "source_watcher"
    assert asyncio.run(run_watch(engine))["new_circulars"] == []  # seen once, never compared twice
    assert watch_status(engine)["pending"] == []
    reset_watch(engine)
    with Session(engine) as session:
        assert session.exec(select(SeenCircular)).all() == []
