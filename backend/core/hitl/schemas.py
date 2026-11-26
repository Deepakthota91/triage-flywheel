from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

StopReason = Literal[
    "HARD_TIER",
    "HARDWARE_OR_THIRD_PARTY",
    "BOUND_HIT",
    "PLATEAU",
    "LOW_CONFIDENCE",
    "CUSTOMER_REQUESTED_HUMAN",
    "GROUNDING_FAIL",
]


class PacketValidationError(ValueError):
    """Raised when an escalation packet is incomplete or violates Section 7.4."""


class RemediationDraft(BaseModel):
    ordered_steps: list[str]
    risk_notes: str
    rollback: str
    disclaimer: str = "DRAFT, human-approved only"


class EscalationPacket(BaseModel):
    incident_summary: str
    customer_context: dict[str, Any]
    automation_timeline: list[dict[str, Any]]
    hypotheses_tested: list[dict[str, Any]]
    suspected_root_cause: dict[str, Any]
    remediation_draft: RemediationDraft
    open_questions: list[str]
    answered_client_questions: list[dict[str, str]]
    sentiment: str
    frustration: float = Field(ge=0.0, le=1.0)
    repeat_frustrated: bool = False
    emotional_trajectory: list[dict[str, Any]]
    claims: list[dict[str, Any]]
    stop_reason: StopReason


def validate_escalation_packet(packet: EscalationPacket) -> None:
    """Enforce Section 7.4 completeness rules; reject incomplete packets."""
    words = packet.incident_summary.strip().split()
    if not words:
        raise PacketValidationError("incident_summary must not be empty")
    if len(words) > 150:
        raise PacketValidationError(
            f"incident_summary exceeds 150 words ({len(words)})"
        )
    if not packet.customer_context.get("customer_id") or not packet.customer_context.get(
        "sla_class"
    ):
        raise PacketValidationError("customer_context must include customer_id and sla_class")
    if not packet.remediation_draft.ordered_steps:
        raise PacketValidationError("remediation_draft must include at least one ordered step")
    if "draft" not in packet.remediation_draft.disclaimer.lower():
        raise PacketValidationError("remediation_draft must be marked DRAFT, human-approved only")
    if not packet.remediation_draft.rollback.strip():
        raise PacketValidationError("remediation_draft must include rollback instructions")
    if "confidence" not in packet.suspected_root_cause:
        raise PacketValidationError("suspected_root_cause must include confidence")
