"""A citizen's saved pre-flight checks. Documents are never stored, only the report."""

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel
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
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class CheckSummary(BaseModel):
    id: str
    service: str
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
