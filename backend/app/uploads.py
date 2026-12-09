"""Upload validation shared by the preflight routes."""

import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from fastapi import HTTPException, UploadFile

from agents.document_agent import ALLOWED_EXTENSIONS

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per file
MAX_UPLOAD_FILES = 10


def validate_magic_bytes(ext: str, data: bytes) -> bool:
    """Verify uploaded file content matches its declared extension."""
    if ext == ".pdf":
        return data.startswith(b"%PDF-")
    if ext == ".png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".txt":
        try:
            data.decode("utf-8")
            return True
        except UnicodeDecodeError:
            return False
    return False


async def read_uploads(files: list[UploadFile]) -> list[tuple[str, bytes]]:
    """Read and validate uploads into memory as (extension, bytes) pairs."""
    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(400, f"Upload at most {MAX_UPLOAD_FILES} files.")
    out: list[tuple[str, bytes]] = []
    for upload in files:
        ext = Path(Path(upload.filename or "").name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(400, f"{ext or 'This file type'} isn't supported. Use PDF, JPG, PNG, WEBP or TXT.")
        data = await upload.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, f"Each file must be under {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.")
        if not validate_magic_bytes(ext, data):
            raise HTTPException(400, "A file's content doesn't match its file type.")
        out.append((ext, data))
    return out


@contextmanager
def temp_files(items: list[tuple[str, bytes]]) -> Iterator[list[Path]]:
    """Write uploads to a private temp dir under random names; delete it all afterwards."""
    with tempfile.TemporaryDirectory(prefix="lakcivics_upload_") as tmp_dir:
        root = Path(tmp_dir).resolve()
        paths: list[Path] = []
        for ext, data in items:
            dest = (root / f"{uuid.uuid4().hex}{ext}").resolve()
            if dest.parent != root:
                raise HTTPException(400, "Invalid upload destination.")
            dest.write_bytes(data)
            paths.append(dest)
        yield paths
