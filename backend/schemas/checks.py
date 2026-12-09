"""A citizen's saved pre-flight checks. Documents are never stored, only the report."""

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field as PField
from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel

from schemas.models import LanguageCode


class PreflightCheck(SQLModel, table=True):
    id: str = Field(primary_key=True)
    uid: str = Field(index=True)
    service: str = "passport"
    district: str
    language: str
    readiness: float = 0.0
    blockers: int = 0
    reviews: int = 0
    trips_needed: int = 0
    answers: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    report: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    trace: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    rules: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    stops: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    # Only the type and expiry date of documents that have one, for reminders. Never the document itself.
    expiries: list[dict[str, Any]] | None = Field(default=None, sa_column=Column(JSON))
    # A family member this check was run for (None = the account holder).
    member_id: str | None = Field(default=None, index=True)
    # "right" or "different" once the citizen has said whether the checklist matched the office.
    feedback: str | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FamilyMember(SQLModel, table=True):
    """Someone a citizen runs checks for, such as a child or parent. Only a first name and relation."""

    id: str = Field(primary_key=True)
    uid: str = Field(index=True)
    name: str = Field(max_length=40)
    relation: str = Field(max_length=20)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


RELATIONS = ("child", "parent", "spouse", "sibling", "other")


class FamilyMemberIn(BaseModel):
    name: str = PField(min_length=1, max_length=40)
    relation: str = PField(pattern="^(child|parent|spouse|sibling|other)$")


class CheckFeedback(SQLModel, table=True):
    """Anonymous: whether a checklist matched what the office asked for. No user or check id."""

    id: int | None = Field(default=None, primary_key=True)
    service: str = Field(index=True)
    district: str
    verdict: str  # "right" | "different"
    rule_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    missing: bool = False  # the office asked for something not on the list
    note: str | None = Field(default=None, max_length=300)
    synthetic: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FeedbackIn(BaseModel):
    verdict: str = PField(pattern="^(right|different)$")
    rule_ids: list[str] = PField(default_factory=list, max_length=20)
    missing: bool = False
    note: str | None = PField(default=None, max_length=300)


class AskIn(BaseModel):
    question: str = PField(min_length=2, max_length=300)
    language: LanguageCode = "en"


class CheckSummary(BaseModel):
    id: str
    service: str
    member_id: str | None = None
    member_name: str | None = None
    feedback: str | None = None
    district: str
    language: LanguageCode
    readiness: float
    blockers: int
    reviews: int
    trips_needed: int
    created_at: datetime


class CheckDetail(CheckSummary):
    # Rules an officer changed after this report was made: {id, title, was, now}.
    changed_rules: list[dict[str, Any]] = []
    estimate: dict[str, Any] | None = None
    visit: dict[str, Any] | None = None
    expiries: list[dict[str, Any]] | None = None
    answers: dict[str, Any]
    report: dict[str, Any]
    trace: list[dict[str, Any]]
    rules: list[dict[str, Any]]
    stops: list[dict[str, Any]]


class SampleCase(BaseModel):
    id: str
    label: str
    labels: dict[str, str] = {}
    district: str
    answers: dict[str, Any]
    files: list[str]
