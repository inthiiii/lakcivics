"""Public, read-only API: published rules for other apps, the accuracy report and landing-page facts.

No sign-in and no personal data. Everything here is either published rules (public information),
prototype estimates marked DRAFT, or benchmark results on synthetic cases.
"""

import json
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from app.db import get_engine
from tools.retrieval import REPO_ROOT, load_sources
from tools.rule_store import active_rules
from tools.services import load_services
from tools.visit import closures, service_estimate

router = APIRouter(tags=["public"])
v1 = APIRouter(prefix="/api/v1", tags=["public api v1"])

ACCURACY_PATH = REPO_ROOT / "evaluation" / "results" / "summary.json"
RULE_FIELDS = ("id", "title", "condition", "requirement_type", "required_docs", "office_type", "action", "excerpt", "status", "version", "related_service")


def _service_or_404(service_id: str):
    services = load_services()
    if service_id not in services:
        raise HTTPException(404, "Unknown service.")
    return services[service_id]


def _published_rules(service_id: str | None = None) -> list[Any]:
    return [r for r in active_rules(get_engine()) if service_id is None or r.service == service_id]


@v1.get("")
def index() -> dict[str, Any]:
    """What this API offers. Rules are DRAFT unless their status says verified."""
    return {
        "name": "LakCivics public rules API",
        "version": "1",
        "note": "Prototype. Not an official government service. Rules marked draft are not yet verified by a department.",
        "endpoints": [
            "GET /api/v1/services",
            "GET /api/v1/services/{service_id}",
            "GET /api/v1/services/{service_id}/rules",
            "GET /api/v1/services/{service_id}/estimate",
            "GET /api/v1/holidays?days=30",
        ],
    }


@v1.get("/services")
def list_services() -> list[dict[str, Any]]:
    counts: dict[str, int] = defaultdict(int)
    for r in _published_rules():
        counts[r.service] += 1
    return [
        {"id": s.id, "status": s.status, "name": s.name, "summary": s.summary, "department": s.department,
         "department_url": s.department_url, "rule_count": counts.get(s.id, 0)}
        for s in load_services().values()
    ]


@v1.get("/services/{service_id}")
def read_service(service_id: str) -> dict[str, Any]:
    """A service with the questions that decide which of its rules apply."""
    return _service_or_404(service_id).model_dump()


@v1.get("/services/{service_id}/rules")
def read_service_rules(service_id: str) -> dict[str, Any]:
    """The rules in force now for a service, each with its version and official source."""
    svc = _service_or_404(service_id)
    sources = load_sources()
    rules = []
    for r in _published_rules(service_id):
        src = sources.get(r.source_id)
        rules.append(
            {k: getattr(r, k) for k in RULE_FIELDS}
            | {"source": {"id": r.source_id, "title": src.title, "publisher": src.publisher, "url": src.url, "published_date": src.published_date} if src else {"id": r.source_id}}
        )
    return {"service": svc.id, "department": svc.department, "rules": rules}


@v1.get("/services/{service_id}/estimate")
def read_service_estimate(service_id: str) -> dict[str, Any]:
    """DRAFT fees and processing time for a service."""
    _service_or_404(service_id)
    est = service_estimate(service_id)
    if est is None:
        raise HTTPException(404, "No estimate for this service yet.")
    return est


@v1.get("/holidays")
def read_holidays(days: int = Query(30, ge=1, le=90)) -> list[dict[str, Any]]:
    """Public holidays in the next `days` days. Poya days are approximate."""
    today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    return closures(today, days)


@router.get("/accuracy")
def accuracy() -> dict[str, Any]:
    """The latest benchmark on the labelled synthetic cases, as measured (failed runs count against it)."""
    if not ACCURACY_PATH.is_file():
        return {"available": False}
    summary = json.loads(ACCURACY_PATH.read_text(encoding="utf-8"))
    labels = {}
    for path in sorted((REPO_ROOT / "data" / "synthetic").glob("case_*/case.json")):
        case = json.loads(path.read_text(encoding="utf-8"))
        label = case.get("label")
        labels[path.parent.name] = {"label": label if isinstance(label, dict) else {"en": str(label or path.parent.name)},
                                     "service": case.get("service", "passport")}
    return {"available": True, "summary": summary, "cases": labels}


@router.get("/stats/problem")
def problem_stats() -> dict[str, Any]:
    """Facts about the paperwork itself, counted from the published rules and sources."""
    from agents.policy_agent import conflict_pairs, load_passages

    rules = _published_rules()
    services = load_services()
    per_service = []
    for sid, svc in services.items():
        mine = [r for r in rules if r.service == sid]
        offices = sorted({r.office_type for r in mine if r.office_type != "online"})
        per_service.append(
            {
                "id": sid,
                "name": svc.name,
                "rules": len(mine),
                "documents": len({d for r in mine for d in r.required_docs}),
                "offices": len(offices),
                "office_types": offices,
            }
        )
    try:
        disagreements = len(conflict_pairs(load_passages()))
    except Exception:
        disagreements = None
    return {
        "services": len(services),
        "rules": len(rules),
        "draft_rules": sum(r.status == "draft" for r in rules),
        "documents": len({d for r in rules for d in r.required_docs}),
        "office_types": len({r.office_type for r in rules if r.office_type != "online"}),
        "with_prerequisites": sum(bool(r.prerequisites) for r in rules),
        "source_disagreements": disagreements,
        "languages": 3,
        "per_service": per_service,
        "as_of": date.today().isoformat(),
    }
