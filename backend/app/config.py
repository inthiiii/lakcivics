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
    # Last resorts when the Gemini quota is spent: Gemma through the same API key (its own quota),
    # then a local Gemma in Ollama if OLLAMA_MODEL is set (e.g. "gemma3:12b"). Empty = skip.
    gemma_model: str = "gemma-4-26b-a4b-it"
    ollama_model: str = ""
    ollama_url: str = "http://localhost:11434"

    frontend_origin: str = "http://localhost:3000"
    database_url: str = "sqlite:///./lakcivics.db"

    # Firebase Authentication. Verifying ID tokens needs only the project ID
    # (Google's public signing keys are fetched automatically); no service account.
    firebase_project_id: str = ""
    # Officers register with this invite code. Empty = officer sign-up disabled.
    officer_invite_code: str = ""
    # Seed synthetic friction events into an empty database so the officer dashboard has data.
    demo_seed: bool = True
    # Minutes between automatic source-watcher runs; 0 = only when an officer clicks "Check sources".
    watch_interval_minutes: int = 0
    # Demo replay: "off"; "record" saves every AI answer to data/replay (use only with synthetic sample
    # cases); "replay" answers from saved recordings first and calls the AI live (without saving) on a miss.
    ai_replay: str = "off"


@lru_cache
def get_settings() -> Settings:
    return Settings()
