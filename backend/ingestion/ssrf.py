from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

import httpx


class SSRFError(ValueError):
    """Raised when an outbound URL targets a blocked or private address."""


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_outbound_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"}:
        raise SSRFError(f"Unsupported URL scheme: {parsed.scheme}")
    host = parsed.hostname
    if not host:
        raise SSRFError("URL missing hostname")
    if host.lower() in {"localhost", "metadata.google.internal"}:
        raise SSRFError(f"Blocked hostname: {host}")

    # Direct IP literal check
    try:
        ipaddress.ip_address(host)
        if _is_blocked_ip(host):
            raise SSRFError(f"Blocked IP literal: {host}")
        return url
    except ValueError:
        pass

    # DNS resolution check
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise SSRFError(f"DNS resolution failed for {host}") from exc

    for info in infos:
        addr = str(info[4][0])
        if _is_blocked_ip(addr):
            raise SSRFError(f"Blocked resolved IP {addr} for {host}")
    return url


def safe_fetch_url(url: str, max_bytes: int = 20 * 1024 * 1024, timeout_s: float = 10.0) -> bytes:
    validate_outbound_url(url)
    with httpx.Client(follow_redirects=False, timeout=timeout_s) as client:
        resp = client.get(url)
        if resp.is_redirect:
            raise SSRFError("Redirects are blocked on outbound URL fetch")
        resp.raise_for_status()
        if len(resp.content) > max_bytes:
            raise SSRFError("Response exceeds maximum allowed byte size")
        return bytes(resp.content)
