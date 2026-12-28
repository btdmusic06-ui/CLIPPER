"""CLIPPER for AI apps over the web: MCP (Streamable HTTP) behind OAuth 2.1.

Claude and ChatGPT find the sign-in from the /.well-known documents, register
themselves, and send the person to /oauth/authorize. The access token they get
back is an ordinary CLIPPER API key, so it is listed, rate limited and revocable
under MCP & API like any other.

The installed CLIPEX app signs in here too, with scope "social". Its key only opens
the social account routes in social_hub.
"""
from __future__ import annotations

import base64
import functools
import hashlib
import hmac
import html
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlencode, urlsplit

import anyio
import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool

from clipper import accounts, api_keys, auth, teams
from clipper.mcp_server import ClipperMCPServer

CODE_TTL = 300
MAX_CLIENTS = 5000
MAX_BODY = 1024 * 1024
LOOPBACK = {'localhost', '127.0.0.1', '::1'}
# Editors that receive the sign-in result through their own URL scheme.
APP_SCHEMES = {'cursor', 'vscode', 'vscode-insiders'}
# Called by AI apps without cookies, so the browser same-origin rule does not apply.
COOKIELESS_PATHS = ('/mcp', '/oauth/register', '/oauth/token')


def base_url(request: Request) -> str:
    return (os.environ.get('CLIPPER_PUBLIC_URL') or str(request.base_url)).strip().rstrip('/')


