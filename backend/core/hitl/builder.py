from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel

from backend.config import AppConfig, load_config
from backend.core.agent.graph import AgentRunResult
from backend.core.hitl.schemas import (
    EscalationPacket,
    RemediationDraft,
    StopReason,
    validate_escalation_packet,
)
from backend.core.triage.schemas import TriageInput, TriageResult
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

PACKET_SYSTEM_PROMPT = """You are a senior SRE preparing a human-in-the-loop escalation packet.
Synthesize the incident and automation trace into strict JSON:
- incident_summary: concise summary (<= 120 words) covering symptoms, affected services,
  customer answers, and hypotheses tested.
- ordered_steps: 2-4 safe human remediation steps (DRAFT only).
- risk_notes: brief risk note for the engineer.
- rollback: explicit rollback plan."""


class PacketSynthLLMOutput(BaseModel):
    incident_summary: str
    ordered_steps: list[str]
    risk_notes: str
    rollback: str


def normalize_stop_reason(raw_reason: str | None) -> StopReason:
    if not raw_reason:
        return "HARD_TIER"
    up = raw_reason.upper()
    if "HARDWARE" in up or "THIRD_PARTY" in up:
        return "HARDWARE_OR_THIRD_PARTY"
    if "BOUND_HIT" in up:
        return "BOUND_HIT"
    if "PLATEAU" in up:
        return "PLATEAU"
    if "LOW_CONFIDENCE" in up:
        return "LOW_CONFIDENCE"
    if "CUSTOMER_REQUESTED_HUMAN" in up:
        return "CUSTOMER_REQUESTED_HUMAN"
    if "GROUNDING_FAIL" in up or "EVIDENCE" in up:
        return "GROUNDING_FAIL"
    return "HARD_TIER"


class EscalationPacketBuilder:
    """Builds and validates complete 10-field HITL EscalationPackets (Section 7.4)."""

    def __init__(
        self,
        llm_client: GroqLLMClient | None = None,
        config: AppConfig | None = None,
    ) -> None:
        self.config = config or load_config()
        self.llm_client = llm_client

    def build(
        self,
        *,
        ticket: TriageInput,
        triage: TriageResult,
        stop_reason: str,
        agent_result: AgentRunResult | None = None,
        sentiment_events: list[dict[str, Any]] | None = None,
        use_llm: bool = False,
    ) -> EscalationPacket:
        canonical_reason = normalize_stop_reason(stop_reason)
        timeline = (
            [
                {
                    "stage": o.get("stage"),
                    "tool": o.get("tool"),
                    "args": o.get("args"),
                    "has_error": "error" in o,
                }
                for o in agent_result.observations
            ]
            if agent_result
            else [{"stage": "TRIAGE", "tier": triage.tier, "signals": triage.signals}]
        )
        hypotheses = agent_result.hypotheses if agent_result else []
        answered = (
            [q for q in agent_result.client_questions if q.get("answer")]
            if agent_result
            else []
        )
        open_q = (
            [q["question"] for q in agent_result.client_questions if not q.get("answer")]
            if agent_result
            else []
        )
        claims = (
            [c.model_dump() for c in agent_result.evidence_report.claims]
            if (agent_result and agent_result.evidence_report)
            else []
        )
        trace = agent_result.incident_graph if agent_result else {}

        summary = (
            f"Ticket {ticket.id} ({ticket.sla_class}): {ticket.subject}. "
            f"Intent={triage.intent}, fault_type={triage.fault_type}, stop={canonical_reason}."
        )
        steps = [
            (
                agent_result.remediation_draft
                if (agent_result and agent_result.remediation_draft)
                else f"Inspect affected service telemetry for {triage.intent}."
            ),
            "Apply fix manually after verifying service health and customer impact.",
        ]
        risk_notes = "Verify blast radius before applying any production configuration change."
        rollback = "Revert the most recent configuration or deployment change and re-check healthz."

        if use_llm and self.llm_client is not None:
            messages = [
                {"role": "system", "content": PACKET_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "ticket_id": ticket.id,
                            "subject": ticket.subject,
                            "body": ticket.body,
                            "triage": triage.model_dump(),
                            "stop_reason": canonical_reason,
                            "timeline": timeline[:6],
                            "hypotheses": hypotheses,
                            "answered_client_questions": answered,
                        },
                        ensure_ascii=True,
                    ),
                },
            ]
            try:
                synth, _ = self.llm_client.call_structured(
                    component="escalation_packet",
                    messages=messages,
                    response_model=PacketSynthLLMOutput,
                )
                words = synth.incident_summary.strip().split()
                summary = " ".join(words[:140]) if words else summary
                if synth.ordered_steps:
                    steps = synth.ordered_steps
                if synth.risk_notes.strip():
                    risk_notes = synth.risk_notes
                if synth.rollback.strip():
                    rollback = synth.rollback
            except MalformedLLMOutputError:
                pass

        packet = EscalationPacket(
            incident_summary=summary,
            customer_context={
                "customer_id": ticket.customer_id,
                "sla_class": ticket.sla_class,
                "channel": ticket.channel,
            },
            automation_timeline=timeline,
            hypotheses_tested=hypotheses,
            suspected_root_cause={
                "root_cause_id": (
                    agent_result.root_cause_id if agent_result else None
                ) or triage.intent,
                "confidence": triage.confidence,
                "root_cause_trace": trace,
            },
            remediation_draft=RemediationDraft(
                ordered_steps=steps,
                risk_notes=risk_notes,
                rollback=rollback,
                disclaimer="DRAFT, human-approved only",
            ),
            open_questions=open_q,
            answered_client_questions=answered,
            sentiment=triage.sentiment,
            frustration=triage.frustration,
            repeat_frustrated=triage.repeat_frustrated,
            emotional_trajectory=sentiment_events
            or [
                {
                    "point": "INTAKE",
                    "sentiment": triage.sentiment,
                    "frustration": triage.frustration,
                }
            ],
            claims=claims,
            stop_reason=canonical_reason,
        )
        validate_escalation_packet(packet)
        return packet
