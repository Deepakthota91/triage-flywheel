from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.auth.passwords import hash_password
from backend.core.rag import HybridRetriever
from backend.db.models import (
    ApiKey,
    Base,
    Customer,
    Escalation,
    Runbook,
    Ticket,
    User,
)


def _setup_app_with_sqlite() -> Any:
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
    return SessionLocal


def _signup_verify_login(
    client: TestClient, agency: str, email: str, password: str
) -> dict[str, Any]:
    r1 = client.post(
        "/v1/auth/signup",
        json={"agency_name": agency, "email": email, "password": password},
    )
    assert r1.status_code == 201
    vtok = r1.json()["verification_token"]

    r2 = client.post("/v1/auth/verify", json={"verification_token": vtok})
    assert r2.status_code == 200
    api_key = r2.json()["api_key"]
    key_id = r2.json()["api_key_id"]
    tenant_id = r2.json()["tenant_id"]

    r3 = client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r3.status_code == 200
    csrf = r3.json()["csrf_token"]
    return {
        "tenant_id": tenant_id,
        "api_key": api_key,
        "key_id": key_id,
        "csrf": csrf,
        "cookies": dict(r3.cookies),
    }


def test_secrets_hashed_key_rotation_revocation_and_lockout() -> None:
    SessionLocal = _setup_app_with_sqlite()
    try:
        client = TestClient(app)
        info = _signup_verify_login(client, "Alpha Agency", "admin@alpha.test", "StrongPass123!")

        # 1. No plaintext password or API key stored in DB
        with SessionLocal() as s:
            u = s.scalars(select(User).where(User.email == "admin@alpha.test")).first()
            assert u is not None
            assert u.password_hash.startswith("$argon2id$")
            assert "StrongPass123!" not in u.password_hash

            k = s.get(ApiKey, info["key_id"])
            assert k is not None
            assert k.key_hash != info["api_key"]
            assert info["api_key"].startswith(k.prefix)

        # 2. API key works on /v1/runbooks GET, but CANNOT perform staff actions (Key != login)
        anon_client = TestClient(app)
        assert (
            anon_client.get("/v1/runbooks", headers={"X-API-Key": info["api_key"]}).status_code
            == 200
        )
        assert (
            anon_client.post(
                f"/v1/keys/{info['key_id']}/rotate",
                headers={"X-API-Key": info["api_key"]},
            ).status_code
            == 401
        )

        # 3. Admin session + CSRF rotates key; old works during grace, fails after revoke
        r_rot = client.post(
            f"/v1/keys/{info['key_id']}/rotate",
            headers={"X-CSRF-Token": info["csrf"]},
            cookies=info["cookies"],
        )
        assert r_rot.status_code == 200
        new_key = r_rot.json()["api_key"]
        assert client.get("/v1/runbooks", headers={"X-API-Key": info["api_key"]}).status_code == 200
        assert client.get("/v1/runbooks", headers={"X-API-Key": new_key}).status_code == 200

        r_rev = client.post(
            f"/v1/keys/{info['key_id']}/revoke",
            headers={"X-CSRF-Token": info["csrf"]},
            cookies=info["cookies"],
        )
        assert r_rev.status_code == 200
        assert client.get("/v1/runbooks", headers={"X-API-Key": info["api_key"]}).status_code == 401

        # 4. Login throttling: 5 bad attempts -> locked
        for _ in range(5):
            r_bad = client.post(
                "/v1/auth/login",
                json={"email": "admin@alpha.test", "password": "WrongPassword!"},
            )
            assert r_bad.status_code == 401
        r_locked = client.post(
            "/v1/auth/login",
            json={"email": "admin@alpha.test", "password": "StrongPass123!"},
        )
        assert r_locked.status_code == 401
        assert "locked" in r_locked.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_cross_tenant_isolation_idor_404_and_rbac_matrix() -> None:
    SessionLocal = _setup_app_with_sqlite()
    try:
        client = TestClient(app)
        ten_a = _signup_verify_login(client, "Agency A", "admin@a.test", "StrongPass123!")
        ten_b = _signup_verify_login(client, "Agency B", "admin@b.test", "StrongPass123!")

        with SessionLocal() as s:
            # Seed escalation and runbook in B, plus RESOLVER & VIEWER users in A
            s.add(Customer(id="c_b", tenant_id=ten_b["tenant_id"], name="CB", sla_class="GOLD"))
            s.add(
                Ticket(
                    id="t_b",
                    tenant_id=ten_b["tenant_id"],
                    customer_id="c_b",
                    subject="B secret",
                    body="Secret B",
                )
            )
            s.add(
                Escalation(
                    id="esc_b",
                    tenant_id=ten_b["tenant_id"],
                    ticket_id="t_b",
                    reason="HARD_TIER",
                    packet_json={"incident_summary": "Tenant B confidential"},
                    sla_deadline=datetime.now(UTC) + timedelta(hours=1),
                )
            )
            s.add(
                Runbook(
                    id="rb_b",
                    tenant_id=ten_b["tenant_id"],
                    title="Tenant B Runbook",
                    trigger_signature="secret_b",
                    steps_json=["Step 1"],
                )
            )
            s.add(
                User(
                    id="usr_res_a",
                    tenant_id=ten_a["tenant_id"],
                    email="resolver@a.test",
                    password_hash=hash_password("StrongPass123!"),
                    role="RESOLVER",
                    email_verified_at=datetime.now(UTC),
                    active=True,
                )
            )
            s.add(
                User(
                    id="usr_view_a",
                    tenant_id=ten_a["tenant_id"],
                    email="viewer@a.test",
                    password_hash=hash_password("StrongPass123!"),
                    role="VIEWER",
                    email_verified_at=datetime.now(UTC),
                    active=True,
                )
            )
            s.add(Customer(id="c_a", tenant_id=ten_a["tenant_id"], name="CA", sla_class="GOLD"))
            s.add(
                Ticket(
                    id="t_a",
                    tenant_id=ten_a["tenant_id"],
                    customer_id="c_a",
                    subject="A ticket",
                    body="Body A",
                )
            )
            s.add(
                Escalation(
                    id="esc_a",
                    tenant_id=ten_a["tenant_id"],
                    ticket_id="t_a",
                    reason="HARD_TIER",
                    packet_json={"incident_summary": "Tenant A issue"},
                    sla_deadline=datetime.now(UTC) + timedelta(hours=1),
                )
            )
            s.commit()

        # 1. Cross-tenant isolation: A sees 0 items from B; IDOR on B's IDs returns 404
        r_list_a = client.get("/v1/escalations", headers={"X-API-Key": ten_a["api_key"]})
        assert r_list_a.status_code == 200
        assert [i["id"] for i in r_list_a.json()["items"]] == ["esc_a"]

        r_idor_esc = client.post(
            "/v1/escalations/esc_b/claim",
            json={"engineer": "hacker", "tenant_id": ten_b["tenant_id"]},
            headers={"X-CSRF-Token": ten_a["csrf"]},
            cookies=ten_a["cookies"],
        )
        assert r_idor_esc.status_code == 404

        r_idor_rb = client.post(
            "/v1/runbooks/rb_b/approve",
            headers={"X-CSRF-Token": ten_a["csrf"]},
            cookies=ten_a["cookies"],
        )
        assert r_idor_rb.status_code == 404

        # 2. RBAC matrix: VIEWER cannot claim; RESOLVER can claim but cannot approve runbook
        r_v_login = client.post(
            "/v1/auth/login",
            json={"email": "viewer@a.test", "password": "StrongPass123!"},
        )
        assert (
            client.post(
                "/v1/escalations/esc_a/claim",
                json={"engineer": "viewer"},
                headers={"X-CSRF-Token": r_v_login.json()["csrf_token"]},
                cookies=dict(r_v_login.cookies),
            ).status_code
            == 403
        )

        r_r_login = client.post(
            "/v1/auth/login",
            json={"email": "resolver@a.test", "password": "StrongPass123!"},
        )
        assert (
            client.post(
                "/v1/escalations/esc_a/claim",
                json={"engineer": "resolver"},
                headers={"X-CSRF-Token": r_r_login.json()["csrf_token"]},
                cookies=dict(r_r_login.cookies),
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/v1/runbooks/rb_b/approve",
                headers={"X-CSRF-Token": r_r_login.json()["csrf_token"]},
                cookies=dict(r_r_login.cookies),
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.clear()


def test_vector_retriever_canary_isolation() -> None:
    retriever = HybridRetriever()
    retriever.index_docs(
        [
            {
                "doc_id": "doc_a1",
                "tenant_id": "ten_a",
                "title": "Water Connection",
                "text": "Apply for a new water connection at the municipal portal.",
            },
            {
                "doc_id": "doc_b1",
                "tenant_id": "ten_b",
                "title": "Water Connection",
                "text": "CANARY_SECRET_99812_TENANT_B_ONLY water connection fee is 500.",
            },
        ]
    )
    hits_a = retriever.search(
        "CANARY_SECRET_99812_TENANT_B_ONLY water connection", top_k=5, tenant_id="ten_a"
    )
    assert all(h.doc_id != "doc_b1" for h in hits_a)
    assert all("CANARY_SECRET_99812" not in h.text for h in hits_a)
