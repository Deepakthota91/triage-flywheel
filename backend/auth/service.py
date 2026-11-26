from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth.keys import create_api_key, hash_secret
from backend.auth.passwords import hash_password, verify_password
from backend.db.models import AuditLog, Tenant, User, UserSession
from backend.tenancy.context import TenantContext

MAX_LOGIN_FAILURES = 5
LOCKOUT_MINUTES = 15
IDLE_TIMEOUT_MINUTES = 30
ABSOLUTE_TIMEOUT_HOURS = 12


class AuthError(RuntimeError):
    """Raised on authentication, verification, or lockout failure."""


class RBACError(PermissionError):
    """Raised when an actor lacks the required role."""


def _aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


def require_role(ctx: TenantContext, allowed_roles: set[str]) -> None:
    if ctx.actor_type == "KEY":
        raise RBACError("API keys cannot perform staff-level dashboard actions")
    if ctx.role not in allowed_roles:
        raise RBACError(f"Role '{ctx.role}' is not permitted for this action")


def signup_tenant(
    *,
    session: Session,
    agency_name: str,
    email: str,
    password: str,
) -> dict[str, str]:
    norm_email = email.strip().lower()
    if session.scalars(select(User).where(User.email == norm_email)).first() is not None:
        raise AuthError("Email already registered")

    tenant_id = f"ten_{uuid.uuid4().hex[:12]}"
    user_id = f"usr_{uuid.uuid4().hex[:12]}"
    verify_token = secrets.token_urlsafe(32)

    tenant = Tenant(id=tenant_id, name=agency_name.strip(), status="PENDING_APPROVAL")
    user = User(
        id=user_id,
        tenant_id=tenant_id,
        email=norm_email,
        password_hash=hash_password(password),
        role="ADMIN",
        verification_token_hash=hash_secret(verify_token),
        active=True,
    )
    session.add(tenant)
    session.add(user)
    session.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_type="USER",
            actor_id=user_id,
            action="tenant.signup",
            target_type="tenant",
            target_id=tenant_id,
        )
    )
    session.commit()
    return {"tenant_id": tenant_id, "user_id": user_id, "verification_token": verify_token}


def verify_email(*, session: Session, verification_token: str) -> dict[str, str]:
    tok_hash = hash_secret(verification_token)
    user = session.scalars(
        select(User).where(User.verification_token_hash == tok_hash)
    ).first()
    if user is None:
        raise AuthError("Invalid verification token")

    now = datetime.now(UTC)
    user.email_verified_at = now
    user.verification_token_hash = None
    tenant = session.get(Tenant, user.tenant_id)
    if tenant is not None:
        tenant.status = "ACTIVE"

    key_row, full_key = create_api_key(
        session=session,
        tenant_id=user.tenant_id,
        name="default-key",
        created_by=user.id,
    )
    session.commit()
    return {
        "tenant_id": user.tenant_id,
        "status": "ACTIVE",
        "api_key_id": key_row.id,
        "api_key": full_key,
    }


def login_user(
    *,
    session: Session,
    email: str,
    password: str,
    ip: str = "",
    user_agent: str = "",
) -> dict[str, str]:
    norm_email = email.strip().lower()
    user = session.scalars(select(User).where(User.email == norm_email)).first()
    if user is None or not user.active:
        raise AuthError("Invalid credentials")

    now = datetime.now(UTC)
    if user.locked_until is not None and _aware(user.locked_until) > now:
        raise AuthError("Account temporarily locked due to failed login attempts")

    if not verify_password(password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= MAX_LOGIN_FAILURES:
            user.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
        session.commit()
        raise AuthError("Invalid credentials")

    if user.email_verified_at is None:
        raise AuthError("Email not verified")

    user.failed_logins = 0
    user.locked_until = None
    user.last_login_at = now

    raw_session_token = secrets.token_urlsafe(32)
    csrf_token = secrets.token_urlsafe(24)
    sess = UserSession(
        id=f"ses_{uuid.uuid4().hex[:12]}",
        user_id=user.id,
        tenant_id=user.tenant_id,
        token_hash=hash_secret(raw_session_token),
        csrf_token=csrf_token,
        expires_at=now + timedelta(hours=ABSOLUTE_TIMEOUT_HOURS),
        last_active_at=now,
        ip=ip,
        user_agent=user_agent[:250],
    )
    session.add(sess)
    session.add(
        AuditLog(
            tenant_id=user.tenant_id,
            actor_type="USER",
            actor_id=user.id,
            action="user.login",
            target_type="session",
            target_id=sess.id,
            ip=ip,
        )
    )
    session.commit()
    return {
        "session_token": raw_session_token,
        "csrf_token": csrf_token,
        "tenant_id": user.tenant_id,
        "role": user.role,
    }


def authenticate_session(session: Session, raw_token: str) -> tuple[TenantContext, str] | None:
    tok_hash = hash_secret(raw_token)
    sess = session.scalars(select(UserSession).where(UserSession.token_hash == tok_hash)).first()
    if sess is None:
        return None
    now = datetime.now(UTC)
    if _aware(sess.expires_at) < now:
        return None
    if _aware(sess.last_active_at) + timedelta(minutes=IDLE_TIMEOUT_MINUTES) < now:
        return None
    user = session.get(User, sess.user_id)
    if user is None or not user.active:
        return None
    sess.last_active_at = now
    session.commit()
    ctx = TenantContext(
        tenant_id=sess.tenant_id,
        actor_type="USER",
        actor_id=user.id,
        role=user.role,
    )
    return ctx, sess.csrf_token
