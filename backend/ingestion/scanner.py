from __future__ import annotations

import hashlib
import io
import zipfile
from pathlib import Path

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB
MAX_ZIP_RATIO = 50
ALLOWED_TYPES = {"pdf", "docx", "md", "txt", "html", "csv"}
BLOCKED_EXTENSIONS = {
    ".exe", ".dll", ".sh", ".bat", ".zip", ".tar", ".gz", ".rar", ".docm", ".xlsm", ".pptm",
}


class ScanError(ValueError):
    """Raised when an uploaded file fails security or type scanning."""


def compute_checksum(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def detect_doc_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext in BLOCKED_EXTENSIONS:
        raise ScanError(f"Rejected file extension: {ext}")
    mapping = {
        ".pdf": "pdf",
        ".docx": "docx",
        ".md": "md",
        ".markdown": "md",
        ".txt": "txt",
        ".html": "html",
        ".htm": "html",
        ".csv": "csv",
    }
    if ext not in mapping:
        raise ScanError(f"Unsupported file extension: {ext}")
    return mapping[ext]


def scan_upload(filename: str, content: bytes, max_bytes: int = MAX_UPLOAD_BYTES) -> str:
    if not content:
        raise ScanError("Empty upload")
    if len(content) > max_bytes:
        raise ScanError(f"File exceeds {max_bytes} byte limit")

    doc_type = detect_doc_type(filename)

    # Magic-byte sniffing against executables
    if content.startswith(b"MZ") or content.startswith(b"\x7fELF"):
        raise ScanError("Executable binary rejected")

    if doc_type == "pdf" and not content.lstrip().startswith(b"%PDF"):
        raise ScanError("File extension is .pdf but magic bytes are not %PDF")

    if doc_type == "docx":
        if not content.startswith(b"PK"):
            raise ScanError("Invalid DOCX container")
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as zf:
                total_uncompressed = sum(info.file_size for info in zf.infolist())
                if total_uncompressed > max_bytes * 5 or (
                    len(content) > 0 and total_uncompressed / len(content) > MAX_ZIP_RATIO
                ):
                    raise ScanError("Zip-bomb decompression ratio exceeded")
                if any(name.endswith("vbaProject.bin") for name in zf.namelist()):
                    raise ScanError("Macro-enabled Office file rejected")
        except zipfile.BadZipFile as exc:
            raise ScanError("Corrupt DOCX archive") from exc

    return doc_type
