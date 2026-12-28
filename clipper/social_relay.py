"""Installed-app side of social account linking: connect YouTube and TikTok through hosted CLIPEX.

The app has no developer credentials. On the first Connect the browser opens hosted CLIPEX,
the customer signs in and allows this app (OAuth with PKCE, returning to this engine on
127.0.0.1), and the same tab carries on to YouTube or TikTok. The hosted backend keeps the
provider tokens. This database keeps only the encrypted CLIPEX link key and a copy of the
account names, one link per local CLIPEX user.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from contextlib import closing
from datetime import timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlsplit

import httpx

from clipper import social, social_crypto, social_providers
from clipper.social_providers import SocialProviderError

HUB_ENV = 'CLIPPER_SOCIAL_HUB_URL'
PLATFORMS = ('youtube', 'tiktok')
RETURN_PATH = '/api/social/link/return'
FLOW_TTL = timedelta(minutes=20)
PROVIDER_HOSTS = ('accounts.google.com', 'www.tiktok.com')
AVAILABILITY_TTL = 60.0
UNREACHABLE = 'CLIPEX could not be reached. Check your internet connection and try again.'
SIGN_IN_AGAIN = 'Your CLIPEX sign-in has expired. Reconnect this account to sign in again.'

_availability: dict[str, tuple[float, dict[str, bool]]] = {}
_sync_lock = threading.RLock()


class SignInRequired(SocialProviderError):
    """The hosted backend no longer accepts this app's link key."""

    def __init__(self) -> None:
        # Not 401: that would look like the local CLIPEX session had ended.
        super().__init__(SIGN_IN_AGAIN, status_code=409, auth_required=True, error_code='sign_in_required')


def hub_url() -> str:
    raw = (os.environ.get(HUB_ENV) or '').strip().rstrip('/')
    try:
        parts = urlsplit(raw)
        local = parts.hostname in ('127.0.0.1', 'localhost')
    except ValueError:
        return ''
    if not parts.hostname or not (parts.scheme == 'https' or (parts.scheme == 'http' and local)):
        return ''
    # The hosted backend must never relay to itself.
    return '' if raw == (os.environ.get('CLIPPER_PUBLIC_URL') or '').strip().rstrip('/') else raw


def enabled(platform: str) -> bool:
    return platform in PLATFORMS and bool(hub_url())


