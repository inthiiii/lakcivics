"""Source watcher: notice new circulars and start a Policy Mirror comparison on its own.

Two inputs:
- a circulars feed (data/sources/feed.json), standing in for a department's or the Government
  Printer's gazette feed. Each new item is compared at once against the rule it affects.
- department web pages (data/sources/watch.json). Only fetched when asked (live=True); a page whose
  content changed is flagged for an officer, because a page has no structured text to compare.
"""

import hashlib
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy.engine import Engine
from sqlmodel import Field, Session, SQLModel, select

from schemas.policy import Conflict, Passage
from tools.retrieval import REPO_ROOT, load_sources

logger = logging.getLogger(__name__)
FEED_PATH = REPO_ROOT / "data" / "sources" / "feed.json"
WATCH_PATH = REPO_ROOT / "data" / "sources" / "watch.json"


def _now() -> datetime:
    return datetime.now(timezone.utc)


class SeenCircular(SQLModel, table=True):
    id: str = Field(primary_key=True)
    rule_id: str
    source_id: str
    title: str
    url: str = ""
    published_at: str
    scope: str = ""
    text: str
    seen_at: datetime = Field(default_factory=_now)
    conflict_id: str | None = None
    status: str = "new"  # new, compared, no_conflict, failed


class PageSnapshot(SQLModel, table=True):
    url: str = Field(primary_key=True)
    name: str
    sha256: str = ""
    status: str = "unchecked"  # unchanged, changed, unreachable, first_seen
    checked_at: datetime | None = None
    changed_at: datetime | None = None


def load_feed() -> list[dict[str, Any]]:
    return json.loads(FEED_PATH.read_text(encoding="utf-8")) if FEED_PATH.is_file() else []


def load_watchlist() -> list[dict[str, str]]:
    return json.loads(WATCH_PATH.read_text(encoding="utf-8")) if WATCH_PATH.is_file() else []


def rule_passage(rule) -> Passage:
    """The rule's own published text, as the 'older source' in a comparison."""
    src = load_sources().get(rule.source_id)
    text = rule.excerpt.removeprefix("DRAFT:").strip()
    if rule.action:
        text += f" {rule.action}"
    return Passage(
        id=f"RULE-{rule.id}",
        rule_id=rule.id,
        source_id=rule.source_id,
        effective_date=src.published_date if src else "2024-01-01",
        scope="The rule as LakCivics currently publishes it",
        text=text,
    )


def watcher_passages(engine: Engine) -> list[Passage]:
    """Passages the watcher added: each seen circular, plus its rule's current text."""
    from tools.rule_store import active_rules

    with Session(engine) as session:
        seen = session.exec(select(SeenCircular)).all()
    if not seen:
        return []
    rules = {r.id: r for r in active_rules(engine)}
    out: list[Passage] = []
    for c in seen:
        out.append(Passage(id=c.id, rule_id=c.rule_id, source_id=c.source_id, effective_date=c.published_at, scope=c.scope, text=c.text))
        if c.rule_id in rules:
            out.append(rule_passage(rules[c.rule_id]))
    return out


async def _check_pages(engine: Engine) -> list[dict[str, Any]]:
    results = []
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers={"User-Agent": "LakCivics-source-watcher/0.1"}) as client:
        for page in load_watchlist():
            url = page["url"]
            try:
                resp = await client.get(url)
                resp.raise_for_status()
                digest = hashlib.sha256(resp.content).hexdigest()
                status = None
            except Exception:
                digest, status = "", "unreachable"
            with Session(engine) as session:
                snap = session.get(PageSnapshot, url) or PageSnapshot(url=url, name=page.get("name", url))
                if status is None:
                    if not snap.sha256:
                        status = "first_seen"
                    elif snap.sha256 != digest:
                        status = "changed"
                        snap.changed_at = _now()
                    else:
                        status = "unchanged"
                    snap.sha256 = digest
                snap.status = status
                snap.checked_at = _now()
                session.add(snap)
                session.commit()
            results.append({"url": url, "name": page.get("name", url), "status": status})
    return results


async def run_watch(engine: Engine, *, live: bool = False, actor: str = "source-watcher") -> dict[str, Any]:
    """Pick up new feed circulars and compare each with its rule. Optionally check department pages."""
    from agents.policy_agent import analyze_conflict
    from tools.rule_store import active_rules, audit

    rules = {r.id: r for r in active_rules(engine)}
    with Session(engine) as session:
        seen_ids = set(session.exec(select(SeenCircular.id)).all())
    new_items = [item for item in load_feed() if item["id"] not in seen_ids and item.get("rule_id") in rules]

    compared = []
    for item in new_items:
        rule = rules[item["rule_id"]]
        row = SeenCircular(
            id=item["id"],
            rule_id=rule.id,
            source_id=item["source_id"],
            title=item["title"],
            url=item.get("url", ""),
            published_at=item["published_at"],
            scope=item.get("scope", ""),
            text=item["text"],
        )
        older = rule_passage(rule)
        newer = Passage(id=row.id, rule_id=rule.id, source_id=row.source_id, effective_date=row.published_at, scope=row.scope, text=row.text)
        try:
            analysis, usage = await analyze_conflict(rule, older, newer)
        except Exception as exc:  # quota or network: keep the circular so the next run retries it
            logger.warning("Auto comparison for %s failed: %s", row.id, exc)
            compared.append({"id": row.id, "title": row.title, "rule_id": rule.id, "status": "failed"})
            continue
        with Session(engine, expire_on_commit=False) as session:
            conflict = Conflict(
                id=uuid.uuid4().hex[:10],
                rule_id=rule.id,
                rule_version=rule.version,
                passage_a=older.id,
                passage_b=newer.id,
                status="open" if analysis.has_conflict else "no_conflict",
                analysis=analysis.model_dump(mode="json"),
                trace=usage.model_dump(mode="json") | {"agent": "policy_conflict", "trigger": "source_watcher"},
            )
            row.conflict_id = conflict.id
            row.status = "compared" if analysis.has_conflict else "no_conflict"
            session.add(conflict)
            session.add(row)
            session.commit()
        audit(engine, actor, "watch.new_circular", rule.id, f"{row.id}: {row.title} → comparison {row.conflict_id}")
        compared.append({"id": row.id, "title": row.title, "rule_id": rule.id, "status": row.status, "conflict_id": row.conflict_id})

    pages = await _check_pages(engine) if live else []
    return {"checked_at": _now().isoformat(), "new_circulars": compared, "pages": pages}


def watch_status(engine: Engine) -> dict[str, Any]:
    with Session(engine) as session:
        seen = session.exec(select(SeenCircular).order_by(SeenCircular.seen_at.desc())).all()  # type: ignore[union-attr]
        pages = {p.url: p for p in session.exec(select(PageSnapshot)).all()}
    feed = load_feed()
    seen_ids = {s.id for s in seen}
    return {
        "feed_items": len(feed),
        "pending": [f["id"] for f in feed if f["id"] not in seen_ids],
        "circulars": [s.model_dump(mode="json", exclude={"text"}) for s in seen],
        "pages": [
            {"url": p["url"], "name": p.get("name", p["url"])}
            | (pages[p["url"]].model_dump(mode="json", include={"status", "checked_at", "changed_at"}) if p["url"] in pages else {"status": "unchecked"})
            for p in load_watchlist()
        ],
    }


def reset_watch(engine: Engine) -> None:
    with Session(engine) as session:
        for row in session.exec(select(SeenCircular)).all():
            session.delete(row)
        session.commit()
