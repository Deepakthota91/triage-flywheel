from __future__ import annotations

import re


def chunk_text(
    text: str,
    target_words: int = 350,
    overlap_words: int = 50,
) -> list[str]:
    """Split text on headings first, then into 300-500 word overlapping chunks."""
    if not text.strip():
        return []

    sections = re.split(r"(?m)^(?=#{1,4}\s+.+)", text)
    chunks: list[str] = []
    for sec in sections:
        words = sec.strip().split()
        if not words:
            continue
        if len(words) <= target_words:
            chunks.append(" ".join(words))
            continue
        step = max(1, target_words - overlap_words)
        for start in range(0, len(words), step):
            piece = words[start : start + target_words]
            if piece:
                chunks.append(" ".join(piece))
            if start + target_words >= len(words):
                break
    return chunks
