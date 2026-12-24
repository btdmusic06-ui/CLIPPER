"""API keys, Bearer authentication, per-key sliding-window rate limiting, and HMAC-signed webhooks."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from collections import deque
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from clipper import accounts, ingestion

# Only the CLIPEX app's own sign-in creates keys with this scope. It opens nothing but /api/social/link.
SOCIAL_LINK_SCOPE = 'social'

VALID_SCOPES = frozenset({'read', 'write', 'admin', 'projects', 'webhooks', '*'})


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode('utf-8')).hexdigest()


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS api_keys (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            name TEXT NOT NULL,
            key_prefix TEXT NOT NULL,
            key_hash TEXT UNIQUE NOT NULL,
            scopes TEXT NOT NULL,
            created_at TEXT NOT NULL,
            revoked_at TEXT
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS webhooks (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            url TEXT NOT NULL,
            secret TEXT NOT NULL,
            events TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS webhook_deliveries (
            id TEXT PRIMARY KEY,
            webhook_id TEXT NOT NULL,
            owner TEXT NOT NULL,
            event TEXT NOT NULL,
            payload TEXT NOT NULL,
            signature TEXT NOT NULL,
            status_code INTEGER,
            response_body TEXT,
            success INTEGER NOT NULL DEFAULT 0,
            error TEXT,
            delivered_at TEXT NOT NULL
        )'''
    )
    return c


def normalize_scopes(scopes: list[str] | None) -> list[str]:
    if not scopes:
        return ['read', 'write']
    cleaned: list[str] = []
    for s in scopes:
        tok = str(s).strip().lower()
        if not tok:
            continue
        if tok not in VALID_SCOPES:
            raise ValueError(f'Unknown scope: {tok}')
        if tok not in cleaned:
            cleaned.append(tok)
    if not cleaned:
        raise ValueError('At least one valid scope is required')
    return cleaned


def create_key(
    path: Path | str, owner: str, name: str, scopes: list[str] | None = None, *, social_link: bool = False,
) -> dict[str, Any]:
    clean_name = (name or '').strip()
    if not clean_name or len(clean_name) > 80:
        raise ValueError('Key name must be 1-80 characters')
    clean_scopes = [SOCIAL_LINK_SCOPE] if social_link else normalize_scopes(scopes)
    raw_key = f'clp_{secrets.token_urlsafe(32)}'
    key_prefix = raw_key[:12]
    key_id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO api_keys (id, owner, name, key_prefix, key_hash, scopes, created_at, revoked_at) VALUES (?,?,?,?,?,?,?,NULL)',
            (key_id, owner, clean_name, key_prefix, _hash_key(raw_key), json.dumps(clean_scopes), now),
        )
    return {
        'id': key_id,
        'name': clean_name,
        'key_prefix': key_prefix,
        'key': raw_key,
        'scopes': clean_scopes,
        'created_at': now,
        'revoked_at': None,
    }


def list_keys(path: Path | str, owner: str) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT id, name, key_prefix, scopes, created_at, revoked_at FROM api_keys WHERE owner=? ORDER BY created_at DESC',
            (owner,),
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        out.append({
            'id': r['id'],
            'name': r['name'],
            'key_prefix': r['key_prefix'],
            'scopes': json.loads(r['scopes']),
            'created_at': r['created_at'],
            'revoked_at': r['revoked_at'],
            'revoked': r['revoked_at'] is not None,
        })
    return out


def revoke_key(path: Path | str, owner: str, key_id: str) -> bool:
    now = _utc_now()
    with closing(connect(path)) as c, c:
        cur = c.execute(
            'UPDATE api_keys SET revoked_at=? WHERE id=? AND owner=? AND revoked_at IS NULL',
            (now, key_id, owner),
        )
        return cur.rowcount == 1


def authenticate_bearer(path: Path | str, raw_key: str) -> dict[str, Any] | None:
    if not raw_key or not isinstance(raw_key, str) or len(raw_key) > 512:
        return None
    key_hash = _hash_key(raw_key.strip())
    with closing(connect(path)) as c:
        row = c.execute(
            'SELECT id, owner, name, key_prefix, scopes, revoked_at FROM api_keys WHERE key_hash=?',
            (key_hash,),
        ).fetchone()
    if not row or row['revoked_at'] is not None:
        return None
    acct = accounts.account(path, row['owner'])
    if not acct:
        return None
    acct['_api_key'] = {
        'id': row['id'],
        'name': row['name'],
        'key_prefix': row['key_prefix'],
        'scopes': json.loads(row['scopes']),
    }
    return acct


def has_scope(account: dict[str, Any], required: str) -> bool:
    key_info = account.get('_api_key')
    if not key_info:
        return True  # Cookie session has full owner permissions
    scopes = set(key_info.get('scopes') or [])
    if '*' in scopes or 'admin' in scopes:
        return True
    if required in scopes:
        return True
    if required == 'read' and ('write' in scopes or 'projects' in scopes):
        return True
    return False


class SlidingWindowLimiter:
    """Thread-safe per-key sliding-window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}

    def _config(self) -> tuple[int, float]:
        try:
            limit = int(os.environ.get('CLIPPER_RATE_LIMIT', '60'))
        except ValueError:
            limit = 60
        try:
            window = float(os.environ.get('CLIPPER_RATE_LIMIT_WINDOW', '60'))
        except ValueError:
            window = 60.0
        return max(1, limit), max(0.1, window)

    def check(self, key_id: str, *, limit_override: int | None = None) -> tuple[bool, int, int]:
        limit, window = self._config()
        if limit_override is not None and not os.environ.get('CLIPPER_RATE_LIMIT'):
            limit = max(1, int(limit_override))
        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            q = self._hits.setdefault(key_id, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                return False, limit, 0
            q.append(now)
            remaining = max(0, limit - len(q))
            return True, limit, remaining

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowLimiter()


def validate_webhook_url(url: str) -> str:
    clean = (url or '').strip()
    if not clean:
        raise ValueError('Webhook URL is required')
    parsed = urlparse(clean)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
        raise ValueError('Webhook URL must use http or https with a valid host')
    allow_local = os.environ.get('CLIPPER_ALLOW_LOCAL_WEBHOOKS', '').strip().lower() in ('1', 'true', 'yes', 'on')
    if allow_local and parsed.hostname.lower() in ('127.0.0.1', 'localhost', '::1'):
        return clean
    return ingestion.validate_public_url(clean, resolve_dns=True)


def create_webhook(
    path: Path | str,
    owner: str,
    url: str,
    events: list[str] | None = None,
    secret: str | None = None,
    enabled: bool = True,
) -> dict[str, Any]:
    clean_url = validate_webhook_url(url)
    clean_events = [str(e).strip() for e in (events or ['project.completed']) if str(e).strip()]
    if not clean_events:
        clean_events = ['project.completed']
    wh_secret = (secret or '').strip() or f'whsec_{secrets.token_hex(24)}'
    wh_id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO webhooks (id, owner, url, secret, events, enabled, created_at) VALUES (?,?,?,?,?,?,?)',
            (wh_id, owner, clean_url, wh_secret, json.dumps(clean_events), 1 if enabled else 0, now),
        )
    return {
        'id': wh_id,
        'url': clean_url,
        'secret': wh_secret,
        'events': clean_events,
        'enabled': bool(enabled),
        'created_at': now,
    }


