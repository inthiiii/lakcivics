"""Citizen pre-flight checks: run one with live progress (SSE), then list, read or delete them."""

import json
import logging
import uuid
from datetime import datetime
from typing import Any, AsyncIterator

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from agents.ask_agent import answer_question
from agents.coordinator import PIPELINE_STAGES, stream_preflight_inputs
from agents.document_agent import ALLOWED_EXTENSIONS
from agents.photo_agent import check_photo, photo_rules
from app.db import get_engine, record_friction_events
from app.gemini import GeminiNotConfigured
from app.uploads import read_uploads, temp_files
from app.users import require_role
from schemas.checks import (
    AskIn,
    CheckDetail,
    CheckFeedback,
    CheckSummary,
    FamilyMember,
    FeedbackIn,
    PreflightCheck,
    SampleCase,
)
from schemas.models import ExtractedDocument, LanguageCode
from schemas.users import DISTRICTS, UserProfile
from tools.form_fill import fill_form
from tools.offices import locate_journey
from tools.retrieval import REPO_ROOT
from tools.rule_store import active_rules
from tools.services import AnswerError, Service, clean_answers, get_service
from tools.visit import journey_estimate, visit_plan

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/checks", tags=["checks"])
citizen = require_role("citizen")

SAMPLES_DIR = REPO_ROOT / "data" / "synthetic"


def _service(service_id: str) -> Service:
    try:
        return get_service(service_id)
    except KeyError as exc:
        raise HTTPException(400, "Unknown service.") from exc


