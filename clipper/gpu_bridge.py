"""Opt-in outbound GPU worker and PC-only approval management."""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import logging
import re
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path

import httpx

from clipper import accounts, auth, cutout, media_env, voice_studio

URL = 'https://clipper-wheat.vercel.app/gpu/worker'
LOG = logging.getLogger('uvicorn.error')
CHUNK = 2_500_000
ROUTES = re.compile(
    r'GET /(?:health|auth/(?:session|me)|api/capabilities|publishing|projects)'
    r'|POST /auth/(?:login|logout)'
    r'|GET /api/video-gen/(?:status|jobs(?:/[a-f0-9]{32}(?:/media)?)?)'
    r'|POST /api/video-gen/jobs(?:/[a-f0-9]{32}/(?:cancel|open-in-editor))?'
    r'|DELETE /api/video-gen/jobs/[a-f0-9]{32}'
    r'|GET /api/openmotion/(?:status|styles|jobs(?:/[a-f0-9]{32}(?:/(?:media|package))?)?)'
    r'|POST /api/openmotion/(?:analyze-reference|jobs(?:/[a-f0-9]{32}/cancel)?)'
    r'|GET /api/(?:voice-studio/voices|cutout/status)'
    r'|POST /api/(?:voice-studio/(?:speak|narrate)|cutout)'
    r'|GET /projects/[a-f0-9]{32}(?:/(?:clips|transcript|revisions|poster|clips/1/download))?'
    r'|POST /mcp'
    r'|GET /api/generator/(?:presets|jobs/[a-f0-9]{32}(?:/frames/[0-3])?)'
    r'|POST /api/generator/(?:storyboards|shorts|batches|quote|youtube|jobs/[a-f0-9]{32}/shots/[0-3]/regenerate)'
)


def is_relay_route(route: str) -> bool:
    return route == '/mcp' or route.startswith('/api/generator')


