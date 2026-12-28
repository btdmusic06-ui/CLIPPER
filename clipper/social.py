"""Social media accounts, encrypted OAuth sessions, direct video publishing queue, and background worker."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import queue
import re
import secrets
import sqlite3
import threading
import time
import uuid
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from clipper import api_keys, social_crypto, social_providers, storage, teams, youtube_lifecycle
from clipper.social_providers import SocialProviderError

STATE_TTL_SECONDS = 600
DESKTOP_FLOW_TTL_SECONDS = 600
TOKEN_REFRESH_BUFFER_SECONDS = 300
STALE_LOCK_SECONDS = 600
RETRY_BACKOFF_SECONDS = (30, 120, 600, 1800)
DEFAULT_MAX_ATTEMPTS = 4
MEDIA_TOKEN_TTL_SECONDS = 3600

LOG = logging.getLogger(__name__)

POST_STATUSES = ('draft', 'scheduled', 'publishing', 'published', 'failed', 'cancelled')


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).astimezone(timezone.utc).isoformat()


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _normalize_tz(tz_name: str | None) -> str:
    candidate = (tz_name or 'UTC').strip() or 'UTC'
    try:
        ZoneInfo(candidate)
        return candidate
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return 'UTC'


def _audit(path: Path | str, owner: str, action: str, resource_type: str, resource_id: str, meta: dict[str, Any] | None = None) -> None:
    try:
        teams.log_audit(path, owner, action, resource_type, resource_id, meta or {})
    except Exception:
        pass


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path, timeout=30.0)
    c.row_factory = sqlite3.Row
    try:
        c.execute('PRAGMA journal_mode=WAL')
    except Exception:
        pass
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_oauth_states (
            state_hash TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            platform TEXT NOT NULL,
            code_verifier_enc TEXT NOT NULL,
            redirect_uri TEXT NOT NULL,
            return_to TEXT,
            desktop_flow_id TEXT,
            reconnect_connection_id TEXT,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            consumed_at TEXT
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_desktop_flows (
            flow_id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            platform TEXT NOT NULL,
            poll_token_hash TEXT NOT NULL,
            status TEXT NOT NULL,
            connection_ids_json TEXT NOT NULL,
            error TEXT,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_accounts (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            platform TEXT NOT NULL,
            platform_account_id TEXT NOT NULL,
            account_type TEXT NOT NULL DEFAULT 'account',
            username TEXT NOT NULL DEFAULT '',
            display_name TEXT NOT NULL DEFAULT '',
            avatar_url TEXT NOT NULL DEFAULT '',
            access_token_enc TEXT,
            refresh_token_enc TEXT,
            token_expires_at TEXT,
            scopes_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'connected',
            metadata_json TEXT NOT NULL DEFAULT '{}',
            last_error TEXT,
            last_refreshed_at TEXT,
            connected_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(owner, platform, platform_account_id)
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_social_accounts_owner ON social_accounts(owner, platform)')
    if 'hub_connection_id' not in {r[1] for r in c.execute('PRAGMA table_info(social_accounts)')}:
        # Set when the hosted CLIPEX backend holds this account's tokens (see social_relay).
        try:
            c.execute('ALTER TABLE social_accounts ADD COLUMN hub_connection_id TEXT')
        except sqlite3.OperationalError as exc:  # another connection added it first
            if 'duplicate column' not in str(exc).lower():
                raise
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_posts (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            social_account_id TEXT NOT NULL,
            platform TEXT NOT NULL,
            project_id TEXT NOT NULL,
            clip_index INTEGER NOT NULL,
            edit_revision TEXT,
            title TEXT NOT NULL DEFAULT '',
            caption TEXT NOT NULL DEFAULT '',
            hashtags_json TEXT NOT NULL DEFAULT '[]',
            thumbnail_path TEXT,
            thumbnail_source TEXT,
            privacy TEXT,
            platform_options_json TEXT NOT NULL DEFAULT '{}',
            mode TEXT NOT NULL DEFAULT 'scheduled',
            status TEXT NOT NULL DEFAULT 'draft',
            scheduled_at TEXT,
            timezone TEXT NOT NULL DEFAULT 'UTC',
            idempotency_key TEXT,
            remote_post_id TEXT,
            remote_post_url TEXT,
            remote_container_id TEXT,
            status_detail TEXT,
            attempts INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 4,
            next_retry_at TEXT,
            locked_by TEXT,
            locked_at TEXT,
            last_error TEXT,
            analytics_json TEXT,
            analytics_fetched_at TEXT,
            published_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(owner, idempotency_key)
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_social_posts_owner ON social_posts(owner, status, scheduled_at)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_publish_attempts (
            id TEXT PRIMARY KEY,
            post_id TEXT NOT NULL,
            owner TEXT NOT NULL,
            attempt_number INTEGER NOT NULL,
            status TEXT NOT NULL,
            remote_id TEXT,
            error TEXT,
            started_at TEXT NOT NULL,
            finished_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_social_attempts_post ON social_publish_attempts(post_id)')
    youtube_lifecycle.schema(c)
    c.commit()
    return c


# ---------------------------------------------------------------------------
# Public DTO helpers (strictly exclude encrypted tokens and internal hashes)
# ---------------------------------------------------------------------------

def redirect_base_info(base_url: str = '') -> tuple[str, str, bool]:
    """Return ``(base_url, source, is_ephemeral)`` for OAuth callback URIs."""
    override = (os.environ.get('CLIPPER_SOCIAL_REDIRECT_BASE') or '').strip().rstrip('/')
    if override:
        return override, 'env', False
    pub = (os.environ.get('CLIPPER_PUBLIC_URL') or '').strip().rstrip('/')
    if pub:
        return pub, 'public_url', False
    clean_base = base_url.strip().rstrip('/')
    fallback_flag = os.environ.get('CLIPEX_ENGINE_PORT_FALLBACK')
    if fallback_flag == '1':
        return clean_base, 'ephemeral_desktop_port', True
    if fallback_flag == '0':
        return clean_base, 'stable_desktop_port', False
    return clean_base, 'request_origin', False


def redirect_uri_for(platform: str, base_url: str) -> str:
    base, _, _ = redirect_base_info(base_url)
    return f'{base}/api/social/oauth/{platform}/callback'


def platform_statuses(db_path: Path | str, base_url: str = '') -> dict[str, Any]:
    _, redirect_source, redirect_ephemeral = redirect_base_info(base_url)
    loaded_raw = (os.environ.get('CLIPEX_LOADED_ENV_FILES') or '').strip()
    loaded_files = [p for p in loaded_raw.split(os.pathsep) if p] if loaded_raw else []
    desktop_env_path = str(Path(db_path).resolve().parent / '.env') if str(db_path) != ':memory:' else ''
    items = []
    for pid in social_providers.PLATFORMS:
        spec = social_providers.get_spec(pid)
        missing = social_providers.missing_env_vars(pid)
        items.append({
            'id': spec.id,
            'label': spec.label,
            'configured': len(missing) == 0,
            'missing_env': missing,
            'required_env': list(spec.env_vars),
            'optional_env': list(spec.optional_env_vars),
            'scopes': social_providers.requested_scopes(pid),
            'redirect_uri': redirect_uri_for(spec.id, base_url) if base_url else f'/api/social/oauth/{spec.id}/callback',
            'docs_url': spec.docs_url,
            'api_tier': spec.api_tier,
            'review_requirements': spec.review_requirements,
            'supports_refresh': spec.supports_refresh,
            'supports_thumbnail': spec.supports_thumbnail,
            'supports_analytics': spec.supports_analytics,
            'supports_title': spec.supports_title,
            'supports_direct_upload': spec.supports_direct_upload,
            'requires_public_media_url': spec.requires_public_media_url,
            'public_media_ready': bool(_public_media_base_ready()),
            'max_caption_length': spec.max_caption_length,
            'max_title_length': spec.max_title_length,
            'max_video_mb': spec.max_video_mb,
            'recommended_ratios': list(spec.recommended_ratios),
            'privacy_options': list(spec.privacy_options),
            'default_privacy': spec.default_privacy,
            'notes': spec.notes,
        })
    return {
        'platforms': items,
        'encryption': social_crypto.key_status(db_path),
        'public_media_ready': bool(_public_media_base_ready()),
        'redirect_base_source': redirect_source,
        'redirect_uri_ephemeral': redirect_ephemeral,
        'desktop_env_path': desktop_env_path,
        'desktop_env_loaded': loaded_files,
    }


def _safe_account(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    d = dict(row)
    status = str(d.get('status') or 'disconnected')
    expires_at = _parse_dt(d.get('token_expires_at'))
    if status == 'connected' and expires_at is not None:
        has_refresh = bool(d.get('refresh_token_enc'))
        now = _utc_now()
        if expires_at <= now:
            status = 'token_expiring' if has_refresh else 'reauth_required'
        elif not has_refresh and expires_at <= now + timedelta(hours=24):
            status = 'token_expiring'
        elif has_refresh and expires_at <= now + timedelta(seconds=TOKEN_REFRESH_BUFFER_SECONDS):
            status = 'token_expiring'
    try:
        scopes = json.loads(d.get('scopes_json') or '[]')
    except ValueError:
        scopes = []
    try:
        metadata = json.loads(d.get('metadata_json') or '{}')
    except ValueError:
        metadata = {}
    return {
        'id': d['id'],
        'platform': d['platform'],
        'platform_account_id': d['platform_account_id'],
        'account_type': d.get('account_type') or 'account',
        'username': d.get('username') or '',
        'display_name': d.get('display_name') or '',
        'avatar_url': d.get('avatar_url') or '',
        'status': status,
        'has_refresh_token': bool(d.get('refresh_token_enc') or d.get('hub_connection_id')),
        'token_expires_at': d.get('token_expires_at'),
        'scopes': scopes,
        'metadata': metadata,
        'last_error': d.get('last_error'),
        'last_refreshed_at': d.get('last_refreshed_at'),
        **({'youtube_validated_at': d.get('youtube_validated_at') or d.get('connected_at')} if d['platform'] == 'youtube' else {}),
        'connected_at': d.get('connected_at'),
        'updated_at': d.get('updated_at'),
    }


def _post_options(raw: Any) -> dict[str, Any]:
    try:
        opts = json.loads(raw or '{}')
        return opts if isinstance(opts, dict) else {}
    except (ValueError, TypeError):
        return {}


def _needs_youtube_audience(row) -> bool:
    return row['platform'] == 'youtube' and not social_providers.has_youtube_audience(
        _post_options(row['platform_options_json']))


def _validate_post_audience(platform: str, options: Any) -> None:
    try:
        social_providers.require_youtube_audience(platform, options)
    except SocialProviderError as exc:
        raise ValueError(str(exc)) from exc


def _pause_audience(c, post_id: str) -> None:
    c.execute(
        "UPDATE social_posts SET status='needs_audience', next_retry_at=NULL, locked_by=NULL,"
        "locked_at=NULL, last_error=?, updated_at=? WHERE id=? AND remote_post_id IS NULL"
        " AND status IN ('draft','scheduled','failed','publishing','needs_audience')",
        (social_providers.YOUTUBE_AUDIENCE_REQUIRED, _utc_iso(), post_id),
    )


def _safe_post(row: sqlite3.Row | dict[str, Any], account_row: dict[str, Any] | None = None) -> dict[str, Any]:
    d = dict(row)
    try:
        hashtags = json.loads(d.get('hashtags_json') or '[]')
    except ValueError:
        hashtags = []
    opts = _post_options(d.get('platform_options_json'))
    analytics = None
    if d.get('analytics_json'):
        try:
            analytics = json.loads(d['analytics_json'])
        except ValueError:
            analytics = None
    out = {
        'id': d['id'],
        'social_account_id': d['social_account_id'],
        'platform': d['platform'],
        'project_id': d['project_id'],
        'clip_index': int(d['clip_index']),
        'edit_revision': d.get('edit_revision'),
        'title': d.get('title') or '',
        'caption': d.get('caption') or '',
        'hashtags': hashtags,
        'has_thumbnail': bool(d.get('thumbnail_path')),
        'thumbnail_source': d.get('thumbnail_source'),
        'privacy': d.get('privacy'),
        'platform_options': opts,
        'mode': d.get('mode') or 'scheduled',
        'status': d.get('status') or 'draft',
        'scheduled_at': d.get('scheduled_at'),
        'timezone': d.get('timezone') or 'UTC',
        'idempotency_key': d.get('idempotency_key'),
        'remote_post_id': d.get('remote_post_id'),
        'remote_post_url': d.get('remote_post_url') or '',
        'remote_container_id': d.get('remote_container_id') or '',
        'status_detail': d.get('status_detail') or '',
        'attempts': int(d.get('attempts') or 0),
        'max_attempts': int(d.get('max_attempts') or DEFAULT_MAX_ATTEMPTS),
        'next_retry_at': d.get('next_retry_at'),
        'last_error': d.get('last_error'),
        'analytics': analytics,
        'analytics_fetched_at': d.get('analytics_fetched_at'),
        'published_at': d.get('published_at'),
        'created_at': d.get('created_at'),
        'updated_at': d.get('updated_at'),
    }
    if d.get('platform') == 'youtube' and not d.get('remote_post_id') and out['status'] in (
        'draft', 'scheduled', 'failed', 'needs_audience', 'publishing'
    ) and not social_providers.has_youtube_audience(opts):
        out['status'] = 'needs_audience'
        out['last_error'] = social_providers.YOUTUBE_AUDIENCE_REQUIRED
    if account_row:
        out['account'] = {
            'id': account_row['id'],
            'username': account_row.get('username') or '',
            'display_name': account_row.get('display_name') or '',
            'avatar_url': account_row.get('avatar_url') or '',
            'status': account_row.get('status') or '',
        }
    return out


# ---------------------------------------------------------------------------
# OAuth Connection Lifecycle (Web & Desktop-to-Browser)
# ---------------------------------------------------------------------------

def start_oauth(
    db_path: Path | str,
    *,
    owner: str,
    platform: str,
    base_url: str,
    return_to: str = '',
    desktop: bool = False,
    reconnect_connection_id: str | None = None,
) -> dict[str, Any]:
    spec = social_providers.get_spec(platform)
    if not social_providers.is_configured(spec.id):
        raise SocialProviderError(
            f'{spec.label} connections are unavailable right now.',
            platform=spec.id,
            status_code=503,
            error_code='not_configured',
        )

    if reconnect_connection_id:
        existing = get_connection(db_path, owner, reconnect_connection_id)
        if not existing or existing['platform'] != spec.id:
            raise ValueError('Reconnect target account not found')

    redirect_uri = redirect_uri_for(spec.id, base_url)
    state = secrets.token_urlsafe(32)
    verifier, _ = social_providers.generate_pkce_pair()
    challenge = social_providers.code_challenge_for(spec.id, verifier)
    verifier_enc = social_crypto.encrypt_secret(verifier, db_path) or ''
    now = _utc_now()
    expires = now + timedelta(seconds=STATE_TTL_SECONDS)

    safe_return = return_to.strip() if return_to.strip().startswith('/') and not return_to.strip().startswith('//') else ''

    flow_id: str | None = None
    poll_token: str | None = None
    with closing(connect(db_path)) as c, c:
        c.execute('DELETE FROM social_oauth_states WHERE expires_at < ?', (_utc_iso(now - timedelta(hours=1)),))
        c.execute('DELETE FROM social_desktop_flows WHERE expires_at < ?', (_utc_iso(now - timedelta(hours=1)),))
        if desktop:
            flow_id = uuid.uuid4().hex
            poll_token = secrets.token_urlsafe(32)
            flow_exp = now + timedelta(seconds=DESKTOP_FLOW_TTL_SECONDS)
            c.execute(
                '''INSERT INTO social_desktop_flows
                   (flow_id, owner, platform, poll_token_hash, status, connection_ids_json, error, created_at, expires_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?)''',
                (flow_id, owner, spec.id, _sha256(poll_token), 'pending', '[]', None, _utc_iso(now), _utc_iso(flow_exp), _utc_iso(now)),
            )
        c.execute(
            '''INSERT INTO social_oauth_states
               (state_hash, owner, platform, code_verifier_enc, redirect_uri, return_to, desktop_flow_id, reconnect_connection_id, created_at, expires_at, consumed_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,NULL)''',
            (
                _sha256(state),
                owner,
                spec.id,
                verifier_enc,
                redirect_uri,
                safe_return or None,
                flow_id,
                reconnect_connection_id,
                _utc_iso(now),
                _utc_iso(expires),
            ),
        )

    auth_url = social_providers.build_authorize_url(
        spec.id,
        redirect_uri=redirect_uri,
        state=state,
        code_challenge=challenge,
    )
    out: dict[str, Any] = {
        'platform': spec.id,
        'authorize_url': auth_url,
        'redirect_uri': redirect_uri,
        'expires_at': _utc_iso(expires),
        'state_preview': state[:8],
    }
    if desktop and flow_id and poll_token:
        out['flow_id'] = flow_id
        out['poll_token'] = poll_token
    return out


def _update_desktop_flow(
    db_path: Path | str,
    flow_id: str | None,
    *,
    status: str,
    connection_ids: list[str] | None = None,
    error: str | None = None,
) -> None:
    if not flow_id:
        return
    with closing(connect(db_path)) as c, c:
        c.execute(
            '''UPDATE social_desktop_flows
               SET status=?, connection_ids_json=?, error=?, updated_at=?
               WHERE flow_id=?''',
            (status, json.dumps(connection_ids or []), error, _utc_iso(), flow_id),
        )


def poll_desktop_flow(db_path: Path | str, *, owner: str, flow_id: str, poll_token: str) -> dict[str, Any] | None:
    if not flow_id or not poll_token:
        return None
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_desktop_flows WHERE flow_id=? AND owner=?', (flow_id, owner)).fetchone()
    if not row:
        return None
    if not hmac.compare_digest(str(row['poll_token_hash']), _sha256(poll_token)):
        return None
    status = str(row['status'])
    exp = _parse_dt(row['expires_at'])
    if status == 'pending' and exp and exp <= _utc_now():
        status = 'expired'
    try:
        conn_ids = json.loads(row['connection_ids_json'] or '[]')
    except ValueError:
        conn_ids = []
    connections = []
    if conn_ids:
        all_conns = {a['id']: a for a in list_connections(db_path, owner)}
        connections = [all_conns[cid] for cid in conn_ids if cid in all_conns]
    return {
        'flow_id': row['flow_id'],
        'platform': row['platform'],
        'status': status,
        'error': row['error'],
        'connection_ids': conn_ids,
        'connections': connections,
        'expires_at': row['expires_at'],
    }


# Reconnecting one of these with a different account is refused: scheduled posts belong to the
# account they were made for, and must not move to another channel.
STRICT_RECONNECT_PLATFORMS = ('youtube', 'tiktok')
# Disconnecting one of these erases everything the platform gave us about the account, as
# YouTube's developer policies require. The customer's own post titles and dates stay.
ERASE_ON_DISCONNECT_PLATFORMS = ('youtube', 'tiktok')


def _check_same_account(
    db_path: Path | str, owner: str, connection_id: str, spec: social_providers.PlatformSpec, results: list,
) -> None:
    target = _get_connection_row(db_path, owner, connection_id)
    if target and target['platform_account_id'] not in {r.platform_account_id for r in results}:
        name = target['display_name'] or target['username']
        raise SocialProviderError(
            f'You chose a different {spec.label} account. Pick "{name}" to reconnect it, '
            'or use Add account to connect another one.',
            platform=spec.id,
            error_code='wrong_account',
        )


_SAFE_OAUTH_CODES = frozenset((
    'access_denied', 'invalid_client', 'invalid_grant', 'redirect_uri_mismatch', 'invalid_scope',
    'unauthorized_client', 'unsupported_grant_type', 'invalid_request', 'server_error',
    'temporarily_unavailable', 'consent_required', 'login_required', 'interaction_required',
    'not_configured', 'permissions_missing', 'wrong_account', 'youtube_account_suspended',
    'accessNotConfigured', 'SERVICE_DISABLED', 'insufficientPermissions', 'quotaExceeded',
    'youtubeSignupRequired', 'authenticatedUserAccountSuspended',
))


def _safe_oauth_code(code: str | None) -> str:
    return code if code in _SAFE_OAUTH_CODES else 'unclassified'


def _connection_problem(spec: social_providers.PlatformSpec, exc: Exception) -> SocialProviderError:
    """Customer-safe messages and metadata-only logging; no provider payload or credential values."""
    if isinstance(exc, SocialProviderError) and exc.status_code is None and not exc.transient:
        if exc.error_code == 'youtube_account_suspended':
            LOG.warning('%s connection refused: code=youtube_account_suspended', spec.id)
        return exc  # written by us, for people
    status = exc.status_code if isinstance(exc, SocialProviderError) else None
    action = getattr(exc, 'action', '')
    safe_action = action if action in ('token exchange', 'channel lookup') else 'oauth'
    LOG.warning('%s connection failed: action=%s status=%s code=%s exception=%s',
                spec.id, safe_action, status, _safe_oauth_code(getattr(exc, 'error_code', '')),
                type(exc).__name__)
    return SocialProviderError(
        f'{spec.label} could not complete the connection. Please try again.',
        platform=spec.id,
        status_code=502,
        error_code='provider_error',
    )


def complete_oauth(
    db_path: Path | str,
    *,
    platform: str,
    state: str,
    code: str | None = None,
    error: str | None = None,
    error_description: str | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    spec = social_providers.get_spec(platform)
    if not state:
        raise SocialProviderError('Missing OAuth state parameter', platform=spec.id, status_code=400)
    state_hash = _sha256(state)
    now = _utc_now()
    with closing(connect(db_path)) as c, c:
        row = c.execute(
            'SELECT * FROM social_oauth_states WHERE state_hash=? AND platform=?',
            (state_hash, spec.id),
        ).fetchone()
        if not row:
            raise SocialProviderError('OAuth state is invalid or expired. Start the connection again.', platform=spec.id, status_code=400)
        consumed = c.execute(
            'UPDATE social_oauth_states SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL',
            (_utc_iso(now), state_hash),
        ).rowcount
    if not consumed:
        raise SocialProviderError('OAuth state was already used. Start a new connection.', platform=spec.id, status_code=400)
    exp = _parse_dt(row['expires_at'])
    if exp and exp <= now:
        _update_desktop_flow(db_path, row['desktop_flow_id'], status='expired', error='Authorization request expired.')
        raise SocialProviderError('OAuth authorization expired. Please try connecting again.', platform=spec.id, status_code=400)

    owner = str(row['owner'])
    flow_id = row['desktop_flow_id']
    return_to = row['return_to'] or ''
    reconnect_id = row['reconnect_connection_id']

    if error:
        cancelled = error == 'access_denied'
        if cancelled:
            msg = f'{spec.label} was not connected because access was not allowed. You can try again any time.'
        else:
            LOG.warning('%s returned an authorization error: code=%s', spec.id, _safe_oauth_code(error))
            msg = f'{spec.label} could not complete the connection. Please try again.'
        _update_desktop_flow(db_path, flow_id, status='cancelled' if cancelled else 'error', error=msg)
        return {
            'ok': False,
            'cancelled': cancelled,
            'platform': spec.id,
            'error': msg,
            'desktop': bool(flow_id),
            'return_to': return_to,
            'connections': [],
        }

    if not code:
        msg = f'{spec.label} could not complete the connection. Please try again.'
        _update_desktop_flow(db_path, flow_id, status='error', error=msg)
        raise SocialProviderError(msg, platform=spec.id, status_code=400)

    code_verifier = social_crypto.decrypt_secret(row['code_verifier_enc'], db_path) or ''
    try:
        results = social_providers.exchange_code(
            spec.id,
            code=code,
            redirect_uri=str(row['redirect_uri']),
            code_verifier=code_verifier,
            http_client=http_client,
        )
        if reconnect_id and spec.id in STRICT_RECONNECT_PLATFORMS:
            _check_same_account(db_path, owner, reconnect_id, spec, results)
    except (SocialProviderError, httpx.HTTPError) as exc:
        problem = _connection_problem(spec, exc)
        _update_desktop_flow(db_path, flow_id, status='error', error=str(problem)[:260])
        raise problem from exc

    now_iso = _utc_iso(now)
    saved_ids: list[str] = []
    pending_audits: list[tuple[str, str, dict[str, Any]]] = []
    with closing(connect(db_path)) as c, c:
        for acct in results:
            if spec.id == 'youtube' and youtube_lifecycle.pending_token(c, acct.refresh_token or acct.access_token):
                raise SocialProviderError('A previous YouTube disconnect is still awaiting Google revocation. Try later or remove access in Google security settings.', platform='youtube', status_code=409)
            access_enc = social_crypto.encrypt_secret(acct.access_token, db_path)
            refresh_enc = social_crypto.encrypt_secret(acct.refresh_token, db_path) if acct.refresh_token else None
            expires_at = _utc_iso(now + timedelta(seconds=int(acct.expires_in))) if acct.expires_in else None
            existing = c.execute(
                'SELECT id, refresh_token_enc FROM social_accounts WHERE owner=? AND platform=? AND platform_account_id=?',
                (owner, spec.id, acct.platform_account_id),
            ).fetchone()
            if reconnect_id and len(results) == 1 and existing is None:
                target = c.execute(
                    'SELECT id FROM social_accounts WHERE id=? AND owner=? AND platform=?',
                    (reconnect_id, owner, spec.id),
                ).fetchone()
                if target:
                    existing = c.execute(
                        'SELECT id, refresh_token_enc FROM social_accounts WHERE id=?',
                        (reconnect_id,),
                    ).fetchone()
            if existing:
                conn_id = str(existing['id'])
                # Keep an existing refresh token if provider omits it during reconnect (e.g. Google).
                final_refresh_enc = refresh_enc or existing['refresh_token_enc']
                c.execute(
                    '''UPDATE social_accounts
                       SET platform_account_id=?, account_type=?, username=?, display_name=?, avatar_url=?,
                           access_token_enc=?, refresh_token_enc=?, token_expires_at=?, scopes_json=?,
                           status='connected', metadata_json=?, last_error=NULL, last_refreshed_at=?, updated_at=?
                       WHERE id=? AND owner=?''',
                    (
                        acct.platform_account_id,
                        acct.account_type,
                        acct.username,
                        acct.display_name,
                        acct.avatar_url,
                        access_enc,
                        final_refresh_enc,
                        expires_at,
                        json.dumps(acct.scopes),
                        json.dumps(acct.metadata),
                        now_iso,
                        now_iso,
                        conn_id,
                        owner,
                    ),
                )
                pending_audits.append(('social.account.reconnected', conn_id, {
                    'platform': spec.id, 'username': acct.username, 'account_type': acct.account_type,
                }))
            else:
                conn_id = uuid.uuid4().hex
                c.execute(
                    '''INSERT INTO social_accounts
                       (id, owner, platform, platform_account_id, account_type, username, display_name, avatar_url,
                        access_token_enc, refresh_token_enc, token_expires_at, scopes_json, status, metadata_json,
                        last_error, last_refreshed_at, connected_at, updated_at)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'connected',?,NULL,?,?,?)''',
                    (
                        conn_id,
                        owner,
                        spec.id,
                        acct.platform_account_id,
                        acct.account_type,
                        acct.username,
                        acct.display_name,
                        acct.avatar_url,
                        access_enc,
                        refresh_enc,
                        expires_at,
                        json.dumps(acct.scopes),
                        json.dumps(acct.metadata),
                        now_iso,
                        now_iso,
                        now_iso,
                    ),
                )
                pending_audits.append(('social.account.connected', conn_id, {
                    'platform': spec.id, 'username': acct.username, 'account_type': acct.account_type,
                }))
            if spec.id == 'youtube':
                c.execute('UPDATE social_accounts SET youtube_validated_at=?,youtube_next_check_at=? WHERE id=? AND owner=?',
                          (now_iso,_utc_iso(now+youtube_lifecycle.VALIDATION_INTERVAL),conn_id,owner))
            saved_ids.append(conn_id)

    for action, conn_id, meta in pending_audits:
        if spec.id in ERASE_ON_DISCONNECT_PLATFORMS:
            meta.pop('username', None)  # the log outlives the connection
        _audit(db_path, owner, action, 'social_account', conn_id, meta)

    _update_desktop_flow(db_path, flow_id, status='connected', connection_ids=saved_ids)
    conns = [get_connection(db_path, owner, cid) for cid in saved_ids]
    return {
        'ok': True,
        'platform': spec.id,
        'desktop': bool(flow_id),
        'return_to': return_to,
        'connections': [x for x in conns if x is not None],
    }


def list_connections(db_path: Path | str, owner: str, platform: str | None = None) -> list[dict[str, Any]]:
    if platform is None or platform.lower() == 'youtube':
        youtube_lifecycle.expire_data(db_path, owner=owner)
    with closing(connect(db_path)) as c:
        if platform:
            rows = c.execute(
                'SELECT * FROM social_accounts WHERE owner=? AND platform=? ORDER BY connected_at DESC',
                (owner, platform.lower()),
            ).fetchall()
        else:
            rows = c.execute(
                'SELECT * FROM social_accounts WHERE owner=? ORDER BY platform, connected_at DESC',
                (owner,),
            ).fetchall()
    return [_safe_account(r) for r in rows]


def get_connection(db_path: Path | str, owner: str, connection_id: str) -> dict[str, Any] | None:
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_accounts WHERE id=? AND owner=?', (connection_id, owner)).fetchone()
    if row and row['platform']=='youtube' and youtube_lifecycle.stale(row,_utc_now()):
        return None  # do not expose expired API profile while worker validates or erases it
    return _safe_account(row) if row else None


def _get_connection_row(db_path: Path | str, owner: str, connection_id: str) -> sqlite3.Row | None:
    with closing(connect(db_path)) as c:
        return c.execute('SELECT * FROM social_accounts WHERE id=? AND owner=?', (connection_id, owner)).fetchone()


def disconnect_connection(
    db_path: Path | str,
    owner: str,
    connection_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> dict[str, Any] | None:
    row = _get_connection_row(db_path, owner, connection_id)
    if not row:
        return None
    if row['hub_connection_id']:
        from clipper import social_relay
        removed = social_relay.disconnect(db_path, owner, row)
        if row['platform']=='youtube' and isinstance(removed,dict):
            updated=_finish_disconnect(db_path,owner,connection_id,'youtube',bool(removed.get('revoked_upstream')))
            if updated:
                updated['revocation_pending']=bool(removed.get('revocation_pending'))
                updated['note']=removed.get('note') or ''
            return updated
        updated = _finish_disconnect(db_path, owner, connection_id, row['platform'], removed)
        if updated and not removed:
            updated['note'] = ('Removed from this app. To remove it from your CLIPEX account as well, '
                               'open Social accounts on the CLIPEX website.')
        return updated
    if row['platform'] == 'youtube':
        return youtube_lifecycle.disconnect(db_path,row,http_client=http_client)
    with closing(connect(db_path)) as c:
        # Preserve the existing other provider behavior.
        shared = c.execute(
            '''SELECT 1 FROM social_accounts WHERE platform=? AND platform_account_id=? AND id<>?
               AND access_token_enc IS NOT NULL''',
            (row['platform'], row['platform_account_id'], connection_id),
        ).fetchone()
    revoked_upstream = False
    try:
        access_tok = social_crypto.decrypt_secret(row['access_token_enc'], db_path) if row['access_token_enc'] else None
        refresh_tok = social_crypto.decrypt_secret(row['refresh_token_enc'], db_path) if row['refresh_token_enc'] else None
        revoked_upstream = not shared and social_providers.revoke_token(
            row['platform'],
            access_token=access_tok,
            refresh_tok=refresh_tok,
            http_client=http_client,
        )
    except Exception:
        revoked_upstream = False
    return _finish_disconnect(db_path, owner, connection_id, row['platform'], revoked_upstream)


def _erase_remote_data(c: sqlite3.Connection, owner: str, connection_id: str) -> None:
    """Forget what the platform returned for this account's posts: video IDs, links and counts."""
    c.execute(
        '''UPDATE social_publish_attempts SET remote_id=NULL
           WHERE owner=? AND post_id IN (SELECT id FROM social_posts WHERE owner=? AND social_account_id=?)''',
        (owner, owner, connection_id),
    )
    c.execute(
        '''UPDATE social_posts SET remote_post_id=NULL, remote_post_url=NULL, remote_container_id=NULL,
               status_detail=NULL, analytics_json=NULL, analytics_fetched_at=NULL
           WHERE owner=? AND social_account_id=?''',
        (owner, connection_id),
    )
    if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='webhook_deliveries'").fetchone():
        c.execute("DELETE FROM webhook_deliveries WHERE owner=? AND event LIKE 'social.post.%' AND instr(payload, ?) > 0",
                  (owner, connection_id))


