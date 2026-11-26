from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache

from fastapi import Header, HTTPException
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from backend.config import load_config
from backend.db.models import Base


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    url = os.getenv("DATABASE_URL") or "sqlite:///./triage_dev.db"
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args)
    Base.metadata.create_all(engine)
    return engine


def get_db() -> Generator[Session, None, None]:
    session_local = sessionmaker(bind=get_engine(), autoflush=False, autocommit=False)
    with session_local() as session:
        yield session


def require_api_key(x_api_key: str | None = Header(default=None)) -> str:
    cfg = load_config()
    expected = os.getenv("API_KEY") or cfg.api.get("default_api_key", "dev-triage-key")
    if x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")
    return x_api_key
