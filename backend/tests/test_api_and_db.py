from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select

from app.db import record_friction_events
from app.main import app
from schemas.models import CheckResult, FrictionEvent, PreflightReport, TraceStep


def test_record_friction_events_anonymous_sqlite() -> None:
    engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(engine)

    checks = [
        CheckResult(rule_id="PP-DOC-01", result="ready", reason="ok"),
        CheckResult(rule_id="PP-DOC-07", result="blocker", reason="missing marriage cert"),
        CheckResult(rule_id="PP-MATCH-01", result="review", reason="initials"),
    ]
    saved = record_friction_events(
        service="passport",
        district="Kandy",
        checks=checks,
        engine=engine,
    )
    assert len(saved) == 2

    with Session(engine) as session:
        rows = list(session.exec(select(FrictionEvent)).all())
    assert len(rows) == 2
    assert {(r.rule_id, r.blocker_type, r.district) for r in rows} == {
        ("PP-DOC-07", "blocker", "Kandy"),
        ("PP-MATCH-01", "review", "Kandy"),
    }


def test_preflight_api_rejects_bad_uploads_and_sets_security_headers() -> None:
    client = TestClient(app)

    # Disallowed extension
    resp = client.post(
        "/preflight",
        data={"language": "en", "answers": "{}", "district": "Colombo"},
        files=[("files", ("evil.exe", b"MZ...", "application/octet-stream"))],
    )
    assert resp.status_code == 400
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Cache-Control"] == "no-store"

    # Magic-byte mismatch (.pdf without %PDF- header)
    resp_magic = client.post(
        "/preflight",
        data={"language": "en", "answers": "{}", "district": "Colombo"},
        files=[("files", ("fake.pdf", b"not a pdf", "application/pdf"))],
    )
    assert resp_magic.status_code == 400

    # Invalid JSON in answers
    resp_json = client.post(
        "/preflight",
        data={"language": "en", "answers": "{bad json", "district": "Colombo"},
    )
    assert resp_json.status_code == 400


def test_preflight_api_happy_path_cleans_up_temp_files() -> None:
    seen_paths: list[Path] = []
    fake_report = PreflightReport(
        case_id="case-test",
        language="en",
        summary="All checks ready.",
        readiness=1.0,
        checks=[CheckResult(rule_id="PP-DOC-01", result="ready", reason="ok", evidence=["SRC-DIE-01"])],
        journey=[],
        trips_needed=0,
        unknowns=[],
        disclaimer="Advisory only; draft rules are unverified.",
    )
    fake_trace = [TraceStep(agent="document_intelligence", model="gemini-3.5-flash", latency_ms=10, status="ok")]

    async def fake_runner(**kwargs):
        seen_paths.extend(kwargs["file_paths"])
        for p in kwargs["file_paths"]:
            assert p.exists()
        return fake_report, fake_trace

    with (
        patch("app.main.run_preflight_inputs", new=AsyncMock(side_effect=fake_runner)),
        patch("app.main.record_friction_events", return_value=[]),
    ):
        client = TestClient(app)
        resp = client.post(
            "/preflight",
            data={"language": "en", "answers": '{"age": 28}', "district": "Colombo"},
            files=[("files", ("../traversal/birth_certificate.txt", b"Full Name: Nimal", "text/plain"))],
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["report"]["readiness"] == 1.0
    assert len(body["trace"]) == 1
    assert len(seen_paths) == 1
    # Temp upload file must be deleted immediately after request completes
    assert not seen_paths[0].exists()
    # Original traversal filename was never used
    assert "traversal" not in str(seen_paths[0])