def erase_connection(c: sqlite3.Connection, owner: str, connection_id: str) -> None:
    row=c.execute('SELECT platform FROM social_accounts WHERE owner=? AND id=?',(owner,connection_id)).fetchone()
    if row and row['platform']=='youtube':
        youtube_lifecycle.purge_connection(c,owner,connection_id)
        return
    c.execute(
        '''UPDATE social_posts SET status='cancelled', last_error='Connected social account was disconnected.',
               next_retry_at=NULL, updated_at=?
           WHERE owner=? AND social_account_id=? AND status='scheduled' ''',
        (_utc_iso(), owner, connection_id),
    )
    _erase_remote_data(c, owner, connection_id)
    c.execute('DELETE FROM social_accounts WHERE id=? AND owner=?', (connection_id, owner))


def _finish_disconnect(
    db_path: Path | str, owner: str, connection_id: str, platform: str, revoked_upstream: bool,
) -> dict[str, Any] | None:
    if platform not in ERASE_ON_DISCONNECT_PLATFORMS:
        return _mark_disconnected(db_path, owner, connection_id, platform, revoked_upstream)
    with closing(connect(db_path)) as c, c:
        erase_connection(c, owner, connection_id)
    _audit(db_path, owner, 'social.account.disconnected', 'social_account', connection_id, {
        'platform': platform, 'revoked_upstream': revoked_upstream,
    })
    return {'id': connection_id, 'platform': platform, 'status': 'disconnected', 'revoked_upstream': revoked_upstream}


