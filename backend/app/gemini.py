import asyncio
from functools import lru_cache
import hashlib
import json
import logging
from pathlib import Path
import re
import time
from typing import Any, TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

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


# A model whose daily free quota is spent is skipped for a while instead of retried on every call.
_EXHAUSTED_UNTIL: dict[str, float] = {}
# One model call may take this long before we give up on it and try the next model.
CALL_TIMEOUT_SECONDS = 120
DAILY_QUOTA_SKIP_SECONDS = 15 * 60


def _is_daily_quota(exc: Exception) -> bool:
    msg = str(exc)
    return "429" in msg and ("PerDay" in msg or "per day" in msg.lower())


def model_chain(primary: str | None = None) -> list[str]:
    """Models to try in order: Gemini, Gemini fallback, Gemma via the API, then local Gemma (Ollama) if set."""
    s = get_settings()
    chain = [primary or s.gemini_model_fast, s.gemini_model_fallback, s.gemma_model]
    if s.ollama_model:
        chain.append(f"ollama:{s.ollama_model}")
    seen: list[str] = []
    for m in chain:
        if m and m not in seen:
            seen.append(m)
    return seen


def _config_for(model: str, schema: type[BaseModel], thinking: str) -> types.GenerateContentConfig:
    if model.startswith("gemma"):
        # Gemma takes structured output but not Gemini's thinking settings.
        return types.GenerateContentConfig(response_mime_type="application/json", response_schema=schema)
    return _build_json_config(schema, thinking)


def _ollama_payload(prompt_parts: Any) -> tuple[str, list[str]]:
    """Flatten prompt parts into text plus base64 images for Ollama. PDFs are not supported locally."""
    import base64

    parts = prompt_parts if isinstance(prompt_parts, list) else [prompt_parts]
    texts: list[str] = []
    images: list[str] = []
    for part in parts:
        if isinstance(part, str):
            texts.append(part)
            continue
        inline = getattr(part, "inline_data", None)
        text = getattr(part, "text", None)
        if inline is not None and inline.data:
            if not (inline.mime_type or "").startswith("image/"):
                raise ValueError(f"Local model can't read {inline.mime_type} files")
            images.append(base64.b64encode(inline.data).decode())
        elif text:
            texts.append(text)
    return "\n\n".join(texts), images


async def _ollama_generate(model: str, prompt_parts: Any, schema: type[T]) -> tuple[T, GeminiUsage]:
    import httpx

    text, images = _ollama_payload(prompt_parts)
    message: dict[str, Any] = {"role": "user", "content": text}
    if images:
        message["images"] = images
    started = time.perf_counter()
    async with httpx.AsyncClient(timeout=300) as http:
        res = await http.post(
            f"{get_settings().ollama_url}/api/chat",
            json={
                "model": model,
                "messages": [message],
                "format": schema.model_json_schema(),
                "stream": False,
                "options": {"temperature": 0},
            },
        )
        res.raise_for_status()
        body = res.json()
    latency_ms = int((time.perf_counter() - started) * 1000)
    parsed = schema.model_validate_json(body["message"]["content"])
    usage = GeminiUsage(
        model=f"ollama:{model}",
        latency_ms=latency_ms,
        input_tokens=int(body.get("prompt_eval_count") or 0),
        output_tokens=int(body.get("eval_count") or 0),
    )
    return parsed, usage


async def _call_api_model(model: str, prompt_parts: Any, schema: type[T], thinking: str) -> tuple[T, GeminiUsage]:
    """One API model with short backoff on temporary errors. Daily quota errors are raised at once."""
    client = get_client()
    config = _config_for(model, schema, thinking)
    for attempt in range(len(BACKOFF_SECONDS) + 1):
        started = time.perf_counter()
        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(model=model, contents=prompt_parts, config=config),
                timeout=CALL_TIMEOUT_SECONDS,
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            return _parse_response(response, schema), _extract_usage(response, model, latency_ms)
        except TimeoutError:
            raise  # a stuck model won't get faster on retry: move on to the next one
        except Exception as exc:
            if not _is_retryable(exc) or _is_daily_quota(exc) or attempt == len(BACKOFF_SECONDS):
                raise
            delay = BACKOFF_SECONDS[attempt]
            logger.warning("Gemini %s returned retryable error (attempt %d); retrying in %ds", model, attempt + 1, delay)
            await asyncio.sleep(delay)
    raise RuntimeError("unreachable")


