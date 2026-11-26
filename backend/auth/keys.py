from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.db.models import ApiKey, AuditLog, Tenant
from backend.tenancy.context import TenantContext


def hash_secret(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def generate_api_key() -> tuple[str, str, str]:
    """Return (full_key, public_prefix, sha256_hash). Full key is shown once."""
    pub_suffix = secrets.token_hex(4)  # 8 hex chars
    prefix = f"tf_live_{pub_suffix}"
    secret_part = secrets.token_urlsafe(32)
    full_key = f"{prefix}_{secret_part}"
    return full_key, prefix, hash_secret(full_key)


def create_api_key(
    *,
    session: Session,
    tenant_id: str,
    name: str,
    created_by: str,
    scopes: list[str] | None = None,
) -> tuple[ApiKey, str]:
    full_key, prefix, key_hash = generate_api_key()
    row = ApiKey(
        id=f"key_{uuid.uuid4().hex[:12]}",
        tenant_id=tenant_id,
        name=name,
        prefix=prefix,
        key_hash=key_hash,
        scopes=scopes or ["tickets:write", "tickets:read", "docs:write"],
        created_by=created_by,
    )
    session.add(row)
    session.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_type="USER",
            actor_id=created_by,
            action="api_key.created",
            target_type="api_key",
            target_id=row.id,
            details_json={"prefix": prefix, "name": name},
        )
    )
    session.commit()
    return row, full_key


def authenticate_api_key(session: Session, raw_key: str) -> TenantContext | None:
    if not raw_key.startswith("tf_live_"):
        return None
    parts = raw_key.split("_", 3)
    if len(parts) < 4:
        return None
    prefix = f"{parts[0]}_{parts[1]}_{parts[2]}"
    candidate_hash = hash_secret(raw_key)

    candidates = list(session.scalars(select(ApiKey).where(ApiKey.prefix == prefix)).all())
    now = datetime.now(UTC)
    for row in candidates:
        if hmac.compare_digest(row.key_hash, candidate_hash):
            if row.revoked_at is not None:
                return None
            if row.grace_until is not None:
                grace = (
                    row.grace_until.replace(tzinfo=UTC)
                    if row.grace_until.tzinfo is None
                    else row.grace_until
                )
                if grace < now:
                    return None
            tenant = session.get(Tenant, row.tenant_id)
            if tenant is None or tenant.status != "ACTIVE":
                return None
            row.last_used_at = now
            session.commit()
            return TenantContext(
                tenant_id=row.tenant_id,
                actor_type="KEY",
                actor_id=row.id,
                role=None,
                scopes=tuple(row.scopes),
            )
    return None


def rotate_api_key(
    *,
    session: Session,
    ctx: TenantContext,
    key_id: str,
    grace_hours: int = 24,
) -> tuple[ApiKey, str]:
    old = session.scalars(
        select(ApiKey).where(ApiKey.id == key_id, ApiKey.tenant_id == ctx.tenant_id)
    ).first()
    if old is None:
        raise KeyError(f"API key '{key_id}' not found")
    old.grace_until = datetime.now(UTC) + timedelta(hours=grace_hours)
    new_row, full_key = create_api_key(
        session=session,
        tenant_id=ctx.tenant_id,
        name=old.name,
        created_by=ctx.actor_id,
        scopes=list(old.scopes),
    )
    session.add(
        AuditLog(
            tenant_id=ctx.tenant_id,
            actor_type=ctx.actor_type,
            actor_id=ctx.actor_id,
            action="api_key.rotated",
            target_type="api_key",
            target_id=old.id,
            details_json={"new_key_id": new_row.id, "grace_hours": grace_hours},
        )
    )
    session.commit()
    return new_row, full_key


def revoke_api_key(*, session: Session, ctx: TenantContext, key_id: str) -> ApiKey:
    row = session.scalars(
        select(ApiKey).where(ApiKey.id == key_id, ApiKey.tenant_id == ctx.tenant_id)
    ).first()
    if row is None:
        raise KeyError(f"API key '{key_id}' not found")
    row.revoked_at = datetime.now(UTC)
    session.add(
        AuditLog(
            tenant_id=ctx.tenant_id,
            actor_type=ctx.actor_type,
            actor_id=ctx.actor_id,
            action="api_key.revoked",
            target_type="api_key",
            target_id=row.id,
        )
    )
    session.commit()
    return row
