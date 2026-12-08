from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Backend settings, read from backend/.env (never committed)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    gemini_api_key: str = ""
    # Model IDs are confirmed with scripts/list_models.py and can be changed in .env.
    gemini_model_fast: str = "gemini-3.5-flash"
    gemini_model_pro: str = "gemini-3.5-flash"
    gemini_model_fallback: str = "gemini-3.6-flash"
    gemini_model_embed: str = "gemini-embedding-001"

    frontend_origin: str = "http://localhost:3000"
    database_url: str = "sqlite:///./lakcivics.db"


@lru_cache
def get_settings() -> Settings:
    return Settings()
