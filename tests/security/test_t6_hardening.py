from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.db.models import Base, DocChunk, Document, Tenant
from backend.tenancy.deletion import TenantRateLimiter


def test_security_headers_and_rate_limiter() -> None:
    client = TestClient(app)
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in resp.headers["Content-Security-Policy"]
    assert "X-Request-ID" in resp.headers

    limiter = TenantRateLimiter(max_rpm=2)
    assert limiter.check("t1")[0] is True
    assert limiter.check("t1")[0] is True
    allowed, retry_after = limiter.check("t1")
    assert allowed is False
    assert retry_after >= 1


def test_tenant_deletion_removes_rows_vectors_and_returns_receipt() -> None:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def _override_db() -> Any:
        with SessionLocal() as s:
            yield s

    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)
        r1 = client.post(
            "/v1/auth/signup",
            json={
                "agency_name": "DeleteMe Co",
                "email": "del@co.test",
                "password": "StrongPassword123!",
            },
        )
        r2 = client.post(
            "/v1/auth/verify",
            json={"verification_token": r1.json()["verification_token"]},
        )
        api_key = r2.json()["api_key"]
        ten_id = r2.json()["tenant_id"]

        r3 = client.post(
            "/v1/auth/login",
            json={"email": "del@co.test", "password": "StrongPassword123!"},
        )
        csrf = r3.json()["csrf_token"]

        client.post(
            "/v1/documents",
            data={"title": "Temp Doc"},
            files={"file": ("temp.txt", b"Temporary tenant data", "text/plain")},
            headers={"X-API-Key": api_key},
        )

        r_del = client.delete("/v1/tenant", headers={"X-CSRF-Token": csrf})
        assert r_del.status_code == 200
        receipt = r_del.json()
        assert receipt["status"] == "DELETED"
        assert receipt["tenant_id"] == ten_id
        assert receipt["deleted_rows"] >= 3
        assert len(receipt["receipt_hash"]) == 64

        with SessionLocal() as s:
            assert s.get(Tenant, ten_id).status == "DELETED"  # type: ignore[union-attr]
            assert s.scalars(select(Document).where(Document.tenant_id == ten_id)).all() == []
            assert s.scalars(select(DocChunk).where(DocChunk.tenant_id == ten_id)).all() == []
    finally:
        app.dependency_overrides.clear()