def forget_owner(db_path: Path | str, owner: str, *, http_client: httpx.Client | None = None) -> None:
    """Erase all social data of a deleted CLIPEX account and withdraw its access at the platforms.

    Withdrawing is best effort, because a platform may be down. Erasing is not: an error here must
    stop the account deletion, so that it can be tried again.
    """
    from clipper import social_relay
    with closing(connect(db_path)) as c:
        own = [r['id'] for r in c.execute(
            'SELECT id FROM social_accounts WHERE owner=? AND hub_connection_id IS NULL AND access_token_enc IS NOT NULL',
            (owner,))]
    for connection_id in own:
        disconnect_connection(db_path, owner, connection_id, http_client=http_client)
    # Accounts held by hosted CLIPEX belong to the customer's account there; this app only signs out.
    social_relay.forget_owner(db_path, owner)
    with closing(connect(db_path)) as c, c:
        for table in ('social_publish_attempts', 'social_posts', 'social_accounts', 'social_oauth_states', 'social_desktop_flows'):
            c.execute(f'DELETE FROM {table} WHERE owner=?', (owner,))


def _mark_disconnected(
    db_path: Path | str, owner: str, connection_id: str, platform: str, revoked_upstream: bool,
) -> dict[str, Any] | None:
    now = _utc_iso()
    with closing(connect(db_path)) as c, c:
        c.execute(
            '''UPDATE social_accounts
               SET status='disconnected', access_token_enc=NULL, refresh_token_enc=NULL,
                   token_expires_at=NULL, last_error=NULL, updated_at=?
               WHERE id=? AND owner=?''',
            (now, connection_id, owner),
        )
        # Cancel still-scheduled posts targeting the disconnected account so nothing retries forever.
        c.execute(
            '''UPDATE social_posts
               SET status='cancelled', last_error='Connected social account was disconnected.', updated_at=?
               WHERE owner=? AND social_account_id=? AND status='scheduled' ''',
            (now, owner, connection_id),
        )
    _audit(db_path, owner, 'social.account.disconnected', 'social_account', connection_id, {
        'platform': platform, 'revoked_upstream': revoked_upstream,
    })
    updated = get_connection(db_path, owner, connection_id)
    if updated:
        updated['revoked_upstream'] = revoked_upstream
    return updated


