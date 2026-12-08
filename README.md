# LakCivics

**Zero confusion. Zero wasted journeys.**

LakCivics checks a citizen's passport application before they travel to a government office, and turns every failed check into evidence that helps officers fix confusing rules. Built with Gemini and Google ADK for Google AI Kasthiram 2026 (Track 1: Government Digitalisation).

> Prototype. Not an official government service. Demo data is synthetic.

## Structure

| Folder | Contents |
| --- | --- |
| `frontend/` | Next.js, Tailwind, shadcn/ui, Motion, MapLibre, Firebase Auth |
| `backend/` | FastAPI, Google ADK agents, Gemini API, NetworkX, SQLite |
| `data/` | Official sources, rules, offices, synthetic benchmark cases |
| `evaluation/` | Benchmark runner and results |
| `docs/` | Architecture diagram and screenshots |

## Run locally

Requirements: Node 22+, [uv](https://docs.astral.sh/uv/), a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

```bash
cp backend/.env.example backend/.env        # then add GEMINI_API_KEY
cd backend && uv sync && uv run uvicorn app.main:app --reload --port 8000
```

```bash
cp frontend/.env.example frontend/.env.local
cd frontend && npm install && npm run dev
```

Open http://localhost:3000.

Check which Gemini models your key can use:

```bash
cd backend && uv run python -m scripts.list_models
```

## Tests

```bash
cd backend && uv run pytest
```
