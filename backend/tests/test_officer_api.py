import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select

import agents.policy_agent as policy_agent
import app.officer as officer_module
import app.users as users_module
from app import auth as auth_module
from app.auth import AuthUser
from app.main import app
from app.gemini import GeminiUsage
from schemas.models import ExtractedDocument, ExtractedField, FrictionEvent
from schemas.policy import ConflictAnalysis, ProposedChange
from schemas.users import UserProfile
from tools import rule_store
from tools.demo_seed import seed_friction


@pytest.fixture
def engine(tmp_path):
    eng = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    SQLModel.metadata.create_all(eng)
    return eng


@pytest.fixture
def client(monkeypatch, engine):
    for mod in (users_module, officer_module):
        monkeypatch.setattr(mod, "get_engine", lambda: engine)
    with Session(engine) as s:
        s.add(UserProfile(uid="o1", role="officer", language="en", display_name="Officer Nimal"))
        s.add(UserProfile(uid="c1", role="citizen", language="en"))
        s.commit()
    users = {u: AuthUser(uid=u, email=None, name=None, provider="google.com") for u in ("o1", "c1")}
    monkeypatch.setattr(auth_module, "verify_token", lambda t: users[t])

    async def fake_analyze(rule, a, b):
        is_consent = rule.id == "PP-DOC-05"
        return (
            ConflictAnalysis(
                has_conflict=is_consent,
                headline="Consent letter replaced by signing at the counter" if is_consent else "Different scope",
                quotes_a=["consent letter"],
                quotes_b=["not in the passage"],
                date_note="B is newer",
                scope_note="Same scope",
                recommendation="Update the rule.",
                proposed_change=ProposedChange(required_docs=["passport_application"], fields=[], office_type="passport_office")
                if is_consent
                else None,
            ),
            GeminiUsage(model="gemini-test", latency_ms=10),
        )

    async def fake_docs(case_id):
        return [
            ExtractedDocument(doc_type="birth_certificate", language_detected="en",
                              fields=[ExtractedField(name="full_name", value="Tharindu Demo Silva", confidence=0.99),
                                      ExtractedField(name="date_of_birth", value="2014-02-15", confidence=0.99)]),
            ExtractedDocument(doc_type="passport_application", language_detected="en",
                              fields=[ExtractedField(name="full_name", value="Tharindu Demo Silva", confidence=0.99),
                                      ExtractedField(name="date_of_birth", value="2014-02-15", confidence=0.99),
                                      ExtractedField(name="photo_studio_receipt_number", value="STUDIO-TEST-3003", confidence=0.99)]),
        ]

    monkeypatch.setattr(officer_module, "analyze_conflict", fake_analyze)
    monkeypatch.setattr(officer_module, "case_documents", fake_docs)
    return TestClient(app)


def h(uid):
    return {"Authorization": f"Bearer {uid}"}


def test_citizens_cannot_use_officer_api(client):
    assert client.get("/officer/summary", headers=h("c1")).status_code == 403
    assert client.post("/officer/conflicts/scan", headers=h("c1")).status_code == 403


def test_summary_hides_small_district_counts(client, engine):
    seed_friction(engine)
    data = client.get("/officer/summary", headers=h("o1")).json()
    by_name = {d["district"]: d for d in data["districts"]}
    assert by_name["Colombo"]["events"] >= 5
    assert by_name["Mullaitivu"]["events"] is None and by_name["Mullaitivu"]["top_rule"] is None
    assert all(r["total"] >= 5 for r in data["top_rules"])
    assert len(data["weekly_events"]) == 4


def test_approval_creates_version_and_clears_replayed_blocker(client, engine):
    def consent_check(result):
        return next(c for c in result if c["rule_id"] == "PP-DOC-05")

    before = client.post("/officer/replay", headers=h("o1"), json={"case_id": "case_03"}).json()
    assert consent_check(before["after"])["result"] == "blocker"

    scan = client.post("/officer/conflicts/scan", headers=h("o1")).json()
    assert scan["found"] == 1
    conflicts = client.get("/officer/conflicts", headers=h("o1")).json()
    consent = next(c for c in conflicts if c["rule_id"] == "PP-DOC-05")
    assert consent["status"] == "open"

    detail = client.get(f"/officer/conflicts/{consent['id']}", headers=h("o1")).json()
    assert len(detail["passages"]) == 2 and "case_03" in [c["id"] for c in detail["cases"]]
    assert detail["analysis"]["quotes_b"] == ["not in the passage"]  # stored as returned; the real agent filters

    done = client.post(
        f"/officer/conflicts/{consent['id']}/review",
        headers=h("o1"),
        json={"decision": "approve", "note": "Circular confirmed", "mark_verified": True},
    ).json()
    assert done["status"] == "approved" and done["applied_version"] == 2

    rules = {r["id"]: r for r in client.get("/officer/rules", headers=h("o1")).json()}
    assert rules["PP-DOC-05"]["version"] == 2 and rules["PP-DOC-05"]["status"] == "verified"
    assert rules["PP-DOC-05"]["changed_by"] == "Officer Nimal"

    after = client.post("/officer/replay", headers=h("o1"), json={"case_id": "case_03"}).json()
    assert consent_check(after["before"])["result"] == "blocker"
    assert consent_check(after["after"])["result"] == "ready"

    actions = [a["action"] for a in client.get("/officer/audit", headers=h("o1")).json()]
    assert "conflict.approve" in actions and "rule.version" in actions

    # second decision is refused; a rescan doesn't duplicate the analysed pair at the old version
    again = client.post(f"/officer/conflicts/{consent['id']}/review", headers=h("o1"), json={"decision": "reject"})
    assert again.status_code == 409


