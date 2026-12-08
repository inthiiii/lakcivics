from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field
from sqlmodel import Field as SQLField
from sqlmodel import SQLModel

from schemas.models import LanguageCode

Role = Literal["citizen", "officer"]


class UserProfile(SQLModel, table=True):
    """App profile for a Firebase user. Holds no documents or identity numbers."""

    uid: str = SQLField(primary_key=True, max_length=128)
    role: str = SQLField(default="citizen", max_length=16)
    language: str = SQLField(default="en", max_length=2)
    district: str | None = SQLField(default=None, max_length=80)
    display_name: str | None = SQLField(default=None, max_length=120)
    is_demo: bool = False
    created_at: datetime = SQLField(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = SQLField(default_factory=lambda: datetime.now(timezone.utc))


class ProfileIn(BaseModel):
    role: Role = "citizen"
    language: LanguageCode = "en"
    district: str | None = Field(default=None, max_length=80)
    invite_code: str | None = Field(default=None, max_length=64)


class DemoIn(BaseModel):
    role: Role = "citizen"
    language: LanguageCode = "en"


class ProfileOut(BaseModel):
    uid: str
    role: Role
    language: LanguageCode
    district: str | None
    display_name: str | None
    is_demo: bool


# Sri Lanka's 25 administrative districts (used to validate the optional district field).
DISTRICTS: tuple[str, ...] = (
    "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha",
    "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala",
    "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya",
    "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
)
