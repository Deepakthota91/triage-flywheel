from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.core.rag.embeddings import Embedder
from backend.core.rag.retriever import HybridRetriever
from backend.db.models import (
    AuditLog,
    CoverageGap,
    DocChunk,
    Document,
    DocumentVersion,
    IngestJob,
)
from backend.ingestion.chunker import chunk_text
from backend.ingestion.parsers import ParseError, parse_document
from backend.ingestion.scanner import ScanError, compute_checksum, scan_upload
from backend.ingestion.storage import LocalObjectStorage
from backend.tenancy.context import TenantContext, set_rls_context


def _aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


def ingest_document(
    *,
    session: Session,
    ctx: TenantContext,
    title: str,
    filename: str,
    content: bytes,
    service_id: str | None = None,
    valid_until: datetime | None = None,
    language: str = "en",
    document_id: str | None = None,
    storage: LocalObjectStorage | None = None,
    retriever: HybridRetriever | None = None,
) -> dict[str, Any]:
    set_rls_context(session, ctx.tenant_id)
    store = storage or LocalObjectStorage()
    checksum = compute_checksum(content)

    existing: Document | None = None
    if document_id is not None:
        existing = session.scalars(
            select(Document).where(
                Document.id == document_id,
                Document.tenant_id == ctx.tenant_id,
            )
        ).first()
        if existing is None:
            raise KeyError(f"Document '{document_id}' not found")
        if existing.checksum == checksum and existing.status == "INDEXED":
            return {
                "document_id": existing.id,
                "version": existing.current_version,
                "status": "NOOP",
                "chunk_count": 0,
            }

    doc_id = existing.id if existing else f"doc_{uuid.uuid4().hex[:12]}"
    new_version = (existing.current_version + 1) if existing else 1
    obj_key = f"tenants/{ctx.tenant_id}/docs/{doc_id}/v{new_version}/{filename}"
    store.put_bytes(obj_key, content)

    if existing is None:
        doc = Document(
            id=doc_id,
            tenant_id=ctx.tenant_id,
            service_id=service_id,
            title=title,
            doc_type="unknown",
            language=language,
            current_version=new_version,
            status="UPLOADED",
            checksum=checksum,
            valid_until=valid_until,
            storage_path=obj_key,
            uploaded_by=ctx.actor_id,
        )
        session.add(doc)
        session.flush()
    else:
        doc = existing
        doc.title = title
        doc.service_id = service_id if service_id is not None else doc.service_id
        doc.valid_until = valid_until if valid_until is not None else doc.valid_until

    job = IngestJob(
        id=f"job_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        document_id=doc_id,
        stage="SCANNING",
    )
    session.add(job)
    session.flush()

    try:
        doc_type = scan_upload(filename, content)
        doc.doc_type = doc_type
        job.stage = "PARSING"
        text = parse_document(doc_type, content)
        job.stage = "CHUNKING"
        pieces = chunk_text(text)
        job.stage = "EMBEDDING"
        embedder = Embedder()
        new_chunks: list[DocChunk] = []
        for idx, piece in enumerate(pieces):
            emb = embedder.embed(f"{title} {piece}")
            new_chunks.append(
                DocChunk(
                    id=f"{doc_id}_v{new_version}_{idx:04d}",
                    tenant_id=ctx.tenant_id,
                    document_id=doc_id,
                    version=new_version,
                    service_id=doc.service_id,
                    valid_until=doc.valid_until,
                    source=obj_key,
                    title=title,
                    category=doc.service_id or "general",
                    text=piece,
                    embedding=emb,
                )
            )
        # Zero-downtime versioning: insert new chunks first, then delete older versions
        session.add_all(new_chunks)
        session.flush()
        if existing is not None:
            session.execute(
                delete(DocChunk).where(
                    DocChunk.tenant_id == ctx.tenant_id,
                    DocChunk.document_id == doc_id,
                    DocChunk.version < new_version,
                )
            )

        ver_row = DocumentVersion(
            id=f"dver_{uuid.uuid4().hex[:12]}",
            tenant_id=ctx.tenant_id,
            document_id=doc_id,
            version=new_version,
            checksum=checksum,
            storage_path=obj_key,
            status="INDEXED",
            chunk_count=len(new_chunks),
        )
        session.add(ver_row)
        doc.current_version = new_version
        doc.checksum = checksum
        doc.storage_path = obj_key
        doc.status = "INDEXED"
        job.stage = "INDEXED"
        job.finished_at = datetime.now(UTC)

        session.add(
            AuditLog(
                tenant_id=ctx.tenant_id,
                actor_type=ctx.actor_type,
                actor_id=ctx.actor_id,
                action="document.indexed",
                target_type="document",
                target_id=doc_id,
                details_json={"version": new_version, "chunks": len(new_chunks)},
            )
        )
        session.commit()

        if retriever is not None:
            sync_retriever_for_tenant(session, ctx.tenant_id, retriever)

        return {
            "document_id": doc_id,
            "version": new_version,
            "status": "INDEXED",
            "chunk_count": len(new_chunks),
        }
    except (ScanError, ParseError) as exc:
        doc.status = "FAILED"
        job.stage = "FAILED"
        job.error = str(exc)
        job.finished_at = datetime.now(UTC)
        session.commit()
        return {
            "document_id": doc_id,
            "version": new_version,
            "status": "FAILED",
            "error": str(exc),
        }