def _connect(db_path: Path | str) -> sqlite3.Connection:
    c = social.connect(db_path)
    c.execute('CREATE TABLE IF NOT EXISTS social_hub_clients(hub_url TEXT PRIMARY KEY, client_id TEXT NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS social_hub_links(owner TEXT NOT NULL, hub_url TEXT NOT NULL, '
              'key_enc TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner, hub_url))')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS social_relay_flows(
            flow_id TEXT PRIMARY KEY, owner TEXT NOT NULL, platform TEXT NOT NULL, poll_token_hash TEXT NOT NULL,
            status TEXT NOT NULL, error TEXT, connection_ids_json TEXT NOT NULL DEFAULT '[]',
            state_hash TEXT UNIQUE, verifier_enc TEXT, client_id TEXT, redirect_uri TEXT, reconnect_id TEXT,
            hub_flow_id TEXT, hub_poll_enc TEXT, expires_at TEXT NOT NULL
        )'''
    )
    c.commit()
    return c


# ---- talking to the hosted backend ------------------------------------------

def _call(method: str, path: str, *, key: str = '', timeout: float = 20.0, **kwargs: Any) -> dict[str, Any]:
    headers = dict(kwargs.pop('headers', None) or {})
    if key:
        headers['Authorization'] = f'Bearer {key}'
    try:
        with httpx.Client(timeout=timeout, follow_redirects=False) as client:
            resp = client.request(method, hub_url() + path, headers=headers, **kwargs)
    except httpx.HTTPError as exc:
        raise SocialProviderError(UNREACHABLE, status_code=503, transient=True, error_code='hub_unreachable') from exc
    try:
        body = resp.json() if resp.content else {}
    except ValueError:
        body = {}
    if 200 <= resp.status_code < 300 and isinstance(body, dict):
        return body
    detail = body.get('detail') if isinstance(body, dict) else None
    info = detail if isinstance(detail, dict) else {}
    if resp.status_code == 401 and key:
        raise SignInRequired()
    transient = resp.status_code == 429 or resp.status_code >= 500 or 200 <= resp.status_code < 400
    message = str(info.get('message') or (detail if isinstance(detail, str) else '')) or UNREACHABLE
    raise SocialProviderError(
        message[:300], status_code=503 if resp.status_code < 400 else resp.status_code, transient=transient,
        auth_required=bool(info.get('auth_required')), error_code=str(info.get('code') or ''),
    )


def availability() -> dict[str, bool]:
    """Which platforms can be connected now. An unreachable backend means none."""
    url = hub_url()
    at, known = _availability.get(url, (0.0, {}))
    if known and time.monotonic() - at < AVAILABILITY_TTL:
        return known
    try:
        platforms = _call('GET', '/api/social/link/availability', timeout=6.0).get('platforms') or {}
    except SocialProviderError:
        return {p: False for p in PLATFORMS}  # not remembered, so the next look tries again
    known = {p: platforms.get(p) is True for p in PLATFORMS}
    _availability[url] = (time.monotonic(), known)
    return known


# ---- the CLIPEX link key ----------------------------------------------------

def _key(db_path: Path | str, owner: str) -> str:
    with closing(_connect(db_path)) as c:
        row = c.execute('SELECT key_enc FROM social_hub_links WHERE owner=? AND hub_url=?', (owner, hub_url())).fetchone()
    if not row:
        return ''
    try:
        return social_crypto.decrypt_secret(row['key_enc'], db_path) or ''
    except social_crypto.TokenDecryptionError:
        return ''


def _forget_key(db_path: Path | str, owner: str) -> None:
    with closing(_connect(db_path)) as c, c:
        c.execute('DELETE FROM social_hub_links WHERE owner=? AND hub_url=?', (owner, hub_url()))


def _signed_out(db_path: Path | str, owner: str) -> None:
    _forget_key(db_path, owner)
    with closing(_connect(db_path)) as c, c:
        # An inaccessible hosted link cannot authorize retention of the local
        # YouTube profile/remote metadata. Preserve unrelated provider state.
        for row in c.execute("SELECT id FROM social_accounts WHERE owner=? AND platform='youtube' AND hub_connection_id IS NOT NULL",(owner,)).fetchall():
            social.erase_connection(c,owner,row['id'])
        c.execute(
            '''UPDATE social_accounts SET status='reauth_required', last_error=?, updated_at=?
               WHERE owner=? AND hub_connection_id IS NOT NULL AND status<>'disconnected' ''',
            (SIGN_IN_AGAIN, social._utc_iso(), owner),
        )


def _linked_call(db_path: Path | str, owner: str, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
    key = _key(db_path, owner)
    try:
        if not key:
            raise SignInRequired()
        return _call(method, path, key=key, **kwargs)
    except SignInRequired:
        # Leave a newer key alone if another request signed in meanwhile.
        if _key(db_path, owner) == key:
            _signed_out(db_path, owner)
        raise


def has_linked_accounts(db_path: Path | str, owner: str, connection_ids: list[str] | None = None) -> bool:
    """True when the hosted backend decides about publishing: for all the given accounts, or for any."""
    if not hub_url():
        return False
    with closing(_connect(db_path)) as c:
        linked = {r['id'] for r in c.execute(
            "SELECT id FROM social_accounts WHERE owner=? AND hub_connection_id IS NOT NULL AND status<>'disconnected'",
            (owner,))}
    return bool(linked) if connection_ids is None else bool(connection_ids) and set(connection_ids) <= linked


# ---- connecting -------------------------------------------------------------

def _client_id(db_path: Path | str) -> str:
    with closing(_connect(db_path)) as c:
        row = c.execute('SELECT client_id FROM social_hub_clients WHERE hub_url=?', (hub_url(),)).fetchone()
    if row:
        return str(row['client_id'])
    created = _call('POST', '/oauth/register', json={
        'client_name': 'CLIPEX for desktop', 'redirect_uris': ['http://127.0.0.1' + RETURN_PATH],
    })
    client_id = str(created.get('client_id') or '')
    if not client_id:
        raise SocialProviderError(UNREACHABLE, status_code=503, transient=True)
    with closing(_connect(db_path)) as c, c:
        c.execute('INSERT OR REPLACE INTO social_hub_clients VALUES (?,?)', (hub_url(), client_id))
    return client_id


def _provider_url(started: dict[str, Any]) -> str:
    url = str(started.get('authorize_url') or '')
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.hostname not in PROVIDER_HOSTS:
        raise SocialProviderError('The sign-in address was not recognised. Please try again.', status_code=502)
    return url


def _start_at_provider(db_path: Path | str, owner: str, flow_id: str, platform: str, reconnect_id: str | None) -> str:
    """Ask the hosted backend for the provider's sign-in page and remember how to follow it."""
    hub_id = None
    if reconnect_id:
        row = social._get_connection_row(db_path, owner, reconnect_id)
        hub_id = row['hub_connection_id'] if row else None
    path = f'/api/social/link/{platform}/start'
    try:
        started = _linked_call(db_path, owner, 'POST', path, json={'reconnect_connection_id': hub_id})
    except SocialProviderError as exc:
        if not hub_id or exc.status_code != 422:
            raise
        # Signed in to another CLIPEX account, which does not have that connection yet.
        started = _linked_call(db_path, owner, 'POST', path, json={})
    url = _provider_url(started)
    with closing(_connect(db_path)) as c, c:
        c.execute(
            "UPDATE social_relay_flows SET status='provider', hub_flow_id=?, hub_poll_enc=? WHERE flow_id=?",
            (started.get('flow_id'), social_crypto.encrypt_secret(started.get('poll_token'), db_path), flow_id),
        )
    return url


def start(db_path: Path | str, *, owner: str, platform: str, port: int, reconnect_id: str | None = None) -> dict[str, Any]:
    label = social_providers.get_spec(platform).label
    if reconnect_id:
        existing = social.get_connection(db_path, owner, reconnect_id)
        if not existing or existing['platform'] != platform:
            raise ValueError('Reconnect target account not found')
    if not availability().get(platform):
        raise SocialProviderError(f'{label} connections are unavailable right now.', platform=platform,
                                  status_code=503, error_code='not_configured')
    flow_id, poll_token = uuid.uuid4().hex, secrets.token_urlsafe(32)
    now = social._utc_now()
    expires = social._utc_iso(now + FLOW_TTL)
    with closing(_connect(db_path)) as c, c:
        c.execute('DELETE FROM social_relay_flows WHERE expires_at < ?', (social._utc_iso(now - timedelta(hours=1)),))
        c.execute(
            '''INSERT INTO social_relay_flows(flow_id, owner, platform, poll_token_hash, status, reconnect_id, expires_at)
               VALUES (?,?,?,?,'signin',?,?)''',
            (flow_id, owner, platform, social._sha256(poll_token), reconnect_id, expires),
        )
    url = ''
    if _key(db_path, owner):
        try:
            url = _start_at_provider(db_path, owner, flow_id, platform, reconnect_id)
        except SignInRequired:
            pass  # the key was revoked: sign in again below
    if not url:
        client_id = _client_id(db_path)
        state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        redirect_uri = f'http://127.0.0.1:{port}{RETURN_PATH}'
        with closing(_connect(db_path)) as c, c:
            c.execute(
                'UPDATE social_relay_flows SET state_hash=?, verifier_enc=?, client_id=?, redirect_uri=? WHERE flow_id=?',
                (social._sha256(state), social_crypto.encrypt_secret(verifier, db_path), client_id, redirect_uri, flow_id),
            )
        url = hub_url() + '/oauth/authorize?' + urlencode({
            'response_type': 'code', 'client_id': client_id, 'redirect_uri': redirect_uri, 'scope': 'social',
            'state': state, 'code_challenge': challenge, 'code_challenge_method': 'S256',
        })
    return {'platform': platform, 'authorize_url': url, 'expires_at': expires, 'flow_id': flow_id, 'poll_token': poll_token}


def _finish_flow(db_path: Path | str, flow_id: str, status: str, error: str | None = None, ids: list[str] | None = None) -> None:
    with closing(_connect(db_path)) as c, c:
        c.execute('UPDATE social_relay_flows SET status=?, error=?, connection_ids_json=? WHERE flow_id=?',
                  (status, error, json.dumps(ids or []), flow_id))


def finish_sign_in(db_path: Path | str, *, state: str, code: str = '', error: str = '') -> str:
    """The browser is back from hosted CLIPEX. Returns the provider page to send it to next."""
    with closing(_connect(db_path)) as c, c:
        row = c.execute('SELECT * FROM social_relay_flows WHERE state_hash=?', (social._sha256(state or ''),)).fetchone()
        # A state works once: whoever clears it owns it.
        used = c.execute('UPDATE social_relay_flows SET state_hash=NULL WHERE state_hash=?',
                         (social._sha256(state or ''),)).rowcount
    expires = social._parse_dt(row['expires_at']) if row else None
    if not used or not expires or expires <= social._utc_now():
        raise SocialProviderError('This connection request has expired. Start again in the CLIPEX app.', status_code=400)
    flow_id, owner = row['flow_id'], row['owner']
    label = social_providers.get_spec(row['platform']).label
    if error or not code:
        message = f'{label} was not connected because CLIPEX access was not allowed. You can try again any time.'
        _finish_flow(db_path, flow_id, 'cancelled', message)
        raise SocialProviderError(message, status_code=400, error_code='cancelled')
    try:
        granted = _call('POST', '/oauth/token', data={
            'grant_type': 'authorization_code', 'code': code, 'client_id': row['client_id'],
            'redirect_uri': row['redirect_uri'],
            'code_verifier': social_crypto.decrypt_secret(row['verifier_enc'], db_path) or '',
        })
        if not granted.get('access_token') or granted.get('scope') != 'social':
            raise SocialProviderError('CLIPEX sign-in did not finish. Please try again.', status_code=502)
        with closing(_connect(db_path)) as c, c:
            c.execute('INSERT OR REPLACE INTO social_hub_links VALUES (?,?,?,?)', (
                owner, hub_url(), social_crypto.encrypt_secret(granted['access_token'], db_path), social._utc_iso()))
        return _start_at_provider(db_path, owner, flow_id, row['platform'], row['reconnect_id'])
    except SocialProviderError as exc:
        _finish_flow(db_path, flow_id, 'error', str(exc)[:260])
        raise


def poll(db_path: Path | str, *, owner: str, flow_id: str, poll_token: str) -> dict[str, Any] | None:
    with closing(_connect(db_path)) as c:
        row = c.execute('SELECT * FROM social_relay_flows WHERE flow_id=? AND owner=?', (flow_id, owner)).fetchone()
    if not row or not poll_token or not hmac.compare_digest(row['poll_token_hash'], social._sha256(poll_token)):
        return None
    status, error, ids = row['status'], row['error'], json.loads(row['connection_ids_json'] or '[]')
    if status == 'provider':
        try:
            hub = _linked_call(
                db_path, owner, 'GET', f'/api/social/link/flows/{row["hub_flow_id"]}',
                headers={'X-Flow-Token': social_crypto.decrypt_secret(row['hub_poll_enc'], db_path) or ''},
            )
            if hub.get('status') == 'connected':
                sync(db_path, owner)
                hub_ids = [str(i) for i in hub.get('connection_ids') or []]
                with closing(_connect(db_path)) as c:
                    ids = [r['id'] for r in c.execute(
                        'SELECT id, hub_connection_id FROM social_accounts WHERE owner=? AND hub_connection_id IS NOT NULL',
                        (owner,)) if r['hub_connection_id'] in hub_ids]
            status, error = str(hub.get('status') or 'pending'), hub.get('error')
        except SocialProviderError as exc:
            # A dropped connection is not the end: keep waiting, the flow has its own expiry.
            status, error = ('pending', None) if exc.transient else ('error', str(exc)[:260])
        if status != 'pending':
            _finish_flow(db_path, flow_id, status, error, ids)
    if status in ('signin', 'pending', 'provider'):
        expires = social._parse_dt(row['expires_at'])
        status = 'pending' if expires and expires > social._utc_now() else 'expired'
    if status == 'expired':
        error = error or 'The sign-in took too long. Please try again.'
    connections = [a for a in (social.get_connection(db_path, owner, i) for i in ids) if a]
    return {'flow_id': flow_id, 'platform': row['platform'], 'status': status, 'error': error,
            'connection_ids': ids, 'connections': connections, 'expires_at': row['expires_at']}


# ---- connected accounts -----------------------------------------------------

def _save(c: sqlite3.Connection, owner: str, hub: dict[str, Any]) -> None:
    # Kept as reported: for "token_expiring" the screen asks for a renewal, which is how a
    # withdrawn permission shows up before a post fails.
    status = str(hub.get('status') or 'error')
    now = social._utc_iso()
    row = c.execute(
        '''SELECT id FROM social_accounts WHERE owner=? AND platform=? AND (hub_connection_id=? OR platform_account_id=?)
           ORDER BY hub_connection_id IS NULL''',
        (owner, hub['platform'], hub['id'], hub['platform_account_id']),
    ).fetchone()
    shown = (hub['platform_account_id'], hub.get('account_type') or 'account', hub.get('username') or '',
             hub.get('display_name') or '', hub.get('avatar_url') or '', json.dumps(hub.get('scopes') or []), status,
             json.dumps(hub.get('metadata') or {}), hub.get('last_error'), hub['id'], now)
    if row:
        c.execute(
            '''UPDATE social_accounts SET platform_account_id=?, account_type=?, username=?, display_name=?, avatar_url=?,
                   scopes_json=?, status=?, metadata_json=?, last_error=?, hub_connection_id=?, updated_at=?,
                   access_token_enc=NULL, refresh_token_enc=NULL, token_expires_at=NULL WHERE id=?''',
            (*shown, row['id']),
        )
    else:
        c.execute(
            '''INSERT INTO social_accounts(platform_account_id, account_type, username, display_name, avatar_url,
                   scopes_json, status, metadata_json, last_error, hub_connection_id, updated_at, id, owner, platform, connected_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (*shown, uuid.uuid4().hex, owner, hub['platform'], hub.get('connected_at') or now),
        )
    if hub['platform']=='youtube':
        # A sync is not verification by Google. Keep the actual value from the hub.
        stamp=hub.get('youtube_validated_at') or hub.get('connected_at')
        c.execute("UPDATE social_accounts SET youtube_validated_at=?,youtube_next_check_at=? WHERE owner=? AND platform='youtube' AND hub_connection_id=?",
                  (stamp,social._utc_iso(social._utc_now()+timedelta(days=1)),owner,hub['id']))


