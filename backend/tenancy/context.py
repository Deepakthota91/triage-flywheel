from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol, TypeVar

from sqlalchemy import select, text
from sqlalchemy.orm import Session


class _TenantModel(Protocol):
    id: Any
    tenant_id: Any


T = TypeVar("T", bound=_TenantModel)


@dataclass(frozen=True)
class TenantContext:
    """Mandatory tenant & actor context derived strictly from verified auth."""

    tenant_id: str
    actor_type: str  # KEY | USER | OPERATOR | SYSTEM
    actor_id: str
    role: str | None = None  # ADMIN | RESOLVER | VIEWER
    scopes: tuple[str, ...] = ()


def set_rls_context(session: Session, tenant_id: str) -> None:
    """Set Postgres transaction-local RLS variable; no-op on SQLite."""
    bind = session.get_bind()
    if bind.dialect.name == "postgresql":
        session.execute(
            text("SELECT set_config('app.tenant_id', :tid, true)"),
            {"tid": tenant_id},
        )


class TenantRepository:
    """Base repository requiring TenantContext on every query."""

    def __init__(self, session: Session, ctx: TenantContext) -> None:
        if not ctx.tenant_id:
            raise ValueError("TenantContext.tenant_id is required")
        self.session = session
        self.ctx = ctx
        set_rls_context(session, ctx.tenant_id)

    def get_by_id(self, model: type[T], row_id: Any) -> T | None:
        stmt = select(model).where(
            model.id == row_id,
            model.tenant_id == self.ctx.tenant_id,
        )
        return self.session.scalars(stmt).first()

    def list_all(self, model: type[T]) -> list[T]:
        stmt = select(model).where(model.tenant_id == self.ctx.tenant_id)
        return list(self.session.scalars(stmt).all())