def sync_retriever_for_tenant(
    session: Session, tenant_id: str, retriever: HybridRetriever
) -> None:
    rows = list(
        session.scalars(select(DocChunk).where(DocChunk.tenant_id == tenant_id)).all()
    )
    docs = [
        {
            "doc_id": r.id,
            "tenant_id": r.tenant_id,
            "service_id": r.service_id,
            "valid_until": r.valid_until.isoformat() if r.valid_until else None,
            "source": r.source,
            "title": r.title,
            "category": r.category,
            "text": r.text,
            "embedding": r.embedding,
        }
        for r in rows
    ]
    retriever.index_docs(docs)


def delete_document(
    *,
    session: Session,
    ctx: TenantContext,
    document_id: str,
    storage: LocalObjectStorage | None = None,
) -> None:
    set_rls_context(session, ctx.tenant_id)
    doc = session.scalars(
        select(Document).where(
            Document.id == document_id, Document.tenant_id == ctx.tenant_id
        )
    ).first()
    if doc is None:
        raise KeyError(f"Document '{document_id}' not found")

    session.execute(
        delete(DocChunk).where(
            DocChunk.tenant_id == ctx.tenant_id, DocChunk.document_id == document_id
        )
    )
    session.execute(
        delete(IngestJob).where(
            IngestJob.tenant_id == ctx.tenant_id, IngestJob.document_id == document_id
        )
    )
    session.execute(
        delete(DocumentVersion).where(
            DocumentVersion.tenant_id == ctx.tenant_id,
            DocumentVersion.document_id == document_id,
        )
    )
    session.delete(doc)
    session.add(
        AuditLog(
            tenant_id=ctx.tenant_id,
            actor_type=ctx.actor_type,
            actor_id=ctx.actor_id,
            action="document.deleted",
            target_type="document",
            target_id=document_id,
        )
    )
    session.commit()

    store = storage or LocalObjectStorage()
    store.delete_prefix(f"tenants/{ctx.tenant_id}/docs/{document_id}")


def mark_expired_documents(session: Session, now: datetime | None = None) -> int:
    ref_now = now or datetime.now(UTC)
    rows = list(
        session.scalars(
            select(Document).where(
                Document.valid_until.is_not(None),
                Document.status == "INDEXED",
            )
        ).all()
    )
    count = 0
    for doc in rows:
        if doc.valid_until is not None and _aware(doc.valid_until) < ref_now:
            doc.status = "EXPIRED"
            count += 1
    if count:
        session.commit()
    return count


def log_coverage_gap(
    *,
    session: Session,
    ctx: TenantContext,
    ticket_id: str,
    query_text_redacted: str,
    reason: str,
    detected_service_id: str | None = None,
) -> CoverageGap:
    gap = CoverageGap(
        id=f"gap_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        ticket_id=ticket_id,
        detected_service_id=detected_service_id,
        query_text_redacted=query_text_redacted,
        reason=reason,
    )
    session.add(gap)
    session.commit()
    return gap
