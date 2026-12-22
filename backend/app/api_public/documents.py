from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select

from backend.app.deps import DbSession, get_any_tenant_context
from backend.auth.service import RBACError, require_role
from backend.db.models import Document, IngestJob, Service
from backend.ingestion import (
    SSRFError,
    delete_document,
    ingest_document,
    safe_fetch_url,
)
from backend.tenancy.context import TenantContext, TenantRepository

router = APIRouter(prefix="/v1", tags=["v1-documents"])
AnyCtx = Annotated[TenantContext, Depends(get_any_tenant_context)]


def _require_doc_writer(ctx: TenantContext) -> None:
    if ctx.actor_type == "KEY":
        if "docs:write" not in ctx.scopes:
            raise HTTPException(status_code=403, detail="API key lacks docs:write scope")
        return
    try:
        require_role(ctx, {"ADMIN"})
    except RBACError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


class ServiceCreateReq(BaseModel):
    name: str
    description: str = ""
    eligibility: str = ""
    links: list[str] = []
    in_scope: bool = True
    escalation_contact: str = ""


class UrlIngestReq(BaseModel):
    url: str
    title: str
    service_id: str | None = None
    valid_until: datetime | None = None


@router.post("/services", status_code=201)
def create_service(req: ServiceCreateReq, ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    _require_doc_writer(ctx)
    svc = Service(
        id=f"svc_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        name=req.name,
        description=req.description,
        eligibility=req.eligibility,
        links_json=req.links,
        in_scope=req.in_scope,
        escalation_contact=req.escalation_contact,
    )
    db.add(svc)
    db.commit()
    return {"id": svc.id, "name": svc.name}


@router.get("/services")
def list_services(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    rows = repo.list_all(Service)
    return {
        "items": [
            {
                "id": s.id,
                "name": s.name,
                "description": s.description,
                "in_scope": s.in_scope,
            }
            for s in rows
        ]
    }


@router.post("/documents", status_code=202)
async def upload_document(
    ctx: AnyCtx,
    db: DbSession,
    file: Annotated[UploadFile, File(...)],
    title: Annotated[str, Form(...)],
    service_id: Annotated[str | None, Form()] = None,
    valid_until: Annotated[datetime | None, Form()] = None,
    language: Annotated[str, Form()] = "en",
) -> dict[str, Any]:
    _require_doc_writer(ctx)
    content = await file.read()
    return ingest_document(
        session=db,
        ctx=ctx,
        title=title,
        filename=file.filename or "upload.txt",
        content=content,
        service_id=service_id,
        valid_until=valid_until,
        language=language,
    )


@router.post("/documents/url", status_code=202)
def upload_document_url(req: UrlIngestReq, ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    _require_doc_writer(ctx)
    try:
        content = safe_fetch_url(req.url)
    except SSRFError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return ingest_document(
        session=db,
        ctx=ctx,
        title=req.title,
        filename="fetched.html",
        content=content,
        service_id=req.service_id,
        valid_until=req.valid_until,
    )


@router.put("/documents/{document_id}")
async def replace_document(
    document_id: str,
    ctx: AnyCtx,
    db: DbSession,
    file: Annotated[UploadFile, File(...)],
    title: Annotated[str, Form(...)],
) -> dict[str, Any]:
    _require_doc_writer(ctx)
    content = await file.read()
    try:
        return ingest_document(
            session=db,
            ctx=ctx,
            title=title,
            filename=file.filename or "upload.txt",
            content=content,
            document_id=document_id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Not found") from exc


@router.delete("/documents/{document_id}")
def remove_document(document_id: str, ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    _require_doc_writer(ctx)
    try:
        delete_document(session=db, ctx=ctx, document_id=document_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Not found") from exc
    return {"deleted": True, "document_id": document_id}


@router.get("/documents")
def list_documents(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    rows = repo.list_all(Document)
    return {
        "items": [
            {
                "id": d.id,
                "title": d.title,
                "doc_type": d.doc_type,
                "current_version": d.current_version,
                "status": d.status,
                "valid_until": d.valid_until.isoformat() if d.valid_until else None,
            }
            for d in rows
        ]
    }


@router.get("/documents/{document_id}")
def get_document(document_id: str, ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    repo = TenantRepository(db, ctx)
    doc = repo.get_by_id(Document, document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Not found")
    return {
        "id": doc.id,
        "title": doc.title,
        "doc_type": doc.doc_type,
        "current_version": doc.current_version,
        "status": doc.status,
        "checksum": doc.checksum,
        "valid_until": doc.valid_until.isoformat() if doc.valid_until else None,
    }


@router.get("/ingest/status")
def ingest_status(ctx: AnyCtx, db: DbSession) -> dict[str, Any]:
    jobs = list(
        db.scalars(select(IngestJob).where(IngestJob.tenant_id == ctx.tenant_id)).all()
    )
    counts: dict[str, int] = {}
    for j in jobs:
        counts[j.stage] = counts.get(j.stage, 0) + 1
    return {"total_jobs": len(jobs), "by_stage": counts}


@router.post("/faq/import", status_code=202)
async def import_faq_csv(
    ctx: AnyCtx,
    db: DbSession,
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    _require_doc_writer(ctx)
    content = await file.read()
    return ingest_document(
        session=db,
        ctx=ctx,
        title="FAQ Import",
        filename=file.filename or "faq.csv",
        content=content,
    )


@router.post("/documents/{document_id}/extend")
def extend_document_expiry(
    document_id: str,
    body: dict[str, Any],
    ctx: AnyCtx,
    db: DbSession,
) -> dict[str, Any]:
    _require_doc_writer(ctx)
    repo = TenantRepository(db, ctx)
    doc = repo.get_by_id(Document, document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Not found")
    valid_until_raw = body.get("valid_until")
    if not valid_until_raw or not str(body.get("reason", "")).strip():
        raise HTTPException(status_code=400, detail="valid_until and written reason are required")
    doc.valid_until = datetime.fromisoformat(str(valid_until_raw).replace("Z", "+00:00"))
    doc.status = "INDEXED"
    db.commit()
    return {
        "id": doc.id,
        "title": doc.title,
        "status": doc.status,
        "valid_until": doc.valid_until.isoformat() if doc.valid_until else None,
    }


@router.post("/documents/{document_id}/reindex", status_code=202)
def reindex_document(
    document_id: str,
    ctx: AnyCtx,
    db: DbSession,
) -> dict[str, Any]:
    _require_doc_writer(ctx)
    repo = TenantRepository(db, ctx)
    doc = repo.get_by_id(Document, document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Not found")
    return {"id": doc.id, "status": doc.status, "reindexed": True}