def _connect(path: Path) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute('CREATE TABLE IF NOT EXISTS oauth_clients(id TEXT PRIMARY KEY, name TEXT NOT NULL, '
              'redirect_uris TEXT NOT NULL, created_at REAL NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS oauth_codes(code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, '
              'redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, account_id TEXT NOT NULL, expires_at REAL NOT NULL)')
    if 'scope' not in {r[1] for r in c.execute('PRAGMA table_info(oauth_codes)')}:
        try:
            c.execute("ALTER TABLE oauth_codes ADD COLUMN scope TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError as exc:  # another connection added it first
            if 'duplicate column' not in str(exc).lower():
                raise
    return c


def _sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _allowed_redirect(uri: str) -> bool:
    if not uri or len(uri) > 500 or any(ch in uri for ch in ' \r\n\\'):
        return False
    try:
        parts = urlsplit(uri)
    except ValueError:
        return False
    if parts.fragment or '@' in parts.netloc:
        return False
    if parts.scheme == 'https':
        return bool(parts.hostname)
    if parts.scheme == 'http':
        return parts.hostname in LOOPBACK
    return parts.scheme in APP_SCHEMES


def _redirect_matches(registered: str, asked: str) -> bool:
    if registered == asked:
        return True
    # Desktop apps listen on a new loopback port each time (RFC 8252 section 7.3).
    a, b = urlsplit(registered), urlsplit(asked)
    return (a.scheme == b.scheme == 'http' and a.hostname in LOOPBACK and a.hostname == b.hostname
            and a.path == b.path and a.query == b.query and not b.fragment and '@' not in b.netloc)


def _client(path: Path, client_id: str) -> dict[str, Any] | None:
    with closing(_connect(path)) as c:
        row = c.execute('SELECT id, name, redirect_uris FROM oauth_clients WHERE id=?', (client_id,)).fetchone()
    return {'id': row['id'], 'name': row['name'], 'redirect_uris': json.loads(row['redirect_uris'])} if row else None


def _page(title: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(
        f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#08080a;color:#eee;font:15px/1.5 system-ui,Segoe UI,sans-serif;padding:20px;box-sizing:border-box}}
main{{width:100%;max-width:380px;background:#141417;border:1px solid #2a2a30;border-radius:20px;padding:28px}}
h1{{font-size:20px;margin:0 0 10px}}p{{color:#a5a5ae;margin:0 0 16px}}b{{color:#fff}}
input{{width:100%;box-sizing:border-box;margin:0 0 10px;padding:11px 12px;border-radius:10px;border:1px solid #33333a;background:#0c0c0f;color:#fff;font:inherit}}
button{{width:100%;padding:11px;border-radius:10px;border:1px solid #33333a;background:transparent;color:#eee;font:600 14px inherit;cursor:pointer;margin-top:8px}}
button.primary{{background:#ececec;border-color:#ececec;color:#0a0a0a}}#error{{color:#ff8a80}}a{{color:#fff}}</style></head>
<body><main>{body}</main></body></html>''',
        status_code=status,
        headers={'Cache-Control': 'no-store', 'Content-Security-Policy': "frame-ancestors 'none'"},
    )


def _oauth_error(error: str, description: str, status: int = 400) -> JSONResponse:
    return JSONResponse({'error': error, 'error_description': description}, status_code=status,
                        headers={'Cache-Control': 'no-store'})


class _Loopback:
    """Lets the MCP tools call this same app's HTTP API from a worker thread."""

    def __init__(self, app: FastAPI) -> None:
        async def internal(scope, receive, send):
            # Only reachable from here: tells the gateway check this call is ours.
            await app(dict(scope, clipper_internal=True), receive, send)

        self._app = internal

    async def _send(self, method: str, path: str, params, body, headers):
        transport = httpx.ASGITransport(app=self._app)
        async with httpx.AsyncClient(transport=transport, base_url='http://127.0.0.1', timeout=600) as client:
            return await client.request(method, path, params=params, json=body, headers=headers)

    def request(self, method: str, path: str, *, params=None, json=None, headers=None):
        return anyio.from_thread.run(functools.partial(self._send, method, path, params, json, headers))


def install(app: FastAPI, *, db_path: Callable[[], Path], cookie: str, client_ip: Callable[[Request], str]) -> None:
    loopback = _Loopback(app)

    def limited(request: Request, bucket: str, limit: int) -> None:
        ok, _ = auth.auth_rate_limiter.check(f'{bucket}:{client_ip(request)}', limit=limit, window=60.0)
        if not ok:
            raise HTTPException(429, 'Too many requests. Wait a minute.')

    # ---- discovery ---------------------------------------------------------

    @app.get('/.well-known/oauth-protected-resource')
    @app.get('/.well-known/oauth-protected-resource/mcp')
    def protected_resource(request: Request):
        base = base_url(request)
        return {'resource': f'{base}/mcp', 'authorization_servers': [base], 'bearer_methods_supported': ['header'],
                'scopes_supported': ['read', 'write'], 'resource_name': 'CLIPPER'}

    @app.get('/.well-known/oauth-authorization-server')
    @app.get('/.well-known/oauth-authorization-server/mcp')
    def authorization_server(request: Request):
        base = base_url(request)
        return {
            'issuer': base,
            'authorization_endpoint': f'{base}/oauth/authorize',
            'token_endpoint': f'{base}/oauth/token',
            'registration_endpoint': f'{base}/oauth/register',
            'response_types_supported': ['code'],
            'grant_types_supported': ['authorization_code'],
            'code_challenge_methods_supported': ['S256'],
            'token_endpoint_auth_methods_supported': ['none'],
            'scopes_supported': ['read', 'write'],
            'authorization_response_iss_parameter_supported': True,
        }

    # ---- client registration (RFC 7591) ------------------------------------

    @app.post('/oauth/register')
    async def register(request: Request):
        limited(request, 'oauth-register', 20)
        try:
            data = json.loads((await request.body())[:MAX_BODY])
            uris = data['redirect_uris']
            assert isinstance(uris, list) and 0 < len(uris) <= 10
        except Exception:
            return _oauth_error('invalid_client_metadata', 'redirect_uris is required')
        if not all(isinstance(u, str) and _allowed_redirect(u) for u in uris):
            return _oauth_error('invalid_redirect_uri', 'Use https, a loopback address or a known editor scheme')
        name = ' '.join(str(data.get('client_name') or 'AI app').split())[:60] or 'AI app'
        client_id = 'clp_' + secrets.token_urlsafe(24)
        with closing(_connect(db_path())) as c, c:
            if c.execute('SELECT COUNT(*) FROM oauth_clients').fetchone()[0] >= MAX_CLIENTS:
                c.execute('DELETE FROM oauth_clients WHERE created_at < ?', (time.time() - 90 * 86400,))
            c.execute('INSERT INTO oauth_clients VALUES (?,?,?,?)', (client_id, name, json.dumps(uris), time.time()))
        return JSONResponse({
            'client_id': client_id, 'client_name': name, 'redirect_uris': uris,
            'client_id_issued_at': int(time.time()), 'token_endpoint_auth_method': 'none',
            'grant_types': ['authorization_code'], 'response_types': ['code'],
        }, status_code=201)

    # ---- consent -----------------------------------------------------------

    def signed_in(request: Request) -> tuple[dict | None, str]:
        token = request.cookies.get(cookie) or ''
        return (accounts.session_account(db_path(), token) if token else None), token

    def csrf_for(session_token: str, client_id: str, redirect_uri: str, challenge: str, scope: str) -> str:
        message = f'{client_id}|{redirect_uri}|{challenge}|{scope}'.encode()
        return hmac.new(session_token.encode(), message, hashlib.sha256).hexdigest()

    def checked_request(values) -> tuple[dict, str, str, str]:
        """The client and redirect must be right before anything is sent back to them."""
        client = _client(db_path(), str(values.get('client_id') or ''))
        redirect_uri = str(values.get('redirect_uri') or '')
        if not client or not any(_redirect_matches(r, redirect_uri) for r in client['redirect_uris']):
            raise ValueError('This connection request is not recognised. Remove the connector and add it again.')
        challenge = str(values.get('code_challenge') or '')
        if str(values.get('code_challenge_method') or '') != 'S256' or not 43 <= len(challenge) <= 128:
            raise ValueError('This app did not send the security check (PKCE S256) that CLIPPER requires.')
        scope = 'social' if str(values.get('scope') or '').strip() == 'social' else ''
        if scope and urlsplit(redirect_uri).hostname not in LOOPBACK:
            raise ValueError('Social accounts can only be connected from the CLIPEX app on this computer.')
        return client, redirect_uri, challenge, scope

    def send_back(request: Request, redirect_uri: str, state: str, **result: str) -> RedirectResponse:
        query = dict(result, iss=base_url(request))
        if state:
            query['state'] = state
        joiner = '&' if urlsplit(redirect_uri).query else '?'
        return RedirectResponse(redirect_uri + joiner + urlencode(query), status_code=303,
                                headers={'Cache-Control': 'no-store'})

    @app.get('/oauth/authorize')
    def authorize(request: Request):
        values = request.query_params
        try:
            client, redirect_uri, challenge, scope = checked_request(values)
        except ValueError as exc:
            return _page('Cannot connect', f'<h1>Cannot connect</h1><p>{html.escape(str(exc))}</p>', 400)
        if values.get('response_type') != 'code':
            return send_back(request, redirect_uri, values.get('state', ''), error='unsupported_response_type')

        target = urlsplit(redirect_uri)
        who = f'<b>{html.escape(client["name"])}</b> (returns to <b>{html.escape(target.netloc or target.scheme)}</b>)'
        account, token = signed_in(request)
        if not account:
            name = 'CLIPEX' if scope else 'CLIPPER'
            why = ('Use your CLIPEX account. Next you will choose the social account to connect.' if scope
                   else f'{who} wants to connect to your account.')
            return _page(f'Sign in to {name}', f'''<h1>Sign in to {name}</h1><p>{why}</p>
<form id="f"><input name="email" type="email" placeholder="Email" autocomplete="email" required>
<input name="password" type="password" placeholder="Password" autocomplete="current-password" required>
<p id="error" role="alert"></p><button class="primary">Sign in</button></form>
<p style="margin-top:16px">No account yet? <a href="/signup" target="_blank" rel="noopener">Create one</a>, then reload this page.</p>
<script>document.getElementById('f').addEventListener('submit',async function(e){{e.preventDefault();
var f=e.target,out=document.getElementById('error');out.textContent='';
var r=await fetch('/auth/login',{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify({{email:f.email.value,password:f.password.value}})}});
if(r.ok){{location.reload();return}}
var d=await r.json().catch(function(){{return{{}}}});out.textContent=typeof d.detail==='string'?d.detail:'Sign-in did not work.'}})</script>''')
        feature = 'publishing' if scope else 'api_keys'
        if auth.entitlements_enforced() and not auth.has_feature(account, feature):
            plan = auth.required_plan_for_feature(feature).title()
            what = 'Connecting social accounts' if scope else 'Connecting AI apps'
            return _page('Upgrade needed', f'''<h1>Upgrade needed</h1><p>{what} is part of the <b>{plan}</b> plan.
You are signed in as <b>{html.escape(str(account.get("email") or ""))}</b>.</p><p><a href="/pricing">See plans</a></p>''', 403)

        hidden = {k: values.get(k, '') for k in ('client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state')}
        hidden['scope'] = scope
        hidden['csrf'] = csrf_for(token, client['id'], redirect_uri, challenge, scope)
        fields = ''.join(f'<input type="hidden" name="{k}" value="{html.escape(v, quote=True)}">' for k, v in hidden.items())
        if scope:
            return _page('Connect your account', f'''<h1>Continue in the CLIPEX app?</h1><p>The CLIPEX app on this computer
will be able to connect your social accounts and publish your clips to them as
<b>{html.escape(str(account.get("email") or ""))}</b>.</p>
<p>Only continue if you just clicked Connect Account in the app.</p>
<form method="post" action="/oauth/authorize">{fields}<button class="primary" name="decision" value="allow">Continue</button>
<button name="decision" value="deny">Cancel</button></form>''')
        return _page('Allow access', f'''<h1>Allow access to CLIPPER?</h1><p>{who} will be able to see your projects
and clips, import videos and render edits as <b>{html.escape(str(account.get("email") or ""))}</b>.</p>
<p>You can remove it any time under MCP &amp; API in the Studio.</p>
<form method="post" action="/oauth/authorize">{fields}<button class="primary" name="decision" value="allow">Allow</button>
<button name="decision" value="deny">Cancel</button></form>''')

    @app.post('/oauth/authorize')
    async def decide(request: Request):
        form = await request.form()
        try:
            client, redirect_uri, challenge, scope = checked_request(form)
        except ValueError as exc:
            return _page('Cannot connect', f'<h1>Cannot connect</h1><p>{html.escape(str(exc))}</p>', 400)
        account, token = signed_in(request)
        expected = csrf_for(token, client['id'], redirect_uri, challenge, scope)
        if not account or not hmac.compare_digest(str(form.get('csrf') or ''), expected):
            return _page('Try again', '<h1>Please try again</h1><p>Your sign-in changed. Start the connection again.</p>', 403)
        state = str(form.get('state') or '')
        if form.get('decision') != 'allow':
            return send_back(request, redirect_uri, state, error='access_denied')
        auth.enforce_feature(account, 'publishing' if scope else 'api_keys')
        code = secrets.token_urlsafe(32)
        with closing(_connect(db_path())) as c, c:
            c.execute('DELETE FROM oauth_codes WHERE expires_at < ?', (time.time(),))
            c.execute('INSERT INTO oauth_codes(code_hash, client_id, redirect_uri, challenge, account_id, expires_at, scope) '
                      'VALUES (?,?,?,?,?,?,?)',
                      (_sha(code), client['id'], redirect_uri, challenge, account['id'], time.time() + CODE_TTL, scope))
        return send_back(request, redirect_uri, state, code=code)

    # ---- token -------------------------------------------------------------

    @app.post('/oauth/token')
    async def token(request: Request):
        limited(request, 'oauth-token', 30)
        form = await request.form()
        if form.get('grant_type') != 'authorization_code':
            return _oauth_error('unsupported_grant_type', 'Only authorization_code is supported')
        code_hash = _sha(str(form.get('code') or ''))
        with closing(_connect(db_path())) as c, c:
            row = c.execute('SELECT * FROM oauth_codes WHERE code_hash=?', (code_hash,)).fetchone()
            # A code works once: whoever deletes the row owns it. Any exchange
            # attempt (even a failed PKCE check) spends the code, so a stolen
            # code cannot be brute-forced across multiple guesses.
            used = c.execute('DELETE FROM oauth_codes WHERE code_hash=?', (code_hash,)).rowcount if row else 0
        verifier = str(form.get('code_verifier') or '')
        proof = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        if (not used or row['expires_at'] < time.time() or row['client_id'] != form.get('client_id')
                or row['redirect_uri'] != form.get('redirect_uri') or not hmac.compare_digest(proof, row['challenge'])):
            return _oauth_error('invalid_grant', 'The sign-in code is not valid or has expired')
        account = accounts.account(db_path(), row['account_id'])
        if not account:
            return _oauth_error('invalid_grant', 'This account no longer exists')
        client = _client(db_path(), row['client_id'])
        key = api_keys.create_key(db_path(), row['account_id'], f'{client["name"] if client else "AI app"} connection',
                                  ['read', 'write'], social_link=row['scope'] == 'social')
        try:
            teams.log_audit(
                db_path(), row['account_id'], 'api_key.created', 'api_key', key['id'],
                {'name': key['name'], 'scopes': key['scopes'], 'source': 'desktop_social' if row['scope'] else 'oauth_mcp'},
            )
        except Exception:
            pass
        return JSONResponse({'access_token': key['key'], 'token_type': 'Bearer', 'scope': ' '.join(key['scopes'])},
                            headers={'Cache-Control': 'no-store'})

    # ---- the MCP endpoint --------------------------------------------------

    def unauthorized(request: Request, invalid: bool) -> JSONResponse:
        challenge = f'Bearer resource_metadata="{base_url(request)}/.well-known/oauth-protected-resource"'
        if invalid:
            challenge += ', error="invalid_token"'
        return JSONResponse({'error': 'Sign in to use CLIPPER'}, status_code=401, headers={'WWW-Authenticate': challenge})

    @app.post('/mcp')
    async def mcp(request: Request):
        header = request.headers.get('authorization') or ''
        raw_key = header[7:].strip() if header.lower().startswith('bearer ') else ''
        if not raw_key or not api_keys.authenticate_bearer(db_path(), raw_key):
            return unauthorized(request, bool(raw_key))
        body = await request.body()
        if len(body) > MAX_BODY:
            return JSONResponse({'error': 'Request too large'}, status_code=413)
        try:
            payload = json.loads(body)
        except ValueError:
            return JSONResponse({'jsonrpc': '2.0', 'id': None, 'error': {'code': -32700, 'message': 'Parse error'}}, 400)
        batch = isinstance(payload, list)
        messages = payload if batch else [payload]
        if not messages or len(messages) > 20 or not all(isinstance(m, dict) for m in messages):
            return JSONResponse({'jsonrpc': '2.0', 'id': None, 'error': {'code': -32600, 'message': 'Invalid request'}}, 400)

        # No TwistClip tools here: they act on this computer's TwistClip engine with the operator's
        # token, which no remote account may reach.
        server = ClipperMCPServer(api_key=raw_key, http_client=loopback, public_url=base_url(request), allow_twistclip=False)

        def answer() -> list[dict]:
            replies = []
            for message in messages:
                # Notifications and client responses carry nothing to answer.
                if 'id' not in message or 'method' not in message:
                    continue
                reply = server.handle_message(message)
                if reply is not None:
                    replies.append(reply)
            return replies

        replies = await run_in_threadpool(answer)
        if not replies:
            return Response(status_code=202)
        return JSONResponse(replies if batch else replies[0])

    @app.get('/mcp')
    @app.delete('/mcp')
    def mcp_no_stream():
        # No server-initiated stream and no sessions to end.
        return Response(status_code=405, headers={'Allow': 'POST'})
