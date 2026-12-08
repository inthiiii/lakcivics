import json
import logging
from pathlib import Path
import tempfile
import time
import uuid

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agents.coordinator import run_preflight_inputs
from agents.document_agent import ALLOWED_EXTENSIONS
from app.config import get_settings
from app.db import record_friction_events
from app.gemini import GeminiNotConfigured, get_client
from app.users import router as users_router
from schemas.models import LanguageCode, PreflightReport, TraceStep

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per file
MAX_UPLOAD_FILES = 10
ALLOWED_SERVICES = {"passport"}
ALLOWED_LANGUAGES: set[str] = {"en", "si", "ta"}

settings = get_settings()

app = FastAPI(title="LakCivics API", version="0.1.0")
app.include_router(users_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Accept", "Authorization"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


def _validate_magic_bytes(ext: str, data: bytes) -> bool:
    """Verify uploaded file content matches its declared extension."""
    if ext == ".pdf":
        return data.startswith(b"%PDF-")
    if ext == ".png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".txt":
        try:
            data.decode("utf-8")
            return True
        except UnicodeDecodeError:
            return False
    return False


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "gemini_configured": bool(settings.gemini_api_key)}


class PingResult(BaseModel):
    model: str
    reply: str
    latency_ms: int


@app.get("/ai/ping", response_model=PingResult)
def ai_ping() -> PingResult:
    """Smoke test: one real Gemini call in all three languages."""
    try:
        client = get_client()
    except GeminiNotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    started = time.perf_counter()
    response = client.models.generate_content(
        model=settings.gemini_model_fast,
        contents=(
            "Reply with one short line saying 'LakCivics is ready' in English, "
            "then in Sinhala, then in Tamil, separated by ' | '."
        ),
    )
    return PingResult(
        model=settings.gemini_model_fast,
        reply=(response.text or "").strip(),
        latency_ms=int((time.perf_counter() - started) * 1000),
    )


class PreflightResponse(BaseModel):
    report: PreflightReport
    trace: list[TraceStep]


# TODO(security): Phase 1 prototype runs locally without user authentication,
# rate limiting, antivirus scanning, or PDF/image CDR stripping. Add API
# authentication, rate limiting, and upload scanning before production deployment.
@app.post("/preflight", response_model=PreflightResponse)
async def preflight(
    language: LanguageCode = Form("en"),
    answers: str = Form("{}"),
    district: str = Form("Colombo"),
    service: str = Form("passport"),
    files: list[UploadFile] = File(default_factory=list),
) -> PreflightResponse:
    """Run the passport pre-flight check on uploaded documents and answers."""
    if language not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported language code.")
    if service not in ALLOWED_SERVICES:
        raise HTTPException(status_code=400, detail="Unsupported service.")

    clean_district = district.strip()[:80] or "Unknown"

    try:
        parsed_answers = json.loads(answers)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON in 'answers' field.") from exc
    if not isinstance(parsed_answers, dict):
        raise HTTPException(status_code=400, detail="'answers' must be a JSON object.")

    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"At most {MAX_UPLOAD_FILES} files may be uploaded per request.",
        )

    case_id = f"case-{uuid.uuid4().hex[:8]}"

    # Store uploads in an ephemeral temp directory outside the web root and delete immediately after.
    with tempfile.TemporaryDirectory(prefix="lakcivics_upload_") as tmp_dir:
        tmp_root = Path(tmp_dir).resolve()
        saved_paths: list[Path] = []

        for upload in files:
            raw_name = Path(upload.filename or "").name
            ext = Path(raw_name).suffix.lower()
            if ext not in ALLOWED_EXTENSIONS:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unsupported file type: {ext or 'unknown'}",
                )

            data = await upload.read(MAX_UPLOAD_BYTES + 1)
            if len(data) > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Uploaded file exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit.",
                )
            if not _validate_magic_bytes(ext, data):
                raise HTTPException(
                    status_code=400,
                    detail="Uploaded file content does not match its file extension.",
                )

            # Use a random UUID filename so user-supplied filenames never touch the filesystem.
            dest = (tmp_root / f"{uuid.uuid4().hex}{ext}").resolve()
            if not str(dest).startswith(str(tmp_root) + "/"):
                raise HTTPException(status_code=400, detail="Invalid upload destination.")
            dest.write_bytes(data)
            saved_paths.append(dest)

        try:
            report, trace = await run_preflight_inputs(
                case_id=case_id,
                service=service,
                answers=parsed_answers,
                district=clean_district,
                file_paths=saved_paths,
                language=language,
            )
        except GeminiNotConfigured as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except Exception as exc:
            logger.exception("Preflight pipeline failed for case %s", case_id)
            raise HTTPException(
                status_code=500, detail="Preflight check failed due to an internal error."
            ) from exc

    try:
        record_friction_events(
            service=service,
            district=clean_district,
            checks=report.checks,
        )
    except Exception:
        logger.exception("Failed to record anonymous friction events for case %s", case_id)

    return PreflightResponse(report=report, trace=trace)
