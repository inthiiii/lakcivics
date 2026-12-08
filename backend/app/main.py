import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.config import get_settings
from app.gemini import GeminiNotConfigured, get_client

settings = get_settings()

app = FastAPI(title="LakCivics API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
