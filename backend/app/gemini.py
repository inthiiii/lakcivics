import asyncio
from functools import lru_cache
import logging
import time
from typing import Any, TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

from app.config import get_settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

RETRYABLE_STATUS_CODES = {429, 503}
BACKOFF_SECONDS = (2, 4, 8)

_THINKING_LEVEL_MAP: dict[str, types.ThinkingLevel] = {
    "minimal": types.ThinkingLevel.MINIMAL,
    "low": types.ThinkingLevel.LOW,
    "medium": types.ThinkingLevel.MEDIUM,
    "high": types.ThinkingLevel.HIGH,
}


class GeminiNotConfigured(RuntimeError):
    pass


class GeminiUsage(BaseModel):
    """Usage metadata returned alongside structured Gemini outputs."""

    model: str
    latency_ms: int
    input_tokens: int = 0
    output_tokens: int = 0


@lru_cache
def get_client() -> genai.Client:
    key = get_settings().gemini_api_key
    if not key:
        raise GeminiNotConfigured("GEMINI_API_KEY is missing from backend/.env")
    return genai.Client(api_key=key)


def _is_retryable(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        if code in RETRYABLE_STATUS_CODES:
            return True
    msg = str(exc)
    return "429" in msg or "503" in msg


def _build_json_config(schema: type[BaseModel], thinking: str) -> types.GenerateContentConfig:
    level = _THINKING_LEVEL_MAP.get(thinking.lower(), types.ThinkingLevel.LOW)
    return types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=schema,
        thinking_config=types.ThinkingConfig(thinking_level=level),
    )


def _extract_usage(response: Any, model: str, latency_ms: int) -> GeminiUsage:
    meta = getattr(response, "usage_metadata", None)
    input_tokens = int(getattr(meta, "prompt_token_count", 0) or 0)
    output_tokens = int(getattr(meta, "candidates_token_count", 0) or 0)
    return GeminiUsage(
        model=model,
        latency_ms=latency_ms,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
    )


def _parse_response(response: Any, schema: type[T]) -> T:
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, schema):
        return parsed
    raw_text = (getattr(response, "text", None) or "").strip()
    return schema.model_validate_json(raw_text)


def generate_json(
    prompt_parts: Any,
    schema: type[T],
    model: str | None = None,
    thinking: str = "low",
) -> tuple[T, GeminiUsage]:
    """Call Gemini with structured JSON output, retries on 429/503, and fallback model."""
    settings = get_settings()
    primary_model = model or settings.gemini_model_fast
    fallback_model = settings.gemini_model_fallback
    client = get_client()
    config = _build_json_config(schema, thinking)

    last_exc: Exception | None = None
    for attempt in range(len(BACKOFF_SECONDS) + 1):
        started = time.perf_counter()
        try:
            response = client.models.generate_content(
                model=primary_model,
                contents=prompt_parts,
                config=config,
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            return _parse_response(response, schema), _extract_usage(
                response, primary_model, latency_ms
            )
        except Exception as exc:
            last_exc = exc
            if not _is_retryable(exc):
                raise
            if attempt < len(BACKOFF_SECONDS):
                delay = BACKOFF_SECONDS[attempt]
                logger.warning(
                    "Gemini %s returned retryable error (attempt %d); retrying in %ds",
                    primary_model,
                    attempt + 1,
                    delay,
                )
                time.sleep(delay)

    if fallback_model and fallback_model != primary_model:
        logger.warning(
            "Gemini %s exhausted retries; falling back to %s",
            primary_model,
            fallback_model,
        )
        started = time.perf_counter()
        response = client.models.generate_content(
            model=fallback_model,
            contents=prompt_parts,
            config=config,
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        return _parse_response(response, schema), _extract_usage(
            response, fallback_model, latency_ms
        )

    assert last_exc is not None
    raise last_exc


async def generate_json_async(
    prompt_parts: Any,
    schema: type[T],
    model: str | None = None,
    thinking: str = "low",
) -> tuple[T, GeminiUsage]:
    """Async counterpart to generate_json using client.aio for parallel execution."""
    settings = get_settings()
    primary_model = model or settings.gemini_model_fast
    fallback_model = settings.gemini_model_fallback
    client = get_client()
    config = _build_json_config(schema, thinking)

    last_exc: Exception | None = None
    for attempt in range(len(BACKOFF_SECONDS) + 1):
        started = time.perf_counter()
        try:
            response = await client.aio.models.generate_content(
                model=primary_model,
                contents=prompt_parts,
                config=config,
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            return _parse_response(response, schema), _extract_usage(
                response, primary_model, latency_ms
            )
        except Exception as exc:
            last_exc = exc
            if not _is_retryable(exc):
                raise
            if attempt < len(BACKOFF_SECONDS):
                delay = BACKOFF_SECONDS[attempt]
                logger.warning(
                    "Gemini %s returned retryable error (attempt %d); retrying in %ds",
                    primary_model,
                    attempt + 1,
                    delay,
                )
                await asyncio.sleep(delay)

    if fallback_model and fallback_model != primary_model:
        logger.warning(
            "Gemini %s exhausted retries; falling back to %s",
            primary_model,
            fallback_model,
        )
        started = time.perf_counter()
        response = await client.aio.models.generate_content(
            model=fallback_model,
            contents=prompt_parts,
            config=config,
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        return _parse_response(response, schema), _extract_usage(
            response, fallback_model, latency_ms
        )

    assert last_exc is not None
    raise last_exc


def embed(texts: list[str]) -> list[list[float]]:
    """Generate embeddings for a list of strings using gemini_model_embed."""
    if not texts:
        return []
    settings = get_settings()
    client = get_client()
    response = client.models.embed_content(
        model=settings.gemini_model_embed,
        contents=texts,
    )
    embeddings = getattr(response, "embeddings", None) or []
    return [list(item.values) for item in embeddings]