def list_webhooks(path: Path | str, owner: str) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT id, url, events, enabled, created_at FROM webhooks WHERE owner=? ORDER BY created_at DESC',
            (owner,),
        ).fetchall()
    return [
        {
            'id': r['id'],
            'url': r['url'],
            'events': json.loads(r['events']),
            'enabled': bool(r['enabled']),
            'created_at': r['created_at'],
        }
        for r in rows
    ]


def get_webhook(path: Path | str, owner: str, webhook_id: str) -> dict[str, Any] | None:
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT id, owner, url, secret, events, enabled, created_at FROM webhooks WHERE id=? AND owner=?',
            (webhook_id, owner),
        ).fetchone()
    if not r:
        return None
    return {
        'id': r['id'],
        'owner': r['owner'],
        'url': r['url'],
        'secret': r['secret'],
        'events': json.loads(r['events']),
        'enabled': bool(r['enabled']),
        'created_at': r['created_at'],
    }


def delete_webhook(path: Path | str, owner: str, webhook_id: str) -> bool:
    with closing(connect(path)) as c, c:
        cur = c.execute('DELETE FROM webhooks WHERE id=? AND owner=?', (webhook_id, owner))
        return cur.rowcount == 1


def sign_payload(secret: str, payload_bytes: bytes) -> str:
    digest = hmac.new(secret.encode('utf-8'), payload_bytes, hashlib.sha256).hexdigest()
    return f'sha256={digest}'