def test_send_back_needs_a_note_and_bad_changes_are_refused(client):
    client.post("/officer/conflicts/scan", headers=h("o1"))
    cid = next(c["id"] for c in client.get("/officer/conflicts", headers=h("o1")).json() if c["rule_id"] == "PP-DOC-05")
    assert client.post(f"/officer/conflicts/{cid}/review", headers=h("o1"), json={"decision": "send_back"}).status_code == 400
    bad = client.post(
        f"/officer/conflicts/{cid}/review",
        headers=h("o1"),
        json={"decision": "approve", "proposed": {"required_docs": ["selfie"]}},
    )
    assert bad.status_code == 400 and "Unknown document type" in bad.json()["detail"]
    bad_cond = client.post(
        f"/officer/conflicts/{cid}/review",
        headers=h("o1"),
        json={"decision": "approve", "proposed": {"condition": "age <<< 3"}},
    )
    assert bad_cond.status_code == 400


def test_demo_reset_restores_original_rules(client, engine):
    client.post("/officer/conflicts/scan", headers=h("o1"))
    cid = next(c["id"] for c in client.get("/officer/conflicts", headers=h("o1")).json() if c["rule_id"] == "PP-DOC-05")
    client.post(f"/officer/conflicts/{cid}/review", headers=h("o1"), json={"decision": "approve"})
    assert client.post("/officer/demo/reset", headers=h("o1")).status_code == 204
    assert {r.version for r in rule_store.active_rules(engine)} == {1}
    assert client.get("/officer/conflicts", headers=h("o1")).json() == []


def test_conflict_pairs_use_oldest_and_newest_source(monkeypatch):
    # Only the published passages: the local database may also hold circulars the watcher picked up.
    monkeypatch.setattr("tools.source_watcher.watcher_passages", lambda engine: [])
    pairs = policy_agent.conflict_pairs(policy_agent.load_passages())
    assert {a.rule_id for a, _ in pairs} == {"PP-DOC-05", "PP-FEE-01", "PP-DOC-02"}
    assert all(a.effective_date < b.effective_date for a, b in pairs)


def test_friction_seed_runs_once(engine):
    assert seed_friction(engine) > 0
    assert seed_friction(engine) == 0
    with Session(engine) as s:
        assert len(s.exec(select(FrictionEvent)).all()) > 0


def test_public_notice_only_after_approval(client, monkeypatch):
    from agents import notice_agent
    from agents.notice_agent import NoticeText, PublicNotice

    seen = {}

    async def fake_notice(service, before, after, passage, source_title):
        seen.update(service=service, before=before.version, after=after.version)
        text = NoticeText(title="Consent letter no longer needed", body="Parents now sign at the counter.")
        return PublicNotice(en=text, si=text, ta=text), GeminiUsage(model="gemini-test", latency_ms=5)

    monkeypatch.setattr(notice_agent, "draft_notice", fake_notice)
    client.post("/officer/conflicts/scan", headers=h("o1"))
    consent = next(c for c in client.get("/officer/conflicts", headers=h("o1")).json() if c["rule_id"] == "PP-DOC-05")
    assert client.post(f"/officer/conflicts/{consent['id']}/notice", headers=h("o1")).status_code == 409
    client.post(f"/officer/conflicts/{consent['id']}/review", headers=h("o1"), json={"decision": "approve", "note": "ok"})
    notice = client.post(f"/officer/conflicts/{consent['id']}/notice", headers=h("o1")).json()
    assert notice["en"]["title"].startswith("Consent") and notice["drafted_by"] == "Officer Nimal"
    assert seen == {"service": "Passport", "before": 1, "after": 2}
    assert client.get(f"/officer/conflicts/{consent['id']}", headers=h("o1")).json()["notice"]["si"]
    assert client.post(f"/officer/conflicts/{consent['id']}/notice", headers=h("c1")).status_code == 403
