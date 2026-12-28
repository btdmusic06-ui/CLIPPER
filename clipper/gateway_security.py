"""Gateway HMAC signing, upload magic-byte validation, and security headers."""
from __future__ import annotations

import hashlib
import hmac
import os
import time
from pathlib import Path
from typing import Iterable

from fastapi import HTTPException, Request, Response
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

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


_PRIVATE_RESPONSE_ROOTS = ('/auth', '/projects', '/api', '/publishing', '/mcp')
_PRIVATE_RESPONSE_CACHE_HEADERS = {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store',
}


class PrivateResponseCacheControl:
    """Never reuse a previous user's authenticated API response or media bytes.

    This is a streaming ASGI header-only layer: it never reads, buffers, or
    transforms the request/response body, Range status, or authentication.
    Public landing/static routes retain their existing cache behavior.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get('path', '')
        if scope['type'] != 'http' or not any(
            path == root or path.startswith(root + '/') for root in _PRIVATE_RESPONSE_ROOTS
        ):
            await self.app(scope, receive, send)
            return

        async def send_private(message: Message) -> None:
            if message['type'] == 'http.response.start':
                headers = MutableHeaders(scope=message)
                for name, value in _PRIVATE_RESPONSE_CACHE_HEADERS.items():
                    headers[name] = value
                vary = [part.strip() for value in headers.getlist('vary') for part in value.split(',') if part.strip()]
                known = {part.lower() for part in vary}
                if '*' not in known:
                    for required in ('Cookie', 'Authorization'):
                        if required.lower() not in known:
                            vary.append(required)
                    headers['Vary'] = ', '.join(vary)
            await send(message)

        await self.app(scope, receive, send_private)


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
    signed = f'{ts}.{request.method.upper()}.{request.url.path}?{request.url.query}.'.encode('utf-8') + body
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