def deliver_webhook(
    path: Path | str,
    webhook: dict[str, Any],
    event: str,
    data: dict[str, Any],
    *,
    timeout: float = 5.0,
) -> dict[str, Any]:
    delivery_id = uuid.uuid4().hex
    now = _utc_now()
    body = {
        'id': delivery_id,
        'event': event,
        'timestamp': now,
        'data': data,
    }
    payload_str = json.dumps(body, separators=(',', ':'), sort_keys=True)
    payload_bytes = payload_str.encode('utf-8')
    signature = sign_payload(webhook['secret'], payload_bytes)
    headers = {
        'Content-Type': 'application/json',
        'X-Clipper-Event': event,
        'X-Clipper-Delivery': delivery_id,
        'X-Clipper-Signature': signature,
    }
    status_code: int | None = None
    response_body = ''
    success = False
    error_msg: str | None = None
    try:
        validate_webhook_url(webhook['url'])
        resp = httpx.post(webhook['url'], content=payload_bytes, headers=headers, timeout=timeout)
        status_code = resp.status_code
        response_body = (resp.text or '')[:1000]
        success = 200 <= resp.status_code < 300
    except Exception as exc:
        error_msg = str(exc)[:300]

    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO webhook_deliveries
               (id, webhook_id, owner, event, payload, signature, status_code, response_body, success, error, delivered_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
            (
                delivery_id,
                webhook['id'],
                webhook['owner'],
                event,
                payload_str,
                signature,
                status_code,
                response_body,
                1 if success else 0,
                error_msg,
                now,
            ),
        )
    return {
        'delivery_id': delivery_id,
        'webhook_id': webhook['id'],
        'event': event,
        'signature': signature,
        'status_code': status_code,
        'response_body': response_body,
        'success': success,
        'error': error_msg,
        'delivered_at': now,
    }


def list_deliveries(path: Path | str, owner: str, webhook_id: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        if webhook_id:
            rows = c.execute(
                'SELECT id, webhook_id, event, status_code, response_body, success, error, delivered_at FROM webhook_deliveries WHERE owner=? AND webhook_id=? ORDER BY delivered_at DESC LIMIT ?',
                (owner, webhook_id, limit),
            ).fetchall()
        else:
            rows = c.execute(
                'SELECT id, webhook_id, event, status_code, response_body, success, error, delivered_at FROM webhook_deliveries WHERE owner=? ORDER BY delivered_at DESC LIMIT ?',
                (owner, limit),
            ).fetchall()
    return [
        {
            'id': r['id'],
            'webhook_id': r['webhook_id'],
            'event': r['event'],
            'status_code': r['status_code'],
            'response_body': r['response_body'],
            'success': bool(r['success']),
            'error': r['error'],
            'delivered_at': r['delivered_at'],
        }
        for r in rows
    ]


def dispatch_event(path: Path | str, owner: str, event: str, data: dict[str, Any]) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT id, owner, url, secret, events, enabled FROM webhooks WHERE owner=? AND enabled=1',
            (owner,),
        ).fetchall()
    results: list[dict[str, Any]] = []
    for r in rows:
        events = json.loads(r['events'])
        if '*' in events or event in events:
            wh = {
                'id': r['id'],
                'owner': r['owner'],
                'url': r['url'],
                'secret': r['secret'],
                'events': events,
                'enabled': True,
            }
            results.append(deliver_webhook(path, wh, event, data))
    return results
