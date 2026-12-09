"""Services are data: data/services.json lists each service's questions, and data/rules has one
rules file per service. Adding a service means publishing those two pieces, not writing code."""

import json
from functools import lru_cache
from typing import Any, Literal

from pydantic import BaseModel, Field

from tools.retrieval import REPO_ROOT

SERVICES_PATH = REPO_ROOT / "data" / "services.json"

Text = dict[str, str]  # {"en": ..., "si": ..., "ta": ...}


class Option(BaseModel):
    value: str
    label: Text


class Question(BaseModel):
    id: str
    type: Literal["number", "bool", "choice"]
    label: Text
    hint: Text | None = None
    min: int | None = None
    max: int | None = None
    options: list[Option] = Field(default_factory=list)


class Service(BaseModel):
    id: str
    status: Literal["live", "draft"] = "draft"
    icon: str = "file"
    name: Text
    summary: Text
    department: str
    department_url: str
    questions: list[Question]


class AnswerError(ValueError):
    pass


@lru_cache
def load_services() -> dict[str, Service]:
    raw = json.loads(SERVICES_PATH.read_text(encoding="utf-8"))
    return {s["id"]: Service.model_validate(s) for s in raw}


def get_service(service_id: str) -> Service:
    services = load_services()
    if service_id not in services:
        raise KeyError(service_id)
    return services[service_id]


def clean_answers(service: Service, data: Any) -> dict[str, Any]:
    """Keep only this service's questions, with the right types. Every question must be answered."""
    if not isinstance(data, dict):
        raise AnswerError("Your answers couldn't be read. Go back and try again.")
    out: dict[str, Any] = {}
    for q in service.questions:
        val = data.get(q.id)
        if q.type == "number":
            if isinstance(val, int) and not isinstance(val, bool):
                lo = q.min if q.min is not None else 0
                hi = q.max if q.max is not None else 10_000
                if lo <= val <= hi:
                    out[q.id] = val
        elif q.type == "bool":
            if isinstance(val, bool):
                out[q.id] = val
        elif q.type == "choice":
            if val in {o.value for o in q.options}:
                out[q.id] = val
        if q.id not in out:
            raise AnswerError(f"Please answer: {q.label.get('en', q.id)}")
    return out
