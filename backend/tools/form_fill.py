"""Copy details read from the documents onto a service's application form.

The result goes to the citizen's browser only (see app/checks.py); the server never stores it.
When documents disagree on a detail, every reading is returned so the citizen can choose.
"""

import json
from functools import lru_cache
from typing import Any

from schemas.models import ExtractedDocument
from tools.retrieval import REPO_ROOT

FORMS_PATH = REPO_ROOT / "data" / "forms.json"
MIN_CONFIDENCE = 0.5


@lru_cache
def load_forms() -> dict[str, Any]:
    return json.loads(FORMS_PATH.read_text(encoding="utf-8"))


def _same(a: str, b: str) -> bool:
    return " ".join(a.lower().replace(".", " ").split()) == " ".join(b.lower().replace(".", " ").split())


def fill_form(service: str, docs: list[ExtractedDocument]) -> list[dict[str, Any]]:
    forms = load_forms()
    wanted = forms["services"].get(service, [])
    rank = {t: i for i, t in enumerate(forms["prefer"])}
    ordered = sorted(docs, key=lambda d: rank.get(d.doc_type, len(rank)))
    out = []
    for name in wanted:
        readings: list[dict[str, Any]] = []
        for doc in ordered:
            for f in doc.fields:
                if f.name == name and f.value and f.confidence >= MIN_CONFIDENCE:
                    if not any(_same(r["value"], f.value) for r in readings):
                        readings.append({"value": f.value, "doc_type": doc.doc_type, "confidence": round(f.confidence, 2)})
        out.append(
            {
                "field": name,
                "label": forms["labels"].get(name, {"en": name}),
                "value": readings[0]["value"] if readings else None,
                "doc_type": readings[0]["doc_type"] if readings else None,
                "alternatives": readings[1:],
            }
        )
    return out
