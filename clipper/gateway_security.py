"""Gateway HMAC signing, upload magic-byte validation, and security headers."""
from __future__ import annotations

import hashlib
import hmac
import os
import time
from pathlib import Path
from typing import Iterable

from fastapi import HTTPException, Request, Response

ALLOWED_MEDIA_EXTS = {
    '.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.ts',
    '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac',
}

_DANGEROUS_PREFIXES = (
    b'<!doctype html',
    b'<html',
    b'<script',
    b'<svg',
    b'<?xml',
    b'<?php',
    b'mz',          # Windows PE executable
    b'\x7felf',     # Linux ELF executable
    b'#!',          # Shell script
    b'\xca\xfe\xba\xbe',  # Mach-O fat binary
    b'\xfe\xed\xfa',      # Mach-O binary
)

SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}


def max_upload_bytes() -> int:
    mb = int(os.environ.get('CLIPPER_MAX_UPLOAD_MB') or 4096)
    return max(1, mb) * 1024 * 1024


def apply_security_headers(response: Response) -> Response:
    for k, v in SECURITY_HEADERS.items():
        if k not in response.headers:
            response.headers[k] = v
    return response


def verify_gateway_hmac(request: Request, body: bytes) -> None:
    """Verify HMAC-SHA256 service-to-service signature when CLIPPER_REQUIRE_GATEWAY_HMAC=1."""
    if os.environ.get('CLIPPER_REQUIRE_GATEWAY_HMAC', '0').strip() not in ('1', 'true', 'yes'):
        return
    if request.url.path in ('/health', '/api/billing/webhook'):
        return
    secret = (os.environ.get('CLIPPER_GATEWAY_SECRET') or '').strip()
    if not secret:
        raise HTTPException(503, 'Gateway secret is not configured')
    ts_raw = request.headers.get('x-clipper-timestamp') or ''
    sig = request.headers.get('x-clipper-signature') or ''
    try:
        ts = int(ts_raw)
    except ValueError:
        raise HTTPException(401, 'Missing or invalid gateway timestamp')
    if abs(int(time.time()) - ts) > 300:
        raise HTTPException(401, 'Expired gateway signature')
    signed = f'{ts}.{request.method.upper()}.{request.url.path}.'.encode('utf-8') + body
    expected = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig.strip().lower()):
        raise HTTPException(401, 'Invalid gateway signature')


def validate_uploaded_media(
    path: Path,
    filename: str | None,
    *,
    allowed_exts: Iterable[str] = ALLOWED_MEDIA_EXTS,
) -> None:
    """Reject dangerous extensions, oversized uploads, and non-media executable/script headers."""
    safe_name = Path(filename or '').name
    ext = Path(safe_name).suffix.lower()
    if ext and ext not in set(allowed_exts):
        raise HTTPException(422, f'Unsupported media file extension: {ext}')
    size = path.stat().st_size if path.is_file() else 0
    if size == 0:
        raise HTTPException(422, 'Uploaded file is empty')
    if size > max_upload_bytes():
        raise HTTPException(413, 'Uploaded file exceeds maximum allowed size')
    with path.open('rb') as f:
        head = f.read(64)
    head_l = head.lstrip().lower()
    for prefix in _DANGEROUS_PREFIXES:
        if head_l.startswith(prefix):
            raise HTTPException(422, 'File content rejected by upload security check')
    # Reject generic ZIP archives disguised as video uploads
    if head.startswith(b'PK\x03\x04'):
        raise HTTPException(422, 'Archive files are not permitted as media uploads')
