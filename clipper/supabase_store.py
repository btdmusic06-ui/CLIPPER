"""Optional backend-only Supabase PostgreSQL / Auth adapter.

Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY strictly on the backend.
When unconfigured, CLIPPER runs cleanly against local SQLite without simulating
remote database connectivity.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import time
from typing import Any

import httpx

LOG = logging.getLogger('uvicorn.error')


def _url() -> str:
    return (os.environ.get('SUPABASE_URL') or '').strip().rstrip('/')


def _service_key() -> str:
    return (os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or '').strip()


def _anon_key() -> str:
    return (os.environ.get('SUPABASE_ANON_KEY') or '').strip()


def _jwt_secret() -> str:
    return (os.environ.get('SUPABASE_JWT_SECRET') or '').strip()


def is_configured() -> bool:
    return bool(_url() and _service_key())


def supabase_status() -> dict[str, Any]:
    url = _url()
    service = _service_key()
    anon = _anon_key()
    configured = bool(url and service)
    return {
        'configured': configured,
        'auth_configured': bool(url and (anon or service)),
        'jwt_verify_configured': bool(_jwt_secret() or (url and (anon or service))),
        'url_set': bool(url),
        'service_role_set': bool(service),
        'backend': 'supabase' if configured else 'sqlite-local',
    }


def _headers(*, use_service_role: bool = True, prefer: str | None = None) -> dict[str, str]:
    key = _service_key() if use_service_role else (_anon_key() or _service_key())
    headers = {
        'apikey': key,
        'Authorization': f'Bearer {key}',
        'Content-Type': 'application/json',
    }
    if prefer:
        headers['Prefer'] = prefer
    return headers


def sync_table_row(table: str, payload: dict[str, Any], *, on_conflict: str | None = None) -> bool:
    """Best-effort upsert to Supabase PostgREST when configured on the backend."""
    if not is_configured():
        return False
    allowed_tables = {
        'profiles',
        'projects',
        'videos',
        'clips',
        'processing_jobs',
        'transcripts',
        'editing_templates',
        'subscriptions',
        'credit_transactions',
        'usage_records',
        'exports',
        'notifications',
        'admin_audit_logs',
        'plan_configs',
        'credit_packs',
        'feature_flags',
        'support_tickets',
    }
    if table not in allowed_tables:
        raise ValueError(f'Disallowed Supabase table: {table}')
    url = f'{_url()}/rest/v1/{table}'
    if on_conflict:
        url = f'{url}?on_conflict={on_conflict}'
    try:
        resp = httpx.post(
            url,
            headers=_headers(use_service_role=True, prefer='resolution=merge-duplicates,return=minimal'),
            json=payload,
            timeout=5.0,
        )
        if resp.is_success:
            return True
        LOG.warning('Supabase sync skipped for %s (HTTP %s)', table, resp.status_code)
    except Exception as exc:
        LOG.warning('Supabase sync failed for %s (%s)', table, type(exc).__name__)
    return False


def _b64url_decode(segment: str) -> bytes:
    pad = '=' * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + pad)


def verify_access_token(token: str) -> dict[str, Any] | None:
    """Verify a Supabase Auth JWT (HS256 via SUPABASE_JWT_SECRET or /auth/v1/user)."""
    if not token or not isinstance(token, str) or token.count('.') != 2:
        return None
    secret = _jwt_secret()
    if secret:
        try:
            header_b64, payload_b64, sig_b64 = token.split('.')
            header = json.loads(_b64url_decode(header_b64))
            if header.get('alg') != 'HS256':
                return None
            signed = f'{header_b64}.{payload_b64}'.encode('ascii')
            expected = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).digest()
            actual = _b64url_decode(sig_b64)
            if not hmac.compare_digest(expected, actual):
                return None
            claims = json.loads(_b64url_decode(payload_b64))
            exp = claims.get('exp')
            if exp is not None and float(exp) < time.time():
                return None
            return claims
        except Exception:
            return None
    if not (_url() and (_anon_key() or _service_key())):
        return None
    try:
        key = _anon_key() or _service_key()
        resp = httpx.get(
            f'{_url()}/auth/v1/user',
            headers={'apikey': key, 'Authorization': f'Bearer {token}'},
            timeout=5.0,
        )
        if resp.is_success:
            return resp.json()
    except Exception:
        return None
    return None


def send_password_reset(email: str, *, redirect_to: str | None = None) -> bool:
    """Trigger Supabase Auth password recovery email when configured."""
    if not (_url() and (_anon_key() or _service_key())):
        return False
    body: dict[str, Any] = {'email': email.strip().lower()}
    if redirect_to:
        body['redirect_to'] = redirect_to
    try:
        resp = httpx.post(
            f'{_url()}/auth/v1/recover',
            headers=_headers(use_service_role=False),
            json=body,
            timeout=8.0,
        )
        return resp.is_success
    except Exception as exc:
        LOG.warning('Supabase password recovery failed (%s)', type(exc).__name__)
        return False