def sync(db_path: Path | str, owner: str) -> None:
    """Copy the names and states of this customer's hosted connections. Raises when it cannot ask."""
    with _sync_lock:
        found = _linked_call(db_path, owner, 'GET', '/api/social/link/accounts', timeout=10.0).get('accounts')
        if not isinstance(found,list) or any(not isinstance(a,dict) or not a.get('id') or not a.get('platform') for a in found):
            raise SocialProviderError(UNREACHABLE,status_code=503,transient=True)
        found=[a for a in found if a.get('platform') in PLATFORMS and a.get('status')!='disconnected']
        with closing(_connect(db_path)) as c,c:
            for hub in found:
                _save(c,owner,hub)
            seen={a['id'] for a in found}
            for row in c.execute('SELECT id,hub_connection_id FROM social_accounts WHERE owner=? AND hub_connection_id IS NOT NULL',(owner,)).fetchall():
                if row['hub_connection_id'] not in seen:
                    social.erase_connection(c,owner,row['id'])


def sync_quietly(db_path: Path | str, owner: str) -> None:
    """For screens: show the last known accounts when hosted CLIPEX cannot be reached."""
    if hub_url() and _key(db_path, owner):
        try:
            sync(db_path, owner)
        except SocialProviderError:
            pass


def _account_call(db_path: Path | str, owner: str, row: Any, method: str, suffix: str = '') -> dict[str, Any]:
    if not hub_url():
        raise SocialProviderError('This account was connected through CLIPEX online, which is switched off here.',
                                  platform=row['platform'], status_code=503)
    return _linked_call(db_path, owner, method, f'/api/social/link/accounts/{row["hub_connection_id"]}{suffix}', timeout=40.0)


