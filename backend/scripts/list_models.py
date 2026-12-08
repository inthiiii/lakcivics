"""List the Gemini models this API key can use. Run: uv run python -m scripts.list_models"""

from app.gemini import get_client


def main() -> None:
    for model in get_client().models.list():
        actions = getattr(model, "supported_actions", None) or []
        if "generateContent" in actions or "embedContent" in actions:
            print(f"{model.name:55} {', '.join(actions)}")


if __name__ == "__main__":
    main()
