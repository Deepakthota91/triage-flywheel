from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


def compute_request_hash(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class RecordReplayCache:
    """Deterministic file-backed cache for LLM responses."""

    def __init__(self, cache_dir: Path, mode: str = "replay") -> None:
        if mode not in {"replay", "record", "off"}:
            raise ValueError(f"Invalid cache mode: {mode}")
        self.cache_dir = cache_dir
        self.mode = mode
        if self.mode in {"replay", "record"}:
            self.cache_dir.mkdir(parents=True, exist_ok=True)

    def _entry_path(self, key: str) -> Path:
        return self.cache_dir / f"{key}.json"

    def get(self, key: str) -> dict[str, Any] | None:
        if self.mode == "off":
            return None
        path = self._entry_path(key)
        if not path.exists():
            return None
        with path.open("r", encoding="utf-8") as f:
            data: dict[str, Any] = json.load(f)
        return data

    def put(self, key: str, value: dict[str, Any]) -> None:
        if self.mode != "record":
            return
        path = self._entry_path(key)
        with path.open("w", encoding="utf-8") as f:
            json.dump(value, f, indent=2, sort_keys=True)
