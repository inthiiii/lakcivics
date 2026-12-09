import asyncio
from contextlib import asynccontextmanager
import json
import logging
import time
import uuid

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agents.coordinator import run_preflight_inputs
from app.config import get_settings
from app.db import get_engine, record_friction_events
from app.gemini import GeminiNotConfigured, get_client
from app.checks import router as checks_router
from app.family import router as family_router
from app.gemini import replay_mode
from app.officer_insights import router as insights_router
from app.public import router as public_router, v1 as public_v1
from app.officer import router as officer_router
from app.uploads import read_uploads, temp_files
from app.users import router as users_router
from schemas.models import LanguageCode, PreflightReport, TraceStep
from tools.offices import DISTRICT_CENTRES, PASSPORT_OFFICES
from tools.retrieval import load_rules
from tools.services import load_services

logger = logging.getLogger(__name__)

ALLOWED_SERVICES = set(load_services())
ALLOWED_LANGUAGES: set[str] = {"en", "si", "ta"}

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    from tools.demo_seed import seed_friction
    from tools.rule_store import seed_rules

    from tools.demo_seed import seed_service_friction
    from tools.source_watcher import run_watch

    engine = get_engine()
    seed_rules(engine)
    if settings.demo_seed:
        from tools.demo_seed import seed_feedback

        seeded = seed_friction(engine) + seed_service_friction(engine) + seed_feedback(engine)
        if seeded:
            logger.info("Seeded %d synthetic friction events for the demo", seeded)

    async def watch_loop() -> None:
        while True:
            await asyncio.sleep(settings.watch_interval_minutes * 60)
            try:
                await run_watch(engine)
            except Exception:
                logger.exception("Source watcher run failed")

    task = asyncio.create_task(watch_loop()) if settings.watch_interval_minutes > 0 else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="LakCivics API", version="0.1.0", lifespan=lifespan)
app.include_router(users_router)
app.include_router(checks_router)
app.include_router(officer_router)
app.include_router(insights_router)
app.include_router(family_router)
app.include_router(public_router)
app.include_router(public_v1)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Accept", "Authorization"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    if request.url.path not in ("/docs", "/redoc"):  # the API docs page loads Swagger UI from a CDN
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


@app.get("/services")
def services() -> list[dict]:
    """Every service the engine knows, with its questions and how many published rules it has."""
    counts: dict[str, int] = {}
    for rule in load_rules():
        counts[rule.service] = counts.get(rule.service, 0) + 1
    return [s.model_dump() | {"rule_count": counts.get(s.id, 0)} for s in load_services().values()]


@app.get("/offices")
def offices() -> dict:
    """Approximate office locations for the public map preview (illustrative, not an official directory)."""
    return {
        "passport_offices": [{"name": n, "lat": lat, "lng": lng} for n, lat, lng in PASSPORT_OFFICES],
        "district_offices": [{"district": d, "lat": lat, "lng": lng} for d, (lat, lng) in sorted(DISTRICT_CENTRES.items())],
    }


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "gemini_configured": bool(settings.gemini_api_key), "ai_replay": replay_mode()}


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

    uploads = await read_uploads(files)
    case_id = f"case-{uuid.uuid4().hex[:8]}"

    with temp_files(uploads) as saved_paths:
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