# ---- Demo replay -------------------------------------------------------------------------
# Saved AI answers for the synthetic sample cases, so a demo still runs when the quota is spent.
REPLAY_DIR = Path(__file__).resolve().parents[2] / "data" / "replay"
REPLAY_MAX_DELAY_MS = 4000  # replay keeps each call's recorded timing, capped so demos stay quick
_RANDOM_ID = re.compile(r"\b[0-9a-f]{12,32}\b")


def replay_key(prompt_parts: Any, schema: type[BaseModel]) -> str:
    """A stable key for one request: the schema plus the prompt, with random ids (temp file names,
    check ids) blanked out and attached files reduced to a hash of their bytes."""
    h = hashlib.sha256(schema.__name__.encode())
    for part in prompt_parts if isinstance(prompt_parts, list) else [prompt_parts]:
        inline = getattr(part, "inline_data", None)
        if inline is not None and inline.data:
            h.update(hashlib.sha256(inline.data).digest())
            continue
        text = part if isinstance(part, str) else (getattr(part, "text", None) or str(part))
        h.update(_RANDOM_ID.sub("<id>", text).encode())
    return h.hexdigest()[:32]


def _replay_load(key: str, schema: type[T]) -> tuple[T, GeminiUsage] | None:
    path = REPLAY_DIR / f"{key}.json"
    if not path.is_file():
        return None
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        parsed = schema.model_validate(saved["output"])
    except (ValueError, KeyError, ValidationError):
        logger.warning("Replay file %s is unreadable; calling the AI instead", path.name)
        return None
    usage = GeminiUsage(
        model=f"{saved.get('model', 'gemini')} · replay",
        latency_ms=int(saved.get("latency_ms", 0)),
        input_tokens=int(saved.get("input_tokens", 0)),
        output_tokens=int(saved.get("output_tokens", 0)),
    )
    return parsed, usage


def _replay_save(key: str, schema: type[BaseModel], parsed: BaseModel, usage: GeminiUsage) -> None:
    REPLAY_DIR.mkdir(parents=True, exist_ok=True)
    body = {"schema": schema.__name__, "output": parsed.model_dump(mode="json")} | usage.model_dump()
    (REPLAY_DIR / f"{key}.json").write_text(json.dumps(body, ensure_ascii=False, indent=1), encoding="utf-8")


def replay_mode() -> str:
    mode = (get_settings().ai_replay or "off").strip().lower()
    return mode if mode in ("record", "replay") else "off"


async def generate_json_async(
    prompt_parts: Any,
    schema: type[T],
    model: str | None = None,
    thinking: str = "low",
) -> tuple[T, GeminiUsage]:
    """Structured JSON from the AI, through demo replay when it is on (see AI_REPLAY)."""
    mode = replay_mode()
    key = replay_key(prompt_parts, schema) if mode != "off" else ""
    if mode == "replay" and (hit := _replay_load(key, schema)):
        await asyncio.sleep(min(hit[1].latency_ms, REPLAY_MAX_DELAY_MS) / 1000)
        return hit
    parsed, usage = await _generate_live(prompt_parts, schema, model, thinking)
    if mode == "record":
        try:
            _replay_save(key, schema, parsed, usage)
        except OSError:
            logger.exception("Couldn't save a replay recording")
    return parsed, usage


async def _generate_live(
    prompt_parts: Any,
    schema: type[T],
    model: str | None = None,
    thinking: str = "low",
) -> tuple[T, GeminiUsage]:
    """Structured JSON from the first model in the chain that answers.

    Order: the requested Gemini model, the Gemini fallback, Gemma through the same API key
    (its own quota), then a local Gemma in Ollama when OLLAMA_MODEL is set. Non-quota errors
    (for example a bad request) stop at the model that raised them.
    """
    last_exc: Exception | None = None
    for name in model_chain(model):
        if _EXHAUSTED_UNTIL.get(name, 0) > time.time():
            continue
        try:
            if name.startswith("ollama:"):
                return await _ollama_generate(name.removeprefix("ollama:"), prompt_parts, schema)
            return await _call_api_model(name, prompt_parts, schema, thinking)
        except GeminiNotConfigured:
            raise
        except Exception as exc:
            last_exc = exc
            if _is_daily_quota(exc):
                _EXHAUSTED_UNTIL[name] = time.time() + DAILY_QUOTA_SKIP_SECONDS
            # Quota, overload, a malformed answer or a local-model problem: move on to the next model.
            if not (
                _is_retryable(exc)
                or isinstance(exc, (ValidationError, TimeoutError))
                or name.startswith("ollama:")
                or "Local model" in str(exc)
            ):
                raise
            logger.warning("Model %s unavailable (%s); trying the next one", name, str(exc)[:120])
    if last_exc is None:
        raise RuntimeError("No model available: every model's daily quota is spent")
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
