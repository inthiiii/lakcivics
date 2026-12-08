from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field
from sqlmodel import Field as SQLField
from sqlmodel import SQLModel

RequirementType = Literal["document", "field_match", "validity", "fee", "appointment"]
RuleStatus = Literal["draft", "verified"]
DocType = Literal[
    "birth_certificate",
    "nic",
    "passport_application",
    "old_passport",
    "other",
]
CheckOutcome = Literal["ready", "blocker", "review", "unknown"]
OfficeType = Literal[
    "grama_niladhari",
    "divisional_secretariat",
    "registrar",
    "passport_office",
    "online",
]
LanguageCode = Literal["en", "si", "ta"]


class Rule(BaseModel):
    id: str
    service: str
    title: str
    condition: str = "always"
    requirement_type: RequirementType
    required_docs: list[str] = Field(default_factory=list)
    fields: list[str] = Field(default_factory=list)
    source_id: str
    excerpt: str
    status: RuleStatus = "draft"
    version: int = 1
    prerequisites: list[str] = Field(default_factory=list)
    office_type: OfficeType = "passport_office"
    action: str = ""


class Source(BaseModel):
    id: str
    title: str
    url: str
    publisher: str
    published_date: str
    retrieved_date: str


class ExtractedField(BaseModel):
    name: str
    value: str | None = None
    evidence_text: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)


class ExtractedDocument(BaseModel):
    doc_type: DocType
    language_detected: str
    fields: list[ExtractedField] = Field(default_factory=list)
    issues: list[str] = Field(default_factory=list)
    source_filename: str | None = None


class CheckResult(BaseModel):
    rule_id: str
    result: CheckOutcome
    reason: str
    evidence: list[str] = Field(default_factory=list)


class JourneyStep(BaseModel):
    order: int
    action: str
    office_type: OfficeType
    rule_ids: list[str] = Field(default_factory=list)
    prerequisites: list[str] = Field(default_factory=list)


class JourneyPlan(BaseModel):
    steps: list[JourneyStep] = Field(default_factory=list)
    trips_needed: int = 0
    error: str | None = None


class PreflightReport(BaseModel):
    case_id: str
    language: LanguageCode
    summary: str
    readiness: float = Field(ge=0.0, le=1.0)
    readiness_label: str = "checklist completion"
    checks: list[CheckResult] = Field(default_factory=list)
    journey: list[JourneyStep] = Field(default_factory=list)
    trips_needed: int = 0
    unknowns: list[str] = Field(default_factory=list)
    disclaimer: str


class TraceStep(BaseModel):
    agent: str
    model: str | None = None
    latency_ms: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    status: Literal["ok", "error", "skipped"] = "ok"
    detail: str | None = None


class FrictionEvent(SQLModel, table=True):
    """Anonymous friction telemetry; never stores user identity."""

    id: int | None = SQLField(default=None, primary_key=True)
    service: str
    blocker_type: str
    rule_id: str
    district: str
    created_at: datetime = SQLField(default_factory=lambda: datetime.now(timezone.utc))
