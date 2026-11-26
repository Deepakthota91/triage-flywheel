from __future__ import annotations

from fastapi import FastAPI

app = FastAPI(title="mock-telemetry", version="0.1.0")


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "service": "mock_telemetry"}