def access_token(db_path: Path | str, owner: str, row: Any) -> str:
    """Borrow a short-lived token for one upload. It is never written to disk."""
    token = str(_account_call(db_path, owner, row, 'POST', '/token').get('access_token') or '')
    if not token:
        raise SocialProviderError(UNREACHABLE, platform=row['platform'], status_code=503, transient=True)
    return token


def refresh(db_path: Path | str, owner: str, row: Any) -> None:
    try:
        _account_call(db_path, owner, row, 'POST', '/refresh')
    finally:
        sync_quietly(db_path, owner)


def disconnect(db_path: Path | str, owner: str, row: Any) -> bool | dict[str, Any]:
    """Remove the hosted connection. An unreachable backend raises: saying it is gone while the
    tokens still exist would be wrong. False means this app was already signed out, so it can
    only forget the account here."""
    with _sync_lock:
        try:
            result=_account_call(db_path,owner,row,'DELETE')
        except SignInRequired:
            return False
        with closing(_connect(db_path)) as c,c:
            others=c.execute("SELECT 1 FROM social_accounts WHERE owner=? AND hub_connection_id IS NOT NULL AND id<>? AND status<>'disconnected'",(owner,row['id'])).fetchone()
            if row['platform']=='youtube':
                social.erase_connection(c,owner,row['id'])
        if not others:
            _sign_out(db_path,owner)
        return result if row['platform']=='youtube' else True


def _sign_out(db_path: Path | str, owner: str) -> None:
    if hub_url() and _key(db_path, owner):
        try:
            _linked_call(db_path, owner, 'DELETE', '/api/social/link')
        except SocialProviderError:
            pass
    _forget_key(db_path, owner)


def forget_owner(db_path: Path | str, owner: str) -> None:
    _sign_out(db_path, owner)
    with closing(_connect(db_path)) as c, c:
        c.execute('DELETE FROM social_hub_links WHERE owner=?', (owner,))
        c.execute('DELETE FROM social_relay_flows WHERE owner=?', (owner,))
