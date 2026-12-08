"""Citizen pre-flight checks: run one with live progress (SSE), then list, read or delete them."""

import json
import logging
import uuid
from typing import Any, AsyncIterator

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from agents.coordinator import PIPELINE_STAGES, stream_preflight_inputs
from agents.document_agent import ALLOWED_EXTENSIONS
from app.db import get_engine, record_friction_events
from app.gemini import GeminiNotConfigured
from app.uploads import read_uploads, temp_files
from app.users import require_role
from schemas.checks import CheckDetail, CheckSummary, PreflightCheck, SampleCase
from schemas.models import LanguageCode
from schemas.users import DISTRICTS, UserProfile
from tools.offices import locate_journey
from tools.retrieval import REPO_ROOT

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/checks", tags=["checks"])
citizen = require_role("citizen")

SAMPLES_DIR = REPO_ROOT / "data" / "synthetic"
SAMPLE_LABELS = {
    "case_01": "Adult, first passport, documents in order",
    "case_02": "Name changed after marriage",
    "case_03": "Child applicant",
}


def _clean_answers(raw: str) -> dict[str, Any]:
    """Accept only the known questions, with the right types."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(400, "Your answers couldn't be read. Go back and try again.") from exc
    if not isinstance(data, dict):
        raise HTTPException(400, "Your answers couldn't be read. Go back and try again.")
    out: dict[str, Any] = {}
    age = data.get("age")
    if isinstance(age, int) and not isinstance(age, bool) and 0 <= age <= 120:
        out["age"] = age
    if data.get("application_type") in ("first_time", "renewal"):
        out["application_type"] = data["application_type"]
    for key in ("name_changed", "fee_ready", "appointment_booked"):
        if isinstance(data.get(key), bool):
            out[key] = data[key]
    if "age" not in out or "application_type" not in out:
        raise HTTPException(400, "Tell us your age and whether this is a first passport or a renewal.")
    return out


def _sample_dir(case_id: str):
    if case_id not in SAMPLE_LABELS:
        raise HTTPException(400, "Unknown sample case.")
    return SAMPLES_DIR / case_id


def _sample_files(case_id: str) -> list[tuple[str, bytes]]:
    docs = _sample_dir(case_id) / "documents"
    return [
        (p.suffix.lower(), p.read_bytes())
        for p in sorted(docs.iterdir())
        if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS
    ]


def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.get("/samples", response_model=list[SampleCase])
def list_samples(_: UserProfile = Depends(citizen)) -> list[SampleCase]:
    """Synthetic cases a demo user can run without uploading anything."""
    out = []
    for case_id, label in SAMPLE_LABELS.items():
        case = json.loads((_sample_dir(case_id) / "case.json").read_text(encoding="utf-8"))
        docs = _sample_dir(case_id) / "documents"
        out.append(
            SampleCase(
                id=case_id,
                label=label,
                district=case.get("district", "Colombo"),
                answers=case.get("answers", {}),
                files=sorted(p.name for p in docs.iterdir() if p.suffix.lower() in ALLOWED_EXTENSIONS),
            )
        )
    return out


@router.post("/run")
async def run_check(
    profile: UserProfile = Depends(citizen),
    language: LanguageCode = Form("en"),
    answers: str = Form(...),
    district: str = Form(""),
    sample_case: str = Form(""),
    files: list[UploadFile] = File(default_factory=list),
) -> StreamingResponse:
    """Run a passport pre-flight check and stream each agent's progress as Server-Sent Events.

    Events: `start` (stage names), `stage` (one per finished agent), `result` (saved check id),
    `error` (a message safe to show the citizen).
    """
    clean = _clean_answers(answers)
    clean_district = district if district in DISTRICTS else (profile.district or "Colombo")
    if sample_case:
        uploads = _sample_files(sample_case)
    else:
        uploads = await read_uploads(files)  # read now: uploads close once this handler returns
    if not uploads:
        raise HTTPException(400, "Add at least one document, or try a sample case.")

    check_id = uuid.uuid4().hex[:12]
    uid = profile.uid

    async def events() -> AsyncIterator[str]:
        yield _sse("start", {"stages": PIPELINE_STAGES})
        try:
            with temp_files(uploads) as paths:
                async for item in stream_preflight_inputs(
                    case_id=check_id,
                    service="passport",
                    answers=clean,
                    district=clean_district,
                    file_paths=paths,
                    language=language,
                ):
                    if item["type"] == "stage":
                        yield _sse("stage", {"agent": item["agent"], "traces": item["traces"]})
                    else:
                        report, trace, rules = item["report"], item["trace"], item["rules"]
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
                r.model_dump(mode="json", include={"id", "title", "excerpt", "source_id", "status", "version", "action", "office_type"})
                for r in rules
            ],
            stops=[s.model_dump(mode="json") for s in stops],
        )
        with Session(get_engine()) as session:
            session.add(record)
            session.commit()
        try:
            record_friction_events(service="passport", district=clean_district, checks=report.checks)
        except Exception:
            logger.exception("Couldn't record anonymous friction events for %s", check_id)
        yield _sse("result", {"id": check_id})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("", response_model=list[CheckSummary])
def list_checks(profile: UserProfile = Depends(citizen)) -> list[PreflightCheck]:
    with Session(get_engine()) as session:
        rows = session.exec(
            select(PreflightCheck)
            .where(PreflightCheck.uid == profile.uid)
            .order_by(PreflightCheck.created_at.desc())  # type: ignore[union-attr]
            .limit(50)
        ).all()
    return list(rows)


def _own(check_id: str, uid: str, session: Session) -> PreflightCheck:
    row = session.get(PreflightCheck, check_id)
    if row is None or row.uid != uid:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that check.")
    return row


@router.get("/{check_id}", response_model=CheckDetail)
def read_check(check_id: str, profile: UserProfile = Depends(citizen)) -> PreflightCheck:
    with Session(get_engine()) as session:
        return _own(check_id, profile.uid, session)


@router.delete("/{check_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_check(check_id: str, profile: UserProfile = Depends(citizen)) -> None:
    with Session(get_engine()) as session:
        session.delete(_own(check_id, profile.uid, session))
        session.commit()
