from __future__ import annotations

import hashlib
import math
import re
from typing import Any

_WORD_RE = re.compile(r"[a-z0-9_]+")
EMBEDDING_DIM = 384


def _l2_normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0.0:
        return vec
    return [v / norm for v in vec]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (na * nb)))


class Embedder:
    """384-dim deterministic embedder (BAAI/bge-small-en-v1.5 or offline hash projection)."""

    def __init__(self, model_name: str = "BAAI/bge-small-en-v1.5", use_hf: bool = False) -> None:
        self.model_name = model_name
        self._st_model: Any | None = None
        if use_hf:
            from sentence_transformers import SentenceTransformer

            self._st_model = SentenceTransformer(model_name, local_files_only=True)

    def embed(self, text: str) -> list[float]:
        if self._st_model is not None:
            vec = self._st_model.encode(text, normalize_embeddings=True)
            return [float(x) for x in vec.tolist()]
        return self._hash_embed(text)

    def _hash_embed(self, text: str) -> list[float]:
        vec = [0.0] * EMBEDDING_DIM
        tokens = _WORD_RE.findall(text.lower())
        if not tokens:
            return vec
        # Unigrams + bigrams for robust offline semantic/lexical matching
        features = list(tokens) + [
            f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1)
        ]
        for feat in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign
        return _l2_normalize(vec)