def _clean_answers(service: Service, raw: str) -> dict[str, Any]:
    """Accept only this service's questions, with the right types."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(400, "Your answers couldn't be read. Go back and try again.") from exc
    try:
        return clean_answers(service, data)
    except AnswerError as exc:
        raise HTTPException(400, str(exc)) from exc


def _case(case_id: str) -> dict[str, Any]:
    path = SAMPLES_DIR / case_id / "case.json"
    if not case_id.startswith("case_") or not path.is_file():
        raise HTTPException(400, "Unknown sample case.")
    return json.loads(path.read_text(encoding="utf-8"))


def _sample_files(case_id: str) -> list[tuple[str, bytes]]:
    _case(case_id)
    docs = SAMPLES_DIR / case_id / "documents"
    return [
        (p.suffix.lower(), p.read_bytes())
        for p in sorted(docs.iterdir())
        if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS
    ]


_DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y")


def document_expiries(docs: list[ExtractedDocument]) -> list[dict[str, Any]]:
    """Expiry dates the documents show, as {doc_type, expiry_date}. Unreadable dates are skipped."""
    out = []
    for doc in docs:
        for f in doc.fields:
            if f.name != "expiry_date" or not f.value or f.confidence < 0.5:
                continue
            for fmt in _DATE_FORMATS:
                try:
                    day = datetime.strptime(f.value.strip(), fmt).date()
                except ValueError:
                    continue
                out.append({"doc_type": doc.doc_type, "expiry_date": day.isoformat()})
                break
    return out


def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.get("/samples", response_model=list[SampleCase])
def list_samples(service: str = "passport", _: UserProfile = Depends(citizen)) -> list[SampleCase]:
    """Synthetic cases for one service that a demo user can run without uploading anything."""
    out = []
    for case_dir in sorted(SAMPLES_DIR.iterdir()):
        if not (case_dir / "case.json").is_file():
            continue
        case = _case(case_dir.name)
        if case.get("service", "passport") != service:
            continue
        label = case.get("label") or {}
        out.append(
            SampleCase(
                id=case_dir.name,
                label=label.get("en", case_dir.name) if isinstance(label, dict) else str(label),
                labels=label if isinstance(label, dict) else {},
                district=case.get("district", "Colombo"),
                answers=case.get("answers", {}),
                files=sorted(p.name for p in (case_dir / "documents").iterdir() if p.suffix.lower() in ALLOWED_EXTENSIONS),
            )
        )
    return out


@router.post("/run")
async def run_check(
    profile: UserProfile = Depends(citizen),
    language: LanguageCode = Form("en"),
    service: str = Form("passport"),
    answers: str = Form(...),
    district: str = Form(""),
    sample_case: str = Form(""),
    member_id: str = Form(""),
    files: list[UploadFile] = File(default_factory=list),
) -> StreamingResponse:
    """Run a passport pre-flight check and stream each agent's progress as Server-Sent Events.

    Events: `start` (stage names), `stage` (one per finished agent), `result` (saved check id),
    `error` (a message safe to show the citizen).
    """
    svc = _service(service)
    clean = _clean_answers(svc, answers)
    clean_district = district if district in DISTRICTS else (profile.district or "Colombo")
    if sample_case:
        if _case(sample_case).get("service", "passport") != svc.id:
            raise HTTPException(400, "That sample case is for a different service.")
        uploads = _sample_files(sample_case)
    else:
        uploads = await read_uploads(files)  # read now: uploads close once this handler returns
    if not uploads:
        raise HTTPException(400, "Add at least one document, or try a sample case.")

    if member_id:
        with Session(get_engine()) as session:
            member = session.get(FamilyMember, member_id)
            if member is None or member.uid != profile.uid:
                raise HTTPException(400, "Unknown family member.")

    check_id = uuid.uuid4().hex[:12]
    uid = profile.uid

    async def events() -> AsyncIterator[str]:
        yield _sse("start", {"stages": PIPELINE_STAGES})
        try:
            with temp_files(uploads) as paths:
                async for item in stream_preflight_inputs(
                    case_id=check_id,
                    service=svc.id,
                    answers=clean,
                    district=clean_district,
                    file_paths=paths,
                    language=language,
                ):
                    if item["type"] == "stage":
                        yield _sse("stage", {"agent": item["agent"], "traces": item["traces"]})
                    else:
                        report, trace, rules = item["report"], item["trace"], item["rules"]
                        expiries = document_expiries(item.get("documents", []))
                        # Sent to the browser only, for "Fill the form for me"; never stored here.
                        form = fill_form(svc.id, item.get("documents", []))
        except GeminiNotConfigured:
            yield _sse("error", {"message": "The AI service isn't set up on this server."})
            return
        except Exception:
            logger.exception("Pre-flight check %s failed", check_id)
            yield _sse("error", {"message": "The check couldn't finish. The AI service may be busy; try again in a minute."})
            return

        stops = locate_journey(clean_district, report.journey)
        record = PreflightCheck(
            id=check_id,
            uid=uid,
            service=svc.id,
            district=clean_district,
            language=language,
            readiness=report.readiness,
            blockers=sum(c.result == "blocker" for c in report.checks),
            reviews=sum(c.result == "review" for c in report.checks),
            trips_needed=report.trips_needed,
            answers=clean,
            report=report.model_dump(mode="json"),
            trace=[t.model_dump(mode="json") for t in trace],
            rules=[
                r.model_dump(mode="json", include={"id", "title", "excerpt", "source_id", "status", "version", "action", "office_type", "related_service"})
                for r in rules
            ],
            stops=[s.model_dump(mode="json") for s in stops],
            expiries=expiries,
            member_id=member_id or None,
        )
        with Session(get_engine()) as session:
            session.add(record)
            session.commit()
        try:
            record_friction_events(service=svc.id, district=clean_district, checks=report.checks)
        except Exception:
            logger.exception("Couldn't record anonymous friction events for %s", check_id)
        yield _sse("result", {"id": check_id, "form": form})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _member_names(uid: str, session: Session) -> dict[str, str]:
    return {m.id: m.name for m in session.exec(select(FamilyMember).where(FamilyMember.uid == uid)).all()}


@router.get("", response_model=list[CheckSummary])
def list_checks(member: str = "", profile: UserProfile = Depends(citizen)) -> list[dict[str, Any]]:
    """This citizen's checks, newest first. member: "me" for their own, or a family member's id."""
    with Session(get_engine()) as session:
        query = select(PreflightCheck).where(PreflightCheck.uid == profile.uid)
        if member == "me":
            query = query.where(PreflightCheck.member_id.is_(None))  # type: ignore[union-attr]
        elif member:
            query = query.where(PreflightCheck.member_id == member)
        rows = session.exec(query.order_by(PreflightCheck.created_at.desc()).limit(50)).all()  # type: ignore[union-attr]
        names = _member_names(profile.uid, session)
        return [r.model_dump() | {"member_name": names.get(r.member_id or "")} for r in rows]


def _own(check_id: str, uid: str, session: Session) -> PreflightCheck:
    row = session.get(PreflightCheck, check_id)
    if row is None or row.uid != uid:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that check.")
    return row


_IMAGE_MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


@router.get("/photo/rules")
def list_photo_rules(_: UserProfile = Depends(citizen)) -> list[dict[str, str]]:
    return photo_rules()


@router.post("/photo")
async def run_photo_check(
    profile: UserProfile = Depends(citizen),
    language: LanguageCode = Form("en"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    """Check one photo against the studio-photo rules. Advisory; the photo is never stored."""
    [(ext, data)] = await read_uploads([file])
    if ext not in _IMAGE_MIME:
        raise HTTPException(400, "Use a JPG, PNG or WEBP photo.")
    try:
        result, usage = await check_photo(data, _IMAGE_MIME[ext], language)
    except GeminiNotConfigured as exc:
        raise HTTPException(503, "The AI service isn't set up on this server.") from exc
    except Exception as exc:
        logger.exception("Photo check failed for %s", profile.uid)
        raise HTTPException(503, "The AI service may be busy. Try again in a minute.") from exc
    return result.model_dump() | {"model": usage.model, "latency_ms": usage.latency_ms}


@router.get("/expiries")
def list_expiries(profile: UserProfile = Depends(citizen)) -> list[dict[str, Any]]:
    """Every expiry date found in this citizen's checks, newest reading per document type."""
    with Session(get_engine()) as session:
        rows = session.exec(
            select(PreflightCheck).where(PreflightCheck.uid == profile.uid).order_by(PreflightCheck.created_at.desc())  # type: ignore[union-attr]
        ).all()
    seen: dict[str, dict[str, Any]] = {}
    for row in rows:
        for e in row.expiries or []:
            seen.setdefault(e["doc_type"], e | {"check_id": row.id})
    return sorted(seen.values(), key=lambda e: e["expiry_date"])


