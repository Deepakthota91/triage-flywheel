from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import app as backend_app
from mock_telemetry.main import app as telemetry_app


def test_backend_healthz() -> None:
    client = TestClient(backend_app)
    resp = client.get("/healthz")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "backend"


def test_mock_telemetry_healthz() -> None:
    client = TestClient(telemetry_app)
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "mock_telemetry"}
