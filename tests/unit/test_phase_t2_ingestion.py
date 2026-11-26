from __future__ import annotations

import io
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.deps import get_db
from backend.app.main import app
from backend.core.rag import HybridRetriever
from backend.db.models import Base, DocChunk, Document
from backend.ingestion import (
    LocalObjectStorage,
    ingest_document,
    mark_expired_documents,
    sync_retriever_for_tenant,
)
from backend.tenancy.context import TenantContext


def _setup_sqlite() -> Any:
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


def _signup_and_verify(client: TestClient, name: str, email: str) -> dict[str, Any]:
    r1 = client.post(
        "/v1/auth/signup",
        json={"agency_name": name, "email": email, "password": "StrongPassword123!"},
    )
    r2 = client.post(
        "/v1/auth/verify",
        json={"verification_token": r1.json()["verification_token"]},
    )
    return dict(r2.json())


def _make_20_page_pdf() -> bytes:
    """Build a minimal valid 20-page PDF with extractable text without external fonts."""
    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font
    objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    kids = " ".join(f"{4 + i * 2} 0 R" for i in range(20))
    objects.append(f"2 0 obj << /Type /Pages /Kids [{kids}] /Count 20 >> endobj\n".encode())
    objects.append(
        b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
    )
    for i in range(20):
        page_id = 4 + i * 2
        content_id = page_id + 1
        stream = f"BT /F1 12 Tf 72 720 Td (Page {i + 1}: Water connection policy details.) Tj ET"
        objects.append(
            f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> "
            f"/Contents {content_id} 0 R >> endobj\n".encode()
        )
        objects.append(
            f"{content_id} 0 obj << /Length {len(stream)} >> stream\n"
            f"{stream}\nendstream endobj\n".encode()
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode())
    buf.write(
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode()
    )
    return buf.getvalue()


def test_20_page_pdf_upload_checksum_noop_versioning_and_delete(tmp_path: Path) -> None:
    SessionLocal = _setup_sqlite()
    try:
        client = TestClient(app)
        info = _signup_and_verify(client, "MetroWater", "admin@metrowater.test")
        headers = {"X-API-Key": info["api_key"]}

        # Create service
        r_svc = client.post(
            "/v1/services",
            json={"name": "Water Connection", "description": "New water hookup"},
            headers=headers,
        )
        assert r_svc.status_code == 201
        svc_id = r_svc.json()["id"]

        # Upload 20-page PDF -> INDEXED in < 60s
        pdf_bytes = _make_20_page_pdf()
        t0 = time.perf_counter()
        r_up = client.post(
            "/v1/documents",
            data={"title": "Water Policy Manual", "service_id": svc_id},
            files={"file": ("manual.pdf", pdf_bytes, "application/pdf")},
            headers=headers,
        )
        elapsed = time.perf_counter() - t0
        assert r_up.status_code == 202
        assert r_up.json()["status"] == "INDEXED"
        assert r_up.json()["chunk_count"] >= 1
        assert elapsed < 60.0
        doc_id = r_up.json()["document_id"]

        # Re-upload same checksum -> NOOP
        r_noop = client.put(
            f"/v1/documents/{doc_id}",
            data={"title": "Water Policy Manual"},
            files={"file": ("manual.pdf", pdf_bytes, "application/pdf")},
            headers=headers,
        )
        assert r_noop.status_code == 200
        assert r_noop.json()["status"] == "NOOP"
        assert r_noop.json()["version"] == 1

        # Upload new content -> version 2, old chunks replaced
        r_v2 = client.put(
            f"/v1/documents/{doc_id}",
            data={"title": "Water Policy Manual v2"},
            files={"file": ("manual_v2.md", b"# Updated Policy\nFee is 250.", "text/markdown")},
            headers=headers,
        )
        assert r_v2.status_code == 200
        assert r_v2.json()["version"] == 2
        with SessionLocal() as s:
            chunks = s.scalars(select(DocChunk).where(DocChunk.document_id == doc_id)).all()
            assert len(chunks) >= 1
            assert all(c.version == 2 for c in chunks)

        # Delete removes doc, chunks, and files
        r_del = client.delete(f"/v1/documents/{doc_id}", headers=headers)
        assert r_del.status_code == 200
        with SessionLocal() as s:
            assert s.get(Document, doc_id) is None
            assert s.scalars(select(DocChunk).where(DocChunk.document_id == doc_id)).all() == []
    finally:
        app.dependency_overrides.clear()


def test_expiry_enforcement_blocks_expired_chunks_p5(tmp_path: Path) -> None:
    SessionLocal = _setup_sqlite()
    store = LocalObjectStorage(base_dir=tmp_path)
    retriever = HybridRetriever()
    ctx = TenantContext(tenant_id="ten_exp", actor_type="USER", actor_id="u1", role="ADMIN")

    with SessionLocal() as s:
        past = datetime.now(UTC) - timedelta(days=1)
        future = datetime.now(UTC) + timedelta(days=30)
        ingest_document(
            session=s,
            ctx=ctx,
            title="Expired Fee Schedule",
            filename="expired.txt",
            content=b"Water connection fee is 999999 EXPIRED_POLICY_TOKEN.",
            valid_until=past,
            storage=store,
        )
        ingest_document(
            session=s,
            ctx=ctx,
            title="Current Fee Schedule",
            filename="current.txt",
            content=b"Water connection fee is 150 CURRENT_POLICY_TOKEN.",
            valid_until=future,
            storage=store,
        )
        marked = mark_expired_documents(s)
        assert marked == 1
        sync_retriever_for_tenant(s, ctx.tenant_id, retriever)

    hits = retriever.search("Water connection fee EXPIRED_POLICY_TOKEN", tenant_id=ctx.tenant_id)
    assert all("EXPIRED_POLICY_TOKEN" not in h.text for h in hits)
    assert any("CURRENT_POLICY_TOKEN" in h.text for h in hits)


def test_faq_csv_and_docx_parsing(tmp_path: Path) -> None:
    SessionLocal = _setup_sqlite()
    store = LocalObjectStorage(base_dir=tmp_path)
    ctx = TenantContext(tenant_id="ten_fmt", actor_type="USER", actor_id="u1", role="ADMIN")

    docx_buf = io.BytesIO()
    d = DocxDocument()
    d.add_paragraph("How to transfer broadband service to a new address.")
    docx_buf.seek(0)
    d.save(docx_buf)

    csv_bytes = b"question,answer,service\nHow to pay bill?,Use the online portal.,billing\n"

    with SessionLocal() as s:
        r_docx = ingest_document(
            session=s,
            ctx=ctx,
            title="Broadband Move",
            filename="move.docx",
            content=docx_buf.getvalue(),
            storage=store,
        )
        assert r_docx["status"] == "INDEXED"

        r_csv = ingest_document(
            session=s,
            ctx=ctx,
            title="Billing FAQ",
            filename="faq.csv",
            content=csv_bytes,
            storage=store,
        )
        assert r_csv["status"] == "INDEXED"
