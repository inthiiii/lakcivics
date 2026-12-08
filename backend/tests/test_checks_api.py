import json

import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, create_engine

import app.checks as checks_module
import app.users as users_module
from app import auth as auth_module
from app.auth import AuthUser
from app.main import app
from schemas.models import CheckResult, JourneyStep, PreflightReport, Rule, TraceStep
from schemas.users import UserProfile
from tools.offices import locate_journey

ANSWERS = json.dumps({"age": 28, "application_type": "first_time", "name_changed": False, "fee_ready": True})


@pytest.fixture
def client(monkeypatch, tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    SQLModel.metadata.create_all(engine)
    monkeypatch.setattr(users_module, "get_engine", lambda: engine)
    monkeypatch.setattr(checks_module, "get_engine", lambda: engine)
    monkeypatch.setattr(checks_module, "record_friction_events", lambda **_: [])

    from sqlmodel import Session

    with Session(engine) as s:
        s.add(UserProfile(uid="c1", role="citizen", language="en", district="Kandy"))
        s.add(UserProfile(uid="c2", role="citizen", language="en", district="Colombo"))
        s.add(UserProfile(uid="o1", role="officer", language="en", district="Colombo"))
        s.commit()

    users = {t: AuthUser(uid=t, email=None, name=None, provider="google.com") for t in ("c1", "c2", "o1")}
    monkeypatch.setattr(auth_module, "verify_token", lambda token: users[token])

    async def fake_stream(**kwargs):
        yield {"type": "stage", "agent": "document_intelligence", "traces": [{"agent": "document_intelligence"}]}
        yield {
            "type": "result",
            "report": PreflightReport(
                case_id=kwargs["case_id"],
                language=kwargs["language"],
                summary="One thing is missing.",
                readiness=0.5,
                checks=[CheckResult(rule_id="PP-DOC-01", result="blocker", reason="No birth certificate")],
                journey=[JourneyStep(order=1, action="Get it", office_type="registrar")],
                trips_needed=1,
                disclaimer="Prototype",
            ),
            "trace": [TraceStep(agent="report_writer")],
            "rules": [
                Rule(
                    id="PP-DOC-01",
                    service="passport",
                    title="Birth certificate",
                    requirement_type="document",
                    source_id="SRC",
                    excerpt="DRAFT",
                )
            ],
        }

    monkeypatch.setattr(checks_module, "stream_preflight_inputs", fake_stream)
    return TestClient(app)


def h(uid: str) -> dict:
    return {"Authorization": f"Bearer {uid}"}


def run(client, uid="c1", **data):
    form = {"answers": ANSWERS, "language": "en", "sample_case": "case_01", **data}
    return client.post("/checks/run", headers=h(uid), data=form)


def test_run_streams_progress_and_saves_check(client):
    resp = run(client)
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")
    body = resp.text
    assert "event: start" in body and "event: stage" in body and "event: result" in body
    check_id = json.loads(body.split("event: result\ndata: ")[1].split("\n")[0])["id"]

    listed = client.get("/checks", headers=h("c1")).json()
    assert [c["id"] for c in listed] == [check_id]
    assert listed[0]["blockers"] == 1 and listed[0]["district"] == "Kandy"  # falls back to profile district

    detail = client.get(f"/checks/{check_id}", headers=h("c1")).json()
    assert detail["rules"][0]["title"] == "Birth certificate"
    assert detail["stops"][0]["office_type"] == "registrar" and detail["stops"][0]["lat"]


def test_checks_are_private_and_deletable(client):
    body = run(client).text
    check_id = json.loads(body.split("event: result\ndata: ")[1].split("\n")[0])["id"]
    assert client.get(f"/checks/{check_id}", headers=h("c2")).status_code == 404
    assert client.delete(f"/checks/{check_id}", headers=h("c2")).status_code == 404
    assert client.delete(f"/checks/{check_id}", headers=h("c1")).status_code == 204
    assert client.get("/checks", headers=h("c1")).json() == []


def test_officers_cannot_run_citizen_checks(client):
    assert run(client, uid="o1").status_code == 403


def test_rejects_bad_answers_unknown_sample_and_no_documents(client):
    assert run(client, answers="{not json").status_code == 400
    assert run(client, answers=json.dumps({"age": 28})).status_code == 400
    assert run(client, sample_case="../../etc").status_code == 400
    assert run(client, sample_case="").status_code == 400


def test_samples_list_synthetic_cases(client):
    samples = client.get("/checks/samples", headers=h("c1")).json()
    assert {s["id"] for s in samples} == {"case_01", "case_02", "case_03"}
    assert all(s["files"] for s in samples)


def test_passport_step_goes_to_nearest_regional_office():
    stops = locate_journey("Jaffna", [JourneyStep(order=1, action="Apply", office_type="passport_office")])
    assert "Vavuniya" in stops[0].name
    online = locate_journey("Colombo", [JourneyStep(order=1, action="Book", office_type="online")])
    assert online[0].lat is None
