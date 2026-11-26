from __future__ import annotations

import os

import pytest
from pydantic import BaseModel

from backend.config import load_config
from backend.llm.client import GroqLLMClient


class PingSchema(BaseModel):
    ok: bool
    note: str


@pytest.mark.live
def test_live_groq_models_structured_and_tools() -> None:
    if not os.getenv("GROQ_API_KEY"):
        pytest.skip("GROQ_API_KEY not set")

    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    client = GroqLLMClient(config=cfg)

    tools = [
        {
            "type": "function",
            "function": {
                "name": "get_service_health",
                "description": "Get service health status",
                "parameters": {
                    "type": "object",
                    "properties": {"service": {"type": "string"}},
                    "required": ["service"],
                },
            },
        }
    ]

    for component in ["triage", "rag_verifier", "agent_loop"]:
        parsed, _ = client.call_structured(
            component=component,
            messages=[
                {"role": "system", "content": "Return JSON with ok=true and a short note."},
                {"role": "user", "content": "Ping"},
            ],
            response_model=PingSchema,
        )
        assert isinstance(parsed.ok, bool)

        tool_res = client.call_tools(
            component=component,
            messages=[{"role": "user", "content": "Check health of service auth-api."}],
            tools=tools,
        )
        assert len(tool_res.tool_calls) >= 1
