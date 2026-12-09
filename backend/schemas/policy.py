"""Policy Mirror tables: versioned rules, source conflicts, officer audit log and case replays."""

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import JSON, Column
from sqlmodel import Field as SQLField
from sqlmodel import SQLModel

from schemas.models import OfficeType

ConflictStatus = Literal["open", "approved", "rejected", "sent_back"]
Decision = Literal["approve", "reject", "send_back"]


def _now() -> datetime:
    return datetime.now(timezone.utc)


class RuleVersion(SQLModel, table=True):
    id: int | None = SQLField(default=None, primary_key=True)
    rule_id: str = SQLField(index=True)
    version: int
    data: dict[str, Any] = SQLField(sa_column=Column(JSON))
    change_note: str = ""
    created_by: str = "seed"
    created_at: datetime = SQLField(default_factory=_now)


class Conflict(SQLModel, table=True):
    id: str = SQLField(primary_key=True)
    rule_id: str = SQLField(index=True)
    rule_version: int
    passage_a: str
    passage_b: str
    status: str = "open"
    analysis: dict[str, Any] = SQLField(default_factory=dict, sa_column=Column(JSON))
    trace: dict[str, Any] = SQLField(default_factory=dict, sa_column=Column(JSON))
    review_note: str = ""
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    applied_version: int | None = None
    # Officer-reviewable public notice drafted from an approved change: {en|si|ta: {title, body}}.
    notice: dict[str, Any] | None = SQLField(default=None, sa_column=Column(JSON))
    created_at: datetime = SQLField(default_factory=_now)


class AuditEntry(SQLModel, table=True):
    id: int | None = SQLField(default=None, primary_key=True)
    at: datetime = SQLField(default_factory=_now, index=True)
    actor: str
    action: str
    target: str
    detail: str = ""


# ---- Gemini output for one conflict --------------------------------------------------


class Difference(BaseModel):
    aspect: str = Field(description="What differs, e.g. 'Consent document' or 'Fee amount'")
    source_a: str = Field(description="What the older source says, in a short phrase")
    source_b: str = Field(description="What the newer source says, in a short phrase")


class ProposedChange(BaseModel):
    """Only the rule fields that should change. Leave a field null to keep it."""

    title: str | None = None
    condition: str | None = None
    required_docs: list[str] | None = Field(
        default=None,
        description="The complete new list of documents. Use [] when no document is needed any more. null keeps the current list.",
    )
    fields: list[str] | None = Field(
        default=None,
        description="The complete new list of fields to read from documents. Use [] when none remain. null keeps the current list.",
    )
    excerpt: str | None = None
    action: str | None = None
    office_type: OfficeType | None = None


class ConflictAnalysis(BaseModel):
    has_conflict: bool
    headline: str = Field(description="One sentence an officer can scan, under 20 words")
    differences: list[Difference] = Field(default_factory=list)
    quotes_a: list[str] = Field(default_factory=list, description="Exact phrases copied from source A that conflict")
    quotes_b: list[str] = Field(default_factory=list, description="Exact phrases copied from source B that conflict")
    date_note: str = Field(description="Which source is newer and whether it supersedes the other")
    scope_note: str = Field(description="Whether both sources cover the same situation")
    recommendation: str = Field(description="What the officer should do and why, 2-3 sentences")
    proposed_change: ProposedChange | None = None
    confidence: Literal["high", "medium", "low"] = "medium"


# ---- API shapes ----------------------------------------------------------------------


class Passage(BaseModel):
    id: str
    rule_id: str
    source_id: str
    effective_date: str
    scope: str
    text: str


class ReviewIn(BaseModel):
    decision: Decision
    note: str = Field(default="", max_length=1000)
    proposed: ProposedChange | None = None
    mark_verified: bool = False


class ReplayIn(BaseModel):
    case_id: str
