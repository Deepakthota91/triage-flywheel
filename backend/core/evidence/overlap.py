from __future__ import annotations

import re

from backend.core.evidence.schemas import (
    ClaimConfidence,
    ClaimStatus,
    SupportStatus,
    VerifiedClaim,
)

_TOKEN_RE = re.compile(r"[a-z0-9_./:-]+")


def tokenize_words(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def compute_quote_overlap(quote: str, source_text: str) -> float:
    """Deterministic word-overlap fraction of `quote` present in `source_text`."""
    cleaned = quote.strip()
    if not cleaned or cleaned.lower() == "no direct evidence found":
        return 0.0
    quote_tokens = tokenize_words(cleaned)
    if not quote_tokens:
        return 0.0
    source_vocab = set(tokenize_words(source_text))
    matched = sum(1 for tok in quote_tokens if tok in source_vocab)
    return matched / len(quote_tokens)


def keyword_window_fallback(
    claim_text: str, source_text: str, window_words: int = 18
) -> str | None:
    """Find a verbatim window in `source_text` matching claim keywords, if any."""
    claim_tokens = [t for t in tokenize_words(claim_text) if len(t) >= 4]
    if not claim_tokens:
        return None
    words = source_text.split()
    if not words:
        return None

    best_idx = -1
    best_hits = 0
    for idx in range(len(words)):
        window = " ".join(words[idx : idx + window_words]).lower()
        hits = sum(1 for tok in claim_tokens if tok in window)
        if hits > best_hits:
            best_hits = hits
            best_idx = idx

    if best_idx >= 0 and best_hits >= min(2, len(claim_tokens)):
        return " ".join(words[best_idx : best_idx + window_words])
    return None


def evaluate_claim(
    *,
    claim_text: str,
    evidence_quote: str,
    support_status: SupportStatus,
    confidence: ClaimConfidence,
    source_type: str,
    source_ref: str,
    source_text: str,
    min_overlap: float = 0.60,
) -> VerifiedClaim:
    """Apply Section 7.2.1 deterministic overlap check and labeling."""
    overlap = compute_quote_overlap(evidence_quote, source_text)
    cleaned_quote = evidence_quote.strip()
    fallback_used = False

    if cleaned_quote and cleaned_quote.lower() != "no direct evidence found":
        if overlap < min_overlap:
            # Flag FABRICATED_SUSPECT when quote does not overlap source text
            status: ClaimStatus = "FABRICATED_SUSPECT"
            fallback = keyword_window_fallback(claim_text, source_text)
            if fallback is not None:
                fallback_used = True
                cleaned_quote = fallback
                overlap = compute_quote_overlap(cleaned_quote, source_text)
        elif support_status == "supported" and confidence in {"high", "medium"}:
            status = "VERIFIED"
        else:
            status = "UNVERIFIED"
    else:
        status = "UNVERIFIED"
        cleaned_quote = "No direct evidence found"

    return VerifiedClaim(
        source_type=source_type,
        source_ref=source_ref,
        claim_text=claim_text,
        evidence_quote=cleaned_quote,
        overlap_ratio=round(overlap, 4),
        status=status,
        confidence=confidence,
        keyword_fallback_used=fallback_used,
    )
