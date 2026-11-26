from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.db.models import WebhookDelivery, WebhookEndpoint
from backend.ingestion.ssrf import validate_outbound_url
from backend.tenancy.context import TenantContext, set_rls_context


def sign_webhook_payload(secret: str, timestamp: int, body_bytes: bytes) -> str:
    """Sign webhook payload per Section 11: t=<unix>,v1=<HMAC-SHA256>."""
    signed_content = f"{timestamp}.".encode() + body_bytes
    sig = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={sig}"


def verify_webhook_signature(
    *,
    secret: str,
    signature_header: str,
    body_bytes: bytes,
    max_age_seconds: int = 300,
    now: int | None = None,
) -> bool:
    """Reference verifier: checks HMAC-SHA256 and rejects replays older than 5 minutes."""
    parts = dict(
        item.split("=", 1) for item in signature_header.split(",") if "=" in item
    )
    if "t" not in parts or "v1" not in parts:
        return False
    try:
        ts = int(parts["t"])
    except ValueError:
        return False

    ref_now = int(now if now is not None else time.time())
    if abs(ref_now - ts) > max_age_seconds:
        return False

    signed_content = f"{ts}.".encode() + body_bytes
    expected_sig = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()
    return hmac.compare_digest(parts["v1"], expected_sig)


def create_webhook_endpoint(
    *,
    session: Session,
    ctx: TenantContext,
    url: str,
    events: list[str],
    validate_ssrf: bool = True,
) -> tuple[WebhookEndpoint, str]:
    set_rls_context(session, ctx.tenant_id)
    if validate_ssrf:
        validate_outbound_url(url)
    secret = f"whsec_{secrets.token_urlsafe(24)}"
    row = WebhookEndpoint(
        id=f"whe_{uuid.uuid4().hex[:12]}",
        tenant_id=ctx.tenant_id,
        url=url,
        secret_hash=hashlib.sha256(secret.encode("utf-8")).hexdigest(),
        signing_secret=secret,
        events=events,
        active=True,
    )
    session.add(row)
    session.commit()
    return row, secret


def _default_http_sender(url: str, headers: dict[str, str], body: bytes) -> int:
    with httpx.Client(follow_redirects=False, timeout=5.0) as client:
        resp = client.post(url, headers=headers, content=body)
        return resp.status_code


def deliver_webhook_event(
    *,
    session: Session,
    ctx: TenantContext,
    event_type: str,
    data: dict[str, Any],
    sender: Callable[[str, dict[str, str], bytes], int] | None = None,
    max_attempts: int = 3,
    validate_ssrf: bool = True,
) -> list[WebhookDelivery]:
    set_rls_context(session, ctx.tenant_id)
    endpoints = list(
        session.scalars(
            select(WebhookEndpoint).where(
                WebhookEndpoint.tenant_id == ctx.tenant_id,
                WebhookEndpoint.active.is_(True),
            )
        ).all()
    )
    send_fn = sender or _default_http_sender
    deliveries: list[WebhookDelivery] = []

    for ep in endpoints:
        if ep.events and event_type not in ep.events:
            continue
        event_id = f"evt_{uuid.uuid4().hex[:12]}"
        payload = {
            "event": event_type,
            "id": event_id,
            "created_at": datetime.now(UTC).isoformat(),
            "tenant_id": ctx.tenant_id,
            "data": data,
        }
        body_bytes = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        delivery = WebhookDelivery(
            id=f"whd_{uuid.uuid4().hex[:12]}",
            tenant_id=ctx.tenant_id,
            endpoint_id=ep.id,
            event_id=event_id,
            event_type=event_type,
            payload_json=payload,
            status="PENDING",
            attempts=0,
        )
        session.add(delivery)
        session.flush()

        if validate_ssrf:
            try:
                validate_outbound_url(ep.url)
            except Exception:  # noqa: BLE001
                delivery.status = "FAILED"
                delivery.attempts = 1
                deliveries.append(delivery)
                continue

        ts = int(time.time())
        sig = sign_webhook_payload(ep.signing_secret, ts, body_bytes)
        headers = {
            "Content-Type": "application/json",
            "X-TF-Signature": sig,
            "X-TF-Event": event_type,
        }
        for attempt in range(1, max_attempts + 1):
            delivery.attempts = attempt
            try:
                code = send_fn(ep.url, headers, body_bytes)
                delivery.last_status_code = code
                if 200 <= code < 300:
                    delivery.status = "DELIVERED"
                    delivery.next_attempt_at = None
                    break
            except Exception:  # noqa: BLE001
                delivery.last_status_code = 0
            delivery.next_attempt_at = datetime.now(UTC) + timedelta(seconds=2**attempt)

        if delivery.status != "DELIVERED":
            delivery.status = "FAILED"
        deliveries.append(delivery)

    session.commit()
    return deliveries
