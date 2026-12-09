"""Draft a public notice in English, Sinhala and Tamil from an officer-approved rule change.

The officer reviews and edits the draft before anything is published; LakCivics never posts it."""

import json
from typing import Any

from pydantic import BaseModel, Field

from app.config import get_settings
from app.gemini import GeminiUsage, generate_json_async
from schemas.models import Rule


class NoticeText(BaseModel):
    title: str = Field(description="Under 12 words")
    body: str = Field(description="80 to 140 words, plain language, what changed, who it affects, what to do, from when")


class PublicNotice(BaseModel):
    en: NoticeText
    si: NoticeText = Field(description="Sinhala, written naturally, not word-for-word")
    ta: NoticeText = Field(description="Tamil, written naturally, not word-for-word")


PROMPT = """Write a short public notice for citizens about a change to a Sri Lankan government service requirement.
It will be reviewed by an officer before publication. Write it in English, Sinhala and Tamil.

RULES FOR THE NOTICE:
- Say plainly what changed, who it affects, what they need to bring or do now, and from when (use the source date).
- Use only facts given below. Don't invent fees, dates, office names or phone numbers.
- Keep official document and office names in their official form.
- Neutral, helpful tone. No emblem, no signature, no claims that it is an official gazette.
- End the body with: "Check your documents with LakCivics before your visit." (translated).

SERVICE: {service}
RULE BEFORE (v{v_before}):
{before}

RULE AFTER (v{v_after}):
{after}

NEWER SOURCE ({source_title}, effective {effective_date}):
{passage}
"""


async def draft_notice(
    service: str, before: Rule, after: Rule, passage: dict[str, Any], source_title: str
) -> tuple[PublicNotice, GeminiUsage]:
    keep = {"title", "condition", "required_docs", "fields", "action", "office_type"}
    prompt = PROMPT.format(
        service=service,
        v_before=before.version,
        before=json.dumps(before.model_dump(include=keep), ensure_ascii=False, indent=1),
        v_after=after.version,
        after=json.dumps(after.model_dump(include=keep), ensure_ascii=False, indent=1),
        source_title=source_title,
        effective_date=passage.get("effective_date", ""),
        passage=passage.get("text", ""),
    )
    return await generate_json_async(prompt_parts=[prompt], schema=PublicNotice, model=get_settings().gemini_model_fast)
