from functools import lru_cache

from google import genai

from app.config import get_settings


class GeminiNotConfigured(RuntimeError):
    pass


@lru_cache
def get_client() -> genai.Client:
    key = get_settings().gemini_api_key
    if not key:
        raise GeminiNotConfigured("GEMINI_API_KEY is missing from backend/.env")
    return genai.Client(api_key=key)
