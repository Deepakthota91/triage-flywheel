from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field

from backend.core.hitl.schemas import EscalationPacket
from backend.llm.client import GroqLLMClient, MalformedLLMOutputError

JUDGE_SYSTEM_PROMPT = """You are a context-preservation judge. Respond with valid JSON.
Compare the full automation trace facts against the generated escalation packet.
Score from 0.0 to 1.0 how completely the packet preserves key symptoms, hypotheses tried,
key evidence, and customer answers. Return JSON:
{"score": 0.95, "missing_facts": [], "rationale": "..."}"""


class ContextJudgeOutput(BaseModel):
    score: float = Field(ge=0.0, le=1.0)
    missing_facts: list[str] = Field(default_factory=list)
    rationale: str = ""


def evaluate_context_preservation(
    *,
    llm_client: GroqLLMClient,
    trace_facts: dict[str, Any],
    packet: EscalationPacket,
) -> ContextJudgeOutput:
    """Cross-family context_judge (qwen/qwen3.8-27b) checks packet preserves key facts."""
    messages = [
        {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"Full Trace Facts:\n{json.dumps(trace_facts, ensure_ascii=True)}\n\n"
                f"Escalation Packet:\n{packet.model_dump_json()}"
            ),
        },
    ]
    try:
        out, _ = llm_client.call_structured(
            component="context_judge",
            messages=messages,
            response_model=ContextJudgeOutput,
        )
        return out
    except MalformedLLMOutputError:
        return ContextJudgeOutput(score=0.0, missing_facts=["judge_malformed"], rationale="error")


def check_no_reasked_questions(
    answered_questions: list[dict[str, str]],
    human_reply: str,
) -> bool:
    """Verify human reply does not re-ask a question automation already answered."""
    if not answered_questions or not human_reply.strip():
        return True
    reply_low = human_reply.lower()
    if "?" not in reply_low:
        return True
    for qa in answered_questions:
        q_words = {w for w in qa.get("question", "").lower().split() if len(w) >= 4}
        if q_words and sum(1 for w in q_words if w in reply_low) >= max(2, len(q_words) // 2):
            return False
    return True
