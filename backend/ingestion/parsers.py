from __future__ import annotations

import csv
import io
import re

from bs4 import BeautifulSoup, Comment
from docx import Document as DocxDocument
from pypdf import PdfReader


class ParseError(ValueError):
    """Raised when document parsing fails (e.g., NEEDS_OCR)."""


def _clean_whitespace(text: str) -> str:
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.splitlines()]
    cleaned = "\n".join(ln for ln in lines if ln)
    return cleaned.strip()


def parse_document(doc_type: str, content: bytes) -> str:
    if doc_type in {"txt", "md"}:
        return _clean_whitespace(content.decode("utf-8", errors="replace"))

    if doc_type == "html":
        soup = BeautifulSoup(content.decode("utf-8", errors="replace"), "html.parser")
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        for comment in soup.find_all(string=lambda s: isinstance(s, Comment)):
            comment.extract()
        for hidden in soup.find_all(
            style=re.compile(r"display\s*:\s*none|font-size\s*:\s*0", re.I)
        ):
            hidden.decompose()
        return _clean_whitespace(soup.get_text(separator="\n"))

    if doc_type == "csv":
        text_stream = io.StringIO(content.decode("utf-8", errors="replace"))
        csv_reader = csv.DictReader(text_stream)
        rows: list[str] = []
        for csv_row in csv_reader:
            q = (csv_row.get("question") or "").strip()
            a = (csv_row.get("answer") or "").strip()
            svc = (csv_row.get("service") or "").strip()
            if q and a:
                prefix = f"[{svc}] " if svc else ""
                rows.append(f"{prefix}Q: {q}\nA: {a}")
        if not rows:
            raise ParseError("CSV contained no valid question,answer rows")
        return "\n\n".join(rows)

    if doc_type == "pdf":
        pdf_reader = PdfReader(io.BytesIO(content))
        pages = [page.extract_text() or "" for page in pdf_reader.pages]
        joined = _clean_whitespace("\n\n".join(pages))
        if not joined:
            raise ParseError("NEEDS_OCR")
        return joined

    if doc_type == "docx":
        doc = DocxDocument(io.BytesIO(content))
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        joined = _clean_whitespace("\n".join(parts))
        if not joined:
            raise ParseError("Empty DOCX content")
        return joined

    raise ParseError(f"Unsupported doc_type: {doc_type}")
