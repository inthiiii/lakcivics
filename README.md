# LakCivics

**Zero confusion. Zero wasted journeys.**

LakCivics checks a citizen's passport application before they leave home, and turns every failed check into
evidence that helps the office fix confusing rules. Built on Gemini and Google ADK for Google AI Kasthiram 2026
(Track 1: Government Digitalisation).

> Prototype. Not an official government service. All demo documents and cases are synthetic.

## What it does

**For citizens: Civic Preflight**

- Answer up to 5 questions (age, first passport or renewal, name change, fee, appointment) and upload the
  birth certificate, NIC and application form, or pick a sample case.
- Gemini reads each document and returns typed fields with the exact text it read them from.
- Plain-code checks compare the fields with the published rules. The AI never decides on its own whether
  a document passes. Every finding links to its official source.
- A report in English, Sinhala or Tamil: what to fix, what to double-check, and which offices to visit in
  which order, on a map.

**For officers: Policy Mirror**

- A friction dashboard: which rules fail most, by district. Districts with fewer than 5 events show no number.
- Gemini compares official sources for each rule side by side, quotes where they disagree, and notes
  date and scope differences.
- The officer approves, edits, rejects or sends back each recommendation. Approval creates a new rule version
  with an audit entry.
- Re-run a sample case against the original and the current rules to see a blocker cleared.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Next.js frontend"]
    C["Citizen app<br/>/app"]
    O["Officer portal<br/>/officer"]
    L["Landing page<br/>/"]
  end

  FB["Firebase Auth<br/>Google sign-in"]

  subgraph API["FastAPI backend"]
    direction TB
    subgraph ADK["Google ADK coordinator (SequentialAgent)"]
      direction TB
      P1["Document Intelligence<br/><i>Gemini: read documents</i>"]
      P2["Policy Retrieval<br/><i>Gemini embeddings</i>"]
      P3["Checks + Journey<br/><i>plain code + NetworkX</i>"]
      P4["Report Writer<br/><i>Gemini: EN / SI / TA</i>"]
      P1 & P2 --> P3 --> P4
    end
    PM["Policy Mirror<br/><i>Gemini: compare sources</i>"]
    RS[("Rule store<br/>versions + audit log")]
    FE[("Friction events<br/>district counts only")]
  end

  C -- "ID token + documents<br/>(SSE progress)" --> ADK
  C & O -. sign in .-> FB
  P3 -- reads active rules --> RS
  P3 -- anonymous blockers --> FE
  O -- dashboard --> FE
  O -- review + approve --> PM
  PM -- "approved change → v2" --> RS
```

The loop closes in the rule store: a citizen's failed check becomes friction data, the officer approves a fix,
and the next citizen is checked against the new rule version.

| Agent | Gemini does | Code does |
| --- | --- | --- |
| Coordinator | — | Runs the stages in order, stops on errors, writes the trace |
| Document Intelligence | Reads images, PDFs and text; returns typed fields, the text they came from, and a confidence | Validates the schema; missing values stay unknown, never guessed |
| Policy Retrieval | Embeds rules and documents to link evidence to rules | Loads the active rule versions; filters rules by the applicant's answers |
| Checks + Journey | — | Decides ready / must fix / double-check per rule; orders the trips with NetworkX |
| Report Writer | Writes the plain-language report in English, Sinhala or Tamil | — |
| Policy Mirror | Compares two official sources; proposes a rule change | Validates the change; only an officer can apply it; versions and logs it |

**Google AI used:** Gemini API via the `google-genai` SDK (structured JSON output for every result), Gemini
embeddings, Google Agent Development Kit, Firebase Authentication, Google AI Studio for prompt testing, and
Google Antigravity for Phases 0 and 1 of the build.

**Stack:** Next.js 16, React 19, Tailwind 4, shadcn/ui, Motion, MapLibre (OpenFreeMap tiles) · FastAPI,
SQLModel/SQLite, NetworkX, pytest.

## Responsible AI

| Risk | Safeguard |
| --- | --- |
| Personal data | Synthetic documents only; uploads are deleted after reading; friction events carry no identity; district counts below 5 are hidden |
| Made-up rules or fields | Rules come only from cited sources; schema validation; missing values stay unknown |
| AI decides a case | Pass or fail is plain code; Gemini only reads documents, writes reports and proposes changes |
| Mismatch treated as fraud | Mismatches are "double-check" with a neutral explanation |
| Unreviewed rule changes | Every change needs an officer's approval and is versioned in the audit log |
| API quota or outage | Bounded retries with a fallback model; if documents can't be read, the run stops with an error instead of reporting documents as missing |
| Prompt injection in documents | Document text is wrapped and treated as untrusted data |
| Misleading branding | No national emblem; "Prototype, not an official government service" on every page |

## Run locally

Requirements: Node 22+, [uv](https://docs.astral.sh/uv/), a Gemini API key from
[Google AI Studio](https://aistudio.google.com/), and a Firebase project with Google and Anonymous sign-in enabled.

```bash
cp backend/.env.example backend/.env        # add GEMINI_API_KEY and FIREBASE_PROJECT_ID
cd backend && uv sync && uv run uvicorn app.main:app --reload --port 8000
```

```bash
cp frontend/.env.example frontend/.env.local   # add the Firebase web config
cd frontend && npm install && npm run dev
```

Open http://localhost:3000. On the sign-in page, **Demo as citizen** or **Demo as officer** starts a demo
session without a Google account. Officer sign-up with Google needs `OFFICER_INVITE_CODE` set in `backend/.env`.

The first start seeds 4 weeks of synthetic friction events so the officer dashboard has data
(`DEMO_SEED=false` turns it off). **Reset demo** on the Policy Mirror page puts the rules back to version 1.

Check which Gemini models your key can use:

```bash
cd backend && uv run python -m scripts.list_models
```

## Tests

```bash
cd backend && uv run pytest
cd frontend && npx tsc --noEmit && npm run lint
```

## Benchmark

20 labelled synthetic cases (`data/synthetic/`, format in [its README](data/synthetic/README.md)) compare the
agent pipeline with a single Gemini prompt that gets the same rules and documents. Five cases are held back
from prompt tuning and reported separately.

```bash
cd backend
uv run python ../evaluation/benchmark.py --conflicts
```

Each case's result is saved in `evaluation/results/raw/` as soon as it finishes, so a run stopped by a quota
error picks up where it left off. Failed runs count against the numbers. `evaluation/results/evidence_review.csv`
lists every finding for the hand check of evidence validity.

### Results

Not run yet. The numbers will go here, as measured, including failures.

## Before publishing

```bash
./scripts/secret_scan.sh
```

Scans tracked files and the full git history for API keys, private keys and files that must never be committed.

## AI tools used to build it

Gemini API, Google ADK, Google AI Studio, Google Antigravity (Phases 0–1), and Claude Code as a coding assistant.