@router.get("/{check_id}", response_model=CheckDetail)
def read_check(check_id: str, profile: UserProfile = Depends(citizen)) -> dict[str, Any]:
    engine = get_engine()
    with Session(engine) as session:
        row = _own(check_id, profile.uid, session)
        data = row.model_dump(mode="json")
        data["member_name"] = _member_names(profile.uid, session).get(row.member_id or "")
    data["estimate"] = journey_estimate(row.service, row.stops)
    data["visit"] = visit_plan(row.stops)
    current = {r.id: r for r in active_rules(engine)}
    data["changed_rules"] = [
        {"id": r["id"], "title": current[r["id"]].title, "was": r.get("version", 1), "now": current[r["id"]].version}
        for r in row.rules
        if r["id"] in current and current[r["id"]].version > r.get("version", 1)
    ]
    return data


@router.delete("/{check_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_check(check_id: str, profile: UserProfile = Depends(citizen)) -> None:
    with Session(get_engine()) as session:
        session.delete(_own(check_id, profile.uid, session))
        session.commit()


@router.post("/{check_id}/ask")
async def ask_about_check(check_id: str, body: AskIn, profile: UserProfile = Depends(citizen)) -> dict[str, Any]:
    """Answer a question about this report from the report and its rules only. Nothing is stored."""
    with Session(get_engine()) as session:
        row = _own(check_id, profile.uid, session)
        report, rules, service = row.report, row.rules, row.service
    try:
        name = get_service(service).name.get("en", service)
    except KeyError:
        name = service
    try:
        answer, usage = await answer_question(body.question, body.language, name, report, rules)
    except GeminiNotConfigured as exc:
        raise HTTPException(503, "The AI service isn't set up on this server.") from exc
    except Exception as exc:
        logger.exception("Question about check %s failed", check_id)
        raise HTTPException(503, "The AI service may be busy. Try again in a minute.") from exc
    return answer.model_dump() | {"model": usage.model}


@router.post("/{check_id}/feedback")
def give_feedback(check_id: str, body: FeedbackIn, profile: UserProfile = Depends(citizen)) -> dict[str, Any]:
    """After the visit: did the checklist match what the office asked for? Stored without any user id."""
    with Session(get_engine()) as session:
        row = _own(check_id, profile.uid, session)
        if row.feedback:
            raise HTTPException(409, "You've already told us about this check. Thank you.")
        known = {r["id"] for r in row.rules}
        session.add(
            CheckFeedback(
                service=row.service,
                district=row.district,
                verdict=body.verdict,
                rule_ids=[r for r in body.rule_ids if r in known] if body.verdict == "different" else [],
                missing=body.missing if body.verdict == "different" else False,
                note=(body.note or "").strip()[:300] or None if body.verdict == "different" else None,
            )
        )
        row.feedback = body.verdict
        session.add(row)
        session.commit()
    return {"feedback": body.verdict}
