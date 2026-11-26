from __future__ import annotations

import shutil
from pathlib import Path

from backend.config import find_repo_root


class LocalObjectStorage:
    """Tenant-prefixed object storage (S3/MinIO path layout: tenants/{tenant_id}/docs/...)."""

    def __init__(self, base_dir: Path | None = None) -> None:
        self.base_dir = base_dir or (find_repo_root() / "data" / "object_store")
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, key: str) -> Path:
        clean = key.lstrip("/")
        resolved = (self.base_dir / clean).resolve()
        if not str(resolved).startswith(str(self.base_dir.resolve())):
            raise ValueError("Invalid object storage path traversal")
        return resolved

    def put_bytes(self, key: str, content: bytes) -> str:
        path = self._safe_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return key

    def get_bytes(self, key: str) -> bytes:
        return self._safe_path(key).read_bytes()

    def exists(self, key: str) -> bool:
        return self._safe_path(key).exists()

    def delete_prefix(self, prefix: str) -> None:
        path = self._safe_path(prefix)
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        elif path.exists():
            path.unlink(missing_ok=True)
