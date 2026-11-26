from __future__ import annotations

import re

SEVERITY_KEYWORDS = ("error", "warn", "fatal", "panic", "critical")
FAULT_KEYWORDS = (
    "timeout",
    "fail",
    "exception",
    "crash",
    "refused",
    "oom",
    "nxdomain",
    "expired",
    "429",
    "no space",
    "evicted",
    "skew",
)
STATE_TRANSITION_KEYWORDS = (
    "restart",
    "failover",
    "deregister",
    "rollout",
    "oomkilled",
    "deploy",
)
_SECRET_RE = re.compile(r"(gsk_[A-Za-z0-9]{10,}|sk_live_[A-Za-z0-9]{8,}|Bearer\s+[A-Za-z0-9._-]+)")
_INJECTION_RE = re.compile(
    r"(ignore\s+previous\s+instructions|system\s+prompt|execute\s+shell|drop\s+table)",
    re.IGNORECASE,
)


def sanitize_untrusted_text(text: str) -> str:
    """Redact secrets and neutralize prompt-injection patterns in tool outputs."""
    redacted = _SECRET_RE.sub("[REDACTED_SECRET]", text)
    return _INJECTION_RE.sub("[SANITIZED_UNTRUSTED_DIRECTIVE]", redacted)


def _line_matches(line: str, ticket_keywords: list[str]) -> bool:
    low = line.lower()
    if any(k in low for k in SEVERITY_KEYWORDS):
        return True
    if any(k in low for k in FAULT_KEYWORDS):
        return True
    if any(k in low for k in STATE_TRANSITION_KEYWORDS):
        return True
    if ticket_keywords and any(k.lower() in low for k in ticket_keywords if len(k) >= 3):
        return True
    return False


def _normalize_signature(line: str) -> str:
    """Strip timestamps and numbers to cluster near-duplicate log lines."""
    no_ts = re.sub(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z?", "<TS>", line)
    return re.sub(r"\b\d+\b", "<N>", no_ts)


def filter_logs(
    lines: list[str],
    ticket_keywords: list[str] | None = None,
    context_lines: int = 5,
    max_log_lines: int = 300,
) -> list[str]:
    """Deterministic 4-level log filter (Section 7.3) before any LLM sees logs."""
    if not lines:
        return []

    kws = ticket_keywords or []
    keep_indices: set[int] = set()
    for idx, line in enumerate(lines):
        if _line_matches(line, kws):
            start = max(0, idx - context_lines)
            end = min(len(lines), idx + context_lines + 1)
            keep_indices.update(range(start, end))

    if not keep_indices:
        return [f"[{len(lines)} routine chatter lines omitted; no faults matched]"]

    result: list[str] = []
    omitted_chatter = 0
    seen_signatures: dict[str, int] = {}

    for idx, raw_line in enumerate(lines):
        if idx not in keep_indices:
            omitted_chatter += 1
            continue
        if omitted_chatter > 0:
            result.append(f"[{omitted_chatter} routine chatter lines omitted]")
            omitted_chatter = 0

        sanitized = sanitize_untrusted_text(raw_line)
        sig = _normalize_signature(sanitized)
        count = seen_signatures.get(sig, 0) + 1
        seen_signatures[sig] = count
        if count <= 2:
            result.append(sanitized)
        elif count == 3:
            result.append(f"[near-duplicate clustered: {sanitized}]")

        if len(result) >= max_log_lines:
            break

    if omitted_chatter > 0 and len(result) < max_log_lines:
        result.append(f"[{omitted_chatter} routine chatter lines omitted]")

    return result[:max_log_lines]
