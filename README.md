<p align="center">
  <img src="docs/logo.webp" alt="LakCivics: Zero confusion. Zero wasted journeys." width="420">
</p>

# LakCivics

**Zero confusion. Zero wasted journeys.**

LakCivics checks a citizen's application for a government service (passport, NIC, driving licence,
certificate copies, police clearance) before they leave home, and turns every failed check into evidence that
helps the office fix confusing rules. Built on Gemini and Google ADK for Google AI Kasthiram 2026
(Track 1: Government Digitalisation).

**Video:** [youtu.be/BuQUYXiCBzw](https://youtu.be/BuQUYXiCBzw), the teaser and the full demo in one video.

> Prototype. Not an official government service. All demo documents and cases are synthetic.

## What it does

**For citizens: Civic Preflight**

*Before you go*

- Pick a service: passport (live), or the preview services NIC, driving licence, birth or marriage
  certificate copy, and police clearance. Answer a few questions and upload your documents (PDF, image or
  text), or pick a sample case.
- Family checks: run checks for a child or parent (first name and relation only) and keep their reports apart.
- Cost and time before you start: draft fees and processing time for the service (`data/estimates.json`,
  marked DRAFT).
- Photo check: Gemini compares a photo with the studio-photo rules before the trip. Advice only; never stored.

*The check and the report*

- Gemini reads each document and returns typed fields with the exact text it read them from.
- Plain-code checks compare the fields with the published rules. The AI never decides on its own whether
  a document passes. Every finding links to its official source.
- A report in English, Sinhala or Tamil: what to fix, what to double-check, and which offices to visit in
  which order, on a map.
- Ask about my report: questions in English, Sinhala or Tamil, answered by Gemini from that report and its
  rule excerpts only, naming the rules it used. It can't change a result, and questions aren't saved.
- Read aloud (the browser's own Sinhala, Tamil or English voice) and a printable appointment-day checklist.
  If an officer changes a rule after the report was made, the report says so.

*Planning the visit*

- Office hours and holidays: typical opening days for each office on the journey, the next open day, and
  public holidays ahead, with Poya days worked out from the lunar cycle and marked approximate
  (`data/offices/hours.json`).
- Cost and time for the journey: trips, hours, travel distance and cost, plus the fee.
- Fill the form for me: the details read from the documents, laid out to copy onto the official form or print,
  with a warning where documents disagree. They are sent to the browser tab only and never stored on the server.

*After the visit*

- "Was this checklist right?": anonymous feedback on which items the office treated differently, stored
  without a user or report id.
- Expiry reminders: expiry dates read from past checks ("Your passport expires in 6 months"). Only the date
  and document type are kept. SMS reminders are on the roadmap.

*Throughout*: an accessibility menu (larger text, high contrast, reduced motion), a skip link and keyboard
support, and the whole app in English, Sinhala and Tamil.

**For officers: Policy Mirror**

*See where citizens get stuck*

- Friction dashboard: which rules fail most, by district, on a map. Districts with fewer than 5 events show
  no number.
- Impact: wasted trips avoided, hours and rupees saved (assumptions shown), citizens who fixed a problem
  before visiting, and the share of checklists citizens said were right.
- Citizen feedback: rules where many citizens said the office did something different, with recent comments.
- Office load forecast: expected checks per day for the next week in each district, from anonymous events
  (weekday average over 4 weeks times the recent trend).

*Fix the rule*

- Gemini compares official sources for each rule side by side, quotes where they disagree, and notes
  date and scope differences.
- The officer approves, edits, rejects or sends back each recommendation. Approval creates a new rule version
  with an audit entry.
- Re-run a sample case against the original and the current rules to see a blocker cleared.
- Source watcher: watches a circulars feed (`data/sources/feed.json`, standing in for a gazette feed) and the
  department websites in `data/sources/watch.json`. A new circular starts a Policy Mirror comparison on its
  own; a changed website is flagged for an officer.

*Tell people*

- Public notice: after approving, Gemini drafts a notice about the change in English, Sinhala and Tamil for
  the officer to review and copy. LakCivics never publishes it.
- Weekly digest: the week's blockers, open conflicts, citizen feedback and forecast as an email to preview,
  copy or download (`.eml`). LakCivics doesn't send email.

**For everyone**

- Accuracy page (`/accuracy`): the latest benchmark results, case by case, as measured.
- Public rules API (`/developers`, `GET /api/v1/...`): services, the rules in force with their sources, draft
  fees and holidays. Read-only, no sign-in, no personal data.

**Adding a service: publish rules, not code**

A department adds a service with data only:

1. Its questions in `data/services.json` (number, yes/no or choice, labelled in English, Sinhala and Tamil).
2. Its rules in `data/rules/<service>_rules.json`. Each rule names its source, condition, required documents,
   the office to visit and the action to take.
3. Sources in `data/sources/sources.json` and, for the demo, a sample case in `data/synthetic/`.

The server loads new rules on its next start as version 1, and officers version and audit them from there.
All rules outside the passport service are marked DRAFT until a department verifies them.

**Roadmap**

- Counter-staff view: the citizen shows a QR code of their report and the officer sees the checklist. Needs
  consent and privacy design first (one-time, expiring, citizen-controlled), so it is not built.
- SMS reminders for expiry dates and appointments.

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
Google Antigravity during the build (see [Built with Google Antigravity](#built-with-google-antigravity)).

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

When the Gemini free-tier quota runs out, calls fall back to Gemma through the same API key
(`GEMMA_MODEL`, slower) and then, if `OLLAMA_MODEL` is set, to a local Gemma in [Ollama](https://ollama.com)
(for example `ollama pull gemma3:12b`; local models can't read PDFs). `WATCH_INTERVAL_MINUTES` runs the
source watcher on a timer; by default it only runs when an officer clicks **Check sources now**.

**Demo replay** keeps a demo working without quota. Run the sample cases once with `AI_REPLAY=record`
(every AI answer is saved in `data/replay/`), then set `AI_REPLAY=replay`: saved answers are reused with
their recorded timings (capped at 4 seconds) and the trace marks them "replay". Anything not recorded is
called live and not saved. Record only synthetic sample cases, never real documents.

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

7 labelled synthetic cases (`data/synthetic/`, format in [its README](data/synthetic/README.md)) compare the
agent pipeline with a single Gemini prompt that gets the same rules and documents. They cover all five
services and all three languages: three passport cases (one clean, one with a missing document and a name
mismatch, one child without parent consent) and one each for NIC, driving licence, certificate copy and police
clearance. Cases marked `"split": "holdout"` are reported separately; none are held back yet, so every number
below comes from cases the prompts were tuned on.

```bash
cd backend
uv run python ../evaluation/benchmark.py --conflicts
```

Each case's result is saved in `evaluation/results/raw/` as soon as it finishes, so a run stopped by a quota
error picks up where it left off. Failed runs count against the numbers. `evaluation/results/evidence_review.csv`
lists every finding for the hand check of evidence validity.

### Results

Run on 10 December 2026, all 7 cases, as measured. Failed runs count as not correct.

| Metric | Agent pipeline | Single prompt |
| --- | --- | --- |
| Blocker precision | 100% | 75% |
| Blocker recall | 100% | 60% |
| Double-check precision | 100% | – |
| Double-check recall | 100% | 0% |
| Cases fully correct | 6 / 7 | 2 / 7 |
| Cases with a blocker caught before travel | 5 / 5 | 3 / 5 |
| Journeys in valid order | 5 / 5 | – (no journey) |
| Failed runs | 1 | 3 |
| Median latency | 52.1 s | 9.2 s |
| AI calls (successful runs) | 18 | 4 |
| Tokens (successful runs) | 24,321 | 6,393 |

Policy Mirror conflict detection: 2 of 3 labelled source pairs classified correctly.

Read these with care:

- **Small set.** Seven cases is enough to show the pipeline's shape, not to claim an accuracy rate.
- **Model.** The free-tier daily Gemini quota ran out during the run, so most calls fell back to Gemma 4 26B
  (`gemma-4-26b-a4b-it`), the next model in the chain. `summary.md` names the configured model, not the one
  that answered.
- **Failures.** All four failed runs were the model being overloaded or timing out (503 and timeout errors),
  not wrong answers. Each failed run was retried once. The single prompt failed more often because it asks for
  everything in one long response.
- **Speed.** The pipeline is slower because it reads each document separately and plans a journey; the single
  prompt does neither.

## Before publishing

```bash
./scripts/secret_scan.sh
```

Scans tracked files and the full git history for API keys, private keys and files that must never be committed.

## AI tools used to build it

Gemini API, Google ADK, Google AI Studio, Google Antigravity, and Claude Code as a coding assistant.

### Built with Google Antigravity

| | |
|---|---|
| ![The build brief in Antigravity's agent panel](docs/antigravity/step-1.webp) | ![The agent's task list](docs/antigravity/step-2.webp) |
| The brief given to the Antigravity agent | The agent's task list |
| ![The agent writing the document agent](docs/antigravity/step-3.webp) | ![The agent's summary with tests passing and sample cases in English, Sinhala and Tamil](docs/antigravity/step-4.webp) |
| Writing the document agent | Tests passing; sample cases run in English, Sinhala and Tamil |
