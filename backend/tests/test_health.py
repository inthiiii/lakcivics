from fastapi.testclient import TestClient

from app.main import app


def test_health() -> None:
    response = TestClient(app).get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_offices_is_public() -> None:
    body = TestClient(app).get("/offices").json()
    assert len(body["passport_offices"]) >= 5
    assert len(body["district_offices"]) == 25
