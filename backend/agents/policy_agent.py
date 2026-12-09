"""Policy Mirror agents: compare sources for a rule, and replay sample cases against rule versions."""

import json
from pathlib import Path
from typing import Any

from agents.document_agent import ALLOWED_EXTENSIONS, extract_documents_parallel
from app.config import get_settings
from app.gemini import GeminiUsage, generate_json_async
from schemas.models import CheckResult, ExtractedDocument, Rule, Source
from schemas.policy import ConflictAnalysis, Passage
from tools.checks import run_all_checks
from tools.retrieval import REPO_ROOT, filter_applicable_rules, load_sources
from tools.rule_store import KNOWN_DOCS

PASSAGES_PATH = REPO_ROOT / "data" / "sources" / "passages.json"
SAMPLES_DIR = REPO_ROOT / "data" / "synthetic"
EXTRACTION_CACHE = Path(__file__).resolve().parents[1] / ".cache" / "extractions"

CONFLICT_PROMPT = """You are a policy analyst helping a Sri Lankan government officer keep passport rules correct.
Compare the two official source passages below about ONE rule. Decide whether they conflict.

Rules for your answer:
- Quote exact phrases from the passages in quotes_a and quotes_b (copy them character for character).
- Say which passage is newer and whether it supersedes the other (date_note).
- Say whether both passages cover the same situation (scope_note). A difference in scope is not a conflict.
- If the newer passage should change the rule, fill proposed_change with ONLY the fields that should change.
  Always update excerpt (quote the newer passage) and action (what the citizen must now do) when the rule's
  facts change, for example a new amount, document or procedure.
- How the rules engine works: it checks that each document in required_docs was uploaded, and that each name in
  fields can be read from those documents. Anything done in person at the office (signing, attending) cannot be
  checked from documents: never put it in required_docs or fields; say it in action instead.
  If the newer passage says a document is no longer needed, set required_docs to the full current list
  without it (use [] when none remain) and set fields to [] or to the fields of the remaining documents.
  Changing only office_type is not enough in that case: the engine would still ask for the document.
  required_docs may only use these document types: {docs}.
  A condition uses answers: age (number), application_type ('first_time' or 'renewal'), name_changed,
  fee_ready, appointment_booked (true/false), e.g. "age < 16".
- If nothing should change, set proposed_change to null.
- You advise; the officer decides. Never invent facts that are not in the passages.

<CURRENT_RULE>
{rule}
</CURRENT_RULE>

<SOURCE_A title="{title_a}" published="{date_a}" scope="{scope_a}">
{text_a}
</SOURCE_A>

<SOURCE_B title="{title_b}" published="{date_b}" scope="{scope_b}">
{text_b}
</SOURCE_B>
"""


def load_passages() -> list[Passage]:
    """Published source passages, plus circulars the source watcher has picked up."""
    passages = [Passage.model_validate(p) for p in json.loads(PASSAGES_PATH.read_text(encoding="utf-8"))]
    from app.db import get_engine
    from tools.source_watcher import watcher_passages

    have = {p.id for p in passages}
    return passages + [p for p in watcher_passages(get_engine()) if p.id not in have]


def conflict_pairs(passages: list[Passage]) -> list[tuple[Passage, Passage]]:
    """For each rule with passages from different sources, pair the oldest with the newest."""
    by_rule: dict[str, list[Passage]] = {}
    for p in passages:
        by_rule.setdefault(p.rule_id, []).append(p)
    pairs = []
    for items in by_rule.values():
        items.sort(key=lambda p: p.effective_date)
        if len(items) >= 2 and items[0].source_id != items[-1].source_id:
            pairs.append((items[0], items[-1]))
    return pairs


async def analyze_conflict(rule: Rule, a: Passage, b: Passage) -> tuple[ConflictAnalysis, GeminiUsage]:
    sources: dict[str, Source] = load_sources()
    src_a, src_b = sources.get(a.source_id), sources.get(b.source_id)
    rule_view = rule.model_dump(include={"id", "title", "condition", "required_docs", "fields", "excerpt", "action", "office_type"})
    prompt = CONFLICT_PROMPT.format(
        docs=", ".join(sorted(KNOWN_DOCS)),
        rule=json.dumps(rule_view, ensure_ascii=False, indent=1),
        title_a=src_a.title if src_a else a.source_id,
        date_a=a.effective_date,
        scope_a=a.scope,
        text_a=a.text,
        title_b=src_b.title if src_b else b.source_id,
        date_b=b.effective_date,
        scope_b=b.scope,
        text_b=b.text,
    )
    analysis, usage = await generate_json_async(
        prompt_parts=[prompt], schema=ConflictAnalysis, model=get_settings().gemini_model_pro, thinking="medium"
    )
    # Keep only quotes that really appear in the passages, so highlights never invent text.
    analysis.quotes_a = [q for q in analysis.quotes_a if q and q in a.text]
    analysis.quotes_b = [q for q in analysis.quotes_b if q and q in b.text]
    return analysis, usage


# ---- Replay ------------------------------------------------------------------------------


def sample_case(case_id: str) -> dict[str, Any]:
    path = SAMPLES_DIR / case_id / "case.json"
    if not case_id.startswith("case_") or not path.is_file():
        raise KeyError(case_id)
    return json.loads(path.read_text(encoding="utf-8"))


def case_label(case_id: str) -> str:
    try:
        label = sample_case(case_id).get("label") or {}
    except KeyError:
        return case_id
    return label.get("en", case_id) if isinstance(label, dict) else str(label)


def sample_case_ids() -> list[str]:
    return sorted(p.name for p in SAMPLES_DIR.iterdir() if (p / "case.json").is_file())


async def case_documents(case_id: str) -> list[ExtractedDocument]:
    """Extract a synthetic case's documents once with Gemini, then reuse them for every replay."""
    cache = EXTRACTION_CACHE / f"{case_id}.json"
    if cache.is_file():
        return [ExtractedDocument.model_validate(d) for d in json.loads(cache.read_text(encoding="utf-8"))]
    docs_dir = SAMPLES_DIR / case_id / "documents"
    paths = sorted(p for p in docs_dir.iterdir() if p.suffix.lower() in ALLOWED_EXTENSIONS)
    docs, _ = await extract_documents_parallel(paths)
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps([d.model_dump(mode="json") for d in docs], indent=1), encoding="utf-8")
    return docs


def evaluate_case(
    rules: list[Rule], docs: list[ExtractedDocument], answers: dict[str, Any], service: str = "passport"
) -> list[CheckResult]:
    applicable = filter_applicable_rules(rules, service=service, answers=answers)
    return run_all_checks(applicable, docs, answers)


def cases_for_rule(rule: Rule) -> list[str]:
    """Sample cases where this rule applies, so the officer can see the change's effect."""
    out = []
    for case_id in sample_case_ids():
        case = sample_case(case_id)
        if filter_applicable_rules([rule], service=case.get("service", "passport"), answers=case.get("answers", {})):
            out.append(case_id)
    return out