def refresh_connection_token(
    db_path: Path | str,
    owner: str,
    connection_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    row = _get_connection_row(db_path, owner, connection_id)
    if not row:
        raise ValueError('Social account not found')
    if row['hub_connection_id'] and row['status'] != 'disconnected':
        from clipper import social_relay
        social_relay.refresh(db_path, owner, row)
        return get_connection(db_path, owner, connection_id) or {}
    if row['status'] == 'disconnected' or not row['access_token_enc']:
        raise SocialProviderError('Account is disconnected. Reconnect it first.', platform=row['platform'], auth_required=True)

    access_tok = social_crypto.decrypt_secret(row['access_token_enc'], db_path) or ''
    refresh_tok = social_crypto.decrypt_secret(row['refresh_token_enc'], db_path) if row['refresh_token_enc'] else None
    try:
        refreshed = social_providers.refresh_token(
            row['platform'],
            access_token=access_tok,
            refresh_tok=refresh_tok,
            account_type=row['account_type'] or '',
            platform_account_id=row['platform_account_id'] or '',
            http_client=http_client,
        )
    except httpx.HTTPError as exc:
        # The network failed, not the authorization: leave the account as it is.
        raise SocialProviderError(
            f'{social_providers.get_spec(row["platform"]).label} could not be reached. Try again in a moment.',
            platform=row['platform'], status_code=503, transient=True,
        ) from exc
    except SocialProviderError as exc:
        if exc.transient:
            raise
        new_status = 'reauth_required' if exc.auth_required else 'error'
        # The provider's own words can describe our setup, so they go to the log.
        if row['platform'] != 'youtube':
            LOG.warning('Renewing access failed for %s: %s', row['platform'], exc)
        if row['platform']=='youtube' and exc.auth_required and exc.error_code != 'invalid_client':
            youtube_lifecycle.purge_if_same_credential(db_path,row)
            raise SocialProviderError('YouTube access has expired or was withdrawn. Your stored YouTube connection data was removed. Connect again if desired.', platform='youtube', status_code=exc.status_code, auth_required=True, error_code=exc.error_code) from exc
        label = social_providers.get_spec(row['platform']).label
        message = (f'{label} access has expired or was withdrawn. Reconnect this account.' if exc.auth_required
                   else f'{label} access could not be renewed. Try reconnecting this account.')
        with closing(connect(db_path)) as c, c:
            c.execute(
                'UPDATE social_accounts SET status=?, last_error=?, updated_at=? WHERE id=? AND owner=?',
                (new_status, message, _utc_iso(), connection_id, owner),
            )
        raise SocialProviderError(message, platform=row['platform'], status_code=exc.status_code,
                                  auth_required=exc.auth_required, error_code=exc.error_code) from exc

    now = _utc_now()
    new_access_enc = social_crypto.encrypt_secret(refreshed['access_token'], db_path)
    new_refresh_enc = social_crypto.encrypt_secret(refreshed['refresh_token'], db_path) if refreshed.get('refresh_token') else row['refresh_token_enc']
    new_exp = _utc_iso(now + timedelta(seconds=int(refreshed.get('expires_in') or 3600)))
    with closing(connect(db_path)) as c, c:
        sql='''UPDATE social_accounts SET access_token_enc=?, refresh_token_enc=?, token_expires_at=?,
                   status='connected', last_error=NULL, last_refreshed_at=?, updated_at=? WHERE id=? AND owner=?'''
        args=(new_access_enc,new_refresh_enc,new_exp,_utc_iso(now),_utc_iso(now),connection_id,owner)
        if row['platform']=='youtube':
            sql += ' AND access_token_enc IS ? AND refresh_token_enc IS ?'
            args += (row['access_token_enc'],row['refresh_token_enc'])
        updated=c.execute(sql,args).rowcount
        if row['platform']=='youtube' and not updated:
            raise SocialProviderError('Connection changed during token refresh.', platform=row['platform'], auth_required=True)
    return get_connection(db_path, owner, connection_id) or {}


def ensure_valid_access_token(
    db_path: Path | str,
    owner: str,
    connection_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> tuple[str, sqlite3.Row]:
    row = _get_connection_row(db_path, owner, connection_id)
    if not row:
        raise SocialProviderError('Connected social account was removed', auth_required=True)
    if row['platform']=='youtube' and (youtube_lifecycle.due(row,_utc_now()) or row['status'] in ('reauth_required','error')):
        if not youtube_lifecycle.validate(db_path,row,http_client=http_client):
            remaining=_get_connection_row(db_path,owner,connection_id)
            raise SocialProviderError('YouTube authorization could not be verified. Reconnect or try again.', platform='youtube', status_code=503 if remaining else 409, transient=bool(remaining), auth_required=not bool(remaining))
        row=_get_connection_row(db_path,owner,connection_id)
        if not row or youtube_lifecycle.stale(row,_utc_now()):
            raise SocialProviderError('YouTube authorization is no longer available.', platform='youtube', auth_required=True)
    if row['hub_connection_id'] and row['status'] != 'disconnected':
        from clipper import social_relay
        return social_relay.access_token(db_path, owner, row), row
    if row['status'] == 'disconnected' or not row['access_token_enc']:
        raise SocialProviderError('Social account is disconnected. Reconnect it before publishing.', platform=row['platform'], auth_required=True)
    exp = _parse_dt(row['token_expires_at'])
    needs_refresh = exp is not None and exp <= _utc_now() + timedelta(seconds=TOKEN_REFRESH_BUFFER_SECONDS)
    if needs_refresh and (row['refresh_token_enc'] or row['platform'] == 'instagram'):
        refresh_connection_token(db_path, owner, connection_id, http_client=http_client)
        row = _get_connection_row(db_path, owner, connection_id)
        if not row:
            raise SocialProviderError('Social account disappeared after refresh', auth_required=True)
    elif needs_refresh and not row['refresh_token_enc']:
        if row['platform']=='youtube':
            youtube_lifecycle.purge_if_same_credential(db_path,row)
            raise SocialProviderError('YouTube access expired. Stored connection data was removed; connect again.',platform='youtube',auth_required=True)
        with closing(connect(db_path)) as c, c:
            c.execute(
                "UPDATE social_accounts SET status='reauth_required', last_error=?, updated_at=? WHERE id=? AND owner=?",
                ('Access token expired and no refresh token is stored. Reconnect the account.', _utc_iso(), connection_id, owner),
            )
        raise SocialProviderError('Access token expired. Reconnect the account.', platform=row['platform'], auth_required=True)
    token = social_crypto.decrypt_secret(row['access_token_enc'], db_path) or ''
    if not token:
        raise SocialProviderError('Access token is missing. Reconnect the account.', platform=row['platform'], auth_required=True)
    return token, row


# ---------------------------------------------------------------------------
# Media & Thumbnail Helpers
# ---------------------------------------------------------------------------

def resolve_clip_video_path(root: Path, project_id: str, clip_index: int, edit_revision: str | None = None) -> Path:
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', str(project_id)):
        raise FileNotFoundError('Invalid project id')
    project_dir = (Path(root) / project_id).resolve()
    if Path(root).resolve() not in project_dir.parents:
        raise FileNotFoundError('Invalid project path')
    if edit_revision and re.fullmatch(r'[A-Za-z0-9_-]{1,80}', edit_revision):
        cand = project_dir / f'edit-{edit_revision}.mp4'
        if cand.is_file():
            return cand
    for rev_json in sorted(project_dir.glob('edit-*.json'), key=lambda f: f.stat().st_mtime, reverse=True):
        cand = rev_json.with_suffix('.mp4')
        if not cand.is_file():
            continue
        try:
            spec = json.loads(rev_json.read_text(encoding='utf-8'))
            if int(spec.get('index', 0)) == int(clip_index):
                return cand
        except Exception:
            continue
    base = project_dir / f'clip-{int(clip_index)}.mp4'
    if base.is_file():
        return base
    raise FileNotFoundError(f'Rendered clip MP4 not found for clip {clip_index}')


def _public_media_base_ready() -> str | None:
    if storage.is_r2_configured():
        return 'r2'
    for var in ('CLIPPER_SOCIAL_MEDIA_BASE_URL', 'CLIPPER_PUBLIC_URL'):
        val = (os.environ.get(var) or '').strip().rstrip('/')
        if val.startswith('https://'):
            return val
    return None


def create_public_media_url(
    db_path: Path | str,
    root: Path,
    owner: str,
    post_id: str,
    video_path: Path,
) -> str | None:
    """Return a temporary HTTPS URL for platforms that pull media (Instagram Reels, TikTok PULL_FROM_URL)."""
    if storage.is_r2_configured():
        key = storage.make_object_key(owner, f'{post_id}.mp4', kind='social-temp')
        storage.store_file_private(
            db_path,
            root,
            owner,
            key,
            video_path,
            content_type='video/mp4',
            kind='social-temp',
            expires_at=int(time.time()) + MEDIA_TOKEN_TTL_SECONDS,
        )
        signed = storage.create_signed_download(db_path, owner, key, expires_in=MEDIA_TOKEN_TTL_SECONDS)
        url = str(signed.get('download_url') or '')
        return url if url.startswith('https://') else None
    base = _public_media_base_ready()
    if base and base.startswith('https://'):
        token = storage._sign_token({
            'purpose': 'social_media',
            'post_id': post_id,
            'owner': owner,
            'exp': int(time.time()) + MEDIA_TOKEN_TTL_SECONDS,
        })
        return f'{base}/api/social/media/{token}'
    return None


def verify_social_media_token(token: str) -> dict[str, Any]:
    payload = storage.verify_token(token)
    if payload.get('purpose') != 'social_media':
        raise ValueError('Invalid social media token purpose')
    return payload


def store_custom_thumbnail(root: Path, owner: str, data: bytes, filename: str) -> str:
    safe_owner = re.sub(r'[^A-Za-z0-9_-]+', '', owner)
    ext = Path(filename or 'thumb.jpg').suffix.lower()
    if ext not in ('.jpg', '.jpeg', '.png', '.webp'):
        raise ValueError('Thumbnail must be a JPEG, PNG, or WebP image')
    if len(data) > 10 * 1024 * 1024:
        raise ValueError('Thumbnail must be 10 MB or smaller')
    thumb_dir = Path(root) / '_storage' / 'users' / safe_owner / 'social-thumbs'
    thumb_dir.mkdir(parents=True, exist_ok=True)
    name = f'{uuid.uuid4().hex}{ext}'
    dest = thumb_dir / name
    dest.write_bytes(data)
    return str(dest)


def _validate_thumbnail_path(root: Path, owner: str, project_id: str, raw_path: str | None) -> str | None:
    if not raw_path:
        return None
    target = Path(raw_path).resolve()
    proj_dir = (Path(root) / project_id).resolve()
    thumb_dir = (Path(root) / '_storage' / 'users' / re.sub(r'[^A-Za-z0-9_-]+', '', owner) / 'social-thumbs').resolve()
    if not target.is_file():
        return None
    if proj_dir in target.parents or thumb_dir in target.parents:
        return str(target)
    raise ValueError('Invalid thumbnail path')


# ---------------------------------------------------------------------------
# Social Posts CRUD, Scheduling & Duplicate Prevention
# ---------------------------------------------------------------------------

def create_post(
    db_path: Path | str,
    root: Path,
    *,
    owner: str,
    social_account_id: str,
    project_id: str,
    clip_index: int,
    title: str = '',
    caption: str = '',
    hashtags: list[str] | None = None,
    edit_revision: str | None = None,
    thumbnail_path: str | None = None,
    thumbnail_source: str | None = None,
    privacy: str | None = None,
    platform_options: dict[str, Any] | None = None,
    mode: str = 'scheduled',
    scheduled_at: str | None = None,
    tz_name: str = 'UTC',
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    clean_mode = (mode or 'scheduled').strip().lower()
    if clean_mode not in ('draft', 'scheduled', 'immediate'):
        raise ValueError('Mode must be draft, scheduled, or immediate')

    acct = get_connection(db_path, owner, social_account_id)
    if not acct:
        raise ValueError('Connected social account not found')
    if acct['status'] == 'disconnected':
        raise ValueError('Cannot publish to a disconnected social account. Reconnect it first.')
    try:
        social_providers.check_post_mode(acct['platform'], platform_options, acct['scopes'])
    except SocialProviderError as exc:
        raise ValueError(str(exc)) from exc

    clean_idem = (idempotency_key or '').strip()[:120] or None
    if clean_idem:
        with closing(connect(db_path)) as c:
            dup = c.execute(
                'SELECT * FROM social_posts WHERE owner=? AND idempotency_key=?',
                (owner, clean_idem),
            ).fetchone()
        if dup:
            if dup['social_account_id'] != social_account_id:
                raise ValueError('Idempotency key belongs to a different social account')
            _validate_post_audience(dup['platform'], _post_options(dup['platform_options_json']))
            out = _safe_post(dup, acct)
            out['duplicate'] = True
            return out

    spec = social_providers.get_spec(acct['platform'])
    clean_tz = _normalize_tz(tz_name)
    now = _utc_now()
    sched_iso: str | None = None
    if clean_mode == 'scheduled':
        dt = _parse_dt(scheduled_at)
        if dt is None or dt <= now:
            raise ValueError('Scheduled posts require a future timezone-aware date/time')
        sched_iso = _utc_iso(dt)
        status = 'scheduled'
    elif clean_mode == 'immediate':
        sched_iso = _utc_iso(now)
        status = 'scheduled'
    else:
        dt = _parse_dt(scheduled_at)
        sched_iso = _utc_iso(dt) if dt else None
        status = 'draft'

    clean_tags = [str(t).strip() for t in (hashtags or []) if str(t).strip()][:30]
    norm_tags = [t if t.startswith('#') else '#' + t.lstrip('#').replace(' ', '') for t in clean_tags]
    clean_title = (title or '').strip()[: max(spec.max_title_length, 200)]
    clean_caption = (caption or '').strip()[: max(spec.max_caption_length, 280)]
    safe_thumb = _validate_thumbnail_path(root, owner, project_id, thumbnail_path)

    chosen_privacy = (privacy or spec.default_privacy).strip()
    if chosen_privacy not in spec.privacy_options:
        # Respect TikTok creator_info privacy options if present on account metadata.
        meta_priv = (acct.get('metadata') or {}).get('privacy_level_options') or []
        if chosen_privacy not in meta_priv:
            chosen_privacy = spec.default_privacy

    post_id = uuid.uuid4().hex
    now_iso = _utc_iso(now)
    with closing(connect(db_path)) as c, c:
        c.execute(
            '''INSERT INTO social_posts
               (id, owner, social_account_id, platform, project_id, clip_index, edit_revision,
                title, caption, hashtags_json, thumbnail_path, thumbnail_source, privacy,
                platform_options_json, mode, status, scheduled_at, timezone, idempotency_key,
                attempts, max_attempts, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (
                post_id,
                owner,
                social_account_id,
                spec.id,
                project_id,
                int(clip_index),
                edit_revision,
                clean_title,
                clean_caption,
                json.dumps(norm_tags),
                safe_thumb,
                thumbnail_source,
                chosen_privacy,
                json.dumps(platform_options or {}),
                clean_mode,
                status,
                sched_iso,
                clean_tz,
                clean_idem,
                0,
                DEFAULT_MAX_ATTEMPTS,
                now_iso,
                now_iso,
            ),
        )
    _audit(db_path, owner, 'social.post.created', 'social_post', post_id, {
        'platform': spec.id, 'mode': clean_mode, 'status': status, 'project_id': project_id, 'clip_index': int(clip_index),
    })
    return get_post(db_path, owner, post_id) or {}


def get_post(db_path: Path | str, owner: str, post_id: str) -> dict[str, Any] | None:
    youtube_lifecycle.expire_data(db_path,owner=owner)
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
        if not row:
            return None
        acct_row = c.execute('SELECT * FROM social_accounts WHERE id=? AND owner=?', (row['social_account_id'], owner)).fetchone()
        attempts = [
            dict(a)
            for a in c.execute(
                'SELECT id, attempt_number, status, remote_id, error, started_at, finished_at FROM social_publish_attempts WHERE post_id=? ORDER BY attempt_number ASC',
                (post_id,),
            ).fetchall()
        ]
    out = _safe_post(row, _safe_account(acct_row) if acct_row else None)
    out['attempt_history'] = attempts
    return out


def list_posts(
    db_path: Path | str,
    owner: str,
    *,
    platform: str | None = None,
    status: str | None = None,
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    if platform is None or platform.lower()=='youtube':
        youtube_lifecycle.expire_data(db_path,owner=owner)
    clauses = ['owner=?']
    params: list[Any] = [owner]
    if platform:
        clauses.append('platform=?')
        params.append(platform.lower())
    if status:
        clauses.append('status=?')
        params.append(status.lower())
    if project_id:
        clauses.append('project_id=?')
        params.append(project_id)
    sql = f"SELECT * FROM social_posts WHERE {' AND '.join(clauses)} ORDER BY COALESCE(scheduled_at, created_at) DESC"
    with closing(connect(db_path)) as c:
        rows = c.execute(sql, params).fetchall()
        acct_map = {
            r['id']: _safe_account(r)
            for r in c.execute('SELECT * FROM social_accounts WHERE owner=?', (owner,)).fetchall()
        }
    return [_safe_post(r, acct_map.get(r['social_account_id'])) for r in rows]


def update_post(
    db_path: Path | str,
    root: Path,
    owner: str,
    post_id: str,
    updates: dict[str, Any],
) -> dict[str, Any] | None:
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
    if not row:
        return None
    if row['status'] in ('publishing', 'published'):
        raise ValueError(f"Cannot edit a post that is currently {row['status']}")

    fields: list[str] = []
    params: list[Any] = []
    spec = social_providers.get_spec(row['platform'])
    needs_audience = _needs_youtube_audience(row) or row['status'] == 'needs_audience'
    old_opts = _post_options(row['platform_options_json'])
    if row['platform'] == 'youtube':
        if updates.get('status') != 'cancelled':
            _validate_post_audience('youtube', updates.get('platform_options', old_opts))
        elif 'platform_options' in updates:
            _validate_post_audience('youtube', updates['platform_options'])
        if needs_audience and updates.get('status') != 'cancelled':
            fields.extend(["status='draft'", "mode='draft'", "scheduled_at=NULL", "next_retry_at=NULL", "last_error=NULL"])

    if 'title' in updates and updates['title'] is not None:
        fields.append('title=?')
        params.append(str(updates['title']).strip()[: max(spec.max_title_length, 200)])
    if 'caption' in updates and updates['caption'] is not None:
        fields.append('caption=?')
        params.append(str(updates['caption']).strip()[: max(spec.max_caption_length, 280)])
    if 'hashtags' in updates and isinstance(updates['hashtags'], list):
        tags = [str(t).strip() for t in updates['hashtags'] if str(t).strip()][:30]
        norm = [t if t.startswith('#') else '#' + t.lstrip('#').replace(' ', '') for t in tags]
        fields.append('hashtags_json=?')
        params.append(json.dumps(norm))
    if 'privacy' in updates and updates['privacy']:
        fields.append('privacy=?')
        params.append(str(updates['privacy']).strip())
    if 'platform_options' in updates and isinstance(updates['platform_options'], dict):
        fields.append('platform_options_json=?')
        params.append(json.dumps(updates['platform_options']))
    if 'timezone' in updates and updates['timezone']:
        fields.append('timezone=?')
        params.append(_normalize_tz(updates['timezone']))
    if 'thumbnail_path' in updates:
        safe_thumb = _validate_thumbnail_path(root, owner, row['project_id'], updates.get('thumbnail_path'))
        fields.append('thumbnail_path=?')
        params.append(safe_thumb)
    if 'scheduled_at' in updates:
        raw_sched = updates['scheduled_at']
        if raw_sched is None:
            fields.append('scheduled_at=NULL')
        else:
            dt = _parse_dt(raw_sched)
            if not dt or dt <= _utc_now():
                raise ValueError('scheduled_at must be a future timezone-aware timestamp')
            fields.append('scheduled_at=?')
            params.append(_utc_iso(dt))
            if row['status'] == 'draft' or needs_audience:
                fields.append("status='scheduled'")
                fields.append("mode='scheduled'")
    if 'status' in updates and updates['status'] in ('draft', 'scheduled', 'cancelled'):
        target_st = updates['status']
        if target_st == 'scheduled' and not (updates.get('scheduled_at') if needs_audience else (row['scheduled_at'] or updates.get('scheduled_at'))):
            raise ValueError('A scheduled_at timestamp is required to schedule a draft')
        fields.append('status=?')
        params.append(target_st)
        fields.append('next_retry_at=NULL')
    if not fields:
        return get_post(db_path, owner, post_id)
    fields.append('updated_at=?')
    params.append(_utc_iso())
    params.extend([post_id, owner])
    with closing(connect(db_path)) as c, c:
        cur = c.execute(
            f"UPDATE social_posts SET {', '.join(fields)} WHERE id=? AND owner=? AND status NOT IN ('publishing','published')",
            params,
        )
        if cur.rowcount != 1:
            raise ValueError('Post changed while editing; refresh and try again.')
    return get_post(db_path, owner, post_id)


def cancel_post(db_path: Path | str, owner: str, post_id: str) -> bool:
    with closing(connect(db_path)) as c, c:
        cur = c.execute(
            "UPDATE social_posts SET status='cancelled', next_retry_at=NULL, updated_at=? WHERE id=? AND owner=? AND status IN ('draft','scheduled','failed','needs_audience')",
            (_utc_iso(), post_id, owner),
        )
        ok = cur.rowcount == 1
    if ok:
        _audit(db_path, owner, 'social.post.cancelled', 'social_post', post_id, {})
    return ok


def retry_post(db_path: Path | str, owner: str, post_id: str) -> dict[str, Any] | None:
    now_iso = _utc_iso()
    with closing(connect(db_path)) as c, c:
        row = c.execute('SELECT status, remote_post_id, platform, platform_options_json FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
        if not row:
            return None
        if row['remote_post_id'] or row['status'] == 'published':
            raise ValueError('Post was already published; refusing duplicate publish')
        _validate_post_audience(row['platform'], _post_options(row['platform_options_json']))
        if row['status'] not in ('failed', 'cancelled', 'draft'):
            raise ValueError(f"Cannot retry post in status {row['status']}")
        c.execute(
            '''UPDATE social_posts
               SET status='scheduled', scheduled_at=?, next_retry_at=NULL, attempts=0,
                   last_error=NULL, locked_by=NULL, locked_at=NULL, updated_at=?
               WHERE id=? AND owner=?''',
            (now_iso, now_iso, post_id, owner),
        )
    return get_post(db_path, owner, post_id)


# ---------------------------------------------------------------------------
# Background Publishing Worker (Atomic Claiming, Retries, Stale Lock Recovery)
# ---------------------------------------------------------------------------

def _dispatch_social_webhook(db_path: Path | str, owner: str, event: str, post: dict[str, Any]) -> None:
    try:
        api_keys.dispatch_event(db_path, owner, event, {
            'post_id': post['id'],
            'platform': post['platform'],
            'social_account_id': post['social_account_id'],
            'project_id': post['project_id'],
            'clip_index': post['clip_index'],
            'status': post['status'],
            # Never forward YouTube API data to a third-party webhook. Local
            # publication state remains a useful independent automation signal.
            'remote_post_id': None if post['platform']=='youtube' else post.get('remote_post_id'),
            'remote_post_url': None if post['platform']=='youtube' else post.get('remote_post_url'),
            'last_error': None if post['platform']=='youtube' else post.get('last_error'),
        })
    except Exception:
        pass


def claim_due_posts(db_path: Path | str, *, worker_id: str | None = None, limit: int = 5) -> list[str]:
    wid = worker_id or f'worker-{os.getpid()}-{threading.get_ident()}'
    now = _utc_now()
    now_iso = _utc_iso(now)
    stale_iso = _utc_iso(now - timedelta(seconds=STALE_LOCK_SECONDS))
    claimed: list[str] = []
    with closing(connect(db_path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        legacy = c.execute(
            "SELECT id,platform,platform_options_json FROM social_posts WHERE platform='youtube' "
            "AND remote_post_id IS NULL AND (status IN ('draft','scheduled','failed') OR "
            "(status='publishing' AND locked_at IS NOT NULL AND locked_at <= ?))",
            (stale_iso,),
        ).fetchall()
        for row in legacy:
            if _needs_youtube_audience(row):
                _pause_audience(c, row['id'])
        rows = c.execute(
            '''SELECT id, status, attempts, max_attempts FROM social_posts
               WHERE remote_post_id IS NULL AND (
                   (status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
                    AND (next_retry_at IS NULL OR next_retry_at <= ?))
                   OR (status='publishing' AND locked_at IS NOT NULL AND locked_at <= ?
                       AND attempts < max_attempts)
               )
               ORDER BY COALESCE(next_retry_at, scheduled_at, created_at) ASC
               LIMIT ?''',
            (now_iso, now_iso, stale_iso, limit),
        ).fetchall()
        for r in rows:
            cur = c.execute(
                '''UPDATE social_posts
                   SET status='publishing', locked_by=?, locked_at=?, attempts=attempts+1, updated_at=?
                   WHERE id=? AND (
                       (status='scheduled' AND (next_retry_at IS NULL OR next_retry_at <= ?))
                       OR (status='publishing' AND locked_at <= ?)
                   ) AND remote_post_id IS NULL''',
                (wid, now_iso, now_iso, r['id'], now_iso, stale_iso),
            )
            if cur.rowcount == 1:
                claimed.append(str(r['id']))
    return claimed


def execute_claimed_post(
    db_path: Path | str,
    root: Path,
    post_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    started_at = _utc_iso()
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_posts WHERE id=?', (post_id,)).fetchone()
    if not row:
        return {'post_id': post_id, 'status': 'missing'}
    owner = str(row['owner'])
    attempt_num = int(row['attempts'] or 1)
    max_attempts = int(row['max_attempts'] or DEFAULT_MAX_ATTEMPTS)

    # Duplicate-publish protection: if a remote post ID was already recorded, never upload again.
    if row['remote_post_id']:
        with closing(connect(db_path)) as c, c:
            c.execute(
                "UPDATE social_posts SET status='published', locked_by=NULL, locked_at=NULL, updated_at=? WHERE id=?",
                (_utc_iso(), post_id),
            )
        return get_post(db_path, owner, post_id) or {}

    if _needs_youtube_audience(row):
        with closing(connect(db_path)) as c, c:
            _pause_audience(c, post_id)
        return get_post(db_path, owner, post_id) or {}

    try:
        access_token, acct_row = ensure_valid_access_token(
            db_path, owner, row['social_account_id'], http_client=http_client
        )
        video_path = resolve_clip_video_path(root, row['project_id'], int(row['clip_index']), row['edit_revision'])
        thumb_path = Path(row['thumbnail_path']) if row['thumbnail_path'] else None
        if thumb_path and not thumb_path.is_file():
            thumb_path = None
        spec = social_providers.get_spec(row['platform'])
        opts = json.loads(row['platform_options_json'] or '{}')
        public_url = None
        if spec.requires_public_media_url or (row['platform'] == 'tiktok' and opts.get('use_pull_url')):
            public_url = create_public_media_url(db_path, root, owner, post_id, video_path)
        acct_meta = json.loads(acct_row['metadata_json'] or '{}')
        hashtags = json.loads(row['hashtags_json'] or '[]')

        social_providers.check_post_mode(row['platform'], opts, json.loads(acct_row['scopes_json'] or '[]'))
        if row['platform']=='youtube':
            current=_get_connection_row(db_path,owner,row['social_account_id'])
            if not current or current['access_token_enc']!=acct_row['access_token_enc'] or current['hub_connection_id']!=acct_row['hub_connection_id']:
                raise SocialProviderError('YouTube authorization changed before upload.',platform='youtube',auth_required=True)
        result = social_providers.publish_video(
            row['platform'],
            access_token=access_token,
            video_path=video_path,
            title=row['title'] or '',
            caption=row['caption'] or '',
            hashtags=hashtags,
            privacy=row['privacy'],
            account_metadata=acct_meta,
            platform_account_id=acct_row['platform_account_id'],
            account_type=acct_row['account_type'] or '',
            thumbnail_path=thumb_path,
            public_media_url=public_url,
            platform_options=opts,
            http_client=http_client,
        )
        finished_at = _utc_iso()
        with closing(connect(db_path)) as c, c:
            if row['platform']=='youtube':
                # Record independent delivery outcome if the transfer was already
                # in progress, but never reintroduce API data after disconnect.
                exists=c.execute('SELECT 1 FROM social_accounts WHERE id=? AND owner=?',(row['social_account_id'],owner)).fetchone()
                if not exists:
                    c.execute("UPDATE social_posts SET status='published',published_at=?,updated_at=?,locked_by=NULL,locked_at=NULL WHERE id=? AND owner=?",(finished_at,finished_at,post_id,owner))
                    youtube_lifecycle.purge_post(c,owner,post_id)
                    return {'post_id':post_id,'status':'published'}
            c.execute(
                '''UPDATE social_posts
                   SET status='published', remote_post_id=?, remote_post_url=?, remote_container_id=?,
                       status_detail=?, last_error=NULL, next_retry_at=NULL,
                       locked_by=NULL, locked_at=NULL, published_at=?, updated_at=?
                   WHERE id=?''',
                (
                    result.remote_post_id,
                    result.remote_post_url,
                    result.remote_container_id,
                    result.status_detail,
                    finished_at,
                    finished_at,
                    post_id,
                ),
            )
            c.execute(
                '''INSERT INTO social_publish_attempts
                   (id, post_id, owner, attempt_number, status, remote_id, error, started_at, finished_at)
                   VALUES (?,?,?,?,?,?,NULL,?,?)''',
                (uuid.uuid4().hex, post_id, owner, attempt_num, 'published', result.remote_post_id, started_at, finished_at),
            )
            if row['platform']=='youtube':
                c.execute('UPDATE social_posts SET youtube_api_fetched_at=? WHERE id=? AND owner=?',(finished_at,post_id,owner))
            if row['platform'] in ERASE_ON_DISCONNECT_PLATFORMS and not c.execute(
                'SELECT 1 FROM social_accounts WHERE id=?', (row['social_account_id'],),
            ).fetchone():
                _erase_remote_data(c, owner, row['social_account_id'])  # disconnected during the upload
        post_dto = get_post(db_path, owner, post_id) or {}
        audit_meta = {'platform': row['platform']}
        if row['platform'] not in ERASE_ON_DISCONNECT_PLATFORMS:
            audit_meta['remote_post_id'] = result.remote_post_id
        _audit(db_path, owner, 'social.post.published', 'social_post', post_id, audit_meta)
        _dispatch_social_webhook(db_path, owner, 'social.post.published', post_dto)
        return post_dto

    except Exception as exc:
        finished_at = _utc_iso()
        err_msg = (('Your plan does not currently allow YouTube publishing.' if 'plan' in str(exc).lower() else 'YouTube publishing could not complete. Check your connection and YouTube Studio.') if row['platform']=='youtube' else str(exc)[:400])
        transient = isinstance(exc, SocialProviderError) and exc.transient
        auth_req = isinstance(exc, SocialProviderError) and exc.auth_required
        if auth_req and row['platform']=='youtube' and isinstance(exc,SocialProviderError) and exc.error_code != 'invalid_client':
            # The request captured a grant before publishing; do not purge a
            # different newly reconnected grant, or turn a network outage into revocation.
            if 'acct_row' in locals():
                youtube_lifecycle.purge_if_same_credential(db_path,acct_row)
        elif auth_req:
            with closing(connect(db_path)) as c, c:
                c.execute(
                    "UPDATE social_accounts SET status='reauth_required', last_error=?, updated_at=? WHERE id=? AND owner=?",
                    (err_msg, finished_at, row['social_account_id'], owner),
                )
        should_retry = transient and attempt_num < max_attempts
        if should_retry:
            delay = RETRY_BACKOFF_SECONDS[min(attempt_num - 1, len(RETRY_BACKOFF_SECONDS) - 1)]
            next_retry = _utc_iso(_utc_now() + timedelta(seconds=delay))
            next_status = 'scheduled'
        else:
            next_retry = None
            next_status = 'failed'

        with closing(connect(db_path)) as c, c:
            if row['platform']=='youtube' and not c.execute('SELECT 1 FROM social_accounts WHERE id=? AND owner=?',(row['social_account_id'],owner)).fetchone():
                return {'post_id':post_id,'status':'cancelled'}
            c.execute(
                '''UPDATE social_posts
                   SET status=?, next_retry_at=?, last_error=?, locked_by=NULL, locked_at=NULL, updated_at=?
                   WHERE id=?''',
                (next_status, next_retry, err_msg, finished_at, post_id),
            )
            c.execute(
                '''INSERT INTO social_publish_attempts
                   (id, post_id, owner, attempt_number, status, remote_id, error, started_at, finished_at)
                   VALUES (?,?,?,?,?,NULL,?,?,?)''',
                (uuid.uuid4().hex, post_id, owner, attempt_num, 'retrying' if should_retry else 'failed', err_msg, started_at, finished_at),
            )
        post_dto = get_post(db_path, owner, post_id) or {}
        if next_status == 'failed':
            _audit(db_path, owner, 'social.post.failed', 'social_post', post_id, {
                'platform': row['platform'], 'error': err_msg[:180], 'attempts': attempt_num,
            })
            _dispatch_social_webhook(db_path, owner, 'social.post.failed', post_dto)
        return post_dto


def publish_post_now(
    db_path: Path | str,
    root: Path,
    owner: str,
    post_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> dict[str, Any] | None:
    now_iso = _utc_iso()
    with closing(connect(db_path)) as c, c:
        row = c.execute('SELECT status, remote_post_id, platform, platform_options_json FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
        if not row:
            return None
        if row['remote_post_id'] or row['status'] == 'published':
            return get_post(db_path, owner, post_id)
        if row['status'] == 'cancelled':
            raise ValueError('Cannot publish a cancelled post')
        _validate_post_audience(row['platform'], _post_options(row['platform_options_json']))
        cur = c.execute(
            '''UPDATE social_posts
               SET status='publishing', locked_by='direct', locked_at=?, attempts=attempts+1, next_retry_at=NULL, updated_at=?
               WHERE id=? AND owner=? AND status IN ('draft','scheduled','failed') AND remote_post_id IS NULL''',
            (now_iso, now_iso, post_id, owner),
        )
        if cur.rowcount != 1:
            return get_post(db_path, owner, post_id)
    return execute_claimed_post(db_path, root, post_id, http_client=http_client)


def sweep_due_posts(
    db_path: Path | str,
    root: Path,
    *,
    limit: int = 5,
    http_client: httpx.Client | None = None,
) -> list[dict[str, Any]]:
    claimed_ids = claim_due_posts(db_path, limit=limit)
    return [execute_claimed_post(db_path, root, pid, http_client=http_client) for pid in claimed_ids]


def sync_post_analytics(
    db_path: Path | str,
    owner: str,
    post_id: str,
    *,
    http_client: httpx.Client | None = None,
) -> dict[str, Any] | None:
    youtube_lifecycle.expire_data(db_path,owner=owner)
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
    if not row:
        return None
    if row['status'] != 'published' or not row['remote_post_id']:
        raise ValueError('Analytics are only available for published posts')
    access_token, acct_row = ensure_valid_access_token(db_path, owner, row['social_account_id'], http_client=http_client)
    try:
        metrics = social_providers.fetch_post_analytics(row['platform'],access_token=access_token,remote_post_id=row['remote_post_id'],http_client=http_client)
    except SocialProviderError as exc:
        if row['platform']=='youtube' and exc.auth_required and not exc.transient and exc.error_code!='invalid_client':
            youtube_lifecycle.purge_if_same_credential(db_path,acct_row)
        raise
    now_iso = _utc_iso()
    with closing(connect(db_path)) as c, c:
        if row['platform']=='youtube':
            # The user may disconnect or a retention purge may run during fetch.
            current=c.execute('SELECT remote_post_id FROM social_posts WHERE id=? AND owner=?',(post_id,owner)).fetchone()
            if not current or current['remote_post_id'] != row['remote_post_id'] or not c.execute('SELECT 1 FROM social_accounts WHERE id=? AND owner=?',(row['social_account_id'],owner)).fetchone():
                return None
            if metrics.get('gone'):
                youtube_lifecycle.purge_post(c,owner,post_id)
            else:
                c.execute('UPDATE social_posts SET analytics_json=?,analytics_fetched_at=?,youtube_api_fetched_at=?,updated_at=? WHERE id=? AND owner=?',(json.dumps(metrics),now_iso,now_iso,now_iso,post_id,owner))
        else:
            c.execute('UPDATE social_posts SET analytics_json=?, analytics_fetched_at=?, updated_at=? WHERE id=? AND owner=?',(json.dumps(metrics),now_iso,now_iso,post_id,owner))
    return get_post(db_path, owner, post_id)


def analytics_summary(db_path: Path | str, owner: str) -> dict[str, Any]:
    posts = list_posts(db_path, owner)
    totals = {'published': 0, 'scheduled': 0, 'failed': 0, 'draft': 0, 'views': 0, 'likes': 0, 'comments': 0, 'shares': 0, 'saves': 0, 'reach': 0}
    by_platform: dict[str, dict[str, int]] = {}
    for p in posts:
        st = p['status']
        if st in totals:
            totals[st] += 1
        entry = by_platform.setdefault(p['platform'], {'published': 0, 'views': 0, 'likes': 0, 'comments': 0, 'shares': 0})
        if st == 'published':
            entry['published'] += 1
        a = p.get('analytics') or {}
        # YouTube exposes raw per-video counts only: do not aggregate into
        # cross-platform or independently computed performance metrics.
        if a.get('supported') and p['platform']!='youtube':
            for k in ('views', 'likes', 'comments', 'shares', 'saves', 'reach'):
                totals[k] += int(a.get(k) or 0)
            for k in ('views', 'likes', 'comments', 'shares'):
                entry[k] += int(a.get(k) or 0)
    return {'totals': totals, 'by_platform': by_platform, 'recent_published': [p for p in posts if p['status'] == 'published'][:10]}


# ---------------------------------------------------------------------------
# Background Worker Thread
# ---------------------------------------------------------------------------

_WORKER_LOCK = threading.Lock()
_WORKER_STOP: threading.Event | None = None
_WORKER_WAKE = threading.Event()
_WORKER_THREAD: threading.Thread | None = None
_LIFECYCLE_THREAD: threading.Thread | None = None
_DISPATCH_LOCK = threading.Lock()
_DISPATCH_QUEUE: queue.Queue[tuple[Path, Path, str]] = queue.Queue()
_DISPATCH_THREADS: list[threading.Thread] = []
_MAX_DISPATCH_WORKERS = 2


def claim_post_for_immediate_publish(
    db_path: Path | str,
    owner: str,
    post_id: str,
) -> tuple[bool, dict[str, Any] | None]:
    """Atomically claim a post for immediate background publishing.

    Returns ``(claimed, post_dto)``. If ``post_dto`` is ``None``, the post does not exist.
    """
    now_iso = _utc_iso()
    with closing(connect(db_path)) as c, c:
        row = c.execute('SELECT status, remote_post_id, platform, platform_options_json FROM social_posts WHERE id=? AND owner=?', (post_id, owner)).fetchone()
        if not row:
            return False, None
        if row['remote_post_id'] or row['status'] == 'published' or row['status'] == 'publishing':
            claimed = False
        elif row['status'] == 'cancelled':
            raise ValueError('Cannot publish a cancelled post')
        else:
            _validate_post_audience(row['platform'], _post_options(row['platform_options_json']))
            cur = c.execute(
                '''UPDATE social_posts
                   SET status='publishing', locked_by='async-direct', locked_at=?, attempts=attempts+1, next_retry_at=NULL, updated_at=?
                   WHERE id=? AND owner=? AND status IN ('draft','scheduled','failed') AND remote_post_id IS NULL''',
                (now_iso, now_iso, post_id, owner),
            )
            claimed = cur.rowcount == 1
    return claimed, get_post(db_path, owner, post_id)


def _dispatch_loop() -> None:
    while True:
        db_p, root_p, post_id = _DISPATCH_QUEUE.get()
        try:
            execute_claimed_post(db_p, root_p, post_id)
        except Exception:
            pass
        finally:
            _DISPATCH_QUEUE.task_done()


def enqueue_claimed_post(db_path: Path | str, root: Path | str, post_id: str) -> None:
    """Queue an already-claimed post for non-blocking execution on bounded daemon workers."""
    with _DISPATCH_LOCK:
        alive = [t for t in _DISPATCH_THREADS if t.is_alive()]
        _DISPATCH_THREADS[:] = alive
        while len(_DISPATCH_THREADS) < _MAX_DISPATCH_WORKERS:
            th = threading.Thread(target=_dispatch_loop, name=f'clipper-social-pub-{len(_DISPATCH_THREADS) + 1}', daemon=True)
            th.start()
            _DISPATCH_THREADS.append(th)
    _DISPATCH_QUEUE.put((Path(db_path), Path(root), post_id))


def wake_social_worker() -> None:
    _WORKER_WAKE.set()


def start_social_worker(
    db_path_fn: Callable[[], Path | str],
    root_fn: Callable[[], Path],
    *,
    poll_interval: float = 10.0,
) -> None:
    global _WORKER_STOP, _WORKER_THREAD, _LIFECYCLE_THREAD
    with _WORKER_LOCK:
        if _WORKER_THREAD is not None and _WORKER_THREAD.is_alive():
            return
        stop = threading.Event()
        _WORKER_STOP = stop
        _WORKER_WAKE.clear()

        def _loop() -> None:
            while not stop.is_set():
                _WORKER_WAKE.wait(timeout=max(0.1, float(poll_interval)))
                _WORKER_WAKE.clear()
                if stop.is_set():
                    break
                try:
                    p = Path(db_path_fn())
                    if p.is_file():
                        sweep_due_posts(p, Path(root_fn()))
                except Exception:
                    pass

        th = threading.Thread(target=_loop, name='clipper-social-publisher', daemon=True)
        _WORKER_THREAD = th
        th.start()

        def _lifecycle_loop():
            # Separate lightweight worker: network validation cannot stall publishing.
            while not stop.is_set():
                try:
                    p=Path(db_path_fn())
                    if p.is_file():
                        youtube_lifecycle.sweep(p)
                except Exception:
                    LOG.warning('YouTube lifecycle sweep failed; will retry.')
                stop.wait(60.0)
        lifecycle=threading.Thread(target=_lifecycle_loop,name='clipper-youtube-lifecycle',daemon=True)
        _LIFECYCLE_THREAD=lifecycle
        lifecycle.start()


def stop_social_worker(timeout: float = 2.0) -> None:
    global _WORKER_STOP, _WORKER_THREAD, _LIFECYCLE_THREAD
    with _WORKER_LOCK:
        lifecycle=_LIFECYCLE_THREAD
        _LIFECYCLE_THREAD=None
        stop = _WORKER_STOP
        th = _WORKER_THREAD
        _WORKER_STOP = None
        _WORKER_THREAD = None
    if stop is not None:
        stop.set()
        _WORKER_WAKE.set()
    if th is not None and th.is_alive():
        th.join(timeout=timeout)
    if lifecycle is not None and lifecycle.is_alive():
        lifecycle.join(timeout=timeout)
