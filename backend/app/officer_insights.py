"""Officer insights: the impact of checks, what citizens said after their visit, and a weekly digest.

Like the rest of the officer portal, these use only anonymous counts, never a citizen's identity,
answers or documents. Small counts are hidden (K_MIN) and estimates say which assumptions they use.
"""

import html
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.db import get_engine
from app.officer import K_MIN, WINDOW_DAYS, _rules_by_id, _suppress, office_forecast, officer, summary
from schemas.checks import CheckFeedback, PreflightCheck
from schemas.models import FrictionEvent
from schemas.policy import Conflict
from schemas.users import DISTRICTS, UserProfile
from tools.services import load_services
from tools.visit import load_estimates

router = APIRouter(prefix="/officer", tags=["officer"])


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _service_names() -> dict[str, str]:
    return {sid: s.name.get("en", sid) for sid, s in load_services().items()}


@router.get("/impact")
def impact(_: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Problems caught before a visit, turned into trips, hours and rupees with stated assumptions."""
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=WINDOW_DAYS)
    a = load_estimates()["assumptions"]
    with Session(get_engine()) as session:
        events = session.exec(select(FrictionEvent).where(FrictionEvent.created_at >= since)).all()
        checks = session.exec(select(PreflightCheck).where(PreflightCheck.created_at >= since)).all()
        feedback = session.exec(select(CheckFeedback).where(CheckFeedback.created_at >= since)).all()

    blockers = [e for e in events if e.blocker_type == "blocker"]
    weekly = [0, 0, 0, 0]
    for e in blockers:
        age = (now - _aware(e.created_at)).days
        if 0 <= age < 28:
            weekly[3 - age // 7] += 1

    # A citizen who ran the same service again (for the same person) and came back with no blockers.
    runs: dict[tuple[str, str, str], list[PreflightCheck]] = defaultdict(list)
    for c in checks:
        runs[(c.uid, c.service, c.member_id or "")].append(c)
    fixed = 0
    for items in runs.values():
        items.sort(key=lambda c: _aware(c.created_at))
        if any(c.blockers for c in items[:-1]) and items[-1].blockers == 0:
            fixed += 1

    names = _service_names()
    by_service = Counter(e.service for e in blockers)
    trips = len(blockers)
    right = sum(f.verdict == "right" for f in feedback)
    return {
        "window_days": WINDOW_DAYS,
        "includes_demo_data": True,
        "problems_caught": trips,
        "trips_avoided": trips,
        "hours_saved": round(trips * a["wasted_trip_hours"]),
        "rupees_saved": trips * a["wasted_trip_rs"],
        "assumptions": {"hours_per_trip": a["wasted_trip_hours"], "rupees_per_trip": a["wasted_trip_rs"]},
        "weekly_trips_avoided": weekly,
        "checks_run": len(checks),
        "fixed_before_visit": fixed,
        "by_service": [{"service": s, "name": names.get(s, s), "trips_avoided": n} for s, n in by_service.most_common()],
        "feedback_total": _suppress(len(feedback)),
        "feedback_right_share": round(right / len(feedback), 2) if len(feedback) >= K_MIN else None,
    }


@router.get("/feedback")
def feedback_summary(_: UserProfile = Depends(officer)) -> dict[str, Any]:
    """What citizens said after their visit, per rule. Rules with many "different" answers need a look."""
    since = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
    with Session(get_engine()) as session:
        rows = session.exec(select(CheckFeedback).where(CheckFeedback.created_at >= since).order_by(CheckFeedback.created_at.desc())).all()  # type: ignore[union-attr]
    rules = _rules_by_id()
    names = _service_names()
    per_rule = Counter(r for f in rows if f.verdict == "different" for r in f.rule_ids)
    per_service: dict[str, Counter] = defaultdict(Counter)
    for f in rows:
        per_service[f.service][f.verdict] += 1
    flagged = [
        {"rule_id": rid, "title": rules[rid].title if rid in rules else rid, "version": rules[rid].version if rid in rules else None,
         "different": n}
        for rid, n in per_rule.most_common()
        if n >= K_MIN
    ]
    notes = [
        {"service": names.get(f.service, f.service), "rule_ids": f.rule_ids, "missing": f.missing, "note": f.note,
         "synthetic": f.synthetic, "created_at": f.created_at}
        for f in rows
        if f.verdict == "different" and f.note
    ][:8]
    total = len(rows)
    return {
        "window_days": WINDOW_DAYS,
        "k_min": K_MIN,
        "total": _suppress(total),
        "right": _suppress(sum(f.verdict == "right" for f in rows)),
        "different": _suppress(sum(f.verdict == "different" for f in rows)),
        "missing": _suppress(sum(f.missing for f in rows)),
        "per_service": [
            {"service": s, "name": names.get(s, s), "right": _suppress(c["right"]), "different": _suppress(c["different"])}
            for s, c in per_service.items()
        ],
        "flagged_rules": flagged,
        "notes": notes,
        "includes_demo_data": any(f.synthetic for f in rows),
    }


def _rule_count(r: dict[str, Any]) -> str:
    """A top rule's count in words: must-fix for blockers, double-check for review rules."""
    if r.get("blockers"):
        return f"{r['blockers']} must-fix"
    if r.get("reviews"):
        return f"{r['reviews']} double-check"
    return "fewer than 5"


def _row(label: str, value: str) -> str:
    return f'<tr><td style="padding:6px 12px 6px 0;color:#5b6577">{html.escape(label)}</td><td style="padding:6px 0;font-weight:600">{html.escape(value)}</td></tr>'


@router.get("/digest")
def weekly_digest(district: str = "Colombo", profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    """This week's digest as an email (subject, plain text, HTML). LakCivics does not send it."""
    if district not in DISTRICTS:
        raise HTTPException(400, "Unknown district.")
    s = summary(profile)
    imp = impact(profile)
    fb = feedback_summary(profile)
    fc = office_forecast(district, profile)
    with Session(get_engine()) as session:
        open_conflicts = session.exec(select(Conflict).where(Conflict.status.in_(["open", "sent_back"]))).all()  # type: ignore[attr-defined]
    rules = _rules_by_id()

    today = datetime.now(ZoneInfo("Asia/Colombo")).date()
    subject = f"LakCivics weekly digest · week of {today.strftime('%d %b %Y')}"
    busy = [d for d in fc.get("days", []) if d.get("level") == "busy"]
    lines = [
        subject,
        "",
        f"Problems caught before a visit this week: {s['blockers_7d']} must-fix, {s['reviews_7d']} double-check.",
        f"Wasted trips avoided in the last {imp['window_days']} days (estimate): {imp['trips_avoided']}"
        f" (about {imp['hours_saved']} hours and Rs {imp['rupees_saved']:,}).",
        "",
        "Rules that block most:",
        *[f"  - {r['rule_id']} {r['title']}: {_rule_count(r)}" for r in s["top_rules"][:5]],
        "",
        f"Open policy conflicts: {len(open_conflicts)}",
        *[f"  - {c.rule_id} {rules[c.rule_id].title if c.rule_id in rules else ''}" for c in open_conflicts[:5]],
        "",
        "Citizen feedback after visits:",
        f"  Checklist was right: {fb['right'] if fb['right'] is not None else 'fewer than 5'}; different: {fb['different'] if fb['different'] is not None else 'fewer than 5'}",
        *[f"  - Needs a look: {r['rule_id']} {r['title']} ({r['different']} said it was different)" for r in fb["flagged_rules"][:3]],
        "",
        f"Next 7 days in {district}: " + (", ".join(d["date"] for d in busy) + " look busy." if busy else "no unusually busy days expected." if not fc.get("suppressed") else "too few events to forecast."),
        "",
        "Counts include synthetic demo events. Prototype · not an official government service.",
    ]

    top_rows = "".join(_row(f"{r['rule_id']} · {r['title']}", _rule_count(r)) for r in s["top_rules"][:5])
    conflict_rows = "".join(_row(c.rule_id, rules[c.rule_id].title if c.rule_id in rules else "") for c in open_conflicts[:5]) or _row("None", "")
    flagged_rows = "".join(_row(f"{r['rule_id']} · {r['title']}", f"{r['different']} said different") for r in fb["flagged_rules"][:3]) or _row("None", "")
    day_rows = "".join(_row(d["date"], f"{d.get('expected', '')} expected · {d.get('level', '')}") for d in fc.get("days", []))

    def section(title: str, body: str) -> str:
        return f'<h2 style="font-size:16px;margin:24px 0 8px">{html.escape(title)}</h2><table style="border-collapse:collapse;font-size:14px">{body}</table>'

    html_body = f"""<div style="font-family:Arial,Helvetica,sans-serif;color:#0b1b33;max-width:600px;margin:auto">
<p style="font-size:12px;color:#5b6577;margin:0">LakCivics · officer portal</p>
<h1 style="font-size:22px;margin:4px 0 16px">{html.escape(subject)}</h1>
<table style="width:100%;border-collapse:separate;border-spacing:8px 0"><tr>
<td style="background:#eef4ff;border-radius:12px;padding:12px"><div style="font-size:24px;font-weight:700">{s['blockers_7d']}</div><div style="font-size:12px">must-fix caught this week</div></td>
<td style="background:#e8f6ee;border-radius:12px;padding:12px"><div style="font-size:24px;font-weight:700">{imp['trips_avoided']}</div><div style="font-size:12px">wasted trips avoided ({imp['window_days']} days, estimate)</div></td>
<td style="background:#fff6e0;border-radius:12px;padding:12px"><div style="font-size:24px;font-weight:700">{len(open_conflicts)}</div><div style="font-size:12px">open policy conflicts</div></td>
</tr></table>
{section("Rules that block most", top_rows)}
{section("Open policy conflicts", conflict_rows)}
{section("Rules citizens say were different at the office", flagged_rows)}
{section(f"Next 7 days in {district}", day_rows or _row("Too few events to forecast", ""))}
<p style="font-size:12px;color:#5b6577;margin-top:24px">Estimates assume {imp['assumptions']['hours_per_trip']} hours and Rs {imp['assumptions']['rupees_per_trip']:,} per wasted trip. Counts include synthetic demo events. Prototype · not an official government service.</p>
</div>"""
    return {"subject": subject, "district": district, "text": "\n".join(lines), "html": html_body}
