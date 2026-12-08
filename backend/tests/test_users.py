import pytest
from fastapi.testclient import TestClient
from sqlmodel import create_engine

import app.users as users_module
from app import auth as auth_module
from app.auth import AuthUser
from app.config import get_settings
from app.main import app
from schemas.users import UserProfile  # noqa: F401


@pytest.fixture
def client(monkeypatch, tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    monkeypatch.setattr(users_module, "get_engine", lambda: engine)

    tokens = {
        "google-1": AuthUser(uid="u1", email="a@example.com", name="Nimali", provider="google.com"),
        "google-2": AuthUser(uid="u2", email="b@example.com", name="Kasun", provider="google.com"),
        "anon-1": AuthUser(uid="g1", email=None, name=None, provider="anonymous"),
    }

    def fake_verify(token: str) -> AuthUser:
        from fastapi import HTTPException

        if token not in tokens:
            raise HTTPException(401, "Your session expired. Sign in again.")
        return tokens[token]

    monkeypatch.setattr(auth_module, "verify_token", fake_verify)
    monkeypatch.setattr(get_settings(), "officer_invite_code", "LK-TEST")
    return TestClient(app)


def h(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_requires_sign_in(client):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers=h("bad")).status_code == 401


def test_new_user_has_no_profile_until_registered(client):
    assert client.get("/me", headers=h("google-1")).status_code == 404
    res = client.post("/me", headers=h("google-1"), json={"role": "citizen", "language": "si", "district": "Kandy"})
    assert res.status_code == 200
    body = res.json()
    assert body["role"] == "citizen" and body["language"] == "si" and body["display_name"] == "Nimali"
    assert client.get("/me", headers=h("google-1")).json()["district"] == "Kandy"


def test_unknown_district_rejected(client):
    res = client.post("/me", headers=h("google-1"), json={"district": "Atlantis"})
    assert res.status_code == 400


def test_officer_needs_valid_invite_code(client):
    bad = client.post("/me", headers=h("google-2"), json={"role": "officer", "invite_code": "nope"})
    assert bad.status_code == 403
    good = client.post("/me", headers=h("google-2"), json={"role": "officer", "invite_code": "LK-TEST"})
    assert good.status_code == 200 and good.json()["role"] == "officer"
    # An existing officer can update preferences without re-entering the code.
    again = client.post("/me", headers=h("google-2"), json={"role": "officer", "language": "ta"})
    assert again.status_code == 200 and again.json()["language"] == "ta"


def test_demo_is_for_guest_sessions_only(client):
    assert client.post("/me/demo", headers=h("google-1"), json={"role": "officer"}).status_code == 400
    res = client.post("/me/demo", headers=h("anon-1"), json={"role": "officer"})
    assert res.status_code == 200 and res.json()["is_demo"] is True and res.json()["role"] == "officer"
    # Guests can't turn themselves into full accounts.
    assert client.post("/me", headers=h("anon-1"), json={"role": "citizen"}).status_code == 403