def initialize(path: Path):
    with closing(accounts.connect(path)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS gpu_grants(account TEXT PRIMARY KEY, grant_id TEXT NOT NULL)')
        db.execute("""CREATE TABLE IF NOT EXISTS gpu_identities(
            provider TEXT NOT NULL, subject TEXT NOT NULL, account TEXT NOT NULL,
            PRIMARY KEY(provider, subject), UNIQUE(provider, account))""")


def manage(path: Path, action: str, email: str = '') -> list[str]:
    initialize(path)
    with closing(sqlite3.connect(path)) as db, db:
        if action != 'list':
            row = db.execute('SELECT id FROM accounts WHERE email=?', (email.strip().lower(),)).fetchone()
            if not row:
                raise ValueError('No matching account. Create it in local Studio first.')
            if action == 'approve':
                db.execute('INSERT OR IGNORE INTO gpu_grants VALUES(?,?)', (row[0], secrets.token_hex(16)))
            elif action == 'revoke':
                db.execute('DELETE FROM gpu_grants WHERE account=?', (row[0],))
                db.execute('DELETE FROM gpu_identities WHERE account=?', (row[0],))
            else:
                raise ValueError('Unknown action')
        return [r[0] for r in db.execute(
            'SELECT email FROM accounts JOIN gpu_grants ON id=account ORDER BY email'
        )]


def grant(path, uid):
    with closing(sqlite3.connect(path)) as db:
        row = db.execute('SELECT grant_id FROM gpu_grants WHERE account=?', (uid,)).fetchone()
        return row[0] if row else None


def generated_projects(path, uid):
    with closing(sqlite3.connect(path)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='video_gen_jobs'").fetchone():
            return set()
        return {r[0] for r in db.execute(
            'SELECT editor_project_id FROM video_gen_jobs WHERE owner=? AND editor_project_id IS NOT NULL', (uid,)
        )}


def error(code, message):
    return httpx.Response(code, json={'detail': message})


# Voice Studio and background removal: each approved account gets this many requests per window.
VOICE_ROUTES = {'/api/voice-studio/speak', '/api/voice-studio/narrate'}
TOOL_LIMITS = {'/api/voice-studio/speak': (30, 600.0), '/api/cutout': (60, 600.0)}


def quick_tools() -> dict:
    """Offer Voice Studio and background removal on the website only when they work on this PC."""
    return {'voice_studio': voice_studio.edge_available(), 'background_removal': cutout.status()['ready']}


def provider_account(path, identity, link_to=None):
    """Only the Vercel callback supplies identities, never a browser request body."""
    provider, subject = identity.get('provider'), identity.get('subject')
    if provider not in ('google', 'github', 'microsoft', 'discord') or not isinstance(subject, str) or not 1 <= len(subject) <= 255:
        return None
    with closing(sqlite3.connect(path)) as db, db:
        found = db.execute(
            'SELECT account FROM gpu_identities WHERE provider=? AND subject=?', (provider, subject)
        ).fetchone()
        if found:
            return found[0] if not link_to or link_to == found[0] else None
        # Google is authoritative for verified Gmail addresses. Other identities
        # require a one-time password sign-in to bind them to a local account.
        if not link_to and provider == 'google' and identity.get('verified_gmail'):
            email = identity['verified_gmail'].strip().lower()
            if email.endswith('@gmail.com'):
                row = db.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()
                link_to = row[0] if row else None
        if not link_to:
            return None
        added = db.execute(
            'INSERT OR IGNORE INTO gpu_identities SELECT ?, ?, account FROM gpu_grants WHERE account=?',
            (provider, subject, link_to),
        )
        return link_to if added.rowcount else None


async def dispatch(app, path: Path, msg: dict):
    method, route = msg['method'], msg['path']
    if not ROUTES.fullmatch(method + ' ' + route):
        return error(404, 'Unsupported GPU operation')
    if route == '/health':
        return httpx.Response(200, json={'status': 'ok', 'service': 'clipper-gpu', 'access': 'approval-required'})

    raw = base64.b64decode(msg['body'], validate=True)
    relay = is_relay_route(route)
    bearer = str(msg.get('authorization') or '')
    if relay and bearer.lower().startswith('bearer '):
        headers = {'authorization': bearer}
        if raw:
            if not re.fullmatch(r'application/json(?:; *charset=utf-8)?', str(msg.get('type') or ''), re.I):
                return error(415, 'Send generator and MCP requests as JSON.')
            headers['content-type'] = 'application/json'
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://127.0.0.1:8000') as client:
            response = await client.request(method, route, headers=headers, content=raw)
        if response.status_code >= 500:
            return error(502, 'Local processing failed')
        return response
    if route == '/auth/login':
        ok, _ = auth.auth_rate_limiter.check('gpu:' + msg['ip'], limit=12, window=300.0)
        if not ok:
            return error(429, 'Please wait before signing in again.')
        identity = msg.get('identity')
        if identity and not raw:
            uid = provider_account(path, identity)
            if not uid:
                return error(409, 'Connect this identity to an approved account first.')
        else:
            try:
                body = json.loads(raw)
                email, password = body['email'], body['password']
                if not isinstance(email, str) or not isinstance(password, str):
                    raise ValueError
            except (ValueError, KeyError, TypeError):
                return error(400, 'Email and password required')
            uid = await asyncio.to_thread(accounts.verify, path, email, password)
            if identity and uid and grant(path, uid) and not provider_account(path, identity, uid):
                return error(409, 'This provider already has a different account link.')
        approval = grant(path, uid) if uid else None
        if not uid or not approval:
            return error(401, 'Sign in with a valid, locally approved account.')
        token = accounts.create_session(path, uid)
        route, method, raw = '/auth/me', 'GET', b''
    else:
        approval, _, token = msg['token'].partition('.')
        user = accounts.session_account(path, token)
        if not user or not approval or grant(path, user['id']) != approval:
            return error(401, 'Session expired or access revoked.')
        uid = user['id']

    if route == '/publishing':
        return httpx.Response(200, json=[])
    if route == '/api/capabilities':
        return httpx.Response(200, json={'features': {'ai_video_gen': True, **quick_tools()}})
    # Both speech endpoints share the existing per-account voice budget.
    tool = '/api/voice-studio/speak' if route in VOICE_ROUTES else route
    if tool in TOOL_LIMITS:
        limit, window = TOOL_LIMITS[tool]
        ok, _ = auth.auth_rate_limiter.check('gpu-tool:' + uid + ':' + tool, limit=limit, window=window)
        if not ok:
            return error(429, 'Please wait a few minutes before trying again.')
    if route.startswith('/projects/') and route.split('/')[2] not in generated_projects(path, uid):
        return error(404, 'Unknown generated project')
    if route.endswith('/media'):
        variant = msg['variant']
        if variant not in ('output', 'poster', 'ai_segment'):
            return error(422, 'Invalid media variant')
        route += '?variant=' + variant

    headers = {'cookie': 'clipper_session=' + token}
    if raw and route in VOICE_ROUTES:
        if len(raw) > 64_000 or not re.fullmatch(r'application/json(?:; *charset=utf-8)?', msg['type'], re.I):
            return error(415, 'Send the voiceover request as JSON.')
        headers['content-type'] = 'application/json'
    elif raw:
        if not re.fullmatch(r'multipart/form-data; *boundary=[\w.+-]{1,120}', msg['type']):
            return error(415, 'Use a multipart form to upload media.')
        headers['content-type'] = msg['type']
    if msg['range'] and re.fullmatch(r'bytes=\d{1,15}-\d{0,15}', msg['range']):
        headers['range'] = msg['range']

    # An isolated ASGI client per request prevents cookie sharing and network forwarding.
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://127.0.0.1:8000') as client:
        response = await client.request(method, route, headers=headers, content=raw)
    if response.status_code >= 500:
        return error(502, 'Local processing failed')
    if response.is_success and msg['path'] == '/auth/login':
        response.extensions['login'] = approval + '.' + token
    elif response.is_success and route == '/api/video-gen/status':
        data = response.json()
        for field in ('worker_python', 'hf_cache'):
            data.pop(field, None)
        response = httpx.Response(200, json=data)
    elif response.is_success and route == '/projects':
        ids = generated_projects(path, uid)
        response = httpx.Response(200, json=[item for item in response.json() if item['id'] in ids])
    return response


async def deliver(client, app, path, msg):
    try:
        try:
            result = await dispatch(app, path, msg)
        except Exception as exc:
            LOG.error('GPU request failed (%s)', type(exc).__name__)
            result = error(500, 'GPU request failed')
        headers = {k: v for k, v in result.headers.items() if k in (
            'content-type', 'content-disposition', 'content-range', 'accept-ranges'
        )}
        data = result.content
        for offset in range(0, max(1, len(data)), CHUNK):
            reply = {
                'status': result.status_code, 'headers': headers,
                'body': base64.b64encode(data[offset:offset+CHUNK]).decode('ascii'),
                'login': result.extensions.get('login'), 'more': offset + CHUNK < len(data),
            }
            res = await client.post(URL, json={
                'action': 'reply', 'id': msg['id'], 'index': offset // CHUNK, 'reply': reply,
            })
            res.raise_for_status()
    except Exception as exc:
        LOG.warning('GPU reply failed (%s)', type(exc).__name__)


async def run(app, path: Path, key: str):
    initialize(path)
    tasks = set()
    seen = {}
    busy_until = 0
    delay = 1
    online = False
    async with httpx.AsyncClient(headers={'Authorization': 'Bearer ' + key}, timeout=30, trust_env=False) as client:
        while True:
            try:
                if len(tasks) >= 6:
                    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                poll = await client.post(URL, json={'action': 'poll'})
                poll.raise_for_status()
                messages = poll.json()
                if not online:
                    LOG.info('GPU worker connected to clipper-wheat.vercel.app')
                    online = True
                now = time.time()
                seen = {k: t for k, t in seen.items() if t > now}
                for msg in messages:
                    if msg['id'] in seen or msg['expires'] < now * 1000:
                        continue
                    seen[msg['id']] = now + 90
                    task = asyncio.create_task(deliver(client, app, path, msg))
                    tasks.add(task)
                    task.add_done_callback(tasks.discard)
                    busy_until = now + 45
                delay = 1
                await asyncio.sleep(.2 if now < busy_until else .8)
            except Exception as exc:
                online = False
                LOG.warning('GPU worker reconnecting (%s, HTTP %s)', type(exc).__name__,
                            getattr(getattr(exc, 'response', None), 'status_code', '-'))
                await asyncio.sleep(delay)
                delay = min(delay * 2, 60)


def main():
    parser = argparse.ArgumentParser(description='Control remote GPU access for existing local CLIPPER accounts.')
    parser.add_argument('action', choices=['approve', 'revoke', 'list'])
    parser.add_argument('email', nargs='?', default='')
    args = parser.parse_args()
    if args.action != 'list' and not args.email:
        parser.error('Email required')
    try:
        allowed = manage(media_env.default_data_dir() / 'jobs.db', args.action, args.email)
    except ValueError as exc:
        parser.error(str(exc))
    print('Approved accounts:', len(allowed))
    for email in allowed:
        print(email)


if __name__ == '__main__':
    main()
