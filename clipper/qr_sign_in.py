"""Short-lived, website-only QR sign-in; never transfers a phone session token."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from collections import deque
from contextlib import closing

from fastapi import Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from clipper import accounts

ORIGIN = 'https://clipper.chaseros.eu'
PREFIX = '/auth/qr/'
TTL = 180
POLL_INTERVAL = 3
MAX_ACTIVE = 256
MAX_CODE_ATTEMPTS = 5
TERMINAL_RETENTION = 600
MAX_BODY = 1024
_PAIR_RE = re.compile(r'[A-Za-z0-9_-]{22}\Z')
_PROOF_RE = re.compile(r'[A-Za-z0-9_-]{43}\Z')
_CODE_RE = re.compile(r'[0-9]{6}\Z')
_CSRF_RE = re.compile(r'[a-f0-9]{64}\Z')


def enabled() -> bool:
    # Hosted module is separately deployed, not part of local desktop sign-in.
    # Explicit hosted opt-in, and require the conventional login cookie to be Secure too.
    return (os.environ.get('CLIPPER_QR_SIGN_IN', '0').strip().lower() in ('1', 'true', 'on', 'yes')
            and os.environ.get('CLIPPER_COOKIE_SECURE') == '1')


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def _code_hash(pair_id: str, code: str) -> str:
    return _hash('clipex-qr-code-v1:' + pair_id + ':' + code)


def _csrf(cookie: str, pair_id: str) -> str:
    return hmac.new(cookie.encode('utf-8'), ('clipex-qr-csrf-v1:' + pair_id).encode('ascii'), hashlib.sha256).hexdigest()


def _match(value, pattern) -> bool:
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _device(agent: str) -> str:
    # Only a coarse hint; the code and explicit consent bind the intended browser.
    agent = agent[:512].lower()
    browser = 'Browser'
    for marker, label in (('edg/', 'Edge'), ('opr/', 'Opera'), ('firefox/', 'Firefox'), ('chrome/', 'Chrome'), ('safari/', 'Safari')):
        if marker in agent:
            browser = label
            break
    system = ''
    for marker, label in (('android', 'Android'), ('iphone', 'iPhone'), ('ipad', 'iPad'), ('windows', 'Windows'), ('macintosh', 'macOS'), ('linux', 'Linux')):
        if marker in agent:
            system = label
            break
    return browser + (' on ' + system if system else '')


class _Limiter:
    """Bounded process-local sliding windows; the persistent DB separately caps active pairs."""
    def __init__(self):
        self._lock = threading.Lock()
        self._hits = {}
        self._last_prune = 0.0

    def check(self, key: tuple[str, str], limit: int, window: int):
        now = time.monotonic()
        with self._lock:
            if now - self._last_prune >= 30 or len(self._hits) >= 20_000:
                self._hits = {k: (q, w) for k, (q, w) in self._hits.items() if q and q[-1] > now - w}
                self._last_prune = now
            if key not in self._hits and len(self._hits) >= 20_000:
                raise HTTPException(429, 'Too many sign-in requests', headers={'Retry-After': '30'})
            q, _ = self._hits.setdefault(key, (deque(), window))
            while q and q[0] <= now - window:
                q.popleft()
            if len(q) >= limit:
                raise HTTPException(429, 'Too many sign-in requests', headers={'Retry-After': str(max(1, int(window - now + q[0] + 1)))})
            q.append(now)


def _connect(path):
    c = accounts.connect(path)
    c.execute("""
        CREATE TABLE IF NOT EXISTS qr_sign_in_pairs(
            pair_hash TEXT PRIMARY KEY,
            proof_hash TEXT NOT NULL,
            code_hash TEXT NOT NULL,
            device TEXT NOT NULL,
            expires INTEGER NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending','approved','denied','cancelled','consumed')),
            wrong_codes INTEGER NOT NULL DEFAULT 0,
            approved_account TEXT,
            approved_session_hash TEXT
        )
    """)
    c.execute('CREATE INDEX IF NOT EXISTS idx_qr_sign_in_expires ON qr_sign_in_pairs(expires)')
    c.commit()
    return c


def _phone_session(c, token: str | None, now: int):
    if not isinstance(token, str) or not token or len(token) > 512:
        return None
    return _session_by_hash(c, _hash(token), now)


def _session_by_hash(c, token_hash: str | None, now: int):
    if not token_hash:
        return None
    return c.execute(
        'SELECT a.id,a.email,a.display_name,a.role FROM sessions AS s '
        'JOIN accounts AS a ON a.id=s.account WHERE s.token_hash=? AND s.expires>?',
        (token_hash, now),
    ).fetchone()


def _ordinary(session):
    # Fail closed for admin, owner, or unknown roles. Conventional login is unchanged.
    return session is not None and session['role'] == 'user'


def _pair(c, pair_id: str):
    if not _match(pair_id, _PAIR_RE):
        raise HTTPException(404, 'Sign-in request not found')
    return c.execute('SELECT * FROM qr_sign_in_pairs WHERE pair_hash=?', (_hash(pair_id),)).fetchone()


def _status(row, now: int) -> str:
    return 'expired' if row is None or row['expires'] <= now else row['status']


def _close_pair(c, row, status: str):
    # Drop approval identity and proof of phone session at terminal states.
    c.execute(
        'UPDATE qr_sign_in_pairs SET status=?,approved_account=NULL,approved_session_hash=NULL '
        'WHERE pair_hash=?', (status, row['pair_hash']),
    )


async def _json_body(request: Request) -> dict:
    if request.headers.get('content-type', '').partition(';')[0].strip().lower() != 'application/json':
        raise HTTPException(415, 'Expected JSON body')
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY:
            raise HTTPException(413, 'Sign-in request too large')
        body.extend(chunk)
    try:
        value = json.loads(body)
    except (ValueError, UnicodeError, RecursionError):
        raise HTTPException(400, 'Invalid sign-in request')
    if not isinstance(value, dict):
        raise HTTPException(400, 'Invalid sign-in request')
    return value


def install(app, *, db_path, cookie: str, client_ip):
    limiter = _Limiter()

    @app.middleware('http')
    async def qr_gate(request: Request, call_next):
        path = request.url.path
        if not path.startswith(PREFIX):
            return await call_next(request)
        response = None
        try:
            if request.method not in ('GET', 'POST', 'HEAD', 'OPTIONS'):
                raise HTTPException(405, 'Method not allowed')
            if request.method == 'GET' and path != PREFIX + 'capability':
                origin = request.headers.get('origin')
                if (origin is not None and origin != ORIGIN) or request.headers.get('sec-fetch-site') in ('cross-site', 'same-site'):
                    raise HTTPException(403, 'Cross-origin sign-in request rejected')
            if request.method == 'POST':
                # No localhost/app://, missing Origin, Vercel preview, or wildcard origins.
                if request.headers.get('origin') != ORIGIN:
                    raise HTTPException(403, 'Cross-origin sign-in request rejected')
                # Same-site can cross subdomains; our flow is canonical same-origin only.
                if request.headers.get('sec-fetch-site', 'same-origin') != 'same-origin':
                    raise HTTPException(403, 'Cross-origin sign-in request rejected')
                length = request.headers.get('content-length')
                if length is not None:
                    try:
                        size = int(length)
                    except ValueError:
                        raise HTTPException(400, 'Invalid sign-in request')
                    if size < 0 or size > MAX_BODY:
                        raise HTTPException(413, 'Sign-in request too large')
            if path != PREFIX + 'capability':
                if not enabled():
                    raise HTTPException(404, 'QR sign-in is unavailable')
                # Global caps bound all malicious keys even if a trusted proxy's IP chain is wrong.
                if path == PREFIX + 'start':
                    category, total, per_ip, window = 'start', 80, 10, 300
                elif path.endswith('/poll'):
                    category, total, per_ip, window = 'poll', 6000, 240, 60
                else:
                    category, total, per_ip, window = 'approval', 800, 80, 60
                limiter.check((category, _hash(str(client_ip(request))[:256])), per_ip, window)
                limiter.check((category, '*'), total, window)
        except HTTPException as exc:
            response = JSONResponse({'detail': exc.detail}, status_code=exc.status_code, headers=exc.headers)
        if response is None:
            response = await call_next(request)
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['CDN-Cache-Control'] = 'no-store'
        response.headers['Vercel-CDN-Cache-Control'] = 'no-store'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'"
        return response

    @app.get(PREFIX + 'capability')
    def capability():
        return {'available': enabled(), 'ttl_seconds': TTL, 'poll_interval_seconds': POLL_INTERVAL}

    @app.post(PREFIX + 'start')
    def start(request: Request, body: dict = Depends(_json_body)):
        if body:
            raise HTTPException(400, 'Invalid sign-in request')
        now = int(time.time())
        pair_id, proof = secrets.token_urlsafe(16), secrets.token_urlsafe(32)
        code = f'{secrets.randbelow(1_000_000):06d}'
        with closing(_connect(db_path())) as c, c:
            c.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            if _phone_session(c, request.cookies.get(cookie), now):
                raise HTTPException(409, 'Sign out before starting a new sign-in')
            c.execute('DELETE FROM qr_sign_in_pairs WHERE expires<=?', (now - TERMINAL_RETENTION,))
            # Expired approvals retain no pending phone identity.
            c.execute('UPDATE qr_sign_in_pairs SET approved_account=NULL,approved_session_hash=NULL '
                      'WHERE expires<=? AND approved_session_hash IS NOT NULL', (now,))
            active = c.execute(
                "SELECT COUNT(*) FROM qr_sign_in_pairs WHERE expires>? AND status IN ('pending','approved')", (now,)
            ).fetchone()[0]
            if active >= MAX_ACTIVE:
                raise HTTPException(429, 'Too many active sign-in requests', headers={'Retry-After': '30'})
            c.execute('INSERT INTO qr_sign_in_pairs(pair_hash,proof_hash,code_hash,device,expires,status) VALUES(?,?,?,?,?,?)',
                      (_hash(pair_id), _hash(proof), _code_hash(pair_id, code),
                       _device(request.headers.get('user-agent', '')), now + TTL, 'pending'))
        return {'pair_id': pair_id, 'proof': proof, 'code': code, 'expires_at': now + TTL,
                'approve_url': ORIGIN + '/pair/' + pair_id}

    def phone_account(c, request, now):
        token = request.cookies.get(cookie)
        user = _phone_session(c, token, now)
        if not user:
            raise HTTPException(401, 'Sign in on your phone first')
        if not _ordinary(user):
            raise HTTPException(403, 'This account requires the usual sign-in method')
        return token, user

    @app.get(PREFIX + '{pair_id}')
    def phone_view(pair_id: str, request: Request):
        now = int(time.time())
        with closing(_connect(db_path())) as c:
            token, user = phone_account(c, request, now)
            row = _pair(c, pair_id)
            status = _status(row, now)
            if status != 'pending':
                return {'status': status, 'expires_at': row['expires'] if row else now}
            return {'status': status, 'expires_at': row['expires'], 'csrf': _csrf(token, pair_id),
                    'device': row['device'], 'account': {'email': user['email'], 'display_name': user['display_name'] or ''}}

    @app.post(PREFIX + '{pair_id}/approve')
    def approve(pair_id: str, request: Request, body: dict = Depends(_json_body)):
        decision, csrf, code = body.get('decision'), body.get('csrf'), body.get('code')
        if set(body) - {'decision', 'csrf', 'code'} or decision not in ('approve', 'deny') or not _match(csrf, _CSRF_RE):
            raise HTTPException(400, 'Invalid sign-in request')
        now = int(time.time())
        with closing(_connect(db_path())) as c, c:
            c.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            token, user = phone_account(c, request, now)
            row = _pair(c, pair_id)
            if not hmac.compare_digest(_csrf(token, pair_id), csrf):
                raise HTTPException(403, 'Sign-in confirmation expired; reload the page')
            limiter.check(('phone-session', _hash(token)), 30, 60)
            status = _status(row, now)
            if status != 'pending':
                return {'status': status}
            if decision == 'deny':
                _close_pair(c, row, 'denied')
                return {'status': 'denied'}
            if not _match(code, _CODE_RE) or not hmac.compare_digest(row['code_hash'], _code_hash(pair_id, code)):
                attempts = row['wrong_codes'] + 1
                c.execute('UPDATE qr_sign_in_pairs SET wrong_codes=? WHERE pair_hash=?', (attempts, row['pair_hash']))
                if attempts >= MAX_CODE_ATTEMPTS:
                    _close_pair(c, row, 'denied')
                c.commit()  # Count mismatches even though we reject this HTTP request.
                raise HTTPException(400, 'Incorrect code; request denied' if attempts >= MAX_CODE_ATTEMPTS else 'Incorrect code')
            c.execute("UPDATE qr_sign_in_pairs SET status='approved',approved_account=?,approved_session_hash=? WHERE pair_hash=?",
                      (user['id'], _hash(token), row['pair_hash']))
            return {'status': 'approved'}

    def browser_pair(c, pair_id, body):
        proof = body.get('proof')
        if set(body) != {'proof'} or not _match(proof, _PROOF_RE):
            raise HTTPException(404, 'Sign-in request not found')
        row = _pair(c, pair_id)
        if not row or not hmac.compare_digest(row['proof_hash'], _hash(proof)):
            raise HTTPException(404, 'Sign-in request not found')
        return row

    @app.post(PREFIX + '{pair_id}/poll')
    def poll(pair_id: str, request: Request, response: Response, body: dict = Depends(_json_body)):
        now = int(time.time())
        with closing(_connect(db_path())) as c, c:
            c.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            row = browser_pair(c, pair_id, body)
            limiter.check(('pair', row['pair_hash']), 30, 60)
            status = _status(row, now)
            if status not in ('pending', 'approved'):
                return {'status': status}
            if _phone_session(c, request.cookies.get(cookie), now):
                # Someone signed in by another method in this browser: never replace their account.
                _close_pair(c, row, 'cancelled')
                return {'status': 'cancelled'}
            if status == 'pending':
                return {'status': status}
            user = _session_by_hash(c, row['approved_session_hash'], now)
            if not _ordinary(user) or user['id'] != row['approved_account']:
                _close_pair(c, row, 'denied')
                return {'status': 'denied'}
            # Atomic redemption and issuance: re-check current phone session/account in
            # this transaction, insert a distinct session, and consume the pair once.
            token = secrets.token_urlsafe(32)
            c.execute('INSERT INTO sessions(token_hash,account,expires) VALUES(?,?,?)',
                      (_hash(token), user['id'], now + accounts.SESSION_TTL))
            c.execute('UPDATE accounts SET last_active_at=? WHERE id=?', (accounts._utc_now(), user['id']))
            _close_pair(c, row, 'consumed')
        response.set_cookie(cookie, token, max_age=accounts.SESSION_TTL, httponly=True,
                            samesite='lax', path='/', secure=True)
        return {'status': 'signed_in'}

    @app.post(PREFIX + '{pair_id}/cancel')
    def cancel(pair_id: str, body: dict = Depends(_json_body)):
        now = int(time.time())
        with closing(_connect(db_path())) as c, c:
            c.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            row = browser_pair(c, pair_id, body)
            status = _status(row, now)
            if status in ('pending', 'approved'):
                _close_pair(c, row, 'cancelled')
                status = 'cancelled'
            return {'status': status}
