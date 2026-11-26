from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel

from backend.config import load_config
from backend.llm.client import (
    CapabilityError,
    GroqLLMClient,
    MalformedLLMOutputError,
    ModelCapabilities,
    load_capabilities,
)


class SampleOutput(BaseModel):
    label: str
    score: float


class _FakeCompletions:
    def __init__(self, responses: list[dict[str, Any]]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    def create(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        if not self._responses:
            raise RuntimeError("No more fake responses")
        return self._responses.pop(0)


class _FakeChat:
    def __init__(self, responses: list[dict[str, Any]]) -> None:
        self.completions = _FakeCompletions(responses)


class _FakeGroqSDK:
    def __init__(self, responses: list[dict[str, Any]]) -> None:
        self.chat = _FakeChat(responses)


def _fake_response(
    content: str | None = None, tool_calls: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    return {
        "choices": [
            {
                "message": {
                    "content": content,
                    "tool_calls": tool_calls or [],
                }
            }
        ],
        "usage": {"prompt_tokens": 10, "completion_tokens": 5},
    }


def test_startup_capabilities_valid() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    client = GroqLLMClient(config=cfg)
    assert client is not None


def test_startup_capabilities_missing_tool_use_raises() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    caps = load_capabilities()
    caps["openai/gpt-oss-120b"] = ModelCapabilities(
        strict_json_schema=True,
        json_object_only=True,
        tool_use=False,
    )
    with pytest.raises(CapabilityError, match="tool_use"):
        GroqLLMClient(config=cfg, capabilities=caps)


def test_groq_rule2_forbids_tools_and_schema_together() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    client = GroqLLMClient(config=cfg, sdk_client=_FakeGroqSDK([]))
    with pytest.raises(ValueError, match="Groq Rule 2"):
        client.call_structured(
            component="triage",
            messages=[{"role": "user", "content": "hi"}],
            response_model=SampleOutput,
            tools=[{"type": "function", "function": {"name": "noop"}}],
        )


def test_structured_output_uses_strict_schema_and_json_object_fallback() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    sdk = _FakeGroqSDK(
        [
            _fake_response(json.dumps({"label": "ok", "score": 0.9})),
            _fake_response(json.dumps({"label": "verified", "score": 0.8})),
        ]
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)

    res1, _ = client.call_structured(
        component="triage",
        messages=[{"role": "user", "content": "classify"}],
        response_model=SampleOutput,
    )
    assert res1 == SampleOutput(label="ok", score=0.9)
    assert sdk.chat.completions.calls[0]["response_format"]["type"] == "json_schema"
    assert (
        sdk.chat.completions.calls[0]["response_format"]["json_schema"]["schema"][
            "additionalProperties"
        ]
        is False
    )

    res2, _ = client.call_structured(
        component="rag_verifier",
        messages=[{"role": "user", "content": "verify claim"}],
        response_model=SampleOutput,
    )
    assert res2 == SampleOutput(label="verified", score=0.8)
    assert sdk.chat.completions.calls[1]["response_format"] == {"type": "json_object"}
    assert "json" in sdk.chat.completions.calls[1]["messages"][0]["content"].lower()


def test_malformed_output_retries_then_succeeds_or_raises() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    cfg.llm.max_retries = 2

    sdk_recover = _FakeGroqSDK(
        [
            _fake_response("not json"),
            _fake_response(json.dumps({"label": "fixed", "score": 1.0})),
        ]
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk_recover)
    res, _ = client.call_structured(
        component="triage",
        messages=[{"role": "user", "content": "classify"}],
        response_model=SampleOutput,
    )
    assert res.label == "fixed"
    assert len(sdk_recover.chat.completions.calls) == 2

    sdk_fail = _FakeGroqSDK([_fake_response("bad"), _fake_response("bad"), _fake_response("bad")])
    client_fail = GroqLLMClient(config=cfg, sdk_client=sdk_fail)
    with pytest.raises(MalformedLLMOutputError):
        client_fail.call_structured(
            component="triage",
            messages=[{"role": "user", "content": "classify"}],
            response_model=SampleOutput,
        )


def test_record_and_replay_cache(tmp_path: Path) -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_dir = str(tmp_path)
    cfg.llm.cache_mode = "record"

    sdk_record = _FakeGroqSDK([_fake_response(json.dumps({"label": "cached", "score": 0.75}))])
    recorder = GroqLLMClient(config=cfg, sdk_client=sdk_record)
    res1, rec1 = recorder.call_structured(
        component="triage",
        messages=[{"role": "user", "content": "cache me"}],
        response_model=SampleOutput,
    )
    assert not rec1.from_cache

    cfg_replay = cfg.model_copy(deep=True)
    cfg_replay.llm.cache_mode = "replay"
    replayer = GroqLLMClient(config=cfg_replay, sdk_client=_FakeGroqSDK([]))
    res2, rec2 = replayer.call_structured(
        component="triage",
        messages=[{"role": "user", "content": "cache me"}],
        response_model=SampleOutput,
    )
    assert res2 == res1
    assert rec2.from_cache


def test_call_tools_omits_response_format() -> None:
    cfg = load_config().model_copy(deep=True)
    cfg.llm.cache_mode = "off"
    sdk = _FakeGroqSDK(
        [
            _fake_response(
                content=None,
                tool_calls=[
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {
                            "name": "get_service_health",
                            "arguments": '{"service":"auth"}',
                        },
                    }
                ],
            )
        ]
    )
    client = GroqLLMClient(config=cfg, sdk_client=sdk)
    result = client.call_tools(
        component="agent_loop",
        messages=[{"role": "user", "content": "check auth"}],
        tools=[
            {
                "type": "function",
                "function": {
                    "name": "get_service_health",
                    "description": "Check health",
                    "parameters": {
                        "type": "object",
                        "properties": {"service": {"type": "string"}},
                        "required": ["service"],
                    },
                },
            }
        ],
    )
    assert len(result.tool_calls) == 1
    assert "response_format" not in sdk.chat.completions.calls[0]
