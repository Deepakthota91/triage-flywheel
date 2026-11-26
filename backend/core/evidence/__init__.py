from backend.core.evidence.extractor import (
    EvidenceVerifier,
    can_auto_resolve,
    detect_telemetry_conflict,
)
from backend.core.evidence.overlap import (
    compute_quote_overlap,
    evaluate_claim,
    keyword_window_fallback,
)
from backend.core.evidence.schemas import (
    ClaimStatus,
    EvidenceReport,
    SourceEvidenceInput,
    VerifiedClaim,
)

__all__ = [
    "ClaimStatus",
    "EvidenceReport",
    "EvidenceVerifier",
    "SourceEvidenceInput",
    "VerifiedClaim",
    "can_auto_resolve",
    "compute_quote_overlap",
    "detect_telemetry_conflict",
    "evaluate_claim",
    "keyword_window_fallback",
]
