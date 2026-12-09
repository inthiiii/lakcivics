"""Officer portal API: friction analytics, Policy Mirror conflicts, rule versions, replays and traces.

Officers only ever see aggregate, anonymous friction counts and agent timings, never a citizen's
answers, documents or report.
"""

import asyncio
import logging
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from agents.policy_agent import (
    analyze_conflict,
    case_documents,
    case_label,
    cases_for_rule,
    conflict_pairs,
    evaluate_case,
    load_passages,
    sample_case,
)
from tools.forecast import forecast
from tools.services import load_services
from tools.source_watcher import reset_watch, run_watch, watch_status
from app.db import get_engine
from app.gemini import GeminiNotConfigured
from app.users import require_role
from schemas.checks import PreflightCheck
from schemas.models import FrictionEvent, Rule
from schemas.policy import AuditEntry, Conflict, ReplayIn, ReviewIn
from schemas.users import DISTRICTS, UserProfile
from tools.offices import district_centre
from tools.retrieval import load_sources
from tools.rule_store import (
    RuleChangeError,
    active_rules,
    audit,
    original_rules,
    reset_rules,
    rule_history,
    save_version,
    validate_change,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/officer", tags=["officer"])
officer = require_role("officer")

K_MIN = 5  # never show a count smaller than this for a district or rule
WINDOW_DAYS = 28


def _actor(p: UserProfile) -> str:
    return p.display_name or ("Demo officer" if p.is_demo else f"Officer {p.uid[:6]}")


def _rules_by_id() -> dict[str, Rule]:
    return {r.id: r for r in active_rules(get_engine())}


def _suppress(n: int) -> int | None:
    return n if n >= K_MIN else None


# ---- Dashboard -------------------------------------------------------------------------


@router.get("/summary")
def summary(_: UserProfile = Depends(officer)) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=WINDOW_DAYS)
    with Session(get_engine()) as session:
        events = session.exec(select(FrictionEvent).where(FrictionEvent.created_at >= since)).all()
        open_conflicts = len(session.exec(select(Conflict).where(Conflict.status.in_(["open", "sent_back"]))).all())  # type: ignore[attr-defined]

    def aware(dt: datetime) -> datetime:
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

    week = [e for e in events if aware(e.created_at) >= now - timedelta(days=7)]
    by_district: dict[str, list[FrictionEvent]] = defaultdict(list)
    for e in events:
        by_district[e.district].append(e)

    rules = _rules_by_id()
    districts = []
    for name in DISTRICTS:
        evs = by_district.get(name, [])
        lat, lng = district_centre(name)
        shown = _suppress(len(evs))
        top = Counter(e.rule_id for e in evs).most_common(1)
        districts.append(
            {
                "district": name,
                "lat": lat,
                "lng": lng,
                "events": shown,
                "blockers": _suppress(sum(e.blocker_type == "blocker" for e in evs)) if shown else None,
                "top_rule": top[0][0] if shown and top else None,
            }
        )

    rule_counts: dict[str, Counter] = defaultdict(Counter)
    for e in events:
        rule_counts[e.rule_id][e.blocker_type] += 1
    top_rules = sorted(
        (
            {
                "rule_id": rid,
                "title": rules[rid].title if rid in rules else rid,
                "version": rules[rid].version if rid in rules else None,
                "blockers": _suppress(c["blocker"]),
                "reviews": _suppress(c["review"]),
                "total": c["blocker"] + c["review"],
            }
            for rid, c in rule_counts.items()
            if c["blocker"] + c["review"] >= K_MIN
        ),
        key=lambda r: -r["total"],
    )[:8]

    weekly = [0, 0, 0, 0]
    for e in events:
        age_days = (now - aware(e.created_at)).days
        if 0 <= age_days < 28:
            weekly[3 - age_days // 7] += 1

    return {
        "window_days": WINDOW_DAYS,
        "k_min": K_MIN,
        "includes_demo_data": True,
        "blockers_7d": sum(e.blocker_type == "blocker" for e in week),
        "reviews_7d": sum(e.blocker_type == "review" for e in week),
        "open_conflicts": open_conflicts,
        "districts_reporting": sum(1 for d in districts if d["events"] is not None),
        "weekly_events": weekly,
        "districts": districts,
        "top_rules": top_rules,
    }


# ---- Policy Mirror -----------------------------------------------------------------------


def _conflict_view(c: Conflict, rules: dict[str, Rule], detail: bool = False) -> dict[str, Any]:
    rule = rules.get(c.rule_id)
    out: dict[str, Any] = {
        "id": c.id,
        "rule_id": c.rule_id,
        "rule_title": rule.title if rule else c.rule_id,
        "rule_version": c.rule_version,
        "current_version": rule.version if rule else None,
        "status": c.status,
        "headline": c.analysis.get("headline", ""),
        "has_conflict": c.analysis.get("has_conflict", False),
        "confidence": c.analysis.get("confidence"),
        "created_at": c.created_at,
        "reviewed_by": c.reviewed_by,
        "reviewed_at": c.reviewed_at,
        "applied_version": c.applied_version,
    }
    if detail:
        passages = {p.id: p for p in load_passages()}
        sources = load_sources()
        out["analysis"] = c.analysis
        out["trace"] = c.trace
        out["review_note"] = c.review_note
        out["notice"] = c.notice
        out["rule"] = rule.model_dump(mode="json") if rule else None
        out["passages"] = []
        for pid in (c.passage_a, c.passage_b):
            p = passages.get(pid)
            if p:
                src = sources.get(p.source_id)
                out["passages"].append(p.model_dump() | {"source": src.model_dump() if src else None})
        out["cases"] = [{"id": cid, "label": case_label(cid)} for cid in (cases_for_rule(rule) if rule else [])]
    return out


@router.get("/conflicts")
def list_conflicts(_: UserProfile = Depends(officer)) -> list[dict[str, Any]]:
    rules = _rules_by_id()
    with Session(get_engine()) as session:
        rows = session.exec(select(Conflict).order_by(Conflict.created_at.desc())).all()  # type: ignore[union-attr]
    order = {"open": 0, "sent_back": 1, "approved": 2, "rejected": 3, "no_conflict": 4}
    return [_conflict_view(c, rules) for c in sorted(rows, key=lambda c: order.get(c.status, 9))]


@router.post("/conflicts/scan")
async def scan_conflicts(profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Ask Gemini to compare every rule's sources that haven't been compared at the rule's current version."""
    rules = _rules_by_id()
    with Session(get_engine()) as session:
        done = {(c.rule_id, c.rule_version, c.passage_a, c.passage_b) for c in session.exec(select(Conflict)).all()}
    todo = [
        (rules[a.rule_id], a, b)
        for a, b in conflict_pairs(load_passages())
        if a.rule_id in rules and (a.rule_id, rules[a.rule_id].version, a.id, b.id) not in done
    ]
    if not todo:
        return {"analysed": 0, "found": 0}
    try:
        results = await asyncio.gather(*(analyze_conflict(rule, a, b) for rule, a, b in todo), return_exceptions=True)
    except GeminiNotConfigured as exc:
        raise HTTPException(503, "The AI service isn't set up on this server.") from exc

    found = 0
    with Session(get_engine()) as session:
        for (rule, a, b), result in zip(todo, results):
            if isinstance(result, BaseException):
                continue
            analysis, usage = result
            found += analysis.has_conflict
            session.add(
                Conflict(
                    id=uuid.uuid4().hex[:10],
                    rule_id=rule.id,
                    rule_version=rule.version,
                    passage_a=a.id,
                    passage_b=b.id,
                    status="open" if analysis.has_conflict else "no_conflict",
                    analysis=analysis.model_dump(mode="json"),
                    trace=usage.model_dump(mode="json") | {"agent": "policy_conflict"},
                )
            )
        session.commit()
    failed = sum(isinstance(r, BaseException) for r in results)
    audit(get_engine(), _actor(profile), "sources.scan", "policy", f"Compared {len(todo) - failed} source pair(s), {found} conflict(s)")
    if failed == len(todo):
        raise HTTPException(503, "The AI service is busy. Try the scan again in a minute.")
    return {"analysed": len(todo) - failed, "found": found, "failed": failed}


def _get_conflict(session: Session, conflict_id: str) -> Conflict:
    c = session.get(Conflict, conflict_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that conflict.")
    return c


@router.get("/conflicts/{conflict_id}")
def read_conflict(conflict_id: str, _: UserProfile = Depends(officer)) -> dict[str, Any]:
    with Session(get_engine()) as session:
        c = _get_conflict(session, conflict_id)
    return _conflict_view(c, _rules_by_id(), detail=True)


@router.post("/conflicts/{conflict_id}/review")
def review_conflict(conflict_id: str, body: ReviewIn, profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    actor = _actor(profile)
    engine = get_engine()
    with Session(engine) as session:
        c = _get_conflict(session, conflict_id)
        if c.status not in ("open", "sent_back"):
            raise HTTPException(409, "This conflict has already been decided.")
        rule = _rules_by_id().get(c.rule_id)
        if rule is None:
            raise HTTPException(404, "The rule no longer exists.")

        if body.decision == "approve":
            if rule.version != c.rule_version:
                raise HTTPException(409, f"{rule.id} changed to v{rule.version} after this analysis. Scan again first.")
            change = body.proposed
            if change is None and c.analysis.get("proposed_change"):
                from schemas.policy import ProposedChange

                change = ProposedChange.model_validate(c.analysis["proposed_change"])
            if change is None:
                raise HTTPException(400, "There's no change to approve. Reject it or send it back instead.")
            try:
                new_rule = validate_change(rule, change, mark_verified=body.mark_verified)
            except RuleChangeError as exc:
                raise HTTPException(400, str(exc)) from exc
            note = body.note.strip() or c.analysis.get("headline", "Approved Policy Mirror recommendation")
            save_version(engine, new_rule, note, actor)
            c.applied_version = new_rule.version
            c.status = "approved"
        elif body.decision == "send_back":
            if not body.note.strip():
                raise HTTPException(400, "Say what's missing so the analysis can be redone.")
            c.status = "sent_back"
        else:
            c.status = "rejected"

        c.review_note = body.note.strip()
        c.reviewed_by = actor
        c.reviewed_at = datetime.now(timezone.utc)
        session.add(c)
        session.commit()
        session.refresh(c)
    audit(engine, actor, f"conflict.{body.decision}", c.rule_id, f"{c.id}: {body.note.strip()}"[:500])
    return _conflict_view(c, _rules_by_id(), detail=True)


@router.post("/conflicts/{conflict_id}/notice")
async def draft_public_notice(conflict_id: str, profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Draft a public notice in English, Sinhala and Tamil for an approved change. The officer reviews it."""
    from agents.notice_agent import draft_notice

    engine = get_engine()
    with Session(engine) as session:
        c = _get_conflict(session, conflict_id)
    if c.status != "approved" or not c.applied_version:
        raise HTTPException(409, "Approve the change before drafting a notice.")
    history = {v.version: Rule.model_validate(v.data) for v in rule_history(engine, c.rule_id)}
    after, before = history.get(c.applied_version), history.get(c.applied_version - 1)
    if not after or not before:
        raise HTTPException(404, "The rule versions for this change are missing.")
    passage = next((p for p in load_passages() if p.id == c.passage_b), None)
    src = load_sources().get(passage.source_id) if passage else None
    try:
        notice, usage = await draft_notice(
            _service_name(after.service), before, after, passage.model_dump() if passage else {}, src.title if src else ""
        )
    except GeminiNotConfigured as exc:
        raise HTTPException(503, "The AI service isn't set up on this server.") from exc
    except Exception as exc:
        logger.exception("Couldn't draft a notice for %s", conflict_id)
        raise HTTPException(503, "The AI service is busy. Try again in a minute.") from exc
    with Session(engine) as session:
        c = _get_conflict(session, conflict_id)
        c.notice = notice.model_dump() | {"model": usage.model, "drafted_by": _actor(profile)}
        session.add(c)
        session.commit()
        session.refresh(c)
    audit(engine, _actor(profile), "notice.draft", c.rule_id, f"{c.id}: drafted EN/SI/TA public notice")
    return c.notice


# ---- Rules and audit --------------------------------------------------------------------


@router.get("/rules")
def list_rules(_: UserProfile = Depends(officer)) -> list[dict[str, Any]]:
    engine = get_engine()
    out = []
    for rule in active_rules(engine):
        latest = rule_history(engine, rule.id)[0]
        out.append(rule.model_dump(mode="json") | {"changed_by": latest.created_by, "changed_at": latest.created_at, "change_note": latest.change_note})
    return out


@router.get("/rules/{rule_id}/history")
def read_rule_history(rule_id: str, _: UserProfile = Depends(officer)) -> list[dict[str, Any]]:
    rows = rule_history(get_engine(), rule_id)
    if not rows:
        raise HTTPException(404, "We couldn't find that rule.")
    return [
        {"version": r.version, "data": r.data, "change_note": r.change_note, "created_by": r.created_by, "created_at": r.created_at}
        for r in rows
    ]


@router.get("/audit")
def read_audit(limit: int = 50, _: UserProfile = Depends(officer)) -> list[AuditEntry]:
    with Session(get_engine()) as session:
        return list(session.exec(select(AuditEntry).order_by(AuditEntry.at.desc()).limit(min(max(limit, 1), 200))).all())  # type: ignore[union-attr]


# ---- Replay a synthetic case -----------------------------------------------------------


@router.post("/replay")
async def replay(body: ReplayIn, profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Run a synthetic case's checks under the original rules and the current rules, side by side."""
    try:
        case = sample_case(body.case_id)
    except KeyError as exc:
        raise HTTPException(404, "Unknown sample case.") from exc
    try:
        docs = await case_documents(body.case_id)
    except GeminiNotConfigured as exc:
        raise HTTPException(503, "The AI service isn't set up on this server.") from exc
    except Exception as exc:
        logger.exception("Couldn't read sample case %s", body.case_id)
        raise HTTPException(503, "The AI service is busy. Try the re-run again in a minute.") from exc
    engine = get_engine()
    answers = case.get("answers", {})
    current_rules = active_rules(engine)
    titles = {r.id: r.title for r in current_rules}
    versions = {r.id: r.version for r in current_rules}
    service = case.get("service", "passport")
    before = evaluate_case(original_rules(engine), docs, answers, service)
    after = evaluate_case(current_rules, docs, answers, service)
    audit(engine, _actor(profile), "case.replay", body.case_id, "Re-ran synthetic case against current rules")

    def view(checks):
        return [c.model_dump(mode="json") | {"title": titles.get(c.rule_id, c.rule_id), "version": versions.get(c.rule_id)} for c in checks]

    return {
        "case_id": body.case_id,
        "label": case_label(body.case_id),
        "district": case.get("district"),
        "answers": answers,
        "before": view(before),
        "after": view(after),
    }


# ---- Agent traces (timings only, no citizen content) ------------------------------------


def _service_name(service_id: str) -> str:
    svc = load_services().get(service_id)
    return svc.name["en"] if svc else service_id.replace("_", " ").title()


@router.get("/traces")
def list_traces(_: UserProfile = Depends(officer)) -> list[dict[str, Any]]:
    with Session(get_engine()) as session:
        checks = session.exec(select(PreflightCheck).order_by(PreflightCheck.created_at.desc()).limit(40)).all()  # type: ignore[union-attr]
        conflicts = session.exec(select(Conflict).order_by(Conflict.created_at.desc()).limit(20)).all()  # type: ignore[union-attr]
    runs: list[dict[str, Any]] = []
    for c in checks:
        runs.append(
            {
                "id": c.id,
                "kind": "preflight",
                "label": f"{_service_name(c.service)} check · {c.district}",
                "created_at": c.created_at,
                "language": c.language,
                "steps": c.trace,
                "latency_ms": sum(s.get("latency_ms", 0) for s in c.trace),
                "tokens": sum(s.get("input_tokens", 0) + s.get("output_tokens", 0) for s in c.trace),
                "errors": sum(s.get("status") == "error" for s in c.trace),
            }
        )
    for c in conflicts:
        t = c.trace or {}
        runs.append(
            {
                "id": c.id,
                "kind": "policy",
                "label": f"Source comparison · {c.rule_id}",
                "created_at": c.created_at,
                "language": "en",
                "steps": [
                    {
                        "agent": "policy_conflict",
                        "model": t.get("model"),
                        "latency_ms": t.get("latency_ms", 0),
                        "input_tokens": t.get("input_tokens", 0),
                        "output_tokens": t.get("output_tokens", 0),
                        "status": "ok",
                        "detail": c.analysis.get("headline", ""),
                    }
                ],
                "latency_ms": t.get("latency_ms", 0),
                "tokens": t.get("input_tokens", 0) + t.get("output_tokens", 0),
                "errors": 0,
            }
        )

    def ts(r: dict[str, Any]) -> datetime:
        dt = r["created_at"]
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

    return sorted(runs, key=ts, reverse=True)


# ---- Demo -------------------------------------------------------------------------------


# ---- Office load forecast and source watcher ---------------------------------------------


@router.get("/forecast")
def office_forecast(district: str = "Colombo", _: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Expected check volume for the next 7 days in one district, from anonymous check events."""
    if district not in DISTRICTS:
        raise HTTPException(400, "Unknown district.")
    since = datetime.now(timezone.utc) - timedelta(days=35)
    with Session(get_engine()) as session:
        times = session.exec(
            select(FrictionEvent.created_at).where(FrictionEvent.district == district, FrictionEvent.created_at >= since)
        ).all()
    result = forecast(times)
    if result["basis_events"] < K_MIN:
        # Too few events to say anything without risking re-identification.
        return {"district": district, "suppressed": True, "k_min": K_MIN, "days": []}
    return {"district": district, "suppressed": False, "k_min": K_MIN} | result


@router.get("/watch")
def read_watch(_: UserProfile = Depends(officer)) -> dict[str, Any]:
    return watch_status(get_engine())


@router.post("/watch/run")
async def trigger_watch(live: bool = False, profile: UserProfile = Depends(officer)) -> dict[str, Any]:
    """Check the circulars feed now (and department pages if live), comparing anything new."""
    result = await run_watch(get_engine(), live=live, actor=_actor(profile))
    audit(get_engine(), _actor(profile), "watch.run", "sources", f"{len(result['new_circulars'])} new circular(s); pages checked: {len(result['pages'])}")
    return result


@router.post("/demo/reset", status_code=status.HTTP_204_NO_CONTENT)
def demo_reset(profile: UserProfile = Depends(officer)) -> None:
    """Put the Policy Mirror back to its starting state: original rules, no analyses."""
    engine = get_engine()
    reset_rules(engine)
    reset_watch(engine)
    with Session(engine) as session:
        for c in session.exec(select(Conflict)).all():
            session.delete(c)
        session.commit()
    audit(engine, _actor(profile), "demo.reset", "policy", "Rules back to v1; source comparisons cleared")
