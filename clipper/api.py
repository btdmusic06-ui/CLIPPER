import functools, hmac, ipaddress, logging
import io, json, os, time, re, sqlite3, shutil, uuid, math, subprocess, tempfile, threading, zipfile

# Read the Electron launch nonce before importing any runtime/worker modules.
# It remains in this API process's memory only; never let FFmpeg, models or
# other child executables inherit it via an environment copy.
_NATIVE_CLOUD_TOKEN = os.environ.pop('CLIPEX_NATIVE_AI_TOKEN', '')

from contextlib import closing
from pathlib import Path
from typing import Annotated, Literal
from concurrent.futures import ThreadPoolExecutor
from fastapi import BackgroundTasks, FastAPI, UploadFile, File, Form, HTTPException, Request, Response, Depends, Query
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, ConfigDict
from starlette.concurrency import run_in_threadpool

from clipper import media_env
from clipper import ingestion, manual_import, editor_assets, editor_media, gaming_highlights
from clipper import cloud_script, cloud_video, vision, provider_routes
from clipper import faceless, faceless_desk, faceless_soundtrack, native_stickman
from clipper import caption_translate, creative_video, cutout, script_writer, trends, video_tools, voice_studio
from clipper import accounts, admin, api_keys, audio_ops, auth, auto_edit, billing, branding, catalog, dubbing, gallery, gateway_security, openmotion, producer, publishing, queue_worker, remote_mcp, render_engines, social, social_api, storage, supabase_store, teams, telemetry, thumbnails, video_gen, visual_index, watermark
from clipper.generator import service as generator_service
from clipper.engine import candidates
from clipper.caption_policy import CaptionMode, cached_source, inspect_source, policy_fields
from clipper.advanced import rank, render
from clipper.intelligence import ollama_embed, score_candidate
from clipper.moments import pick_moments, suggest_titles

ROOT = media_env.default_data_dir()
ROOT.mkdir(parents=True, exist_ok=True)
app = FastAPI(title='CLIPPER local API')
from fastapi.middleware.cors import CORSMiddleware
_CORS_ORIGINS = [
    'http://127.0.0.1:8000',
    'http://localhost:8000',
    'http://127.0.0.1:3000',
    'http://localhost:3000',
    'http://127.0.0.1:5273',
    'http://localhost:5273',
    'app://clipper',
    'https://clipper.chaseros.eu',
]
for _extra_origin in os.environ.get('CLIPPER_CORS_ORIGINS', '').split(','):
    _extra_origin = _extra_origin.strip()
    if _extra_origin and _extra_origin not in _CORS_ORIGINS:
        _CORS_ORIGINS.append(_extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)
pool = ThreadPoolExecutor(max_workers=1)
COOKIE = 'clipper_session'

TARGET_LENGTH_BOUNDS = {
    'auto': (15, 60),
    'short': (10, 30),
    'medium': (30, 60),
    'long': (60, 90),
}


def db_path():
    return ROOT / 'jobs.db'


def db():
    c = sqlite3.connect(db_path())
    c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
    cols = {r[1] for r in c.execute('PRAGMA table_info(jobs)')}
    if 'owner' not in cols:
        c.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
    if 'team_id' not in cols:
        c.execute('ALTER TABLE jobs ADD COLUMN team_id TEXT')
    c.commit()
    return c


def state(id, status, error=None):
    with closing(db()) as c, c:
        c.execute('UPDATE jobs SET status=?,error=? WHERE id=?', (status, error, id))


_NATIVE_FACELESS_METHODS = {
    '/api/native/faceless/soundtrack-jobs': 'POST',
    '/api/native/faceless-caption-preview': 'GET',
    '/api/native/gaming-projects': 'POST',
}


_NATIVE_STICKMAN_BASE = '/api/native/stickman'
_NATIVE_STICKMAN_HEADER = 'x-clipex-native-ai-token'
_NATIVE_STICKMAN_PREFLIGHT_HEADERS = frozenset({
    _NATIVE_STICKMAN_HEADER, 'cache-control', 'pragma', 'content-type', 'accept',
    'accept-language', 'content-language', 'range',
})


def _native_stickman_methods(path):
    if path == _NATIVE_STICKMAN_BASE + '/status':
        return ('GET',)
    if path == _NATIVE_STICKMAN_BASE + '/jobs':
        return ('GET', 'POST')
    if re.fullmatch(_NATIVE_STICKMAN_BASE + r'/jobs/[a-f0-9]{32}', path):
        return ('GET', 'DELETE')
    if re.fullmatch(_NATIVE_STICKMAN_BASE + r'/jobs/[a-f0-9]{32}/(?:media|keyframes/[1-4])', path):
        return ('GET',)
    return ()


def _require_native_stickman_transport(request):
    if (not provider_routes.native_enabled()
            or os.environ.get('CLIPPER_REQUIRE_GATEWAY_HMAC', '0').strip().lower() in ('1', 'true', 'yes')):
        raise HTTPException(404, 'Stickman Creator is available inside the local desktop app only')
    names = ('forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto',
             'x-real-ip','cf-connecting-ip','x-clipper-timestamp','x-clipper-signature',
             'authorization','x-clipper-upload-token')
    if (not request.client or request.client.host not in ('127.0.0.1', '::1')
            or request.url.hostname not in ('127.0.0.1', 'localhost', '::1')
            or any(request.headers.getlist(name) for name in names)
            or request.headers.getlist('origin') != ['app://clipper']
            or len(request.headers.getlist('host')) != 1
            or not re.fullmatch(r'[0-9a-f]{64}', _NATIVE_CLOUD_TOKEN)):
        raise HTTPException(403, 'Use Stickman Creator inside your local Windows app')


def _require_native_stickman(request):
    _require_native_stickman_transport(request)
    supplied = request.headers.getlist(_NATIVE_STICKMAN_HEADER)
    if (len(supplied) != 1 or not re.fullmatch(r'[0-9a-f]{64}', supplied[0])
            or not hmac.compare_digest(_NATIVE_CLOUD_TOKEN, supplied[0])):
        raise HTTPException(403, 'Use Stickman Creator inside your local Windows app')
    if request.method not in _native_stickman_methods(request.url.path):
        raise HTTPException(405, 'Unsupported native Stickman operation')


def _native_stickman_preflight(request, methods):
    _require_native_stickman_transport(request)
    requested_methods = request.headers.getlist('access-control-request-method')
    requested_headers = request.headers.getlist('access-control-request-headers')
    lengths = request.headers.getlist('content-length')
    if (request.method != 'OPTIONS' or len(requested_methods) != 1
            or requested_methods[0] not in methods or len(requested_headers) != 1
            or len(requested_headers[0]) > 512 or request.headers.getlist('cookie')
            or request.headers.getlist(_NATIVE_STICKMAN_HEADER)
            or request.headers.getlist('transfer-encoding')
            or len(lengths) > 1 or (lengths and lengths != ['0'])):
        raise HTTPException(403, 'Invalid native Stickman preflight')
    headers = [part.strip().lower() for part in requested_headers[0].split(',')]
    if (len(set(headers)) != len(headers) or _NATIVE_STICKMAN_HEADER not in headers
            or not set(headers) <= _NATIVE_STICKMAN_PREFLIGHT_HEADERS):
        raise HTTPException(403, 'Invalid native Stickman preflight')
    return requested_methods[0]


@app.middleware('http')
async def same_origin(request: Request, call_next):
    # Retire the legacy public/browser/MCP generator transport. Its full
    # pipeline can invoke paid providers, placeholder speech, music, and
    # scheduling. Existing owner code/data remain untouched; only the checked
    # native Studio wrapper below may run a new Stickman Short.
    if request.url.path == '/api/generator' or request.url.path.startswith('/api/generator/'):
        return gateway_security.apply_security_headers(JSONResponse(
            status_code=404, content={'detail': 'Stickman Creator is available in the local Windows Studio only'},
            headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'}))
    if request.url.path == _NATIVE_STICKMAN_BASE or request.url.path.startswith(_NATIVE_STICKMAN_BASE + '/'):
        methods = _native_stickman_methods(request.url.path)
        try:
            if not methods:
                raise HTTPException(404, 'Native Stickman operation not found')
            if request.method == 'OPTIONS':
                # Chromium net.fetch does a credentialless preflight. It may
                # only negotiate the exact path/method/header and no data.
                method = _native_stickman_preflight(request, methods)
                response = await call_next(request)
                response.headers['Access-Control-Allow-Methods'] = method
                response.headers['Cache-Control'] = 'private, no-store'
                response.headers['Vary'] = 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'
                return gateway_security.apply_security_headers(response)
            _require_native_stickman(request)
        except HTTPException as exc:
            return gateway_security.apply_security_headers(JSONResponse(
                status_code=exc.status_code, content={'detail': exc.detail},
                headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'}))
    if request.url.path in _NATIVE_FACELESS_METHODS:
        # Reject public/proxied requests before any gateway body buffering.
        try:
            if request.method == 'OPTIONS':
                # Chromium performs a credentialless preflight before sending
                # the trusted native header. This exact, read-free exception
                # only negotiates CORS; never authorize or parse an actual job.
                _require_native_faceless_preflight(request)
                response = await call_next(request)
                response.headers['Cache-Control'] = 'private, no-store'
                response.headers['Vary'] = 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'
                response.headers['Access-Control-Allow-Methods'] = _NATIVE_FACELESS_METHODS[request.url.path]
                return gateway_security.apply_security_headers(response)
            _require_native_faceless(request)
            length=request.headers.get('content-length') if request.url.path=='/api/native/faceless/soundtrack-jobs' else None
            if length is not None and (not length.isascii() or not length.isdecimal()):
                raise HTTPException(400,'Invalid upload length.')
            if length is not None and int(length)>faceless_soundtrack.MAX_TOTAL_BYTES:
                raise HTTPException(413,'Soundtrack and pictures exceed the local upload limit.')
        except HTTPException as exc:
            return JSONResponse({'detail':exc.detail},status_code=exc.status_code,headers={'Cache-Control':'private, no-store'})
    if request.method == 'POST' and re.fullmatch(r'/projects/[a-f0-9]{32}/editor-assets', request.url.path):
        length = request.headers.get('content-length')
        if length is not None:
            try:
                if int(length) < 0 or int(length) > editor_assets.MAX_VIDEO_BYTES + 1024*1024:
                    return JSONResponse({'detail': 'Media upload exceeds the size limit'}, status_code=413)
            except ValueError:
                return JSONResponse({'detail': 'Invalid Content-Length'}, status_code=400)
    if (os.environ.get('CLIPPER_REQUIRE_GATEWAY_HMAC', '0').strip() in ('1', 'true', 'yes')
            and not request.scope.get('clipper_internal')
            and not social_api.is_public_social_request(request.method, request.url.path)):
        try:
            raw_body = await request.body()
            gateway_security.verify_gateway_hmac(request, raw_body)
        except HTTPException as exc:
            return JSONResponse(status_code=exc.status_code, content={'detail': exc.detail})
    if (request.method not in ('GET', 'HEAD', 'OPTIONS') and request.url.path != '/api/billing/webhook'
            and request.url.path not in remote_mcp.COOKIELESS_PATHS):
        origin = request.headers.get('origin')
        if origin:
            host = request.headers.get('host', '')
            allowed = {
                os.environ.get('CLIPPER_ORIGIN', 'http://127.0.0.1:8000'),
                'http://' + host,
                'https://' + host,
                'http://127.0.0.1:8000',
                'http://localhost:8000',
                'http://127.0.0.1:3000',
                'http://localhost:3000',
                'http://127.0.0.1:5273',
                'http://localhost:5273',
                'app://clipper',
            }
            extra = os.environ.get('CLIPPER_CORS_ORIGINS', '')
            for item in extra.split(','):
                item = item.strip()
                if item:
                    allowed.add(item)
            if origin not in allowed:
                return JSONResponse(status_code=403, content={'detail': 'Cross-origin request rejected'})
    response = await call_next(request)
    rl = getattr(request.state, 'rate_limit', None)
    if rl is not None:
        response.headers['X-RateLimit-Limit'] = str(rl[0])
        response.headers['X-RateLimit-Remaining'] = str(rl[1])
    return gateway_security.apply_security_headers(response)


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)
    display_name: str = Field(default='', max_length=80)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=12, max_length=128)


class CheckoutRequest(BaseModel):
    plan: Literal['starter', 'pro', 'business']
    interval: Literal['month', 'year'] = 'month'


class UrlImportRequest(BaseModel):
    caption_mode: CaptionMode = 'auto'
    url: str = Field(min_length=8, max_length=2048)
    query: str = Field(default='', max_length=1000)
    language: str | None = Field(default=None, max_length=16)
    target_length: Literal['auto', 'short', 'medium', 'long'] = 'auto'
    auto_edit: bool = False


class BatchZipRequest(BaseModel):
    clips: list[int] = Field(default_factory=list, max_length=50)
    revisions: list[str] = Field(default_factory=list, max_length=50)
    prefer_latest_revision: bool = True


_DIRECT_UPLOAD_PATH_PREFIXES = (
    '/projects',
    '/api/openmotion/',
    '/api/brand-kit/',
    '/api/video-gen/',
    '/api/video-tools/jobs',
)


def _authenticate_upload_token(request: Request) -> dict | None:
    upload_token = (request.headers.get('x-clipper-upload-token') or '').strip()
    if not upload_token:
        return None
    if request.method != 'POST' or not (
        request.url.path == '/api/creative/video/projects'
        or any(request.url.path == prefix or request.url.path.startswith(prefix)
               for prefix in _DIRECT_UPLOAD_PATH_PREFIXES)
    ):
        raise HTTPException(403, 'Upload token is only valid for direct upload POST endpoints')
    try:
        payload = storage.verify_token(upload_token)
    except HTTPException:
        raise HTTPException(401, 'Invalid or expired upload token')
    if payload.get('purpose') != 'direct_upload':
        raise HTTPException(401, 'Invalid upload token purpose')
    account_id = str(payload.get('account_id') or '').strip()
    info = accounts.account(db_path(), account_id) if account_id else None
    if not info:
        raise HTTPException(401, 'Invalid upload token account')
    return info


def current_account(request: Request):
    auth_header = request.headers.get('authorization') or ''
    if auth_header.lower().startswith('bearer '):
        raw_key = auth_header[7:].strip()
        info = api_keys.authenticate_bearer(db_path(), raw_key)
        if not info:
            raise HTTPException(401, 'Invalid or revoked API key')
        plan_limit = 'business' if auth.is_admin(info) else info.get('plan')
        allowed, limit, remaining = api_keys.rate_limiter.check(
            info['_api_key']['id'], limit_override=auth.api_rate_limit_for_plan(plan_limit),
        )
        request.state.rate_limit = (limit, remaining)
        if not allowed:
            raise HTTPException(
                429,
                'Rate limit exceeded',
                headers={'X-RateLimit-Limit': str(limit), 'X-RateLimit-Remaining': '0'},
            )
        required_scope = 'read' if request.method in ('GET', 'HEAD', 'OPTIONS') else 'write'
        if not api_keys.has_scope(info, required_scope):
            raise HTTPException(403, f'API key missing required scope: {required_scope}')
        return info
    upload_info = _authenticate_upload_token(request)
    if upload_info is not None:
        return upload_info
    token = request.cookies.get(COOKIE)
    info = accounts.session_account(db_path(), token) if token else None
    if not info:
        raise HTTPException(401, 'Authentication required')
    return info


@functools.lru_cache(maxsize=8)
def _trusted_proxy_networks(raw: str) -> tuple:
    nets = []
    for item in raw.split(','):
        item = item.strip()
        if not item:
            continue
        try:
            nets.append(ipaddress.ip_network(item, strict=False))
        except ValueError:
            logging.getLogger(__name__).warning('Ignoring invalid CLIPPER_TRUSTED_PROXIES entry: %r', item)
    return tuple(nets)


def _is_trusted_proxy(host: str, nets: tuple) -> bool:
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return any(ip in net for net in nets)


def _client_ip(request: Request) -> str:
    """The caller's IP. X-Forwarded-For is believed only when it was added by a trusted proxy.

    Trusted proxies come from CLIPPER_TRUSTED_PROXIES (IPs or CIDRs, default loopback, which
    covers the Next.js app on the same machine). Proxies append to the header, so the
    right-most address that is not a trusted proxy is the real client.
    """
    peer = request.client.host if request.client else 'unknown'
    nets = _trusted_proxy_networks(os.environ.get('CLIPPER_TRUSTED_PROXIES', '127.0.0.1,::1'))
    if not _is_trusted_proxy(peer, nets):
        return peer
    hops = [h.strip() for h in (request.headers.get('x-forwarded-for') or '').split(',') if h.strip()]
    for hop in reversed(hops):
        if not _is_trusted_proxy(hop, nets):
            return hop
    return hops[0] if hops else peer


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=accounts.SESSION_TTL,
        httponly=True,
        samesite='lax',
        path='/',
        secure=os.environ.get('CLIPPER_COOKIE_SECURE') == '1',
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE,
        path='/',
        httponly=True,
        samesite='lax',
        secure=os.environ.get('CLIPPER_COOKIE_SECURE') == '1',
    )


def require_admin(account: dict = Depends(current_account)):
    if not accounts.is_admin_account(account):
        raise HTTPException(403, 'Administrator access required')
    return account


def public_account(info):
    out = {k: info[k] for k in ('email', 'plan', 'used', 'allowance', 'remaining')}
    if info.get('id'):
        out['creative_owner_id'] = creative_video.workspace_owner_id(info['id'])
    out['display_name'] = info.get('display_name', '')
    out['role'] = info.get('role', 'user')
    out['extra_credits'] = info.get('extra_credits', 0)
    out['base_allowance'] = info.get('base_allowance', info.get('allowance', 0))
    out['allowance_period'] = info.get('allowance_period', accounts.allowance_period(info.get('plan')))
    out['unlimited'] = bool(info.get('unlimited') or accounts.is_admin_account(info))
    out['free_mode'] = accounts.free_mode()
    out['retention_days'] = info.get('retention_days', 90)
    out['entitlements'] = auth.entitlements_for_plan(info.get('plan'), is_admin=accounts.is_admin_account(info))
    sub = billing.get_subscription(db_path(), info['id']) if info.get('id') else None
    out['subscription'] = (
        {
            'plan': sub['plan'],
            'billing_interval': sub['billing_interval'],
            'status': sub['status'],
            'current_period_end': sub['current_period_end'],
            'cancel_at_period_end': sub['cancel_at_period_end'],
        }
        if sub
        else None
    )
    return out


@app.post('/auth/register', status_code=201)
def auth_register(body: Credentials, request: Request):
    if not billing.is_feature_flag_enabled(db_path(), 'public_signup', default=True):
        raise HTTPException(403, 'New registrations are temporarily paused.')
    if os.environ.get('CLIPPER_AUTH_RATELIMIT', '1') != '0':
        ok, retry = auth.auth_rate_limiter.check(f'{db_path()}:reg:{_client_ip(request)}', limit=10, window=900.0)
        if not ok:
            raise HTTPException(429, 'Too many registration attempts', headers={'Retry-After': str(retry)})
    try:
        id = accounts.register(db_path(), body.email, body.password, display_name=body.display_name)
    except ValueError as e:
        raise HTTPException(422, str(e))
    except sqlite3.IntegrityError:
        raise HTTPException(409, 'Email already registered')
    return public_account(accounts.account(db_path(), id))


# Failed sign-ins allowed per 15 minutes: per client IP and email, and per email from
# any IP (so spreading guesses over many addresses does not help).
LOGIN_FAILURES_PER_IP = 10
LOGIN_FAILURES_PER_ACCOUNT = 30
LOGIN_WINDOW_SECONDS = 900.0


def _confirm_password(account_id: str, password: str, failure: str) -> None:
    """Re-check the password of a signed-in account, limited so a stolen session cannot guess it."""
    key = f'{db_path()}:confirm-password:{account_id}'
    limited = os.environ.get('CLIPPER_AUTH_RATELIMIT', '1') != '0'
    if limited:
        retry = auth.auth_rate_limiter.retry_after(key, limit=LOGIN_FAILURES_PER_IP, window=LOGIN_WINDOW_SECONDS)
        if retry:
            raise HTTPException(429, 'Too many incorrect passwords', headers={'Retry-After': str(retry)})
    if not accounts.verify_by_id(db_path(), account_id, password):
        if limited:
            auth.auth_rate_limiter.record(key)
        raise HTTPException(401, failure)
    auth.auth_rate_limiter.clear_key(key)


@app.post('/auth/login')
def auth_login(body: Credentials, request: Request, response: Response):
    email = body.email.strip().lower()
    ip_key = f'{db_path()}:login:{_client_ip(request)}:{email}'
    account_key = f'{db_path()}:login-account:{email}'
    limits = ((ip_key, LOGIN_FAILURES_PER_IP), (account_key, LOGIN_FAILURES_PER_ACCOUNT))
    limited = os.environ.get('CLIPPER_AUTH_RATELIMIT', '1') != '0'
    if limited:
        # Checked before the password: a locked-out caller must not learn whether a guess was right.
        retry = max(auth.auth_rate_limiter.retry_after(k, limit=n, window=LOGIN_WINDOW_SECONDS) for k, n in limits)
        if retry:
            raise HTTPException(429, 'Too many failed login attempts', headers={'Retry-After': str(retry)})
    id = accounts.verify(db_path(), body.email, body.password)
    if not id:
        if limited:
            for key, _ in limits:
                auth.auth_rate_limiter.record(key)
        raise HTTPException(401, 'Invalid email or password')
    auth.auth_rate_limiter.clear_key(ip_key)
    token = accounts.create_session(db_path(), id)
    _set_session_cookie(response, token)
    return public_account(accounts.account(db_path(), id))


@app.post('/auth/logout')
def auth_logout(request: Request, response: Response, account: dict = Depends(current_account)):
    accounts.revoke_session(db_path(), request.cookies.get(COOKIE))
    _clear_session_cookie(response)
    return {'status': 'signed out'}


@app.post('/auth/logout-all')
def auth_logout_all(response: Response, account: dict = Depends(current_account)):
    revoked = accounts.revoke_all_sessions(db_path(), account['id'])
    _clear_session_cookie(response)
    return {'status': 'signed out everywhere', 'revoked_sessions': revoked}


@app.post('/auth/change-password')
def auth_change_password(body: ChangePasswordRequest, request: Request, response: Response, account: dict = Depends(current_account)):
    _confirm_password(account['id'], body.current_password, 'Current password is incorrect')
    try:
        accounts.update_password(db_path(), account['id'], body.new_password)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    accounts.revoke_all_sessions(db_path(), account['id'])
    new_token = accounts.create_session(db_path(), account['id'])
    _set_session_cookie(response, new_token)
    return {'status': 'password updated'}


@app.get('/auth/me')
def auth_me(account: dict = Depends(current_account)):
    return public_account(account)


@app.get('/auth/session')
def auth_session(request: Request):
    token = request.cookies.get(COOKIE)
    info = accounts.session_account(db_path(), token) if token else None
    if not info:
        return {'authenticated': False, 'account': None}
    return {'authenticated': True, 'account': public_account(info)}


@app.post('/auth/upload-token')
def auth_upload_token(account: dict = Depends(current_account)):
    ttl = 900
    token = storage._sign_token({
        'purpose': 'direct_upload',
        'account_id': account['id'],
        'exp': int(time.time()) + ttl,
    })
    return {
        'token': token,
        'expires_in': ttl,
        'max_upload_mb': int(os.environ.get('CLIPPER_MAX_UPLOAD_MB', '4096') or '4096'),
    }


def job(id, owner, require_write: bool = False):
    if not re.fullmatch('[a-f0-9]{32}', id or ''):
        raise HTTPException(404, 'Project not found')
    with closing(db()) as c:
        row = c.execute('SELECT status,error,owner,team_id FROM jobs WHERE id=?', (id,)).fetchone()
    if not row:
        raise HTTPException(404, 'Project not found')
    status_val, err_val, proj_owner, team_id = row[0], row[1], row[2], row[3]
    if proj_owner == owner:
        info = dict(id=id, status=status_val, error=err_val)
        if team_id:
            info['team_id'] = team_id
        return info
    if team_id:
        role = teams.get_member_role(db_path(), team_id, owner)
        if not role:
            raise HTTPException(403, 'Not a member of this team workspace')
        if require_write and role not in teams.WRITE_ROLES:
            raise HTTPException(403, 'Viewer role cannot modify team projects')
        return dict(id=id, status=status_val, error=err_val, team_id=team_id)
    raise HTTPException(404, 'Project not found')


def clip_list(id, owner, require_write: bool = False):
    if job(id, owner, require_write=require_write)['status'] != 'complete':
        raise HTTPException(409, 'Not complete')
    return json.loads((ROOT / id / 'manifest.json').read_text())


def probe_duration(path):
    info = media_env.probe_media(path)
    value = info.get('duration')
    return value if isinstance(value, (int, float)) and math.isfinite(value) and value > 0 else None


def billable_minutes(duration):
    if not isinstance(duration, (int, float)) or not math.isfinite(duration) or duration <= 0:
        raise HTTPException(422, 'Unable to determine video duration')
    return max(1, math.ceil(duration / 60))


def _validate_transcript(transcript: str):
    try:
        words = json.loads(transcript) if transcript else None
        if words is not None:
            if not isinstance(words, list) or not 0 < len(words) <= 100000:
                raise ValueError()
            last = 0
            for w in words:
                if (
                    not isinstance(w['text'], str)
                    or len(w['text']) > 500
                    or not all(type(w[k]) in (int, float) and math.isfinite(w[k]) for k in ('start', 'end'))
                    or not last <= w['start'] < w['end'] <= 86400
                ):
                    raise ValueError()
                last = w['start']
        return words
    except Exception:
        raise HTTPException(422, 'Invalid transcript')


def _enqueue_project(media_file: Path | None, *, account: dict, words, query: str, language: str | None = None, target_length: str = 'auto', source_meta: dict | None = None, auto_edit: bool = False, team_id: str | None = None, source_url: str | None = None, caption_mode: CaptionMode = 'auto', manual_import_only: bool = False, gaming_options: dict | None = None):
    probe = (source_meta or {}).get('probe') if (source_meta or {}).get('import_kind') == ingestion.DIRECT_IMPORT_KIND else None
    if gaming_options is not None:
        if source_url or not media_file or auto_edit:
            raise HTTPException(422, 'Gaming highlights uses an uploaded local video only.')
        try:
            gaming_highlights.GamingOptions.model_validate(gaming_options)
            probe = gaming_highlights.probe(media_file)
        except gaming_highlights.GamingError as exc:
            raise HTTPException(422, str(exc)) from None
        except ValueError:
            raise HTTPException(422, 'Invalid gaming highlight settings.') from None
    elif not isinstance(probe, dict):
        probe = media_env.probe_media(media_file) if media_file else {'duration': (source_meta or {}).get('duration')}
    w, h = probe.get('width') or 0, probe.get('height') or 0
    if media_file is not None and probe.get('valid') is False:
        raise HTTPException(422, 'Unable to read a valid video stream. Upload a playable video file.')
    if w > ingestion.MAX_VIDEO_DIMENSION or h > ingestion.MAX_VIDEO_DIMENSION:
        raise HTTPException(422, f'Video dimensions ({w}x{h}) exceed {ingestion.MAX_VIDEO_DIMENSION}px limit')
    duration = probe.get('duration')
    if duration is not None and duration > ingestion.MAX_DURATION_SECONDS:
        raise HTTPException(422, f'Video duration exceeds {ingestion.MAX_DURATION_SECONDS // 3600}-hour limit')
    if duration is None and words:
        duration = max(w['end'] for w in words)
    minutes = billable_minutes(duration)
    free = accounts.free_mode()
    billed = 0 if free else minutes
    path = db_path()
    if free:
        # A finite local disk reserve applies independently of any saved credits.
        source_bytes = media_file.stat().st_size if media_file else 0
        if shutil.disk_usage(ROOT).free < 512 * 1024 * 1024 + source_bytes * 2:
            raise HTTPException(507, 'Not enough processing disk space. Free some space and try again.')
    if not accounts.charge(path, account['id'], minutes):
        info = accounts.account(path, account['id']) or account
        raise HTTPException(
            402,
            detail={
                'code': 'quota_exceeded',
                'message': accounts.quota_exceeded_message(info, minutes),
                'current_plan': info['plan'],
                'allowance': info['allowance'],
                'allowance_period': info.get('allowance_period', accounts.allowance_period(info.get('plan'))),
                'used': info['used'],
                'remaining': info['remaining'],
                'required_minutes': minutes,
                'upgrade_url': '/pricing',
            },
        )
    id = uuid.uuid4().hex
    p = ROOT / id
    try:
        p.mkdir()
        if media_file:
            shutil.move(str(media_file), str(p / 'source.mp4'))
        req_payload = {
            'words': words,
            'query': query,
            'language': language,
            'target_length': target_length,
            'source_meta': source_meta or {},
            'auto_edit': bool(auto_edit),
            'source_url': source_url,
            'caption_mode': caption_mode,
            'manual_import_only': bool(manual_import_only),
            **({'gaming_options': gaming_options} if gaming_options is not None else {}),
        }
        (p / 'request.json').write_text(json.dumps(req_payload))
        with closing(db()) as c, c:
            if free:
                # Atomically reserve a bounded slot before submitting work. Never use
                # a credit balance as a technical admission control.
                c.execute('BEGIN IMMEDIATE')
                queue_worker.require_free_clip_slot(c, account['id'])
            c.execute('INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,?)', (id, 'queued', account['id'], team_id))
    except Exception as exc:
        shutil.rmtree(p, ignore_errors=True)
        if billed:
            try:
                accounts.refund(path, account['id'], billed)
                billing.record_usage(path, account['id'], -billed, 'project.refund', project_id=id)
            except Exception:
                pass
        if isinstance(exc, queue_worker.QueueCapacityError):
            raise HTTPException(429, str(exc)) from exc
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(500, 'Could not create project')
    if billed:
        try:
            billing.record_usage(path, account['id'], billed, 'project.charge', project_id=id)
        except Exception:
            pass
    try:
        teams.log_audit(db_path(), account['id'], 'project.created', 'project', id, {'query': query, 'billed_minutes': billed}, team_id=team_id)
    except Exception:
        pass
    if billed:
        try:
            billing.record_credit_tx(path, account['id'], -billed, 'project_charge', f'Video processing ({billed} min)', project_id=id)
        except Exception:
            pass
    try:
        queue_worker.enqueue_job(
            path,
            owner=account['id'],
            project_id=id,
            job_type='clip_project',
            plan=accounts.entitlement_plan(account.get('plan')),
            gpu_required=gaming_options is None,
            payload={'query': query, 'language': language, 'target_length': target_length, 'auto_edit': bool(auto_edit)},
            job_id=id,
        )
    except Exception:
        pass
    pool.submit(process, id, words, query, language, target_length, auto_edit, id)
    out = {'id': id, 'job_id': id, 'status': 'queued', 'billed_minutes': billed}
    if team_id:
        out['team_id'] = team_id
    return out


def _owner_of(project_id):
    with closing(db()) as c:
        row = c.execute('SELECT owner FROM jobs WHERE id=?', (project_id,)).fetchone()
    return row[0] if row else None


def _attach_logo(spec, account_id):
    from clipper import brandkit
    brand = spec.get('brand') or {}
    if brand.get('custom_logo'):
        logo = brandkit.asset_file(ROOT, account_id, 'logo')
        if logo is None:
            raise HTTPException(422, 'Brand logo has not been uploaded')
        spec['logo_path'] = str(logo)
    for part in spec.get('parts') or []:
        part_brand = part.get('brand') or {}
        if part_brand.get('custom_logo'):
            logo = brandkit.asset_file(ROOT, account_id, 'logo')
            if logo is None:
                raise HTTPException(422, 'Brand logo has not been uploaded')
            part['logo_path'] = str(logo)
    return spec


def _finish_render(out, spec, account_id):
    from clipper import compose
    try:
        spec['finishing'] = compose.apply_finishing(out, spec, ROOT, account_id)
        if 'caption_output' in spec:
            intro = spec['finishing'].get('intro_duration', 0.0)
            if spec.get('use_intro') and not intro:
                # No inaccurate subtitle file if actual intro timing is unavailable.
                spec.pop('caption_output', None)
            else:
                duration = probe_duration(out)
                shifted = []
                for cue in spec['caption_output']:
                    start, end = float(cue['start']) + float(intro), float(cue['end']) + float(intro)
                    if duration is not None:
                        end = min(end, duration)
                    if end > start:
                        shifted.append({'start': start, 'end': end, 'text': cue['text']})
                spec['caption_output'] = shifted
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(500, 'Finishing failed')


def _auto_edit_first_clip(id, clip):
    from clipper.editor import Edit, prepare, export
    from clipper.vision import ReframeOptions
    from clipper.audio_ops import AudioOptions
    owner = _owner_of(id)
    spec = prepare(
        clip,
        Edit(
            start=clip['start'],
            end=clip['end'],
            reframe=ReframeOptions(mode='auto'),
            audio=AudioOptions(denoise=True, loudnorm=True),
        ),
    )
    if owner:
        _attach_logo(spec, owner)
    rev = uuid.uuid4().hex
    p = ROOT / id
    out = p / f'edit-{rev}.mp4'
    try:
        export(p / 'source.mp4', spec, out)
        if owner:
            _finish_render(out, spec, owner)
    except Exception as exc:
        out.unlink(missing_ok=True)
        meta_file = p / 'meta.json'
        if meta_file.is_file():
            try:
                meta = json.loads(meta_file.read_text())
                meta['auto_edit_error'] = str(exc)[:220]
                meta_file.write_text(json.dumps(meta))
            except Exception:
                pass
        return
    stored = dict(spec, index=1)
    stored.pop('tracking', None)
    stored.pop('logo_path', None)
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))


def _enrich_clip_metadata(clip: dict, index: int) -> dict:
    words = clip.get('words') or []
    preview = ' '.join(str(w.get('text') or '').strip() for w in words[:12]).strip()
    if not clip.get('title'):
        clip['title'] = (preview[:64] + ('…' if len(preview) > 64 else '')) if preview else f'Clip {index}'
    if not clip.get('description'):
        full = ' '.join(str(w.get('text') or '').strip() for w in words[:36]).strip()
        clip['description'] = full[:220]
    score = clip.get('score')
    clip['estimated_engagement_score'] = score
    clip['score_is_estimate'] = True
    clip['score_label'] = 'AI Engagement Estimate'
    clip['score_disclaimer'] = 'AI estimate only — not a guaranteed performance prediction.'
    return clip


def _complete_project(id, qid, clips, *, manual=False, local_only=False):
    qdb = db_path()
    state(id, 'complete')
    message = 'Video ready for manual editing (no automatic captions or score)' if manual else f'Generated {len(clips)} clip(s)'
    queue_worker.mark_complete(qdb, qid, message)
    owner_id = _owner_of(id)
    if owner_id:
        try:
            catalog.index_project(qdb, ROOT, id, owner_id)
        except Exception:
            pass
        try:
            billing.create_notification(
                qdb, owner_id, 'project_complete',
                'Video ready to edit' if manual else 'Clips ready',
                'Your original video is available for manual editing without speech-based highlights.'
                if manual else f'Your project finished processing with {len(clips)} clip(s).',
                project_id=id,
            )
        except Exception:
            pass
        if not local_only:
            try:
                api_keys.dispatch_event(qdb, owner_id, 'project.completed', {'project_id': id, 'clip_count': len(clips)})
            except Exception:
                pass


def _complete_manual_import(id, qid, source_probe, transcription_meta, req_data, timings, started):
    p = ROOT / id
    qdb = db_path()
    if queue_worker.is_canceled(qdb, qid):
        state(id, 'canceled', 'Canceled by user')
        return
    reason = ('manual_preference' if transcription_meta.get('engine') == 'manual_by_choice'
              else 'no_audio' if source_probe.get('has_audio') is False else 'no_speech')
    queue_worker.update_progress(qdb, qid, progress_pct=55, step='manual_editing',
                                 message='Preparing original footage for manual editing without automatic captions')
    t0 = time.perf_counter()
    clip, manual_info = manual_import.prepare(p, source_probe, reason, req_data.get('caption_mode', 'auto'))
    source_meta = req_data.get('source_meta') or {}
    if source_meta.get('origin') == 'film3d' and isinstance(source_meta.get('title'), str) and source_meta['title'].strip():
        clip['title'] = source_meta['title'].strip()[:120]
    if queue_worker.is_canceled(qdb, qid):
        state(id, 'canceled', 'Canceled by user')
        return
    timings['manual_preview_s'] = round(time.perf_counter() - t0, 3)
    timings['total_s'] = round(time.perf_counter() - started, 3)
    transcription_meta = {**transcription_meta, 'word_count': 0, 'speech_detected': None if reason == 'manual_preference' else False,
                          'reason': reason}
    if req_data.get('auto_edit'):
        manual_info['auto_edit_skipped'] = True
    if req_data.get('manual_no_speech_recovery'):
        manual_info['recovered_existing_source'] = True
    (p / 'transcript.json').write_text(json.dumps({'words': [], 'meta': transcription_meta}))
    (p / 'meta.json').write_text(json.dumps({
        'transcription': transcription_meta, 'source': source_probe, 'clip_count': 1,
        'origin': manual_import.SCORING_MODE, 'manual_import': manual_info, 'timings': timings,
    }))
    (p / 'manifest.json').write_text(json.dumps([clip]))
    _complete_project(id, qid, [clip], manual=True)


def _process_gaming_project(id, qid, words, req_data, started):
    # The whole opt-in route stays offline: do not call Ollama, speech or
    # diarization engines, auto-edit, tracking models, or outgoing webhooks.
    project = ROOT / id
    qdb = db_path()
    options = gaming_highlights.GamingOptions.model_validate(req_data['gaming_options'])
    if req_data.get('source_url') or req_data.get('auto_edit'):
        raise gaming_highlights.GamingError('Gaming highlights requires a saved local recording.')
    source = project / 'source.mp4'
    probe = gaming_highlights.probe(source)
    words = words if isinstance(words, list) else req_data.get('words') or []
    canceled = lambda: queue_worker.is_canceled(qdb, qid)
    def progress(fraction):
        queue_worker.update_progress(qdb, qid, progress_pct=10 + int(55 * fraction),
            step='gaming_activity', message='Analyzing gameplay motion and local audio energy')
    queue_worker.update_progress(qdb, qid, progress_pct=10, step='gaming_activity',
                                 message='Scanning the local recording (no transcript required)')
    metadata = {}
    rows = gaming_highlights.scan(source, probe, options, progress=progress, canceled=canceled, metadata=metadata)
    clips = gaming_highlights.select(rows, duration=probe['duration'], options=options, words=words)
    count = len(clips)
    if not clips:
        # Keep a playable non-scored review range instead of fabricating highlights.
        clips = [{'start': 0.0, 'end': min(60.0, probe['duration']), 'words': [],
                  'title': 'Original video - manual review', 'reasons': ['No sustained gameplay motion found.'],
                  'scoring_mode': manual_import.SCORING_MODE, 'score_is_estimate': False}]
    for index, clip in enumerate(clips, 1):
        if canceled():
            raise gaming_highlights.GamingCancelled()
        queue_worker.update_progress(qdb, qid, progress_pct=65 + int(30 * index / len(clips)),
            step='rendering_clips', message=f'Preparing original-frame review clip {index}/{len(clips)}')
        # Existing native-aspect manual editor/download flow; activity is a
        # separate score, never a fake AI engagement score or fake tracking.
        clip['analysis_mode'] = gaming_highlights.SCORING_MODE
        clip['scoring_mode'] = manual_import.SCORING_MODE
        clip['caption_mode'] = req_data.get('caption_mode', 'auto')
        gaming_highlights.render_preview(source, project / f'clip-{index}.mp4', probe, clip)
    if canceled():
        raise gaming_highlights.GamingCancelled()
    transcription = {'engine': 'provided' if words else 'not_requested', 'word_count': len(words)}
    (project / 'transcript.json').write_text(json.dumps({'words': words, 'meta': transcription}), encoding='utf-8')
    (project / 'manifest.json').write_text(json.dumps(clips), encoding='utf-8')
    (project / 'meta.json').write_text(json.dumps({
        'origin': gaming_highlights.SCORING_MODE, 'source': probe, 'transcription': transcription,
        'clip_count': len(clips), 'timings': {'total_s': round(time.perf_counter() - started, 3)},
        'gaming_highlights': {'suggestions': count, 'facecam': options.facecam,
            'seconds': options.seconds, 'audio_present': probe['has_audio'], **metadata},
    }), encoding='utf-8')
    _complete_project(id, qid, clips, local_only=True)


def process(id, words, query, language=None, target_length='auto', auto_edit=False, job_id=None):
    p = ROOT / id
    qid = job_id or id
    qdb = db_path()
    if queue_worker.is_canceled(qdb, qid):
        state(id, 'canceled', 'Canceled before start')
        return
    timings: dict[str, float] = {}
    t_pipeline_start = time.perf_counter()
    try:
        req_file = p / 'request.json'
        req_data = json.loads(req_file.read_text()) if req_file.is_file() else {}
        ingestion.validate_saved_source(req_data)
        state(id, 'processing')
        queue_worker.mark_running(qdb, qid, 'Starting video clipping pipeline')
        if not (p / 'source.mp4').is_file() and req_data.get('source_url'):
            # Every admitted direct import stages and verifies its original
            # before enqueue. A missing/legacy source must not trigger a new
            # network fetch outside the bounded admission window.
            raise ingestion.MediaPolicyError('This project needs its original video file. Upload the original file to start a new project.')
        if 'gaming_options' in req_data:
            _process_gaming_project(id, qid, words, req_data, t_pipeline_start)
            return
        source_probe = manual_import.valid_source(p / 'source.mp4')
        transcription_meta = {'engine': 'provided'}
        native_routes = provider_routes.read(qdb, _owner_of(id)) if provider_routes.native_enabled() else None
        if words is None:
            if req_data.get('manual_import_only') or (native_routes and native_routes['captions'] == 'manual'):
                words, transcription_meta = [], {'engine': 'manual_by_choice'}
            elif req_data.get('manual_no_speech_recovery'):
                # Existing failed project was explicitly retried from its saved, valid source.
                words, transcription_meta = [], {'engine': 'manual_recovery'}
            elif source_probe.get('has_audio') is False:
                # A valid silent video needs no speech model or audio decode at all.
                words, transcription_meta = [], {'engine': 'none'}
            else:
                queue_worker.update_progress(qdb, qid, progress_pct=15, step='transcribing', message='Transcribing speech with Faster-Whisper')
                t_tr = time.perf_counter()
                words, transcription_meta = ingestion.transcribe_video(p / 'source.mp4', language=language)
                timings['transcribe_s'] = round(time.perf_counter() - t_tr, 3)
        if not words:
            # Empty actual transcription is a successful media import, not an
            # invalid video; no fabricated speech, scoring or arbitrary highlights.
            _complete_manual_import(id, qid, source_probe, transcription_meta, req_data, timings, t_pipeline_start)
            return
        (p / 'transcript.json').write_text(json.dumps({'words': words, 'meta': transcription_meta}))
        if queue_worker.is_canceled(qdb, qid):
            state(id, 'canceled', 'Canceled by user')
            return

        queue_worker.update_progress(qdb, qid, progress_pct=28, step='diarizing', message='Analyzing speaker turns')
        t_di = time.perf_counter()
        from clipper.analysis.diarization import assign_speakers, diarize_speakers
        diarization = diarize_speakers(p / 'source.mp4')
        timings['diarize_s'] = round(time.perf_counter() - t_di, 3)
        if diarization.get('available') and diarization.get('turns'):
            words = assign_speakers(words, diarization['turns'])
            transcription_meta = dict(transcription_meta)
            transcription_meta['diarization'] = {
                'engine': diarization['engine'],
                'speakers': diarization.get('speakers') or [],
                'turns': len(diarization.get('turns') or []),
            }
        else:
            transcription_meta = dict(transcription_meta)
            transcription_meta['diarization'] = {
                'engine': diarization.get('engine'),
                'available': False,
                'reason': diarization.get('reason'),
            }
        (p / 'transcript.json').write_text(json.dumps({'words': words, 'meta': transcription_meta}))
        (p / 'diarization.json').write_text(json.dumps(diarization))

        if queue_worker.is_canceled(qdb, qid):
            state(id, 'canceled', 'Canceled by user')
            return

        queue_worker.update_progress(qdb, qid, progress_pct=35, step='analyzing_highlights', message='Scoring candidate moments')
        t_pick = time.perf_counter()
        min_d, max_d = TARGET_LENGTH_BOUNDS.get(target_length or 'auto', (15, 60))
        total_span = (words[-1]['end'] - words[0]['start']) if words else 0
        if 0 < total_span < min_d:
            min_d = max(1.0, round(total_span * 0.5, 2))

        # Semantic embedding selection is an operator feature, never an implicit desktop provider.
        use_reasoning = (native_routes['highlights'] == 'ollama') if native_routes else os.environ.get('CLIPPER_OLLAMA') == '1'
        semantic = native_routes is None and os.environ.get('CLIPPER_SEMANTIC') == '1' and bool(query)
        clips = []
        if use_reasoning:
            queue_worker.update_progress(qdb, qid, progress_pct=42, step='picking_moments', message='AI is choosing the best moments')
            clips = pick_moments(words, query=query, min_duration=min_d, max_duration=max_d)
            rank(clips, query)  # adds relevance fields; the AI order is kept
        if not clips:
            clips = candidates(
                words,
                query=query,
                embed=ollama_embed if semantic else None,
                min_duration=min_d,
                max_duration=max_d,
            )
            if not semantic:
                clips = rank(clips, query)
        timings['pick_s'] = round(time.perf_counter() - t_pick, 3)
        if not clips:
            raise ValueError('No eligible clips')
        if use_reasoning:
            queue_worker.update_progress(qdb, qid, progress_pct=50, step='titling_clips', message='AI is writing clip titles')
            t_titles = time.perf_counter()
            suggest_titles(clips)
            timings['titles_s'] = round(time.perf_counter() - t_titles, 3)

        # Engine 3: Real face & active-speaker tracking when OpenCV is available
        caps = media_env.capabilities()
        run_vision = bool(caps['opencv']['available']) and os.environ.get('CLIPPER_FACE_CROP', '1') != '0'
        caption_checks = {}
        for i, c in enumerate(clips, 1):
            if queue_worker.is_canceled(qdb, qid):
                state(id, 'canceled', 'Canceled by user')
                return
            queue_worker.update_progress(
                qdb, qid,
                progress_pct=55 + int(30 * (i / max(1, len(clips)))),
                step='rendering_clips',
                message=f'Tracking & rendering clip {i}/{len(clips)}',
            )
            tracking = None
            if run_vision:
                try:
                    tracking = vision.analyze_video_tracking(
                        p / 'source.mp4', c['start'], c['end'],
                        target_ratio='9:16', hook_window=c.get('hook_window'),
                    )
                    if tracking.get('frames_sampled', 0) > 0:
                        c['tracking'] = tracking
                        qwen_reasons = [r for r in c.get('reasons', []) if r.startswith('Qwen:')]
                        rescored = score_candidate(
                            c['words'], query=query,
                            visual_confidence=tracking.get('tracking_confidence'),
                        )
                        c['subscores'] = rescored['subscores']
                        base_s = rescored['score']
                        c['score'] = round(0.65 * base_s + 0.35 * c['ollama_score'], 2) if 'ollama_score' in c else base_s
                        c['reasons'] = rescored['reasons'] + qwen_reasons
                        c['hook_window'] = rescored['hook_window']
                except Exception:
                    tracking = None

            c['caption_mode'] = req_data.get('caption_mode', 'auto')
            interval = (c['start'], c['end'])
            if interval not in caption_checks:
                inspect_source(p / 'source.mp4', c)
                caption_checks[interval] = c['source_has_captions']
            else:
                c['source_has_captions'] = caption_checks[interval]
            _enrich_clip_metadata(c, i)
            with queue_worker.gpu_slot():
                render(p / 'source.mp4', c, p / f'clip-{i}.mp4', tracking=tracking)

        timings['total_s'] = round(time.perf_counter() - t_pipeline_start, 3)
        meta = {
            'transcription': transcription_meta,
            'source': media_env.probe_media(p / 'source.mp4'),
            'clip_count': len(clips),
            'score_disclaimer': 'Engagement scores are AI estimates, not guaranteed performance predictions.',
            'diarization': transcription_meta.get('diarization'),
            'timings': timings,
        }
        (p / 'meta.json').write_text(json.dumps(meta))
        (p / 'manifest.json').write_text(json.dumps(clips))
        if auto_edit and clips:
            queue_worker.update_progress(qdb, qid, progress_pct=92, step='auto_editing', message='Applying auto-edit pass')
            _auto_edit_first_clip(id, clips[0])
        _complete_project(id, qid, clips)
    except gaming_highlights.GamingCancelled:
        state(id, 'canceled', 'Canceled by user')
    except ingestion.UnsafeURLError as exc:
        state(id, 'needs_source', str(exc))
        queue_worker.mark_needs_source(qdb, qid, str(exc))
    except Exception as exc:
        msg = _public_error_message(exc, context='project_processing')
        state(id, 'failed', msg)
        queue_worker.mark_failed(qdb, qid, msg)
        owner_id = _owner_of(id)
        if owner_id:
            try:
                billing.create_notification(
                    qdb, owner_id, 'project_failed',
                    'Processing failed',
                    msg[:240],
                    project_id=id,
                )
            except Exception:
                pass


@app.get('/health')
def health():
    caps = media_env.health_status()
    return {
        'status': 'ok',
        'ffmpeg': caps['ffmpeg'],
        'ffprobe': caps['ffprobe'],
        'nvenc': caps['nvenc'],
        'cuda': caps['cuda'],
    }


_api_log = logging.getLogger(__name__)

_INTERNAL_ERROR_RE = re.compile(
    r"(?:Command\s+['\"]?\[|[A-Za-z]:\\\\|[A-Za-z]:\\|ffmpeg(?:\.exe)?|ffprobe(?:\.exe)?|Traceback \(most recent|/(?:home|usr|var|tmp|opt|etc)/|\[WinError\s+\d+\])",
    re.IGNORECASE,
)


def _sanitize_error_text(
    text: str | None,
    *,
    is_admin: bool = False,
    default: str = 'Video processing failed while rendering clips. Please try again.',
) -> str | None:
    if text is None or is_admin:
        return text
    cleaned = str(text).strip()
    if not cleaned:
        return default
    if _INTERNAL_ERROR_RE.search(cleaned):
        return default
    return cleaned[:240]


def _public_error_message(
    exc: Exception,
    *,
    default: str = 'Video processing failed while rendering clips. Please try again.',
    context: str = 'processing',
) -> str:
    stderr = getattr(exc, 'stderr', None)
    if isinstance(stderr, bytes):
        stderr = stderr.decode('utf-8', errors='replace')
    _api_log.error(
        '%s failed (%s): %s%s',
        context,
        type(exc).__name__,
        str(exc)[:500],
        f' | stderr: {str(stderr)[:1000]}' if stderr else '',
    )
    if isinstance(exc, subprocess.TimeoutExpired):
        return 'Video processing timed out while rendering clips. Please try again.'
    if isinstance(exc, (subprocess.CalledProcessError, OSError)):
        return default
    msg = str(exc).strip()
    if not msg or _INTERNAL_ERROR_RE.search(msg):
        return default
    return f'Processing failed: {msg[:200]}' if context == 'project_processing' else msg[:200]


def _sanitize_job_for_user(item: dict | None, *, is_admin: bool = False) -> dict | None:
    if not item or is_admin:
        return item
    out = dict(item)
    if out.get('error'):
        out['error'] = _sanitize_error_text(out['error'], is_admin=False)
    if isinstance(out.get('logs'), list):
        safe_logs = []
        for entry in out['logs']:
            if isinstance(entry, dict):
                e = dict(entry)
                if e.get('message'):
                    e['message'] = _sanitize_error_text(e['message'], is_admin=False)
                safe_logs.append(e)
            else:
                safe_logs.append(entry)
        out['logs'] = safe_logs
    return out


def _optional_account(request: Request):
    auth_header = request.headers.get('authorization') or ''
    if auth_header.lower().startswith('bearer '):
        raw_key = auth_header[7:].strip()
        info = api_keys.authenticate_bearer(db_path(), raw_key)
        if info:
            return info
    token = request.cookies.get(COOKIE)
    if token:
        return accounts.session_account(db_path(), token)
    return None


def _sanitize_capabilities_for_public(caps: dict) -> dict:
    def _bool_flags(obj, keep=('available', 'installed', 'active')):
        if not isinstance(obj, dict):
            return obj
        return {k: bool(obj[k]) for k in keep if k in obj}

    out = dict(caps)
    if isinstance(caps.get('ffmpeg'), dict):
        ff = caps['ffmpeg']
        out['ffmpeg'] = {
            'available': bool(ff.get('available')),
            'libass': bool(ff.get('libass')),
            'afftdn': bool(ff.get('afftdn')),
            'loudnorm': bool(ff.get('loudnorm')),
        }
    if isinstance(caps.get('cuda'), dict):
        out['cuda'] = {'available': bool(caps['cuda'].get('available'))}
    if isinstance(caps.get('nvenc'), dict):
        out['nvenc'] = {'available': bool(caps['nvenc'].get('available'))}
    for key in ('ffprobe', 'faster_whisper', 'yt_dlp', 'opencv', 'ollama', 'pyannote', 'insightface', 'onnxruntime', 'av'):
        if isinstance(caps.get(key), dict):
            out[key] = _bool_flags(caps[key])
    if isinstance(caps.get('engines'), dict):
        out['engines'] = {
            name: _bool_flags(val) if isinstance(val, dict) else val
            for name, val in caps['engines'].items()
        }
    if isinstance(caps.get('pillow'), dict):
        out['pillow'] = {'available': bool(caps['pillow'].get('available'))}
    if isinstance(caps.get('video_gen'), dict):
        vg = caps['video_gen']
        safe_vg_keys = (
            'available', 'ready', 'supported_modes', 'aspect_ratios', 'durations',
            'qualities', 'styles', 'supports_reference_image', 'max_image_mb',
            'max_video_mb', 'max_video_duration_s',
        )
        out['video_gen'] = {k: vg[k] for k in safe_vg_keys if k in vg}
    if isinstance(caps.get('render_engines'), dict):
        out['render_engines'] = render_engines.sanitize_render_engines_for_public(caps['render_engines'])
    return out


def _native_settings_owner(request: Request):
    if not provider_routes.native_enabled():
        raise HTTPException(404, 'Desktop settings only')
    if request.headers.get('origin') != 'app://clipper' or request.headers.get('authorization'):
        raise HTTPException(403, 'Use AI settings inside the desktop app')
    token = request.cookies.get(COOKIE)
    account = accounts.session_account(db_path(), token) if token else None
    if not account:
        raise HTTPException(401, 'Sign in to your local workspace first')
    return account['id']


@app.get('/api/native/ai-settings')
def read_native_ai_settings(owner=Depends(_native_settings_owner)):
    return JSONResponse({'routes': provider_routes.read(db_path(), owner), 'social': provider_routes.social_summary(db_path(), owner)}, headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'})


@app.put('/api/native/ai-settings')
def save_native_ai_settings(body: dict, owner=Depends(_native_settings_owner)):
    try:
        routes = provider_routes.save(db_path(), owner, body)
    except ValueError:
        raise HTTPException(422, 'Only the listed on-device routes are supported')
    return JSONResponse(routes, headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'})


# The renderer cannot mint the per-launch token added by Electron's app protocol.
# A public browser, forwarded Origin header, API key or ordinary account cookie
# alone must never expose the cloud credential store or initiate paid requests.
def _native_cloud_owner(request: Request):
    if not provider_routes.native_enabled():
        raise HTTPException(404, 'Desktop AI providers only')
    expected = _NATIVE_CLOUD_TOKEN
    supplied = request.headers.get('x-clipex-native-ai-token', '')
    if (not re.fullmatch(r'[0-9a-f]{64}', expected) or not re.fullmatch(r'[0-9a-f]{64}', supplied)
            or not hmac.compare_digest(expected, supplied)
            or not request.client or request.client.host not in ('127.0.0.1', '::1')
            or request.url.hostname not in ('127.0.0.1', 'localhost', '::1')
            or any(request.headers.get(name) for name in ('forwarded','x-forwarded-for','x-forwarded-host','cf-connecting-ip'))):
        raise HTTPException(403, 'Use AI providers inside your local Windows app')
    return _native_settings_owner(request)


_CLOUD_PRIVATE = {'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'}


async def _native_cloud_json(request: Request, maximum: int):
    # Avoid Pydantic's input-echo validation errors for credential-bearing JSON.
    data = bytearray()
    try:
        if request.headers.get('content-type', '').split(';')[0].strip().lower() != 'application/json':
            raise ValueError()
        async for part in request.stream():
            if len(data) + len(part) > maximum:
                raise ValueError()
            data.extend(part)
        body = json.loads(data)
        if not isinstance(body, dict):
            raise ValueError()
        return body
    except (ValueError, UnicodeError):
        raise HTTPException(400, 'Invalid provider settings or request.') from None
    finally:
        data.clear()


def _native_cloud_payload(qdb: Path | str, owner: str, director_status: dict | None = None) -> dict:
    base = director_status if director_status is not None else cloud_script.status(qdb, owner)
    return {**base, 'video': cloud_video.status(qdb, owner)}


@app.get('/api/native/cloud-ai')
def native_cloud_status(owner=Depends(_native_cloud_owner)):
    return JSONResponse(_native_cloud_payload(db_path(), owner), headers=_CLOUD_PRIVATE)


@app.put('/api/native/cloud-ai')
async def native_cloud_save(request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 4096)
    if set(body) != {'provider', 'model', 'key', 'owner_scope'}:
        raise HTTPException(400, 'Choose one provider, a model ID and its API key.')
    if body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        qdb = db_path()
        value = await run_in_threadpool(cloud_script.save, qdb, owner, body['provider'], body['model'], body['key'])
        return JSONResponse(_native_cloud_payload(qdb, owner, value), headers=_CLOUD_PRIVATE)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except cloud_script.SecretStoreError as exc:
        raise HTTPException(503, str(exc)) from None
    finally:
        body.pop('key', None)


@app.delete('/api/native/cloud-ai/{provider}')
async def native_cloud_remove(provider: str, request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 1024)
    if set(body) != {'owner_scope'} or body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        qdb = db_path()
        value = cloud_script.remove(qdb, owner, provider)
        return JSONResponse(_native_cloud_payload(qdb, owner, value), headers=_CLOUD_PRIVATE)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.put('/api/native/cloud-ai/video/key')
async def native_cloud_video_save_key(request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 4096)
    if set(body) != {'key', 'owner_scope'}:
        raise HTTPException(400, 'Provide your Higgsfield API key and current workspace scope.')
    if body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        qdb = db_path()
        video_state = await run_in_threadpool(cloud_video.save_key, qdb, owner, body['key'])
        return JSONResponse({**cloud_script.status(qdb, owner), 'video': video_state}, headers=_CLOUD_PRIVATE)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except cloud_script.SecretStoreError as exc:
        raise HTTPException(503, str(exc)) from None
    finally:
        body.pop('key', None)


@app.delete('/api/native/cloud-ai/video/key')
async def native_cloud_video_remove_key(request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 1024)
    if set(body) != {'owner_scope'} or body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    qdb = db_path()
    video_state = cloud_video.remove_key(qdb, owner)
    return JSONResponse({**cloud_script.status(qdb, owner), 'video': video_state}, headers=_CLOUD_PRIVATE)


@app.post('/api/native/cloud-ai/video/estimate')
async def native_cloud_video_estimate(request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 2048)
    if not {'model_id', 'duration_s', 'resolution'} <= set(body) <= {'model_id', 'duration_s', 'resolution', 'aspect_ratio'}:
        raise HTTPException(400, 'Specify model_id, duration_s, resolution, and optional aspect_ratio.')
    try:
        est = cloud_video.estimate_cost(
            body['model_id'],
            body['duration_s'],
            body['resolution'],
            body.get('aspect_ratio', '9:16'),
        )
        return JSONResponse(est, headers=_CLOUD_PRIVATE)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.get('/api/native/cloud-ai/video/jobs')
def native_cloud_video_list_jobs(limit: int = 25, owner=Depends(_native_cloud_owner)):
    return JSONResponse({'jobs': cloud_video.list_jobs(db_path(), owner, limit=limit)}, headers=_CLOUD_PRIVATE)


@app.post('/api/native/cloud-ai/video/jobs', status_code=202)
async def native_cloud_video_create_job(request: Request, owner=Depends(_native_cloud_owner)):
    ctype = request.headers.get('content-type', '').split(';')[0].strip().lower()
    reference_image: bytes | None = None
    if ctype == 'application/json':
        body = await _native_cloud_json(request, 16384)
        allowed_keys = {
            'owner_scope', 'model_id', 'prompt', 'duration_s', 'resolution',
            'aspect_ratio', 'consent', 'max_estimated_cost_usd', 'media_upload_consent',
        }
        if not {'owner_scope', 'model_id', 'prompt', 'duration_s', 'resolution', 'consent', 'max_estimated_cost_usd'} <= set(body) <= allowed_keys:
            raise HTTPException(400, 'Provide model, prompt, duration, resolution, consent, cost cap, and account scope.')
        owner_scope_val = body.get('owner_scope')
        model_id = body.get('model_id')
        prompt = body.get('prompt')
        duration_s = body.get('duration_s')
        resolution = body.get('resolution')
        aspect_ratio = body.get('aspect_ratio', '9:16')
        consent = body.get('consent') is True
        max_cost = body.get('max_estimated_cost_usd')
        media_consent = body.get('media_upload_consent') is True
    elif ctype == 'multipart/form-data':
        form = await request.form()
        owner_scope_val = str(form.get('owner_scope') or '')
        model_id = str(form.get('model_id') or '')
        prompt = str(form.get('prompt') or '')
        duration_s = form.get('duration_s')
        resolution = str(form.get('resolution') or '')
        aspect_ratio = str(form.get('aspect_ratio') or '9:16')
        consent = str(form.get('consent') or '').lower() == 'true'
        max_cost = form.get('max_estimated_cost_usd')
        media_consent = str(form.get('media_upload_consent') or '').lower() == 'true'
        upload = form.get('reference_image')
        if upload is not None and hasattr(upload, 'read'):
            raw = await upload.read(cloud_video.MAX_IMAGE_UPLOAD_BYTES + 1)
            if len(raw) > cloud_video.MAX_IMAGE_UPLOAD_BYTES:
                raise HTTPException(413, 'Reference image exceeds the 10 MB upload limit.')
            reference_image = raw
    else:
        raise HTTPException(400, 'Unsupported request format for Premium Video.')

    if owner_scope_val != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        job = await run_in_threadpool(
            cloud_video.create_job,
            db_path(),
            ROOT,
            owner,
            model_id=model_id,
            prompt=prompt,
            duration_s=duration_s,
            resolution=resolution,
            aspect_ratio=aspect_ratio,
            consent=consent,
            max_estimated_cost_usd=max_cost,
            media_upload_consent=media_consent,
            reference_image=reference_image,
        )
        return JSONResponse(job, status_code=202, headers=_CLOUD_PRIVATE)
    except cloud_video.DuplicateSubmission as exc:
        raise HTTPException(409, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except cloud_script.SecretStoreError as exc:
        raise HTTPException(503, str(exc)) from None
    except cloud_script.CloudError as exc:
        raise HTTPException(502, str(exc)) from None


@app.get('/api/native/cloud-ai/video/jobs/{job_id}')
async def native_cloud_video_get_job(job_id: str, owner=Depends(_native_cloud_owner)):
    try:
        job = await run_in_threadpool(cloud_video.poll_job, db_path(), ROOT, job_id, owner)
        return JSONResponse(job, headers=_CLOUD_PRIVATE)
    except KeyError:
        raise HTTPException(404, 'That Premium Video job was not found.') from None
    except cloud_script.SecretStoreError as exc:
        raise HTTPException(503, str(exc)) from None


@app.post('/api/native/cloud-ai/video/jobs/{job_id}/cancel')
async def native_cloud_video_cancel_job(job_id: str, request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 1024)
    if set(body) != {'owner_scope'} or body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        job = await run_in_threadpool(cloud_video.cancel_job, db_path(), job_id, owner)
        return JSONResponse(job, headers=_CLOUD_PRIVATE)
    except KeyError:
        raise HTTPException(404, 'That Premium Video job was not found.') from None
    except cloud_script.CloudError as exc:
        raise HTTPException(502, str(exc)) from None


@app.get('/api/native/cloud-ai/video/jobs/{job_id}/media')
def native_cloud_video_media(job_id: str, owner=Depends(_native_cloud_owner)):
    try:
        target = cloud_video.resolve_job_media(db_path(), ROOT, job_id, owner)
    except (KeyError, FileNotFoundError):
        raise HTTPException(404, 'Generated video media is not available.') from None
    return FileResponse(target, media_type='video/mp4', headers=_CLOUD_PRIVATE)


@app.post('/api/native/cloud-ai/video/jobs/{job_id}/open-in-editor')
async def native_cloud_video_open_in_editor(job_id: str, request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 1024)
    if set(body) != {'owner_scope'} or body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        result = await run_in_threadpool(cloud_video.promote_to_editor_project, db_path(), ROOT, job_id, owner)
        return JSONResponse(result, headers=_CLOUD_PRIVATE)
    except KeyError:
        raise HTTPException(404, 'That Premium Video job was not found.') from None
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(409, str(exc)) from None


@app.delete('/api/native/cloud-ai/video/jobs/{job_id}')
async def native_cloud_video_delete_job(job_id: str, request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 1024)
    if set(body) != {'owner_scope'} or body['owner_scope'] != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        result = await run_in_threadpool(cloud_video.delete_job, db_path(), ROOT, job_id, owner)
        return JSONResponse(result, headers=_CLOUD_PRIVATE)
    except cloud_video.VideoCloudError as exc:
        raise HTTPException(409, str(exc)) from None
    except KeyError:
        raise HTTPException(404, 'That Premium Video job was not found.') from None


@app.get('/api/capabilities')
def api_capabilities(request: Request, refresh: int = 0):
    caps = media_env.capabilities(refresh=bool(refresh))
    caps = {**caps, 'features': {**caps.get('features', {}),
        'source_import_max_seconds': ingestion.MAX_DURATION_SECONDS,
        'source_import_max_bytes': ingestion.max_upload_bytes(),
        'extended_recordings_enabled': False,
        'gaming_highlights': bool(accounts.free_mode() and provider_routes.native_enabled() and caps.get('ffmpeg', {}).get('available')
                                  and caps.get('ffprobe', {}).get('available')),
        'gaming_audio_events': bool(provider_routes.native_enabled() and gaming_highlights.audio_events_configured()),
    }}
    acct = _optional_account(request)
    if acct and accounts.is_admin_account(acct):
        return caps
    return _sanitize_capabilities_for_public(caps)


def _import_direct_project(url: str, *, account: dict, **kwargs):
    """Admit and stage one verified direct import on the configured project volume."""
    try:
        safe = ingestion.validate_media_url(url)
        with ingestion.direct_import_admission(account['id']):
            if accounts.free_mode():
                # Advisory early check avoids expensive transfers for a full
                # queue. The final enqueue still holds BEGIN IMMEDIATE and
                # performs its own authoritative admission check.
                with closing(db()) as c:
                    queue_worker.require_free_clip_slot(c, account['id'])
            ingestion.require_direct_space(ROOT)
            with tempfile.TemporaryDirectory(prefix='.direct-import-', dir=ROOT) as tmp:
                downloaded, meta = ingestion.download_remote_media(safe, Path(tmp))
                ingestion.require_direct_space(ROOT, staged=downloaded.stat().st_size, incoming=0)
                return _enqueue_project(downloaded, account=account, source_meta=meta, source_url=meta['url'], **kwargs)
    except (ingestion.DirectImportBusy, queue_worker.QueueCapacityError) as exc:
        raise HTTPException(429, str(exc)) from exc
    except ingestion.DirectImportSpace as exc:
        raise HTTPException(507, str(exc)) from exc
    except ingestion.UnsafeURLError as exc:
        raise HTTPException(422, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(507, 'Could not stage the video on the project data drive. Check available space.') from exc
    except (ValueError, subprocess.TimeoutExpired) as exc:
        raise HTTPException(422, _public_error_message(
            exc, context='url_import', default=ingestion.DIRECT_MEDIA_ONLY)) from exc


@app.post('/projects', status_code=202)
def create(
    video: UploadFile | None = File(None),
    url: str = Form(''),
    transcript: str = Form(''),
    query: str = Form(''),
    language: str = Form(''),
    target_length: str = Form('auto'),
    auto_edit: str = Form(''),
    caption_mode: CaptionMode = Form('auto'),
    team_id: str = Form(''),
    account: dict = Depends(current_account),
):
    words = _validate_transcript(transcript)
    if len(query) > 1000:
        raise HTTPException(422, 'Query too long')
    if target_length not in TARGET_LENGTH_BOUNDS:
        raise HTTPException(422, 'Invalid target_length')
    clean_lang = language.strip()[:16] or None
    run_auto_edit = str(auto_edit).strip().lower() in ('1', 'true', 'yes', 'on')
    clean_team_id = team_id.strip() or None
    if clean_team_id:
        role = teams.get_member_role(db_path(), clean_team_id, account['id'])
        if not role:
            raise HTTPException(403, 'Not a member of this team workspace')
        if role not in teams.WRITE_ROLES:
            raise HTTPException(403, 'Viewer role cannot create team projects')

    if url and url.strip():
        return _import_direct_project(
            url.strip(), account=account, words=words, query=query,
            language=clean_lang, target_length=target_length,
            auto_edit=run_auto_edit, team_id=clean_team_id, caption_mode=caption_mode,
        )

    if video is None:
        raise HTTPException(422, 'Either video file or URL is required')

    return _stage_local_video(
        video, account=account, words=words, query=query,
        language=clean_lang, target_length=target_length, auto_edit=run_auto_edit, team_id=clean_team_id, caption_mode=caption_mode,
    )


def _stage_local_video(video: UploadFile, **enqueue):
    # Local browser/manual and ordinary desktop file imports share one
    # authorized staging path, under the configured data volume.
    try:
        if enqueue.get('manual_import_only'):
            ingestion.require_direct_space(ROOT)
    except ingestion.DirectImportSpace as exc:
        raise HTTPException(507, str(exc)) from exc
    with tempfile.TemporaryDirectory(prefix='.local-upload-', dir=ROOT) as tmp:
        suffix = Path(video.filename or '').suffix.lower() or '.mp4'
        upload = Path(tmp) / f'upload{suffix}'
        try:
            with upload.open('wb') as f:
                size = 0
                while chunk := video.file.read(1024 * 1024):
                    if size + len(chunk) > ingestion.max_upload_bytes():
                        raise HTTPException(413, f'Upload exceeds {ingestion.max_upload_bytes() // (1024 * 1024)} MiB')
                    if enqueue.get('manual_import_only'):
                        ingestion.require_direct_space(ROOT, staged=size, incoming=len(chunk))
                    size += len(chunk)
                    f.write(chunk)
            if not size:
                raise HTTPException(422, 'Empty upload')
            gateway_security.validate_uploaded_media(upload, video.filename)
        except ingestion.DirectImportSpace as exc:
            raise HTTPException(507, str(exc)) from exc
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(400, 'Invalid upload')
        return _enqueue_project(upload, **enqueue)


@app.post('/projects/import-url', status_code=202)
def import_url(body: UrlImportRequest, account: dict = Depends(current_account)):
    return _import_direct_project(
        body.url, account=account, words=None, query=body.query,
        language=body.language, target_length=body.target_length,
        auto_edit=body.auto_edit, caption_mode=body.caption_mode,
    )


@app.get('/api/video-search')
def video_search(q: str, source: Literal['youtube', 'twitch', 'twitch_clips'] = 'youtube', account: dict = Depends(current_account)):
    raise HTTPException(422, ingestion.YOUTUBE_MEDIA_DISABLED if source == 'youtube' else ingestion.DIRECT_MEDIA_ONLY)


@app.get('/projects/{id}')
def status(id: str, account: dict = Depends(current_account)):
    info = job(id, account['id'])
    meta_file = ROOT / id / 'meta.json'
    if meta_file.is_file():
        try:
            info['meta'] = json.loads(meta_file.read_text())
        except Exception:
            pass
    req_file = ROOT / id / 'request.json'
    if req_file.is_file():
        try:
            req = json.loads(req_file.read_text())
            source = req.get('source_meta') or {}
            if source.get('title'):
                info['title'] = source['title']
        except Exception:
            pass
    pj = queue_worker.get_job_for_project(db_path(), id)
    if pj:
        info['job_id'] = pj['id']
        info['progress_pct'] = pj['progress_pct']
        info['current_step'] = pj['current_step']
        info['eta_seconds'] = pj['eta_seconds']
        info['attempts'] = pj['attempts']
        logs = pj.get('logs') or []
        if logs and isinstance(logs[-1], dict) and logs[-1].get('message'):
            info['status_message'] = str(logs[-1]['message'])
    if (info.get('status') == 'failed' and pj and pj.get('status') == 'failed'
            and pj.get('job_type') == 'clip_project'
            and (pj.get('owner') == account['id'] or accounts.is_admin_account(account))
            and manual_import.recovery_eligible(ROOT / id, info.get('error'))):
        info['manual_recovery_available'] = True
    if info.get('error'):
        info['error'] = _sanitize_error_text(info['error'], is_admin=accounts.is_admin_account(account))
    return info


@app.get('/projects/{id}/clips')
def clips(id: str, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    for item in items:
        cached_source(ROOT / id / 'source.mp4', item)
    return items


@app.get('/projects/{id}/transcript')
def project_transcript(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    tfile = ROOT / id / 'transcript.json'
    if tfile.is_file():
        return json.loads(tfile.read_text())
    rfile = ROOT / id / 'request.json'
    if rfile.is_file():
        req = json.loads(rfile.read_text())
        if req.get('words'):
            return {'words': req['words'], 'meta': {'engine': 'provided'}}
    raise HTTPException(404, 'Transcript not available')


@app.get('/projects/{id}/clips/{index}/tracking')
def clip_tracking(id: str, index: int, ratio: str = '9:16', account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    clip = items[index - 1]
    if clip.get('tracking') and ratio == '9:16':
        return clip['tracking']
    src = ROOT / id / 'source.mp4'
    if not src.is_file() or not media_env.capabilities()['opencv']['available']:
        raise HTTPException(404, 'Tracking metadata unavailable')
    tracking = vision.analyze_video_tracking(
        src, clip['start'], clip['end'],
        target_ratio=ratio if ratio in vision.SAFE_ZONES else '9:16',
        hook_window=clip.get('hook_window'),
    )
    return tracking


@app.get('/projects/{id}/clips/{index}/download')
def download(
    id: str,
    index: int,
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None,
    account: dict = Depends(current_account),
):
    if job(id, account['id'])['status'] != 'complete':
        raise HTTPException(409, 'Not complete')
    pdir = ROOT / id
    if resolution is None:
        p = pdir / f'clip-{index}.mp4'
        if not p.is_file():
            raise HTTPException(404, 'Clip not found')
        return FileResponse(p, media_type='video/mp4', filename=p.name)

    auth.enforce_resolution(account, resolution)
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    cached = pdir / f'clip-{index}-{resolution}.mp4'
    cap_override = pdir / f'captions-{index}.json'
    if cached.is_file() and (not cap_override.is_file() or cached.stat().st_mtime >= cap_override.stat().st_mtime):
        return FileResponse(cached, media_type='video/mp4', filename=cached.name)

    src = pdir / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source video not found')
    clip_src = _apply_caption_override(pdir, items[index - 1], index)
    ed = Edit(
        start=float(clip_src['start']),
        end=float(clip_src['end']),
        ratio=clip_src.get('recommended_ratio', '9:16') if clip_src.get('scoring_mode') == manual_import.SCORING_MODE else '9:16',
        resolution=resolution,
        reframe=vision.ReframeOptions(mode='fit' if clip_src.get('scoring_mode') == manual_import.SCORING_MODE else 'auto'),
    )
    spec = prepare(clip_src, ed)
    tmp_out = pdir / f'clip-{index}-{resolution}.{uuid.uuid4().hex}.tmp.mp4'
    try:
        export(src, spec, tmp_out)
        tmp_out.with_suffix('.ass').unlink(missing_ok=True)
        tmp_out.replace(cached)
    except Exception as exc:
        tmp_out.unlink(missing_ok=True)
        tmp_out.with_suffix('.ass').unlink(missing_ok=True)
        raise HTTPException(500, _public_error_message(exc, default='Resolution render failed. Please try again.', context='api_render'))
    return FileResponse(cached, media_type='video/mp4', filename=cached.name)


@app.post('/projects/{id}/export-zip')
def export_zip(id: str, body: BatchZipRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'batch_zip')
    items = clip_list(id, account['id'])
    p = ROOT / id

    # Index latest revision per clip index
    latest_rev_by_clip: dict[int, tuple[str, Path]] = {}
    for rev_json in sorted(p.glob('edit-*.json'), key=lambda f: f.stat().st_mtime, reverse=True):
        rev_id = rev_json.stem[5:]
        mp4 = rev_json.with_suffix('.mp4')
        if not mp4.is_file():
            continue
        try:
            spec = json.loads(rev_json.read_text())
            c_idx = int(spec.get('index', 0))
        except Exception:
            continue
        if c_idx and c_idx not in latest_rev_by_clip:
            latest_rev_by_clip[c_idx] = (rev_id, mp4)

    entries: list[tuple[str, Path]] = []
    seen_paths: set[Path] = set()

    # Explicit revision IDs
    for rev in body.revisions:
        if not re.fullmatch('[a-f0-9]{32}', rev or ''):
            raise HTTPException(404, f'Revision not found: {rev}')
        mp4 = p / f'edit-{rev}.mp4'
        if not mp4.is_file():
            raise HTTPException(404, f'Revision not found: {rev}')
        if mp4 not in seen_paths:
            entries.append((f'revision-{rev[:8]}.mp4', mp4))
            seen_paths.add(mp4)

    # Selected clip indices (or all clips if neither clips nor revisions specified)
    selected_indices = body.clips if (body.clips or body.revisions) else list(range(1, len(items) + 1))
    for idx in selected_indices:
        if not 1 <= idx <= len(items):
            raise HTTPException(404, f'Clip not found: {idx}')
        if body.prefer_latest_revision and idx in latest_rev_by_clip:
            rev_id, mp4 = latest_rev_by_clip[idx]
            arcname = f'clip-{idx:02d}-rev-{rev_id[:8]}.mp4'
        else:
            mp4 = p / f'clip-{idx}.mp4'
            arcname = f'clip-{idx:02d}.mp4'
        if not mp4.is_file():
            raise HTTPException(404, f'Clip media missing: {idx}')
        if mp4 not in seen_paths:
            entries.append((arcname, mp4))
            seen_paths.add(mp4)

    if not entries:
        raise HTTPException(422, 'No clips or revisions selected for export')

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode='w', compression=zipfile.ZIP_STORED) as zf:
        summary = {'project_id': id, 'files': []}
        for arcname, fpath in entries:
            zf.write(fpath, arcname=arcname)
            summary['files'].append({'name': arcname, 'bytes': fpath.stat().st_size})
        zf.writestr('manifest.json', json.dumps(summary, indent=2))
    buf.seek(0)
    headers = {'Content-Disposition': f'attachment; filename="clipper-{id[:8]}.zip"'}
    return StreamingResponse(buf, media_type='application/zip', headers=headers)


@app.get('/projects')
def list_projects(account: dict = Depends(current_account)):
    with closing(db()) as c:
        is_admin = accounts.is_admin_account(account)
        rows = [
            dict(id=r[0], status=r[1], error=_sanitize_error_text(r[2], is_admin=is_admin))
            for r in c.execute('SELECT id,status,error FROM jobs WHERE owner=? ORDER BY rowid DESC', (account['id'],))
        ]
    for info in rows:
        meta_file = ROOT / info['id'] / 'meta.json'
        if meta_file.is_file():
            try:
                info['meta'] = json.loads(meta_file.read_text())
            except Exception:
                pass
        req_file = ROOT / info['id'] / 'request.json'
        if req_file.is_file():
            try:
                req = json.loads(req_file.read_text())
                info['query'] = req.get('query') or ''
                info['target_length'] = req.get('target_length') or 'auto'
                source = (req.get('source_meta') or {})
                if source.get('title'):
                    info['title'] = source['title']
            except Exception:
                pass
    return rows


from fastapi.staticfiles import StaticFiles


@app.get('/')
def landing():
    return FileResponse(Path(__file__).parent / 'web' / 'index.html')


@app.get('/studio')
def studio():
    return FileResponse(Path(__file__).parent / 'web' / 'studio.html')


@app.get('/favicon.ico')
def favicon():
    return FileResponse(Path(__file__).parent / 'web' / 'brand' / 'favicon.ico', media_type='image/x-icon')


app.mount('/assets', StaticFiles(directory=Path(__file__).parent / 'web'), name='assets')

from clipper.editor import Edit, prepare, export


def _require_local_gaming_transport(request: Request | None):
    # The browser shell has a same-origin guard; native Electron uses its
    # trusted app proxy. Never expose the raw frame endpoint through a relay,
    # gateway, bearer key or a non-local browser.
    if (request is None or not provider_routes.native_enabled() or
            os.environ.get('CLIPPER_REQUIRE_GATEWAY_HMAC', '0').strip().lower() in ('1', 'true', 'yes')):
        raise HTTPException(404, 'Open Gaming Split on your own computer in CLIPEX Studio.')
    if (not request.client or request.client.host not in ('127.0.0.1', '::1')
            or request.url.hostname not in ('127.0.0.1', 'localhost', '::1')
            or any(request.headers.get(name) for name in ('forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','cf-connecting-ip','authorization','x-clipper-upload-token'))
            or any(len(request.headers.getlist(name)) > 1 for name in ('origin','host','cookie','sec-fetch-site'))):
        raise HTTPException(403, 'Gaming Split requires a private local Studio connection.')
    origin = request.headers.get('origin')
    site = request.headers.get('sec-fetch-site')
    if origin == 'app://clipper':
        return
    local_origin = f'{request.url.scheme}://{request.url.netloc}'
    if site != 'same-origin' or origin not in (None, local_origin):
        raise HTTPException(403, 'Gaming Split requires a same-origin local Studio connection.')


@app.get('/projects/{id}/clips/{index}/gaming-frame')
def gaming_frame(id: str, index: int, request: Request,
                 offset: float = Query(0.0, ge=0),
                 layout: str | None = Query(None, max_length=512),
                 account: dict = Depends(current_account)):
    from clipper import gaming_split
    _require_local_gaming_transport(request)
    def allowed_clip():
        try:
            items = clip_list(id, account['id'], require_write=True)
        except HTTPException as exc:
            if exc.status_code == 403:
                raise HTTPException(404, 'Project not found') from None
            raise
        if not 1 <= index <= len(items):
            raise HTTPException(404, 'Clip not found')
        return items[index-1]
    clip = allowed_clip()
    if (set(request.query_params.keys()) - {'offset','layout'} or
            any(len(request.query_params.getlist(key)) != 1 for key in request.query_params.keys())):
        raise HTTPException(422, 'Use only one clip-relative time and optional layout.')
    try:
        # Fixed path to the admitted original, not a path or URL from the request.
        directory = ROOT.resolve() / id
        src = ROOT / id / 'source.mp4'
        if src.is_symlink() or src.resolve(strict=True).parent != directory or not src.is_file():
            raise FileNotFoundError()
        before = src.stat()
        start, end = float(clip['start']), float(clip['end'])
        if not all(math.isfinite(v) for v in (start, end, offset)) or start < 0 or not 0 <= offset < end-start:
            raise ValueError('Select a time inside this clip.')
        selected = gaming_split.GamingSplit.model_validate_json(layout) if layout is not None else None
        with gaming_split.preview_slot(str(account['id'])):
            data = gaming_split.render_frame(src, start, end, offset, selected)
        # Recheck the session, clip bounds and file identity after decoding so
        # a revoked account, changed source or deleted project cannot get pixels.
        current = current_account(request)
        if current['id'] != account['id']:
            raise HTTPException(401, 'Your Studio account changed. Retry.')
        after_clip = allowed_clip()
        after = src.stat()
        if (float(after_clip['start']),float(after_clip['end'])) != (start,end) or (
            before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns) != (
            after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns):
            raise HTTPException(409, 'Source changed. Reopen this clip.')
    except HTTPException:
        raise
    except FileNotFoundError:
        raise HTTPException(404, 'Original source is unavailable.') from None
    except gaming_split.PreviewBusy as exc:
        raise HTTPException(429, 'Too many layout preview requests. Try again shortly.',
                            headers={'Retry-After':str(exc.retry_after)}) from None
    except ValueError:
        raise HTTPException(422, 'Choose a valid clip time and two separate regions inside the frame.') from None
    except (OSError, RuntimeError, subprocess.SubprocessError):
        raise HTTPException(503, 'Local layout preview could not be decoded. Retry.') from None
    return Response(data, media_type='image/png', headers={
        'Cache-Control':'private, no-store', 'Vary':'Cookie, Authorization',
        'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY',
    })


@app.post('/projects/{id}/clips/{index}/edits')
def edit_clip(id: str, index: int, edit: Edit, account: dict = Depends(current_account), request: Request = None):
    if edit.reframe and edit.reframe.mode == 'gaming_split':
        _require_local_gaming_transport(request)
    auth.enforce_resolution(account, edit.resolution)
    info = job(id, account['id'], require_write=True)
    original = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(original):
        raise HTTPException(404, 'Clip not found')
    inspect_source(ROOT / id / 'source.mp4', original[index - 1])
    clip_src = original[index - 1] if edit.words or edit.caption_cues is not None else _apply_caption_override(ROOT / id, original[index - 1], index)
    spec = prepare(clip_src, edit)
    _attach_logo(spec, account['id'])
    rev = uuid.uuid4().hex
    p = ROOT / id
    out = p / f'edit-{rev}.mp4'
    try:
        export(p / 'source.mp4', spec, out)
        _finish_render(out, spec, account['id'])
    except HTTPException:
        out.unlink(missing_ok=True)
        raise
    except Exception:
        out.unlink(missing_ok=True)
        raise HTTPException(500, 'Render failed')
    stored = dict(spec, index=index, editor_draft=edit.model_dump())
    stored.pop('tracking', None)
    stored.pop('logo_path', None)
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))
    resp = {'revision': rev, 'download': f'/projects/{id}/edits/{rev}/download', **policy_fields(stored)}
    if spec.get('encoder'):
        resp['encoder'] = spec['encoder']
    if spec.get('audio_stats'):
        resp['audio_stats'] = spec['audio_stats']
    try:
        teams.log_audit(db_path(), account['id'], 'clip.edited', 'revision', rev, {'project_id': id, 'clip_index': index}, team_id=info.get('team_id'))
    except Exception:
        pass
    return resp


@app.get('/projects/{id}/edits/{rev}/download')
def edit_download(id: str, rev: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    if not re.fullmatch('[a-f0-9]{32}', rev):
        raise HTTPException(404, 'Revision not found')
    p = ROOT / id / f'edit-{rev}.mp4'
    if not p.is_file():
        raise HTTPException(404, 'Revision not found')
    return FileResponse(p, media_type='video/mp4', filename=p.name)


def cleanup_expired_projects(db_file: Path | str | None = None, root_dir: Path | None = None) -> int:
    """Delete projects older than their owner's retention_days (or CLIPPER_RETENTION_DAYS)."""
    import time as _time
    qdb = Path(db_file) if db_file is not None else db_path()
    root = Path(root_dir) if root_dir is not None else ROOT
    default_days = max(1, int(os.environ.get('CLIPPER_RETENTION_DAYS') or 90))
    now = _time.time()
    deleted = 0
    accounts.connect(qdb).close()
    with closing(sqlite3.connect(qdb, timeout=30.0)) as c:
        if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
            return 0
        rows = c.execute(
            'SELECT j.id, j.owner, a.retention_days FROM jobs j LEFT JOIN accounts a ON a.id=j.owner'
        ).fetchall()
    for pid, owner_id, ret_days in rows:
        proj_dir = root / str(pid)
        if not proj_dir.is_dir():
            continue
        days = int(ret_days) if (ret_days is not None and int(ret_days) >= 1) else default_days
        cutoff = now - (days * 86400)
        try:
            mtime = proj_dir.stat().st_mtime
        except OSError:
            continue
        if mtime < cutoff:
            shutil.rmtree(proj_dir, ignore_errors=True)
            if owner_id:
                try:
                    storage.delete_project_objects(qdb, root, str(owner_id), str(pid))
                except Exception:
                    pass
            try:
                queue_worker.delete_project_jobs(qdb, str(pid))
            except Exception:
                pass
            with closing(sqlite3.connect(qdb, timeout=30.0)) as c, c:
                c.execute('DELETE FROM jobs WHERE id=?', (str(pid),))
                try:
                    c.execute('DELETE FROM exports WHERE project_id=?', (str(pid),))
                except Exception:
                    pass
            deleted += 1
    return deleted


@app.on_event('startup')
def recover_interrupted():
    if accounts.legacy_admin_emails_set():
        logging.getLogger('uvicorn.error').warning(
            'CLIPPER_ADMIN_EMAILS no longer grants admin rights (email addresses are not verified). '
            'Existing admins and owners keep their role; to add an admin, run: clipper-admin promote <email> '
            '(or clipper-admin owner <email> for the platform owner)'
        )
    qdb = db_path()
    if provider_routes.native_enabled():
        try:
            native_stickman.recover(qdb, ROOT)
        except (OSError, sqlite3.Error, native_stickman.Unavailable):
            pass  # Leave stale jobs fail-closed, without blocking unrelated Studio startup.
    try:
        storage.cleanup_expired_temp_files(qdb, ROOT)
    except Exception:
        pass
    try:
        cleanup_expired_projects(qdb, ROOT)
    except Exception:
        pass
    try:
        creative_video.cleanup_expired(qdb, ROOT, default_days=max(1, int(os.environ.get('CLIPPER_RETENTION_DAYS') or 90)))
    except Exception:
        pass
    if provider_routes.native_enabled():
        try:
            faceless.recover_soundtrack_inputs(qdb, ROOT)
        except Exception:
            logging.getLogger('uvicorn.error').warning('Could not complete local soundtrack input recovery')
    recovered_set: set[str] = set()
    try:
        def _resubmit(item: dict):
            pid = item.get('project_id')
            if not pid:
                return
            if str(item.get('job_type') or '').startswith('openmotion_'):
                _submit_openmotion_job(item)
                return
            req = json.loads((ROOT / pid / 'request.json').read_text())
            pool.submit(
                process, pid, req.get('words'), req.get('query', ''),
                req.get('language'), req.get('target_length', 'auto'),
                bool(req.get('auto_edit')), item['id'],
            )
            recovered_set.add(pid)
        queue_worker.recover_interrupted_jobs(qdb, _resubmit)
    except Exception:
        pass
    with closing(db()) as c:
        ids = [r[0] for r in c.execute("SELECT id FROM jobs WHERE status IN ('queued','processing')")]
    for id in ids:
        if id in recovered_set:
            continue
        try:
            req = json.loads((ROOT / id / 'request.json').read_text())
            pool.submit(
                process, id, req.get('words'), req.get('query', ''),
                req.get('language'), req.get('target_length', 'auto'),
                bool(req.get('auto_edit')), id,
            )
        except Exception:
            state(id, 'failed', 'Recovery metadata unavailable')
    publishing.start_scheduler_worker(db_path, poll_interval=5.0)
    social.start_social_worker(db_path, lambda: ROOT, poll_interval=10.0)
    # Legacy generation jobs are preserved but no longer automatically
    # resumed by the API. Only explicitly started, bounded native jobs run.


@app.on_event('shutdown')
def stop_background_workers():
    publishing.stop_scheduler_worker()
    social.stop_social_worker()


from clipper.editor import Timeline, timeline_spec, export_timeline


@app.get('/projects/{id}/editor-assets')
def editor_asset_list(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    return {'assets': editor_assets.list_assets(ROOT / id, id)}


@app.post('/projects/{id}/editor-assets', status_code=201)
async def editor_asset_upload(
    id: str, file: UploadFile = File(...), kind: Literal['video','audio'] = Form(...),
    account: dict = Depends(current_account),
):
    if job(id, account['id'], require_write=True)['status'] != 'complete':
        raise HTTPException(409, 'Project must be ready before importing timeline media')
    try:
        return await run_in_threadpool(editor_assets.import_asset, ROOT / id, id,
                                       file.file, file.filename or 'media', kind)
    finally:
        await file.close()


@app.get('/projects/{id}/editor-assets/{asset_id}/media')
def editor_asset_media(id: str, asset_id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    item = editor_assets.get_asset(ROOT / id, asset_id)
    return FileResponse(item['preview_path'], media_type='video/mp4' if item['kind']=='video' else 'audio/mp4',
                        headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})


@app.post('/projects/{id}/clips/{index}/timeline')
def timeline_edit(id: str, index: int, timeline: Timeline, account: dict = Depends(current_account)):
    if timeline.reframe and timeline.reframe.mode == 'gaming_split':
        raise HTTPException(422, 'Save Gaming Split as a source revision before adding it to a timeline.')
    auth.enforce_resolution(account, timeline.resolution)
    originals = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(originals):
        raise HTTPException(404, 'Clip not found')
    p = ROOT / id
    enhanced = editor_media.requested(timeline)
    if enhanced and not editor_assets.ready():
        raise HTTPException(503, 'Studio media timeline is not available on this engine')
    assets: dict = {}
    if enhanced:
        for segment in timeline.segments:
            if segment.asset_id:
                assets[segment.asset_id] = editor_assets.get_asset(p, segment.asset_id, kind='video')
        for track in timeline.audio_tracks:
            assets[track.asset_id] = editor_assets.get_asset(p, track.asset_id, kind='audio')
    inspect_source(p / 'source.mp4', originals[index - 1])
    clip_src = originals[index - 1] if timeline.words or timeline.caption_cues is not None else _apply_caption_override(p, originals[index - 1], index)
    spec = timeline_spec(clip_src, timeline, assets=assets)
    _attach_logo(spec, account['id'])
    rev = uuid.uuid4().hex
    out = p / f'edit-{rev}.mp4'
    tmp_out = p / f'.edit-{rev}.tmp.mp4'
    final_json = p / f'edit-{rev}.json'
    tmp_json = p / f'.edit-{rev}.tmp.json'
    try:
        export_timeline(p / 'source.mp4', spec, tmp_out, assets=assets)
        _finish_render(tmp_out, spec, account['id'])
        draft = timeline.model_dump()
        if not enhanced:
            # Existing revisions retain the prior source-only editor draft shape.
            draft.pop('audio_tracks', None)
            draft['segments'] = [{'start': segment.start, 'end': segment.end} for segment in timeline.segments]
        stored = dict(spec, index=index, editor_draft=draft)
        stored.pop('logo_path', None)
        encoders = [part.get('encoder') for part in stored.get('parts', []) if part.get('encoder')]
        if encoders:
            stored['encoder'] = encoders[0]
        for part in stored.get('parts', []):
            part.pop('tracking', None)
            part.pop('logo_path', None)
        # Revisions are visible only after complete video + metadata are committed.
        tmp_json.write_text(json.dumps(stored), encoding='utf-8')
        tmp_out.replace(out)
        tmp_json.replace(final_json)
    except HTTPException:
        for file in (tmp_out, tmp_json, out, final_json):
            file.unlink(missing_ok=True)
        raise
    except Exception:
        for file in (tmp_out, tmp_json, out, final_json):
            file.unlink(missing_ok=True)
        raise HTTPException(500, 'Render failed')
    resp = {'revision': rev, 'download': f'/projects/{id}/edits/{rev}/download', **policy_fields(stored)}
    if stored.get('encoder'):
        resp['encoder'] = stored['encoder']
    if enhanced:
        resp['duration'] = stored['duration']
    return resp


@app.get('/projects/{id}/revisions')
def revisions(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    result = []
    for p in sorted((ROOT / id).glob('edit-*.json'), key=lambda p: p.stat().st_mtime, reverse=True):
        rev = p.stem[5:]
        if p.with_suffix('.mp4').is_file():
            result.append({'revision': rev, 'spec': json.loads(p.read_text()), 'download': f'/projects/{id}/edits/{rev}/download'})
    return result


from clipper.publishing import Plan, copy_suggestion, create as plan_create, list_plans, cancel


@app.get('/projects/{id}/clips/{index}/social-copy')
def social_copy(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    return copy_suggestion(items[index - 1]['words'])


@app.post('/projects/{id}/clips/{index}/publishing', status_code=201)
def plan_post(id: str, index: int, plan: Plan, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'publishing')
    if not 1 <= index <= len(clip_list(id, account['id'], require_write=True)):
        raise HTTPException(404, 'Clip not found')
    try:
        return {'id': plan_create(db_path(), id, index, plan, owner=account['id']), 'status': 'planned'}
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.get('/publishing')
def publishing_list(account: dict = Depends(current_account)):
    return list_plans(db_path(), owner=account['id'])


@app.delete('/publishing/{id}')
def publishing_cancel(id: str, account: dict = Depends(current_account)):
    if not cancel(db_path(), id, owner=account['id']):
        raise HTTPException(404, 'No cancellable plan')
    return {'status': 'cancelled'}


from clipper import brandkit
from clipper.fcpxml import build_fcpxml
from clipper.editor import Segment


class XmlExportRequest(BaseModel):
    segments: list[Segment] = Field(default_factory=list, max_length=20)
    ratio: str = '9:16'
    fps: int = Field(default=30, ge=24, le=60)


def _xml_response(id: str, index: int, account: dict, segments=None, ratio: str = '9:16', fps: int = 30):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    clip = items[index - 1]
    source = ROOT / id / 'source.mp4'
    if not source.is_file():
        raise HTTPException(404, 'Source media missing')
    from clipper.editor import resolve_dimensions
    width, height = resolve_dimensions(ratio if ratio in ('9:16', '1:1', '16:9', '4:5') else '9:16')
    parts = None
    if segments:
        if any(s.asset_id or s.speed != 1 or s.audio_gain_db != 0 or s.audio_muted for s in segments):
            raise HTTPException(422, 'XML export supports only the original source timeline. Export this enhanced sequence as MP4.')
        parts = [(s.start, s.end) for s in segments]
    xml = build_fcpxml(
        source=source,
        name=f'CLIPPER {id[:8]} clip {index}',
        start=float(clip['start']),
        end=float(clip['end']),
        width=width,
        height=height,
        fps=fps,
        segments=parts,
    )
    filename = f'clipper-{id[:8]}-clip-{index}.xml'
    return Response(content=xml, media_type='application/xml', headers={'Content-Disposition': f'attachment; filename="{filename}"'})


@app.get('/projects/{id}/clips/{index}/export-xml')
def export_xml(id: str, index: int, ratio: str = '9:16', account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'export_xml')
    return _xml_response(id, index, account, ratio=ratio)


@app.post('/projects/{id}/clips/{index}/export-xml')
def export_xml_timeline(id: str, index: int, body: XmlExportRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'export_xml')
    return _xml_response(id, index, account, segments=body.segments, ratio=body.ratio, fps=body.fps)


@app.get('/projects/{id}/poster')
def project_poster(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    src = ROOT / id / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source media missing')
    dest = ROOT / id / 'poster.jpg'
    if not dest.is_file():
        ff = media_env.ffmpeg_bin()
        try:
            subprocess.run(
                [ff, '-v', 'error', '-y', '-ss', '0.4', '-i', str(src), '-frames:v', '1', '-q:v', '3', str(dest)],
                check=True, timeout=30,
            )
        except Exception:
            raise HTTPException(500, 'Poster frame could not be extracted')
    if not dest.is_file():
        raise HTTPException(404, 'Poster unavailable')
    return FileResponse(dest, media_type='image/jpeg', filename='poster.jpg')


@app.get('/api/brand-kit')
def brand_kit_get(account: dict = Depends(current_account)):
    return brandkit.load_kit(ROOT, account['id'])


@app.put('/api/brand-kit')
def brand_kit_put(payload: dict, account: dict = Depends(current_account)):
    try:
        return brandkit.save_kit(ROOT, account['id'], payload)
    except Exception as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/brand-kit/assets/{kind}')
async def brand_kit_upload(kind: str, file: UploadFile = File(...), account: dict = Depends(current_account)):
    data = await file.read()
    try:
        return brandkit.store_asset(ROOT, account['id'], kind, file.filename or f'{kind}.bin', data)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.get('/api/brand-kit/assets/{kind}')
def brand_kit_asset(kind: str, account: dict = Depends(current_account)):
    try:
        path = brandkit.asset_file(ROOT, account['id'], kind)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if path is None:
        raise HTTPException(404, f'No {kind} asset uploaded')
    media = {
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.mov': 'video/quicktime',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.aac': 'audio/aac',
    }.get(path.suffix.lower(), 'application/octet-stream')
    return FileResponse(path, media_type=media, filename=path.name)


@app.delete('/api/brand-kit/assets/{kind}')
def brand_kit_delete_asset(kind: str, account: dict = Depends(current_account)):
    try:
        return brandkit.delete_asset(ROOT, account['id'], kind)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


# =============================================================================
# Wave A Endpoints: API Keys & Webhooks, Thumbnails, B-Roll Library,
# Captions (SRT/VTT/Override), Enhance Speech, ClipAnything Search, Catalog FTS5
# =============================================================================


class ApiKeyCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    scopes: list[str] = Field(default_factory=lambda: ['read', 'write'], max_length=10)


class ThumbnailGenerateRequest(BaseModel):
    headline: str = Field(default='', max_length=140)
    aspect_ratio: Literal['16:9', '9:16', '1:1'] = '16:9'
    count: int = Field(default=3, ge=1, le=6)
    use_brand_kit: bool = True


class CaptionSegment(BaseModel):
    start: float = Field(ge=0.0)
    end: float = Field(gt=0.0)
    text: str = Field(min_length=1, max_length=500)


class CaptionsUpdateRequest(BaseModel):
    segments: list[CaptionSegment] = Field(min_length=1, max_length=500)


class ProjectSearchRequest(BaseModel):
    query: str = Field(default='', max_length=1000)
    limit: int = Field(default=5, ge=1, le=20)
    min_duration: float = Field(default=2.0, ge=0.5, le=60.0)
    max_duration: float = Field(default=60.0, ge=1.0, le=180.0)


def _clip_caption_segments(project_dir: Path, clip: dict, index: int) -> list[dict]:
    override = project_dir / f'captions-{index}.json'
    if override.is_file():
        try:
            data = json.loads(override.read_text())
            segs = data.get('segments')
            if isinstance(segs, list) and segs:
                return segs
        except Exception:
            pass
    return branding.words_to_segments(clip.get('words') or [], base_start=float(clip.get('start', 0.0)))


def _apply_caption_override(project_dir: Path, clip: dict, index: int) -> dict:
    inspect_source(project_dir / 'source.mp4', clip)  # Legacy projects: use original, not edited words.
    override = project_dir / f'captions-{index}.json'
    if not override.is_file():
        return clip
    try:
        segs = json.loads(override.read_text()).get('segments') or []
    except Exception:
        return clip
    if not segs:
        return clip
    base = float(clip.get('start', 0.0))
    new_words = []
    for seg in segs:
        s = base + float(seg['start'])
        e = base + float(seg['end'])
        tokens = str(seg['text']).strip().split()
        if not tokens:
            continue
        step = max(0.05, (e - s) / len(tokens))
        for i, tok in enumerate(tokens):
            ws = s + i * step
            we = min(e, ws + step) if i + 1 < len(tokens) else max(ws + 0.05, e)
            new_words.append({'start': round(ws, 3), 'end': round(we, 3), 'text': tok})
    updated = dict(clip)
    if new_words:
        updated['words'] = new_words
    return updated


# --- 1. API Keys & Webhooks ---

remote_mcp.install(app, db_path=db_path, cookie=COOKIE, client_ip=_client_ip)
social_api.install(app, db_path=db_path, root_dir=lambda: ROOT, current_account=current_account, clip_list=clip_list)


@app.get('/api/keys')
def api_keys_list(account: dict = Depends(current_account)):
    return {'keys': api_keys.list_keys(db_path(), account['id'])}


@app.post('/api/keys', status_code=201)
def api_keys_create(body: ApiKeyCreateRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'api_keys')
    try:
        created = api_keys.create_key(db_path(), account['id'], body.name, body.scopes)
        try:
            teams.log_audit(db_path(), account['id'], 'api_key.created', 'api_key', created['id'], {'name': body.name, 'scopes': created['scopes']})
        except Exception:
            pass
        return created
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.delete('/api/keys/{key_id}')
def api_keys_revoke(key_id: str, account: dict = Depends(current_account)):
    if not api_keys.revoke_key(db_path(), account['id'], key_id):
        raise HTTPException(404, 'API key not found or already revoked')
    try:
        teams.log_audit(db_path(), account['id'], 'api_key.revoked', 'api_key', key_id, {})
    except Exception:
        pass
    return {'id': key_id, 'revoked': True}


@app.get('/api/webhooks')
def webhooks_list(account: dict = Depends(current_account)):
    return {'webhooks': api_keys.list_webhooks(db_path(), account['id'])}


@app.post('/api/webhooks', status_code=201)
def webhooks_create(account: dict = Depends(current_account)):
    # No request body or signing secret is accepted or stored.
    raise HTTPException(403, api_keys.WEBHOOKS_PAUSED)


@app.delete('/api/webhooks/{webhook_id}')
def webhooks_delete(webhook_id: str, account: dict = Depends(current_account)):
    if not api_keys.delete_webhook(db_path(), account['id'], webhook_id):
        raise HTTPException(404, 'Webhook not found')
    try:
        teams.log_audit(db_path(), account['id'], 'webhook.deleted', 'webhook', webhook_id, {})
    except Exception:
        pass
    return {'id': webhook_id, 'deleted': True}


@app.post('/api/webhooks/{webhook_id}/test')
def webhooks_test(webhook_id: str, account: dict = Depends(current_account)):
    # Do not fetch a subscription (even for owners) or attempt delivery.
    raise HTTPException(403, api_keys.WEBHOOKS_PAUSED)


# --- 2. Thumbnail Generator ---

@app.post('/projects/{id}/clips/{index}/thumbnails', status_code=201)
def generate_clip_thumbnails(
    id: str,
    index: int,
    body: ThumbnailGenerateRequest = ThumbnailGenerateRequest(),
    account: dict = Depends(current_account),
):
    auth.enforce_feature(account, 'thumbnails')
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    pdir = ROOT / id
    src = pdir / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source video missing')
    kit = brandkit.load_kit(ROOT, account['id']) if body.use_brand_kit else None
    logo = brandkit.asset_file(ROOT, account['id'], 'logo') if body.use_brand_kit else None
    try:
        created = thumbnails.generate_thumbnails(
            id,
            pdir,
            src,
            items[index - 1],
            index,
            headline=body.headline,
            aspect_ratio=body.aspect_ratio,
            count=body.count,
            brand_kit=kit,
            logo_path=logo,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except Exception as exc:
        raise HTTPException(500, _public_error_message(exc, default='Thumbnail generation failed. Please try again.', context='api_render'))
    return {'thumbnails': created}


@app.get('/projects/{id}/clips/{index}/thumbnails')
def list_clip_thumbnails(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    return {'thumbnails': thumbnails.list_thumbnails(ROOT / id, clip_index=index)}


@app.get('/projects/{id}/thumbnails/{thumb_id}')
def get_project_thumbnail(id: str, thumb_id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    p = thumbnails.get_thumbnail_file(ROOT / id, thumb_id)
    if p is None:
        raise HTTPException(404, 'Thumbnail not found')
    return FileResponse(p, media_type='image/png', filename=f'{thumb_id}.png')


# --- 3. AI B-Roll Asset Library & Suggestions ---

@app.get('/api/brand-kit/broll')
def broll_library_list(account: dict = Depends(current_account)):
    return {'assets': brandkit.list_broll_assets(ROOT, account['id'])}


@app.post('/api/brand-kit/broll', status_code=201)
async def broll_library_upload(
    file: UploadFile = File(...),
    tags: str = Form(''),
    account: dict = Depends(current_account),
):
    auth.enforce_feature(account, 'broll')
    data = await file.read()
    try:
        return brandkit.add_broll_asset(ROOT, account['id'], file.filename or 'broll.mp4', data, tags=tags)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.delete('/api/brand-kit/broll/{asset_id}')
def broll_library_delete(asset_id: str, account: dict = Depends(current_account)):
    if not brandkit.delete_broll_asset(ROOT, account['id'], asset_id):
        raise HTTPException(404, 'B-roll asset not found')
    return {'id': asset_id, 'deleted': True}


@app.get('/projects/{id}/clips/{index}/broll-suggestions')
def clip_broll_suggestions(id: str, index: int, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'broll')
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    assets = brandkit.list_broll_assets(ROOT, account['id'])
    suggestions = branding.suggest_broll_ranges(items[index - 1], assets)
    return {'clip_index': index, 'suggestions': suggestions}


# --- 4. Animated Captions (SRT, VTT, Override) ---


@app.post('/projects/{id}/clips/{index}/caption-preview')
def prepare_clip_caption_preview(id: str, index: int, account: dict = Depends(current_account)):
    from clipper import caption_preview
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    try:
        caption_preview.prepare_preview(ROOT / id, items[index - 1], index)
    except FileNotFoundError:
        raise HTTPException(404, 'Source video unavailable')
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except subprocess.TimeoutExpired:
        raise HTTPException(503, 'Caption preview timed out. Retry or use the caption draft list.')
    except RuntimeError as exc:
        if str(exc).startswith('Another caption preview'):
            raise HTTPException(409, 'Another caption preview is being prepared. Try again shortly.')
        raise HTTPException(503, 'Caption preview unavailable. Retry or use the caption draft list.')
    except Exception:
        raise HTTPException(503, 'Caption preview unavailable. Retry or use the caption draft list.')
    return {'download': f'/projects/{id}/clips/{index}/caption-preview'}


@app.get('/projects/{id}/clips/{index}/caption-preview')
def download_clip_caption_preview(id: str, index: int, account: dict = Depends(current_account)):
    from clipper import caption_preview
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    try:
        path = caption_preview.preview_path(ROOT / id, items[index - 1], index)
    except (ValueError, FileNotFoundError, OSError):
        raise HTTPException(404, 'Caption preview unavailable')
    if not path.is_file():
        raise HTTPException(404, 'Prepare the caption preview first')
    return FileResponse(path, media_type='video/mp4', headers={'Cache-Control': 'private, no-store'})


def _revision_caption_segments(id: str, rev: str, owner: str) -> list[dict]:
    from clipper.caption_cues import subtitle_caption_text
    job(id, owner)
    if not re.fullmatch(r'[a-f0-9]{32}', rev):
        raise HTTPException(404, 'Revision not found')
    path = ROOT / id / f'edit-{rev}.json'
    if not path.is_file() or not path.with_suffix('.mp4').is_file():
        raise HTTPException(404, 'Revision not found')
    try:
        segments = json.loads(path.read_text(encoding='utf-8')).get('caption_output')
        if not isinstance(segments, list):
            raise HTTPException(404, 'Render this revision again to export its edited captions')
        return [dict(start=seg['start'], end=seg['end'], text=subtitle_caption_text(seg['text'])) for seg in segments]
    except HTTPException:
        raise
    except (ValueError, KeyError, TypeError, OSError):
        raise HTTPException(404, 'Revision caption file unavailable')


@app.get('/projects/{id}/edits/{rev}/captions.srt')
def export_revision_captions_srt(id: str, rev: str, account: dict = Depends(current_account)):
    content = branding.format_srt(_revision_caption_segments(id, rev, account['id']))
    return Response(content=content, media_type='application/x-subrip', headers={'Cache-Control': 'private, no-store'})


@app.get('/projects/{id}/edits/{rev}/captions.vtt')
def export_revision_captions_vtt(id: str, rev: str, account: dict = Depends(current_account)):
    content = branding.format_vtt(_revision_caption_segments(id, rev, account['id']))
    return Response(content=content, media_type='text/vtt', headers={'Cache-Control': 'private, no-store'})


@app.get('/projects/{id}/clips/{index}/captions.srt')
def export_captions_srt(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    segs = _clip_caption_segments(ROOT / id, items[index - 1], index)
    content = branding.format_srt(segs)
    return Response(content=content, media_type='application/x-subrip')


@app.get('/projects/{id}/clips/{index}/captions.vtt')
def export_captions_vtt(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    segs = _clip_caption_segments(ROOT / id, items[index - 1], index)
    content = branding.format_vtt(segs)
    return Response(content=content, media_type='text/vtt')


@app.put('/projects/{id}/clips/{index}/captions')
def update_clip_captions(id: str, index: int, body: CaptionsUpdateRequest, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    segs = []
    for seg in body.segments:
        if seg.end <= seg.start:
            raise HTTPException(422, 'Each caption segment must have end > start')
        segs.append({'start': round(seg.start, 3), 'end': round(seg.end, 3), 'text': seg.text.strip()})
    pdir = ROOT / id
    (pdir / f'captions-{index}.json').write_text(json.dumps({'segments': segs}, indent=2))
    try:
        catalog.index_project(db_path(), ROOT, id, _owner_of(id))
    except Exception:
        pass
    return {'clip_index': index, 'segments': segs}


# --- 5. Enhance Speech Standalone ---

@app.post('/projects/{id}/clips/{index}/enhance-speech')
def enhance_clip_speech_endpoint(id: str, index: int, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'enhance_speech')
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    clip = items[index - 1]
    pdir = ROOT / id
    src = pdir / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source video missing')
    out_path = pdir / f'clip-{index}-enhanced.mp4'
    try:
        stats = audio_ops.enhance_clip_speech(src, float(clip['start']), float(clip['end']), out_path)
    except Exception as exc:
        out_path.unlink(missing_ok=True)
        raise HTTPException(500, _public_error_message(exc, default='Speech enhancement failed. Please try again.', context='api_render'))
    result = {
        'clip_index': index,
        'filter_chain': stats['filter_chain'],
        'duration': stats['duration'],
        'before': stats['before'],
        'after': stats['after'],
        'download': f'/projects/{id}/clips/{index}/enhance-speech/download',
    }
    (pdir / f'clip-{index}-enhanced.json').write_text(json.dumps(result, indent=2))
    return result


@app.get('/projects/{id}/clips/{index}/enhance-speech/download')
def download_enhanced_speech(id: str, index: int, account: dict = Depends(current_account)):
    job(id, account['id'])
    p = ROOT / id / f'clip-{index}-enhanced.mp4'
    if not p.is_file():
        raise HTTPException(404, 'Enhanced clip not found')
    return FileResponse(p, media_type='video/mp4', filename=f'clip-{index}-enhanced.mp4')


# --- 6. ClipAnything Re-Query & Visual Frame Indexing ---

@app.post('/projects/{id}/search')
def search_project_clips(id: str, body: ProjectSearchRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'catalog_search')
    job(id, account['id'])
    pdir = ROOT / id
    if not (pdir / 'source.mp4').is_file():
        raise HTTPException(404, 'Source video missing')
    try:
        result = visual_index.search_project(
            pdir,
            body.query,
            limit=body.limit,
            min_duration=body.min_duration,
            max_duration=body.max_duration,
        )
    except Exception as exc:
        raise HTTPException(500, f'Project search failed: {str(exc)[:180]}')
    try:
        catalog.index_project(db_path(), ROOT, id, _owner_of(id))
    except Exception:
        pass
    return result


# --- 7. Catalog & Archive Search (FTS5) ---

@app.get('/api/catalog/search')
def catalog_search(
    q: str = '',
    project_id: str | None = None,
    has_face: bool | None = None,
    limit: int = 50,
    account: dict = Depends(current_account),
):
    auth.enforce_feature(account, 'catalog_search')
    results = catalog.search_catalog(
        db_path(),
        ROOT,
        account['id'],
        q=q,
        project_id=project_id,
        has_face=has_face,
        limit=limit,
    )
    return {'query': q, 'count': len(results), 'results': results}


# =============================================================================
# Wave B Endpoints: AI Producer & Comments, Team Workspaces/RBAC/Audit Logs,
# AI Video Dubbing, Inspiration Gallery, Social Scheduler Dispatch & Bundle
# =============================================================================


class ProduceRequest(BaseModel):
    max_clips: int = Field(default=3, ge=1, le=10)
    aspect_ratio: Literal['9:16', '16:9', '1:1', '4:5'] = '9:16'
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None
    caption_style: str | None = None
    apply_style_profile: dict | None = None
    render: bool = False


class CommentCreateRequest(BaseModel):
    timestamp_sec: float = Field(default=0.0, ge=0.0)
    x: float = Field(default=0.5, ge=0.0, le=1.0)
    y: float = Field(default=0.5, ge=0.0, le=1.0)
    instruction: str = Field(min_length=1, max_length=500)


class CommentPatchRequest(BaseModel):
    comment_id: str | None = None
    instruction: str | None = Field(default=None, min_length=1, max_length=500)
    status: Literal['open', 'resolved', 'dismissed'] | None = None
    timestamp_sec: float | None = Field(default=None, ge=0.0)


class CommentApplyRequest(BaseModel):
    comment_ids: list[str] = Field(default_factory=list, max_length=50)


class TeamCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class TeamMemberAddRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    role: Literal['admin', 'editor', 'viewer'] = 'editor'


class DubRequest(BaseModel):
    target_language: str = Field(min_length=2, max_length=32)
    translated_text: str | None = Field(default=None, max_length=5000)
    voice: str = Field(default='slt', max_length=32)
    duck_original_db: float = Field(default=-18.0, ge=-80.0, le=0.0)
    burn_captions: bool = False


class VoiceSpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=voice_studio.MAX_TEXT)
    voice: str = Field(min_length=6, max_length=80)
    rate: int = Field(default=0, ge=-50, le=100)
    pitch: int = Field(default=0, ge=-50, le=50)


class NarrateRequest(BaseModel):
    lines: list[Annotated[str, Field(min_length=1, max_length=600)]] = Field(min_length=1, max_length=voice_studio.MAX_LINES)
    voice: str = Field(min_length=6, max_length=80)
    rate: int = Field(default=0, ge=-50, le=100)
    pitch: int = Field(default=0, ge=-50, le=50)


class CaptionTranslateRequest(BaseModel):
    language: str = Field(min_length=2, max_length=8)
    segments: list[CaptionSegment] = Field(min_length=1, max_length=caption_translate.MAX_SEGMENTS)


class GalleryPublishRequest(BaseModel):
    project_id: str = Field(min_length=32, max_length=32)
    clip_index: int = Field(ge=1, le=50)
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default='', max_length=300)
    category: str = Field(default='workspace', max_length=40)
    aspect_ratio: Literal['9:16', '16:9', '1:1', '4:5'] = '9:16'
    preset: dict | None = None


# --- 1. AI Producer, Reference Style & Pinned Comments ---

@app.post('/projects/{id}/produce')
def produce_project_clips(id: str, body: ProduceRequest = ProduceRequest(), account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'ai_producer')
    if body.resolution:
        auth.enforce_resolution(account, body.resolution)
    info = job(id, account['id'], require_write=True)
    clips = clip_list(id, account['id'], require_write=True)
    pdir = ROOT / id
    style_profile = body.apply_style_profile
    if style_profile is None and (pdir / 'reference_style.json').is_file():
        try:
            style_profile = json.loads((pdir / 'reference_style.json').read_text())
        except Exception:
            style_profile = None
    kit = brandkit.load_kit(ROOT, account['id'])
    broll_assets = brandkit.list_broll_assets(ROOT, account['id'])
    plan = producer.build_producer_plan(
        clips,
        max_clips=body.max_clips,
        aspect_ratio=body.aspect_ratio,
        resolution=body.resolution,
        caption_style=body.caption_style,
        style_profile=style_profile,
        broll_assets=broll_assets,
        brand_kit=kit,
    )
    rendered_revisions: list[dict] = []
    if body.render:
        for item in plan['items']:
            cidx = int(item['clip_index'])
            ed = Edit(**item['edit_spec'])
            clip_src = _apply_caption_override(pdir, clips[cidx - 1], cidx)
            spec = prepare(clip_src, ed)
            _attach_logo(spec, account['id'])
            rev = uuid.uuid4().hex
            out = pdir / f'edit-{rev}.mp4'
            try:
                export(pdir / 'source.mp4', spec, out)
                _finish_render(out, spec, account['id'])
            except Exception as exc:
                out.unlink(missing_ok=True)
                raise HTTPException(500, _public_error_message(exc, default='Producer render failed. Please try again.', context='api_render'))
            stored = dict(spec, index=cidx)
            stored.pop('tracking', None)
            stored.pop('logo_path', None)
            (pdir / f'edit-{rev}.json').write_text(json.dumps(stored))
            item['revision'] = rev
            item['download'] = f'/projects/{id}/edits/{rev}/download'
            rendered_revisions.append({'clip_index': cidx, 'revision': rev, 'download': item['download'], 'resolution': ed.resolution or '720p'})
        try:
            teams.log_audit(db_path(), account['id'], 'project.produced', 'project', id, {'rendered': len(rendered_revisions)}, team_id=info.get('team_id'))
        except Exception:
            pass
    plan['rendered_revisions'] = rendered_revisions
    (pdir / 'producer_plan.json').write_text(json.dumps(plan, indent=2))
    return plan


@app.post('/projects/{id}/reference-style')
async def extract_project_reference_style(
    id: str,
    request: Request,
    file: UploadFile | None = File(None),
    clip_index: int | None = Form(None),
    account: dict = Depends(current_account),
):
    auth.enforce_feature(account, 'ai_producer')
    job(id, account['id'], require_write=True)
    pdir = ROOT / id

    # Also allow JSON body with {"clip_index": N}
    if file is None and clip_index is None:
        ctype = (request.headers.get('content-type') or '').lower()
        if 'application/json' in ctype:
            try:
                jbody = await request.json()
                if isinstance(jbody, dict) and jbody.get('clip_index') is not None:
                    clip_index = int(jbody['clip_index'])
            except Exception:
                pass

    if file is not None:
        data = await file.read()
        if not data:
            raise HTTPException(422, 'Empty reference clip')
        with tempfile.TemporaryDirectory(dir=pdir) as tmpdir:
            ref_path = Path(tmpdir) / (Path(file.filename or 'ref.mp4').name)
            ref_path.write_bytes(data)
            try:
                profile = producer.extract_reference_style(ref_path)
            except Exception as exc:
                raise HTTPException(500, f'Reference style extraction failed: {str(exc)[:180]}')
    elif clip_index is not None:
        items = clip_list(id, account['id'], require_write=True)
        if not 1 <= clip_index <= len(items):
            raise HTTPException(404, 'Clip not found')
        clip = items[clip_index - 1]
        src = pdir / 'source.mp4'
        if not src.is_file():
            raise HTTPException(404, 'Source video missing')
        try:
            profile = producer.extract_reference_style(src, start=float(clip['start']), end=float(clip['end']))
        except Exception as exc:
            raise HTTPException(500, f'Reference style extraction failed: {str(exc)[:180]}')
    else:
        raise HTTPException(422, 'Provide either a reference video file or clip_index')

    (pdir / 'reference_style.json').write_text(json.dumps(profile, indent=2))
    return profile


@app.get('/projects/{id}/clips/{index}/comments')
def list_clip_comments(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    return {'comments': producer.list_comments(db_path(), id, index)}


@app.post('/projects/{id}/clips/{index}/comments', status_code=201)
def create_clip_comment(id: str, index: int, body: CommentCreateRequest, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    try:
        return producer.create_comment(
            db_path(),
            id,
            index,
            account['id'],
            timestamp_sec=body.timestamp_sec,
            x=body.x,
            y=body.y,
            instruction=body.instruction,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.patch('/projects/{id}/clips/{index}/comments/{comment_id}')
def patch_clip_comment(id: str, index: int, comment_id: str, body: CommentPatchRequest, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    try:
        updated = producer.update_comment(
            db_path(),
            id,
            index,
            comment_id,
            instruction=body.instruction,
            status=body.status,
            timestamp_sec=body.timestamp_sec,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not updated:
        raise HTTPException(404, 'Comment not found')
    return updated


@app.patch('/projects/{id}/clips/{index}/comments')
def patch_clip_comment_by_body(id: str, index: int, body: CommentPatchRequest, account: dict = Depends(current_account)):
    if not body.comment_id:
        raise HTTPException(422, 'comment_id is required')
    return patch_clip_comment(id, index, body.comment_id, body, account=account)


@app.post('/projects/{id}/clips/{index}/comments/apply')
def apply_clip_comments(
    id: str,
    index: int,
    body: CommentApplyRequest = CommentApplyRequest(),
    account: dict = Depends(current_account),
):
    info = job(id, account['id'], require_write=True)
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    all_comments = producer.list_comments(db_path(), id, index)
    if body.comment_ids:
        target_ids = set(body.comment_ids)
        selected = [c for c in all_comments if c['id'] in target_ids and c['status'] == 'open']
    else:
        selected = [c for c in all_comments if c['status'] == 'open']
    if not selected:
        raise HTTPException(422, 'No open comments to apply')

    clip_src = _apply_caption_override(ROOT / id, items[index - 1], index)
    edit_payload, applied_actions = producer.parse_comment_instructions(selected, clip_src)
    ed = Edit(**edit_payload)
    spec = prepare(clip_src, ed)
    _attach_logo(spec, account['id'])
    rev = uuid.uuid4().hex
    pdir = ROOT / id
    out = pdir / f'edit-{rev}.mp4'
    try:
        export(pdir / 'source.mp4', spec, out)
        _finish_render(out, spec, account['id'])
    except Exception as exc:
        out.unlink(missing_ok=True)
        raise HTTPException(500, _public_error_message(exc, default='Comment revision render failed. Please try again.', context='api_render'))

    stored = dict(spec, index=index, applied_comments=[c['id'] for c in selected], applied_actions=applied_actions)
    stored.pop('tracking', None)
    stored.pop('logo_path', None)
    (pdir / f'edit-{rev}.json').write_text(json.dumps(stored))
    producer.mark_comments_resolved(db_path(), [c['id'] for c in selected], rev)
    try:
        teams.log_audit(db_path(), account['id'], 'comments.applied', 'revision', rev, {'project_id': id, 'clip_index': index, 'actions': applied_actions}, team_id=info.get('team_id'))
    except Exception:
        pass
    return {
        'revision': rev,
        'download': f'/projects/{id}/edits/{rev}/download',
        'applied_comment_ids': [c['id'] for c in selected],
        'applied_actions': applied_actions,
    }


# --- 2. Team Workspaces, RBAC & Audit Logs ---

@app.get('/api/teams')
def api_teams_list(account: dict = Depends(current_account)):
    return {'teams': teams.list_teams(db_path(), account['id'])}


@app.post('/api/teams', status_code=201)
def api_teams_create(body: TeamCreateRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'teams')
    try:
        return teams.create_team(db_path(), account['id'], body.name)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.get('/api/teams/{team_id}/members')
def api_team_members_list(team_id: str, account: dict = Depends(current_account)):
    role = teams.get_member_role(db_path(), team_id, account['id'])
    if not role:
        raise HTTPException(403, 'Not a member of this team')
    return teams.list_members(db_path(), team_id)


@app.post('/api/teams/{team_id}/members', status_code=201)
def api_team_members_add(team_id: str, body: TeamMemberAddRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'teams')
    role = teams.get_member_role(db_path(), team_id, account['id'])
    if role not in teams.ADMIN_ROLES:
        raise HTTPException(403, 'Owner or admin role required to manage members')
    if auth.entitlements_enforced() and not accounts.is_admin_account(account):
        max_seats = auth.entitlements_for_plan(account.get('plan'))['max_team_seats']
        current_m = teams.list_members(db_path(), team_id)
        if len(current_m['members']) + len(current_m['invites']) >= max_seats:
            if accounts.free_mode():
                raise HTTPException(403, f'Team capacity ({max_seats} seats) reached.')
            raise HTTPException(
                403,
                detail={
                    'code': 'upgrade_required',
                    'message': f'Team seat limit ({max_seats}) reached.',
                    'feature': 'teams',
                    'current_plan': accounts.normalize_plan(account.get('plan')),
                    'required_plan': 'business',
                    'upgrade_url': '/pricing',
                },
            )
    try:
        return teams.add_or_invite_member(db_path(), team_id, account['id'], body.email, body.role)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.delete('/api/teams/{team_id}/members/{member_id}')
def api_team_members_remove(team_id: str, member_id: str, account: dict = Depends(current_account)):
    role = teams.get_member_role(db_path(), team_id, account['id'])
    if role not in teams.ADMIN_ROLES:
        raise HTTPException(403, 'Owner or admin role required to remove members')
    try:
        removed = teams.remove_member(db_path(), team_id, account['id'], member_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not removed:
        raise HTTPException(404, 'Member or invite not found')
    return {'id': member_id, 'removed': True}


@app.get('/api/teams/{team_id}/audit-logs')
def api_team_audit_logs(team_id: str, limit: int = 100, account: dict = Depends(current_account)):
    role = teams.get_member_role(db_path(), team_id, account['id'])
    if role not in teams.ADMIN_ROLES:
        raise HTTPException(403, 'Owner or admin role required to view audit logs')
    return {'logs': teams.list_audit_logs(db_path(), team_id, limit=limit)}


# --- 3. AI Video Dubbing ---

@app.post('/projects/{id}/clips/{index}/dub', status_code=201)
def dub_project_clip(id: str, index: int, body: DubRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'dubbing')
    items = clip_list(id, account['id'], require_write=True)
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    pdir = ROOT / id
    src = pdir / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source video missing')
    try:
        return dubbing.dub_clip(
            id,
            pdir,
            src,
            items[index - 1],
            index,
            target_language=body.target_language,
            translated_text=body.translated_text,
            voice=body.voice,
            duck_original_db=body.duck_original_db,
            burn_captions=body.burn_captions,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        msg = str(exc)
        if 'requires Ollama' in msg or 'No local TTS' in msg:
            raise HTTPException(503, msg)
        raise HTTPException(500, msg[:220])


@app.get('/projects/{id}/clips/{index}/dubs')
def list_clip_dubs(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    return {'dubs': dubbing.list_dubs(ROOT / id, clip_index=index)}


@app.get('/projects/{id}/dubs/{dub_id}/download')
def download_project_dub(id: str, dub_id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    p = dubbing.get_dub_file(ROOT / id, dub_id)
    if p is None:
        raise HTTPException(404, 'Dubbed clip not found')
    return FileResponse(p, media_type='video/mp4', filename=f'dub-{dub_id[:8]}.mp4')


# --- Voice Studio (text to speech) ---

@app.get('/api/voice-studio/voices')
def api_voice_studio_voices(refresh: bool = False, account: dict = Depends(current_account)):
    try:
        voices = voice_studio.list_voices(refresh=refresh)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc))
    return {'engine': voice_studio.primary_engine(voices) or 'edge-tts', 'voices': voices, 'max_text': voice_studio.MAX_TEXT}


@app.post('/api/voice-studio/speak')
def api_voice_studio_speak(body: VoiceSpeakRequest, account: dict = Depends(current_account)):
    try:
        audio = voice_studio.synthesize(body.text, body.voice, rate=body.rate, pitch=body.pitch)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except (RuntimeError, subprocess.SubprocessError) as exc:
        raise HTTPException(503, str(exc)[:220])
    return Response(content=audio, media_type='audio/mpeg', headers={'Content-Disposition': 'attachment; filename="clipex-voice.mp3"'})


@app.post('/api/voice-studio/narrate')
def api_voice_studio_narrate(body: NarrateRequest, account: dict = Depends(current_account)):
    try:
        return {'lines': voice_studio.narrate(body.lines, body.voice, rate=body.rate, pitch=body.pitch)}
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)[:220])


# --- 3D films ---

@app.post('/api/films/open-in-editor', status_code=202)
def api_film_open_in_editor(video: UploadFile = File(...), title: str = Form('', max_length=120), account: dict = Depends(current_account)):
    """A finished 3D film becomes an ordinary project, without speech analysis or scoring."""
    clean_title = title.strip() or '3D film'
    return _stage_local_video(video, account=account, words=None, query=clean_title,
                              source_meta={'title': clean_title, 'origin': 'film3d'},
                              caption_mode='source', manual_import_only=True)


# --- Background removal ---

@app.get('/api/cutout/status')
def api_cutout_status(account: dict = Depends(current_account)):
    return cutout.status()


@app.post('/api/cutout/prepare')
def api_cutout_prepare(account: dict = Depends(current_account)):
    return cutout.prepare()


@app.post('/api/cutout')
async def api_cutout(image: UploadFile = File(...), account: dict = Depends(current_account)):
    data = await image.read(cutout.MAX_UPLOAD + 1)
    try:
        png = await run_in_threadpool(cutout.remove_background, data)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except RuntimeError as exc:
        raise HTTPException(409, str(exc))
    return Response(content=png, media_type='image/png', headers={'Content-Disposition': 'attachment; filename="clipex-cutout.png"'})


# --- Creative Studio deterministic photo-to-video exports ---
# Added after same_origin so this exact upload route is bounded before body buffering.
app.add_middleware(creative_video.UploadBodyLimit)
# Outermost header-only guard covers media, auth, and rejected API requests.
app.add_middleware(gateway_security.PrivateResponseCacheControl)

@app.get('/api/creative/video/status')
def api_creative_video_status(account: dict = Depends(current_account)):
    return creative_video.options()


@app.get('/api/creative/video/projects')
def api_creative_video_list(account: dict = Depends(current_account)):
    return {'projects': creative_video.list_projects(db_path(), account['id'])}


@app.post('/api/creative/video/projects', status_code=202)
def api_creative_video_create(
    files: list[UploadFile] = File(...),
    aspect_ratio: str = Form('9:16'),
    motion: str = Form('zoom_in'),
    transition: str = Form('crossfade'),
    fit: str = Form('cover'),
    seconds_per_photo: float = Form(3.0),
    account: dict = Depends(current_account),
):
    return creative_video.create_project(
        db_path(), ROOT, account['id'], [file.file for file in files],
        aspect_ratio=aspect_ratio, motion=motion, transition=transition,
        fit=fit, seconds_per_photo=seconds_per_photo,
    )


@app.get('/api/creative/video/projects/{job_id}')
def api_creative_video_project(job_id: str, account: dict = Depends(current_account)):
    return creative_video.get_project(db_path(), job_id, account['id'])


@app.get('/api/creative/video/projects/{job_id}/media')
def api_creative_video_media(
    job_id: str,
    variant: Literal['output', 'poster'] = 'output',
    download: int = 0,
    account: dict = Depends(current_account),
):
    target = creative_video.resolve_media(db_path(), ROOT, job_id, account['id'], variant)
    mime = 'video/mp4' if variant == 'output' else 'image/jpeg'
    name = f'clipex-photo-video-{job_id[:8]}{target.suffix}'
    return FileResponse(
        target, media_type=mime,
        headers={
            'Content-Disposition': f'{"attachment" if download else "inline"}; filename="{name}"',
            'Cache-Control': 'private, no-store',
            'CDN-Cache-Control': 'no-store',
            'Vercel-CDN-Cache-Control': 'no-store',
        },
    )


@app.post('/api/creative/video/projects/{job_id}/open-in-editor')
def api_creative_video_open_in_editor(job_id: str, account: dict = Depends(current_account)):
    return creative_video.promote_to_editor(db_path(), ROOT, job_id, account['id'])


@app.delete('/api/creative/video/projects/{job_id}')
def api_creative_video_delete(job_id: str, account: dict = Depends(current_account)):
    return creative_video.delete_project(db_path(), ROOT, job_id, account['id'])


# --- Video quick tools (stabilize, slow motion, resize, remove background) ---

@app.get('/api/video-tools/status')
def api_video_tools_status(account: dict = Depends(current_account)):
    return video_tools.status()


@app.get('/api/video-tools/jobs')
def api_video_tools_jobs(account: dict = Depends(current_account)):
    return {'jobs': video_tools.list_jobs(account['id'])}


@app.post('/api/video-tools/jobs', status_code=202)
def api_video_tools_create(
    tool: str = Form(...),
    options: str = Form('{}'),
    video: UploadFile = File(...),
    account: dict = Depends(current_account),
):
    try:
        return video_tools.create_job(account['id'], tool, options, video.filename or '', video.file)
    except video_tools.Busy as exc:
        raise HTTPException(429, str(exc))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except RuntimeError as exc:
        raise HTTPException(409, str(exc))


def _video_tool_call(fn, job_id: str, account: dict):
    try:
        return fn(job_id, account['id'], is_admin=accounts.is_admin_account(account))
    except KeyError:
        raise HTTPException(404, 'That video job was not found. Finished videos are deleted after an hour.')
    except PermissionError:
        raise HTTPException(403, 'Access denied')
    except FileNotFoundError:
        raise HTTPException(404, 'The video is not ready yet')


@app.get('/api/video-tools/jobs/{job_id}')
def api_video_tools_job(job_id: str, account: dict = Depends(current_account)):
    return _video_tool_call(video_tools.get_job, job_id, account)


@app.get('/api/video-tools/jobs/{job_id}/media')
def api_video_tools_media(job_id: str, download: int = 0, account: dict = Depends(current_account)):
    path, filename, media_type = _video_tool_call(video_tools.media, job_id, account)
    return FileResponse(
        path,
        media_type=media_type,
        headers={'Content-Disposition': f'{"attachment" if download else "inline"}; filename="{filename}"'},
    )


@app.delete('/api/video-tools/jobs/{job_id}')
def api_video_tools_cancel(job_id: str, account: dict = Depends(current_account)):
    _video_tool_call(video_tools.cancel, job_id, account)
    return {'ok': True}


# --- Trend research ---

class TrendResearchRequest(BaseModel):
    topic: str = Field(min_length=1, max_length=200)
    focus: Literal['any', 'shorts', 'long'] = 'any'


@app.get('/api/trends/status')
def api_trends_status(account: dict = Depends(current_account)):
    return trends.status()


@app.get('/api/trends/research')
def api_trends_list(account: dict = Depends(current_account)):
    return {'jobs': trends.list_jobs(account['id'])}


@app.post('/api/trends/research', status_code=202)
def api_trends_start(body: TrendResearchRequest, account: dict = Depends(current_account)):
    raise HTTPException(422, ingestion.YOUTUBE_MEDIA_DISABLED)


@app.get('/api/trends/research/{job_id}')
def api_trends_get(job_id: str, account: dict = Depends(current_account)):
    try:
        return trends.get_job(account['id'], job_id)
    except KeyError:
        raise HTTPException(404, 'That research was not found. Results are kept for six hours.')


# --- Caption translation ---

@app.post('/projects/{id}/clips/{index}/captions/translate')
def translate_clip_captions(id: str, index: int, body: CaptionTranslateRequest, poll: int = 0, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    segments = [{'start': seg.start, 'end': seg.end, 'text': seg.text} for seg in body.segments]
    try:
        if poll:
            # Answer within caption_translate.POLL_WAIT seconds; the Studio asks again until it is ready.
            state, result = caption_translate.translate_job(account['id'], f'{id}:{index}', segments, body.language)
            if result is None:
                return JSONResponse(status_code=202, content={'status': state, 'language': body.language})
            translated, engine = result
        else:
            translated, engine = caption_translate.translate_segments(segments, body.language)
    except caption_translate.Busy as exc:
        raise HTTPException(429, str(exc))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)[:220])
    return {'language': body.language, 'engine': engine, 'segments': translated}


# --- 4. Inspiration Gallery ---

@app.get('/api/gallery')
def api_gallery_list(
    aspect_ratio: str | None = None,
    category: str | None = None,
    search: str | None = None,
    account: dict = Depends(current_account),
):
    items = gallery.list_gallery(
        db_path(),
        account['id'],
        aspect_ratio=aspect_ratio,
        category=category,
        search=search,
    )
    return {'items': items}


@app.post('/api/gallery', status_code=201)
def api_gallery_publish(body: GalleryPublishRequest, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'gallery_publish')
    items = clip_list(body.project_id, account['id'])
    if not 1 <= body.clip_index <= len(items):
        raise HTTPException(404, 'Clip not found')
    preset = body.preset
    if not preset:
        kit = brandkit.load_kit(ROOT, account['id'])
        preset = {k: kit[k] for k in brandkit.BrandKit.model_fields if k in kit}
    try:
        return gallery.publish_item(
            db_path(),
            account['id'],
            project_id=body.project_id,
            clip_index=body.clip_index,
            title=body.title,
            description=body.description,
            category=body.category,
            aspect_ratio=body.aspect_ratio,
            preset=preset,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/gallery/{item_id}/apply-template')
def api_gallery_apply_template(item_id: str, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'gallery_publish')
    result = gallery.apply_template(db_path(), ROOT, account['id'], item_id)
    if result is None:
        raise HTTPException(404, 'Gallery item not found')
    return result


class GalleryApplyToClipRequest(BaseModel):
    project_id: str = Field(pattern=r'^[a-f0-9]{32}$')
    clip_index: int = Field(ge=1, le=500)
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None


@app.post('/api/gallery/{item_id}/apply-to-clip')
def api_gallery_apply_to_clip(item_id: str, body: GalleryApplyToClipRequest, account: dict = Depends(current_account)):
    """Render one clip again in a template's caption look and shape, as a new version of the clip."""
    item = gallery.get_item(db_path(), account['id'], item_id)
    if item is None:
        raise HTTPException(404, 'Template not found')
    items = clip_list(body.project_id, account['id'], require_write=True)
    if not 1 <= body.clip_index <= len(items):
        raise HTTPException(404, 'Clip not found')
    kit = brandkit.load_kit(ROOT, account['id'])
    request = gallery.clip_edit_for_template(item, kit, items[body.clip_index - 1])
    if body.resolution:
        request['resolution'] = body.resolution
    try:
        edit = Edit(**request)
    except ValueError as exc:
        raise HTTPException(422, f'This template cannot be applied: {exc}'[:300])
    result = edit_clip(body.project_id, body.clip_index, edit, account)
    return {**result, 'applied_item_id': item['id'], 'applied_title': item['title'], 'ratio': request['ratio']}


# --- 5. Social Scheduler Dispatch & Downloadable Bundle ---

@app.post('/publishing/{id}/dispatch-now')
def publishing_dispatch_now(id: str, account: dict = Depends(current_account)):
    auth.enforce_feature(account, 'publishing')
    plan = publishing.get_plan(db_path(), id, owner=account['id'])
    if plan is None:
        raise HTTPException(404, 'Publishing plan not found')
    items = clip_list(plan['project'], account['id'], require_write=True)
    if not 1 <= int(plan['clip']) <= len(items):
        raise HTTPException(404, 'Clip not found')
    try:
        res = publishing.dispatch_now(db_path(), id, owner=account['id'])
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    if res is None:
        raise HTTPException(404, 'Publishing plan not found')
    return res


@app.get('/publishing/{id}/bundle')
def publishing_bundle(id: str, account: dict = Depends(current_account)):
    plan = publishing.get_plan(db_path(), id, owner=account['id'])
    if plan is None:
        raise HTTPException(404, 'Publishing plan not found')
    items = clip_list(plan['project'], account['id'], require_write=True)
    cidx = int(plan['clip'])
    if not 1 <= cidx <= len(items):
        raise HTTPException(404, 'Clip not found')
    segs = _clip_caption_segments(ROOT / plan['project'], items[cidx - 1], cidx)
    try:
        data = publishing.build_publishing_bundle(ROOT, plan, items[cidx - 1], segs)
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc))
    return StreamingResponse(
        io.BytesIO(data),
        media_type='application/zip',
        headers={'Content-Disposition': f'attachment; filename="publishing-{id[:8]}.zip"'},
    )


# =============================================================================
# Task D: Stripe Billing Endpoints
# =============================================================================

@app.get('/api/billing/status')
def api_billing_status():
    return billing.billing_status(db_path())


@app.get('/api/billing/me')
def api_billing_me(account: dict = Depends(current_account)):
    return billing.billing_me(db_path(), account)


@app.post('/api/billing/checkout')
def api_billing_checkout(body: CheckoutRequest, account: dict = Depends(current_account)):
    return billing.create_checkout_session(db_path(), account, body.plan, body.interval)


@app.post('/api/billing/portal')
def api_billing_portal(account: dict = Depends(current_account)):
    return billing.create_portal_session(db_path(), account)


@app.post('/api/billing/webhook')
async def api_billing_webhook(request: Request):
    raw_body = await request.body()
    sig_header = request.headers.get('stripe-signature')
    return billing.process_webhook(db_path(), raw_body, sig_header)


# =============================================================================
# Local AI Video Generation & Transformation Endpoints
# =============================================================================

@app.get('/api/video-gen/status')
def api_video_gen_status(refresh: int = 0, account: dict = Depends(current_account)):
    return video_gen.probe_video_gen(refresh=bool(refresh))


@app.get('/api/video-gen/jobs')
def api_video_gen_list(limit: int = 30, account: dict = Depends(current_account)):
    return {'jobs': video_gen.list_jobs(db_path(), account['id'], limit=limit)}


@app.post('/api/video-gen/jobs', status_code=202)
def api_video_gen_create(
    mode: str = Form('live_transition'),
    prompt: str = Form(''),
    negative_prompt: str = Form(''),
    style: str = Form('anime_ink_wash'),
    aspect_ratio: str = Form('9:16'),
    duration_s: int = Form(3),
    quality: str = Form('balanced'),
    strength: float = Form(1.0),
    seed: str = Form(''),
    media: UploadFile | None = File(None),
    reference_image: UploadFile | None = File(None),
    account: dict = Depends(current_account),
):
    parsed_seed: int | None = None
    if str(seed).strip():
        try:
            parsed_seed = int(str(seed).strip())
        except ValueError:
            raise HTTPException(422, 'Seed must be a whole integer.')

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        media_temp: Path | None = None
        media_name = ''
        ref_temp: Path | None = None
        ref_name = ''

        if media is not None and (media.filename or ''):
            media_name = media.filename or ''
            media_temp = tmp_dir / 'upload_media'
            max_bytes = video_gen.MAX_VIDEO_BYTES
            written = 0
            with media_temp.open('wb') as fh:
                while chunk := media.file.read(1024 * 1024):
                    written += len(chunk)
                    if written > max_bytes:
                        raise HTTPException(413, f'Uploaded media exceeds {max_bytes // (1024 * 1024)} MiB limit.')
                    fh.write(chunk)
            if written == 0:
                raise HTTPException(422, 'Uploaded media file is empty.')

        if reference_image is not None and (reference_image.filename or ''):
            ref_name = reference_image.filename or ''
            ref_temp = tmp_dir / 'upload_ref'
            max_ref = video_gen.MAX_IMAGE_BYTES
            written = 0
            with ref_temp.open('wb') as fh:
                while chunk := reference_image.file.read(1024 * 1024):
                    written += len(chunk)
                    if written > max_ref:
                        raise HTTPException(413, f'Reference image exceeds {max_ref // (1024 * 1024)} MiB limit.')
                    fh.write(chunk)
            if written == 0:
                raise HTTPException(422, 'Uploaded reference image is empty.')

        return video_gen.create_job(
            db_path(),
            ROOT,
            account['id'],
            mode=mode,
            prompt=prompt,
            negative_prompt=negative_prompt,
            style=style,
            aspect_ratio=aspect_ratio,
            duration_s=duration_s,
            quality=quality,
            strength=strength,
            seed=parsed_seed,
            media_temp=media_temp,
            media_filename=media_name,
            reference_temp=ref_temp,
            reference_filename=ref_name,
        )


@app.get('/api/video-gen/jobs/{job_id}')
def api_video_gen_get(job_id: str, account: dict = Depends(current_account)):
    return video_gen.get_job(db_path(), job_id, account['id'])


@app.post('/api/video-gen/jobs/{job_id}/cancel')
def api_video_gen_cancel(job_id: str, account: dict = Depends(current_account)):
    return video_gen.cancel_job(db_path(), ROOT, job_id, account['id'])


@app.get('/api/video-gen/jobs/{job_id}/media')
def api_video_gen_media(
    job_id: str,
    variant: Literal['output', 'ai_segment', 'poster'] = 'output',
    account: dict = Depends(current_account),
):
    target = video_gen.resolve_job_media(db_path(), ROOT, job_id, account['id'], variant=variant)
    mime = 'image/jpeg' if variant == 'poster' else 'video/mp4'
    return FileResponse(target, media_type=mime, filename=f'clipper-{job_id[:8]}-{variant}{target.suffix}')


@app.post('/api/video-gen/jobs/{job_id}/open-in-editor')
def api_video_gen_open_in_editor(job_id: str, account: dict = Depends(current_account)):
    return video_gen.promote_to_editor_project(db_path(), ROOT, job_id, account['id'])


@app.delete('/api/video-gen/jobs/{job_id}')
def api_video_gen_delete(job_id: str, account: dict = Depends(current_account)):
    return video_gen.delete_job(db_path(), ROOT, job_id, account['id'])




# =============================================================================
# Faceless Script-to-Video Generator
# =============================================================================


class FacelessJobRequest(BaseModel):
    hook: str = Field(default='', max_length=180)
    script: str = Field(default='', max_length=4000)
    theme: str = Field(default='electric_cyber', max_length=40)
    voice: str = Field(default='local:captions', max_length=64)
    caption_style: str = Field(default='karaoke', max_length=32)
    captions_enabled: bool = True
    highlight_color: str = Field(default='', max_length=16)
    aspect_ratio: Literal['9:16', '16:9', '1:1'] = '9:16'
    ambient_music: bool = False
    visual_mode: Literal['ai_scenes', 'ai_motion', 'owned_stills'] = 'ai_scenes'
    engine: str = Field(default='ffmpeg', max_length=24)
    template: str = Field(default='', max_length=64)
    scene_visuals: list[str] = Field(default_factory=list, max_length=16)
    visual_anchor: str = Field(default='', max_length=220)


class LocalSoundtrackJobRequest(FacelessJobRequest):
    model_config=ConfigDict(extra='forbid')
    soundtrack_rights: bool = Field(strict=True)
    soundtrack_volume: int = Field(default=20,ge=0,le=100,strict=True)
    soundtrack_ducking: bool = Field(default=True,strict=True)


def _require_native_faceless_transport(request: Request):
    # Shared context validation. Even preflight requires the exact app origin,
    # installed local engine, trusted loopback host/client and no gateway.
    if (not provider_routes.native_enabled() or
            os.environ.get('CLIPPER_REQUIRE_GATEWAY_HMAC','0').strip().lower() in ('1','true','yes')):
        raise HTTPException(404,'Use this Faceless feature inside your local CLIPEX app.')
    if (not request.client or request.client.host not in ('127.0.0.1','::1')
            or request.url.hostname not in ('127.0.0.1','localhost','::1')
            or any(request.headers.get(name) for name in ('forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','cf-connecting-ip','authorization','x-clipper-upload-token'))
            or any(len(request.headers.getlist(name))>1 for name in ('origin','host','x-clipex-native-ai-token'))
            or request.headers.get('origin')!='app://clipper'
            or not re.fullmatch(r'[0-9a-f]{64}',_NATIVE_CLOUD_TOKEN)):
        raise HTTPException(403,'Use this Faceless feature inside your local CLIPEX app.')


def _require_native_faceless_preflight(request: Request):
    _require_native_faceless_transport(request)
    expected = _NATIVE_FACELESS_METHODS.get(request.url.path)
    # Chromium supplies the requested header NAMES, not the credentials.
    # Limit negotiation to the single expected method and harmless proxy
    # headers, with no cookie, actual nonce, transfer framing or body.
    names = request.headers.get('access-control-request-headers','')
    requested = [name.strip().lower() for name in names.split(',')]
    permitted = {'x-clipex-native-ai-token','cache-control','pragma','content-type','accept','accept-language','content-language'}
    if (request.method!='OPTIONS' or expected is None
            or len(request.headers.getlist('access-control-request-method'))!=1
            or len(request.headers.getlist('access-control-request-headers'))!=1
            or request.headers.get('access-control-request-method')!=expected
            or not names or len(names)>512 or len(requested)!=len(set(requested))
            or 'x-clipex-native-ai-token' not in requested or not set(requested)<=permitted
            or 'cookie' in request.headers or 'x-clipex-native-ai-token' in request.headers
            or 'transfer-encoding' in request.headers
            or len(request.headers.getlist('content-length'))>1
            or request.headers.get('content-length','0')!='0'):
        raise HTTPException(403,'Invalid local Faceless preflight.')


def _require_native_faceless(request: Request):
    # A same-origin HTTP browser, cookie, or caller-supplied Origin is not a
    # native bridge. Every actual request requires the per-launch credential.
    _require_native_faceless_transport(request)
    supplied=request.headers.get('x-clipex-native-ai-token','')
    if (not re.fullmatch(r'[0-9a-f]{64}',supplied)
            or not hmac.compare_digest(_NATIVE_CLOUD_TOKEN,supplied)):
        raise HTTPException(403,'Open this Faceless feature inside your local Windows app.')


def _native_faceless_owner(request: Request):
    _require_native_faceless(request)
    token=request.cookies.get(COOKIE)
    account=accounts.session_account(db_path(),token) if token else None
    if not account:
        raise HTTPException(401,'Sign in to your local workspace first.')
    return account['id']



@app.post('/api/native/gaming-projects', status_code=202)
async def native_gaming_project(request: Request, owner=Depends(_native_faceless_owner)):
    # Read a bounded multipart stream only after trusted native transport and
    # session authorization. Same staged-file path/admission as normal upload.
    form = None
    if not accounts.free_mode():
        raise HTTPException(503, 'Gaming highlights is only available in the free local Studio.')
    if not gaming_highlights.UPLOAD_LANE.acquire(blocking=False):
        raise HTTPException(429, 'Another gaming recording is being imported. Try again.')
    try:
        try:
            form = await gaming_highlights.read_form(request, ROOT, ingestion.max_upload_bytes())
            from starlette.datastructures import UploadFile as FormFile
            fields = form.multi_items()
            if any(k not in ('video', 'options', 'transcript', 'caption_mode') for k, _ in fields):
                raise ValueError()
            videos, settings = form.getlist('video'), form.getlist('options')
            transcripts, captions = form.getlist('transcript'), form.getlist('caption_mode')
            if (len(videos) != 1 or not isinstance(videos[0], FormFile) or len(settings) != 1
                    or not isinstance(settings[0], str) or len(transcripts) > 1 or len(captions) > 1
                    or transcripts and not isinstance(transcripts[0], str)
                    or captions and captions[0] not in ('auto', 'source', 'generate')):
                raise ValueError()
            if not videos[0].size or videos[0].size > min(gaming_highlights.MAX_UPLOAD, ingestion.max_upload_bytes()):
                raise gaming_highlights.UploadTooLarge()
            opts = gaming_highlights.GamingOptions.model_validate_json(settings[0])
            words = _validate_transcript(transcripts[0] if transcripts else '')
            caption_mode = captions[0] if captions else 'auto'
        except gaming_highlights.UploadTooLarge:
            raise HTTPException(413, 'Gaming recording exceeds the local upload limit.') from None
        except gaming_highlights.GamingError as exc:
            raise HTTPException(422, str(exc)) from None
        except ValueError:
            raise HTTPException(422, 'Invalid gaming recording or settings.') from None
        # Recheck the same session after the potentially lengthy upload.
        token = request.cookies.get(COOKIE)
        def submit():
            account = accounts.session_account(db_path(), token) if token else None
            if not account or account['id'] != owner:
                raise HTTPException(401, 'Sign in to your local workspace first.')
            return _stage_local_video(videos[0], account=account, words=words, query='',
                caption_mode=caption_mode, target_length='auto', gaming_options=opts.model_dump())
        result = await run_in_threadpool(submit)
        return JSONResponse(result, status_code=202, headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'})
    finally:
        if form is not None:
            await form.close()
        gaming_highlights.UPLOAD_LANE.release()


@app.post('/api/native/faceless/soundtrack-jobs', status_code=202)
async def api_faceless_soundtrack_job(request: Request, owner=Depends(_native_faceless_owner)):
    # Manually parse after local authorization. The one globally bounded memory
    # lane and stream counter prevent upload spooling or unbounded body parsing.
    if not faceless_soundtrack.UPLOAD_LANE.acquire(blocking=False):
        raise HTTPException(429,'Another soundtrack import is being prepared. Try again.')
    form=None
    try:
        form=await faceless_soundtrack.read_form(request)
        from starlette.datastructures import UploadFile as FormFile
        fields=form.multi_items()
        if any(name not in ('story','soundtrack','photos') for name,_ in fields):
            raise faceless_soundtrack.ImportRejected('Unexpected soundtrack input.')
        stories=form.getlist('story');tracks=form.getlist('soundtrack');photos=form.getlist('photos')
        if len(stories)!=1 or not isinstance(stories[0],str) or len(tracks)!=1 or not isinstance(tracks[0],FormFile):
            raise faceless_soundtrack.ImportRejected('Choose exactly one soundtrack and a storyboard.')
        try:
            body=LocalSoundtrackJobRequest.model_validate_json(stories[0])
        except ValueError:
            raise faceless_soundtrack.ImportRejected('Invalid soundtrack or storyboard settings.') from None
        if body.soundtrack_rights is not True:
            raise faceless_soundtrack.ImportRejected('Confirm that you own or have permission to use this soundtrack.')
        if body.visual_mode=='owned_stills':
            if (not 1<=len(photos)<=6 or len(photos)!=len(body.scene_visuals) or body.engine!='ffmpeg'
                    or any(not isinstance(f,FormFile) or not f.size or f.size>faceless_soundtrack.MAX_PHOTO_BYTES for f in photos)):
                raise faceless_soundtrack.ImportRejected('Each storyboard shot needs one valid local picture.')
        elif photos:
            raise faceless_soundtrack.ImportRejected('Pictures are only used in My own pictures mode.')
        def prepare_and_submit():
            with faceless_soundtrack.scratch(ROOT) as folder:
                normalized=faceless_soundtrack.normalize(tracks[0],folder)
                images=[faceless_desk.normalized_still(f.file.read(faceless_soundtrack.MAX_PHOTO_BYTES+1)) for f in photos]
                fields=body.model_dump(exclude={'soundtrack_rights'})
                fields['ambient_music']=False
                # Revalidate the cookie under the same lock used for account
                # deletion: no stale authenticated request can queue after it.
                with faceless_soundtrack.JOB_LOCK:
                    if _native_faceless_owner(request)!=owner:
                        raise HTTPException(409,'Your local workspace account changed. Try again.')
                    return faceless.create_job(db_path(),ROOT,owner,**fields,
                                               soundtrack=normalized,imported_images=images or None)
        item=await run_in_threadpool(prepare_and_submit)
        return JSONResponse(item,status_code=202,headers={'Cache-Control':'private, no-store','Vary':'Cookie, Origin'})
    except faceless_soundtrack.UploadTooLarge as exc:
        raise HTTPException(413,str(exc)) from None
    except faceless_soundtrack.Busy as exc:
        raise HTTPException(429,str(exc)) from None
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from None
    finally:
        try:
            if form is not None:
                await form.close()
        finally:
            faceless_soundtrack.UPLOAD_LANE.release()


class ScriptDraftRequest(BaseModel):
    scene_count: int | None = Field(default=None, ge=3, le=6)
    description: str = Field(min_length=1, max_length=4000)
    seconds: int | None = Field(default=None, ge=5, le=600)
    style: str = Field(default='story', max_length=24)
    tone: str = Field(default='gripping', max_length=24)
    language: str = Field(default='English', max_length=40)
    mode: Literal['generate', 'rewrite'] = 'generate'


@app.post('/api/faceless/script-drafts', status_code=202)
def api_script_draft_start(body: ScriptDraftRequest, account: dict = Depends(current_account)):
    """Write or improve a cohesive scene-by-scene storyline for a faceless video."""
    try:
        opts = script_writer.normalize_options(
            style=body.style, tone=body.tone, language=body.language, mode=body.mode,
        )
        if body.scene_count is not None:
            return script_writer.start(account['id'], body.description, body.seconds, scene_count=body.scene_count, **opts)
        if (opts['style'], opts['tone'], opts['language'], opts['mode']) == ('story', 'gripping', 'English', 'generate'):
            return script_writer.start(account['id'], body.description, body.seconds)
        return script_writer.start(account['id'], body.description, body.seconds, **opts)
    except script_writer.Busy as exc:
        raise HTTPException(429, str(exc))
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/native/cloud-ai/script-drafts', status_code=202)
async def native_cloud_draft(request: Request, owner=Depends(_native_cloud_owner)):
    body = await _native_cloud_json(request, 24000)
    if not {'provider', 'model', 'consent', 'description', 'owner_scope'} <= set(body) <= {
        'provider', 'model', 'consent', 'description', 'owner_scope', 'seconds', 'style', 'tone', 'language', 'mode', 'scene_count'
    } or body.pop('consent') is not True:
        raise HTTPException(422, 'Confirm the selected provider, model and possible cost for this request.')
    if body.pop('owner_scope') != cloud_script.owner_scope(owner):
        raise HTTPException(409, 'Your local workspace account changed. Refresh AI settings.')
    try:
        # Keep the selected model fixed from review through the outbound call.
        provider = cloud_script.provider_id(body.pop('provider'))
        model = cloud_script.model_id(provider, body.pop('model'))
        options = ScriptDraftRequest.model_validate(body)
    except ValueError:
        raise HTTPException(422, 'Choose an available text provider/model and valid storyboard settings.') from None
    qdb = db_path()
    try:
        revision = cloud_script.revision_for(qdb, owner, provider, model)
    except cloud_script.CloudError as exc:
        raise HTTPException(409, str(exc)) from None
    opts = script_writer.normalize_options(style=options.style, tone=options.tone, language=options.language, mode=options.mode)

    def ask(description, seconds):
        prompt = script_writer.prompt_for(description, seconds, **opts, scene_count=options.scene_count)
        # One external request only. No fallback or automatic repair retries.
        raw = cloud_script.generate(qdb, owner, provider, model, revision, prompt)
        result = script_writer.parse(raw, seconds, style=opts['style'], tone=opts['tone'], language=opts['language'])
        wanted = options.scene_count or script_writer.scene_count_for(seconds)
        if (not result or not result.get('visual_anchor') or len(result.get('scenes') or []) != wanted
                or any(not item.get('visual') for item in result['scenes'])):
            raise cloud_script.CloudError('The provider did not return a complete storyboard. No script was applied; no retry was sent.')
        return result, f'{cloud_script.PROVIDERS[provider]["label"]}: {model}'

    def runner(job_id):
        threading.Thread(target=script_writer.run_job, args=(job_id,), kwargs={'ask': ask},
                         name=f'native-script-{job_id[:8]}', daemon=True).start()

    try:
        item = script_writer.start(owner, options.description, options.seconds, **opts,
                                   scene_count=options.scene_count, runner=runner, private_native=True)
        return JSONResponse(item, status_code=202, headers=_CLOUD_PRIVATE)
    except script_writer.Busy as exc:
        raise HTTPException(429, str(exc)) from None
    except ValueError:
        raise HTTPException(422, 'Choose valid storyboard length and options.') from None


@app.get('/api/native/cloud-ai/script-drafts/{job_id}')
def native_cloud_get(job_id: str, owner=Depends(_native_cloud_owner)):
    try:
        return JSONResponse(script_writer.get_job(owner, job_id, private_native=True), headers=_CLOUD_PRIVATE)
    except KeyError:
        raise HTTPException(404, 'That storyboard draft was not found.') from None


@app.get('/api/faceless/script-drafts/{job_id}')
def api_script_draft_get(job_id: str, account: dict = Depends(current_account)):
    try:
        return script_writer.get_job(account['id'], job_id)
    except KeyError:
        raise HTTPException(404, 'That script was not found. Drafts are kept for an hour.')


class FacelessPictureRequest(BaseModel):
    prompt: str = Field(min_length=4, max_length=600)
    shape: Literal['9:16', '1:1', '16:9'] = '9:16'


@app.get('/api/faceless/picture/status')
def api_faceless_picture_status(account: dict = Depends(current_account)):
    return faceless_desk.picture_status(faceless._resolve_worker_python(), faceless._resolve_hf_home())


@app.post('/api/faceless/picture')
def api_faceless_picture(body: FacelessPictureRequest, account: dict = Depends(current_account)):
    try:
        image = faceless_desk.render_picture(faceless._resolve_worker_python(), faceless._resolve_hf_home(),
                                            ROOT, body.prompt, body.shape)
    except BlockingIOError as exc:
        raise HTTPException(429, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    return Response(image, media_type='image/png', headers={'Cache-Control': 'private, no-store'})


@app.get('/api/native/faceless-caption-preview')
def api_faceless_caption_preview(request: Request, style: str, color: str, ratio: str, owner=Depends(_native_faceless_owner)):
    # Exact native protocol authentication precedes bounded CPU preview work.
    from clipper import faceless_captions
    if style not in faceless.CAPTION_STYLES or style == faceless.NO_CAPTIONS_STYLE or color not in faceless.HIGHLIGHT_COLORS or ratio not in faceless.ASPECT_RATIOS:
        raise HTTPException(422, 'Invalid caption preview selection')
    width, height = faceless.ASPECT_RATIOS[ratio]
    ass_text = faceless._build_ass_captions(faceless_captions.PREVIEW_WORDS, faceless_captions.PREVIEW_DURATION,
                                          width, height, style, color)
    try:
        ROOT.mkdir(parents=True, exist_ok=True)
        gif = faceless_captions.preview_gif(ass_text, width, height, str(ROOT), media_env.ffmpeg_bin())
    except BlockingIOError as exc:
        raise HTTPException(429, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    return Response(gif, media_type='image/gif', headers={'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Origin'})


@app.get('/api/faceless/options')
def api_faceless_options():
    return faceless.get_options()


@app.get('/api/faceless/jobs')
def api_faceless_list(account: dict = Depends(current_account)):
    return {'jobs': faceless.list_jobs(db_path(), account['id'])}


@app.post('/api/faceless/jobs', status_code=202)
def api_faceless_create(body: FacelessJobRequest, account: dict = Depends(current_account)):
    try:
        return faceless.create_job(
            db_path(),
            ROOT,
            account['id'],
            hook=body.hook,
            script=body.script,
            theme=body.theme,
            voice=body.voice,
            caption_style=body.caption_style,
            captions_enabled=body.captions_enabled,
            highlight_color=body.highlight_color,
            aspect_ratio=body.aspect_ratio,
            ambient_music=body.ambient_music,
            visual_mode=body.visual_mode,
            engine=body.engine,
            template=body.template,
            scene_visuals=body.scene_visuals,
            visual_anchor=body.visual_anchor,
            run_async=True,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/faceless/imported-jobs', status_code=202)
def api_faceless_imported(story: str = Form(..., max_length=16000), photos: list[UploadFile] = File(...),
                          account: dict = Depends(current_account)):
    if not 1 <= len(photos) <= 6:
        raise HTTPException(422, 'Choose one to six pictures.')
    try:
        body = FacelessJobRequest.model_validate_json(story)
        if body.visual_mode != 'owned_stills' or body.engine != 'ffmpeg' or len(body.scene_visuals) != len(photos):
            raise ValueError('Each storyboard shot needs one picture in My own pictures mode.')
        media = [faceless_desk.normalized_still(f.file.read(6 * 1024**2 + 1)) for f in photos]
        fields = body.model_dump()
        fields['ambient_music'] = False
        return faceless.create_job(db_path(), ROOT, account['id'], **fields, imported_images=media)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get('/api/faceless/jobs/{job_id}')
def api_faceless_get(job_id: str, account: dict = Depends(current_account)):
    item = faceless.get_job(db_path(), job_id, account['id'])
    if not item:
        raise HTTPException(404, 'Faceless video job not found')
    return item


@app.get('/api/faceless/jobs/{job_id}/media')
def api_faceless_media(
    job_id: str,
    kind: Literal['video', 'poster'] = 'video',
    download: int = 0,
    account: dict = Depends(current_account),
):
    target = faceless.resolve_job_media(db_path(), ROOT, job_id, account['id'], kind=kind)
    if not target:
        raise HTTPException(404, 'Faceless media not ready')
    mime = 'image/jpeg' if kind == 'poster' else 'video/mp4'
    fname = f'clipper-faceless-{job_id[:8]}{target.suffix}'
    if download and kind == 'video':
        return FileResponse(target, media_type=mime, filename=fname, headers={'Content-Disposition': f'attachment; filename="{fname}"'})
    return FileResponse(target, media_type=mime, filename=fname)


@app.delete('/api/faceless/jobs/{job_id}')
def api_faceless_delete(job_id: str, account: dict = Depends(current_account)):
    try:
        ok = faceless.delete_job(db_path(), ROOT, job_id, account['id'])
    except faceless_soundtrack.Busy as exc:
        raise HTTPException(409,str(exc)) from None
    if not ok:
        raise HTTPException(404, 'Faceless video job not found')
    return {'deleted': True, 'id': job_id}

# =============================================================================
# Password Recovery, Profile, GDPR Export & Account/Project Deletion
# =============================================================================

class ForgotPasswordRequest(BaseModel):
    email: str = Field(max_length=254)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=8, max_length=512)
    new_password: str = Field(min_length=12, max_length=128)


class ProfileUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    retention_days: int | None = Field(default=None, ge=1, le=3650)


class DeleteAccountRequest(BaseModel):
    password: str = Field(min_length=1, max_length=1024)


@app.post('/auth/forgot-password')
def auth_forgot_password(body: ForgotPasswordRequest, request: Request, background: BackgroundTasks):
    if os.environ.get('CLIPPER_AUTH_RATELIMIT', '1') != '0':
        ok, retry = auth.auth_rate_limiter.check(f'{db_path()}:forgot:{_client_ip(request)}', limit=10, window=900.0)
        if not ok:
            raise HTTPException(429, 'Too many password reset requests', headers={'Retry-After': str(retry)})
    email = body.email.strip().lower()
    raw_token = accounts.create_password_reset(db_path(), email)
    # Sent after the reply: neither its content nor its timing may tell whether the account exists.
    if raw_token:
        background.add_task(supabase_store.send_password_reset, email)
    out: dict = {
        'status': 'ok',
        'message': 'If an account matches that email, a password reset link has been issued.',
    }
    if raw_token and os.environ.get('CLIPPER_EXPOSE_RESET_TOKEN', '0') == '1':
        out['reset_token'] = raw_token
    return out


@app.post('/auth/reset-password')
def auth_reset_password(body: ResetPasswordRequest):
    try:
        account_id = accounts.consume_password_reset(db_path(), body.token, body.new_password)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not account_id:
        raise HTTPException(400, 'Reset token is invalid or expired')
    return {'status': 'password reset'}


@app.patch('/auth/profile')
def auth_update_profile(body: ProfileUpdateRequest, account: dict = Depends(current_account)):
    try:
        updated = accounts.update_profile(
            db_path(),
            account['id'],
            display_name=body.display_name,
            retention_days=body.retention_days,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not updated:
        raise HTTPException(404, 'Account not found')
    return public_account(updated)


@app.delete('/projects/{id}')
def delete_project(id: str, account: dict = Depends(current_account)):
    job(id, account['id'], require_write=True)
    proj_dir = ROOT / id
    if proj_dir.is_dir():
        shutil.rmtree(proj_dir, ignore_errors=True)
    storage.delete_project_objects(db_path(), ROOT, account['id'], id)
    queue_worker.delete_project_jobs(db_path(), id)
    with closing(db()) as c, c:
        c.execute('DELETE FROM jobs WHERE id=?', (id,))
        try:
            c.execute('DELETE FROM exports WHERE project_id=? AND account_id=?', (id, account['id']))
        except Exception:
            pass
    try:
        teams.log_audit(db_path(), account['id'], 'project.deleted', 'project', id, {})
    except Exception:
        pass
    return {'deleted': True, 'id': id}


@app.get('/api/account/export')
def api_account_export(account: dict = Depends(current_account)):
    aid = account['id']
    qdb = db_path()
    with closing(db()) as c:
        projects = [dict(id=r[0], status=r[1], error=r[2]) for r in c.execute('SELECT id, status, error FROM jobs WHERE owner=?', (aid,))]
    data = {
        'exported_at': accounts._utc_now(),
        'account': public_account(account),
        'projects': projects,
        'creative_photo_videos': creative_video.list_projects(qdb, aid),
        'exports': billing.list_exports(qdb, aid, limit=100),
        'jobs': queue_worker.list_jobs(qdb, owner=aid, limit=100),
        'usage_ledger': billing.list_usage_ledger(qdb, aid, limit=100),
        'credit_transactions': billing.list_credit_transactions(qdb, aid, limit=100),
        'invoices': billing.list_invoices(qdb, aid, limit=100),
        'notifications': billing.list_notifications(qdb, aid, limit=100),
        'support_tickets': billing.list_support_tickets(qdb, account_id=aid, limit=100),
        'storage_usage': storage.user_storage_usage(qdb, aid, account.get('plan')),
    }
    return JSONResponse(
        content=data,
        headers={'Content-Disposition': f'attachment; filename="clipper-data-export-{aid[:8]}.json"'},
    )


from contextlib import contextmanager


@contextmanager
def _native_stickman_account_delete(qdb, root, owner):
    try:
        with native_stickman.account_deletion(qdb, root, owner, enabled=provider_routes.native_enabled()):
            yield
    except native_stickman.Busy as exc:
        raise HTTPException(409, str(exc)) from None
    except native_stickman.Unavailable as exc:
        raise HTTPException(503, str(exc)) from None


@app.delete('/api/account')
def api_delete_account(body: DeleteAccountRequest, response: Response, account: dict = Depends(current_account)):
    aid = account['id']
    _confirm_password(aid, body.password, 'Password confirmation failed')
    qdb = db_path()
    with faceless.soundtrack_account_deletion(qdb, ROOT, aid) as purge_soundtrack, creative_video.account_deletion(qdb, ROOT, aid), _native_stickman_account_delete(qdb, ROOT, aid):
        purge_soundtrack()
        social.forget_owner(qdb, aid)
        cloud_video.erase_owner_media(qdb, ROOT, aid)
        cloud_script.erase_owner(qdb, aid)
        with closing(db()) as c:
            pids = [r[0] for r in c.execute('SELECT id FROM jobs WHERE owner=?', (aid,))]
        for pid in pids:
            shutil.rmtree(ROOT / pid, ignore_errors=True)
            queue_worker.delete_project_jobs(qdb, pid)
        storage.delete_user_objects(qdb, ROOT, aid)
        with closing(db()) as c, c:
            c.execute('DELETE FROM jobs WHERE owner=?', (aid,))
            for tbl in ('subscriptions', 'usage_ledger', 'credit_transactions', 'invoices', 'notifications', 'exports', 'editing_templates', 'support_tickets'):
                try:
                    c.execute(f'DELETE FROM {tbl} WHERE account_id=?', (aid,))
                except Exception:
                    pass
            # Webhook records hold links to published videos.
            for tbl in ('api_keys', 'webhook_deliveries', 'webhooks'):
                try:
                    c.execute(f'DELETE FROM {tbl} WHERE owner=?', (aid,))
                except sqlite3.OperationalError:  # never used here, so the table does not exist
                    pass
        admin.log_admin_action(qdb, aid, 'gdpr.account_deleted', target_user_id=aid, resource_type='account', resource_id=aid)
        accounts.delete_account(qdb, aid)
    _clear_session_cookie(response)
    return {'deleted': True}


# =============================================================================
# Private Cloudflare R2 Storage & Resumable Multipart Uploads
# =============================================================================

class SignedUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content_type: str = Field(default='video/mp4', max_length=100)
    size_bytes: int = Field(default=0, ge=0)
    project_id: str | None = Field(default=None, max_length=64)
    kind: str = Field(default='uploads', max_length=32)


class InitMultipartRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content_type: str = Field(default='video/mp4', max_length=100)
    total_size: int = Field(default=0, ge=0)
    project_id: str | None = Field(default=None, max_length=64)


@app.get('/api/storage/status')
def api_storage_status():
    return storage.storage_status()


@app.get('/api/storage/usage')
def api_storage_usage(account: dict = Depends(current_account)):
    return storage.user_storage_usage(db_path(), account['id'], account.get('plan'))


@app.post('/api/storage/signed-upload')
def api_storage_signed_upload(body: SignedUploadRequest, account: dict = Depends(current_account)):
    return storage.create_signed_upload(
        db_path(), account['id'], account.get('plan'), body.filename,
        content_type=body.content_type, size_bytes=body.size_bytes,
        project_id=body.project_id, kind=body.kind,
    )


@app.get('/api/storage/signed-download')
def api_storage_signed_download(key: str, account: dict = Depends(current_account)):
    return storage.create_signed_download(db_path(), account['id'], key)


@app.put('/api/storage/upload/{token}')
async def api_storage_local_put(token: str, request: Request):
    payload = storage.verify_token(token)
    if payload.get('op') != 'put':
        raise HTTPException(403, 'Invalid upload token')
    owner = accounts.account(db_path(), payload['owner'])
    if not owner:
        raise HTTPException(403, 'Invalid upload token')
    data = await storage.read_body(request)
    storage.check_quota(db_path(), payload['owner'], owner.get('plan'), len(data))
    ctype = request.headers.get('content-type') or 'application/octet-stream'
    return storage.put_bytes_private(
        db_path(), ROOT, payload['owner'], payload['key'], data, content_type=ctype
    )


@app.get('/api/storage/download/{token}')
def api_storage_local_get(token: str):
    payload = storage.verify_token(token)
    if payload.get('op') != 'get':
        raise HTTPException(403, 'Invalid download token')
    target = storage.resolve_local_file(db_path(), ROOT, payload['key'], payload['owner'])
    return FileResponse(target, filename=target.name)


@app.post('/api/storage/uploads/init')
def api_storage_multipart_init(body: InitMultipartRequest, account: dict = Depends(current_account)):
    return storage.init_multipart_upload(
        db_path(), ROOT, account['id'], account.get('plan'), body.filename,
        content_type=body.content_type, total_size=body.total_size, project_id=body.project_id,
    )


@app.put('/api/storage/uploads/{upload_id}/parts/{part_number}')
async def api_storage_multipart_part(upload_id: str, part_number: int, request: Request, account: dict = Depends(current_account)):
    data = await storage.read_body(request)
    return storage.upload_part(db_path(), ROOT, account['id'], upload_id, part_number, data, plan=account.get('plan'))


@app.post('/api/storage/uploads/{upload_id}/complete')
def api_storage_multipart_complete(upload_id: str, account: dict = Depends(current_account)):
    return storage.complete_multipart_upload(db_path(), ROOT, account['id'], account.get('plan'), upload_id)


@app.delete('/api/storage/uploads/{upload_id}')
def api_storage_multipart_abort(upload_id: str, account: dict = Depends(current_account)):
    return storage.abort_multipart_upload(db_path(), ROOT, account['id'], upload_id)


# =============================================================================
# Persistent Job Queue Endpoints
# =============================================================================

@app.get('/api/jobs')
def api_list_jobs(status: str | None = None, limit: int = 50, account: dict = Depends(current_account)):
    is_admin = accounts.is_admin_account(account)
    return {
        'queue': queue_worker.queue_status(),
        'jobs': [_sanitize_job_for_user(j, is_admin=is_admin) for j in queue_worker.list_jobs(db_path(), owner=account['id'], status=status, limit=limit)],
    }


@app.get('/api/jobs/{job_id}')
def api_get_job(job_id: str, account: dict = Depends(current_account)):
    item = queue_worker.get_job(db_path(), job_id)
    if not item:
        raise HTTPException(404, 'Job not found')
    is_admin = accounts.is_admin_account(account)
    if item['owner'] != account['id'] and not is_admin:
        raise HTTPException(403, 'Access denied')
    return _sanitize_job_for_user(item, is_admin=is_admin)


@app.post('/api/jobs/{job_id}/cancel')
def api_cancel_job(job_id: str, account: dict = Depends(current_account)):
    try:
        item = queue_worker.cancel_job(db_path(), job_id, owner=account['id'], is_admin=accounts.is_admin_account(account))
    except PermissionError:
        raise HTTPException(403, 'Access denied')
    if not item:
        raise HTTPException(404, 'Job not found')
    if item.get('project_id'):
        state(item['project_id'], 'canceled', 'Canceled by user')
    return item


@app.post('/api/jobs/{job_id}/retry')
def api_retry_job(job_id: str, account: dict = Depends(current_account)):
    existing = queue_worker.get_job(db_path(), job_id)
    if existing is None:
        raise HTTPException(404, 'Job not found')
    if existing['owner'] != account['id'] and not accounts.is_admin_account(account):
        raise HTTPException(403, 'Access denied')
    if existing.get('job_type') == 'clip_project' and existing.get('status') in ('failed','canceled','needs_source','queued','running'):
        pid = existing.get('project_id')
        req_file = ROOT / pid / 'request.json' if pid else None
        try:
            if existing.get('status') == 'needs_source':
                raise ingestion.MediaPolicyError(existing.get('error') or ingestion.DIRECT_MEDIA_ONLY)
            if req_file and req_file.is_file():
                ingestion.validate_saved_source(json.loads(req_file.read_text()))
        except ingestion.UnsafeURLError as exc:
            if pid:
                state(pid, 'needs_source', str(exc))
            queue_worker.mark_needs_source(db_path(), job_id, str(exc))
            raise HTTPException(422, str(exc))
    manual_recovery = bool(
        existing.get('job_type') == 'clip_project' and existing.get('status') == 'failed'
        and existing.get('project_id')
        and manual_import.recovery_eligible(ROOT / existing['project_id'], existing.get('error'))
    )
    try:
        item = queue_worker.retry_job(db_path(), job_id, owner=account['id'], is_admin=accounts.is_admin_account(account))
    except queue_worker.QueueCapacityError as exc:
        raise HTTPException(429, str(exc)) from exc
    except PermissionError:
        raise HTTPException(403, 'Access denied')
    if not item:
        raise HTTPException(404, 'Job not found')
    if not item.pop('_retry_queued', False):
        return item
    pid = item.get('project_id')
    if str(item.get('job_type') or '').startswith('openmotion_'):
        try:
            _submit_openmotion_job(item)
        except Exception as exc:
            queue_worker.mark_failed(db_path(), job_id, f'Retry failed: {str(exc)[:180]}')
            raise HTTPException(422, 'OpenMotion recovery information unavailable.')
    elif pid and (ROOT / pid / 'request.json').is_file():
        req_path = ROOT / pid / 'request.json'
        req = json.loads(req_path.read_text())
        if manual_recovery:
            # Retain this explicit recovery choice across a restart. No other request
            # fields or source media are changed and no new upload/charge occurs.
            req['manual_no_speech_recovery'] = True
            tmp_req = req_path.with_name(f'.manual-recovery-{uuid.uuid4().hex}.json')
            try:
                tmp_req.write_text(json.dumps(req), encoding='utf-8')
                tmp_req.replace(req_path)
            except OSError as exc:
                tmp_req.unlink(missing_ok=True)
                message = 'Unable to queue the saved video for manual editing. Try again.'
                state(pid, 'failed', message)
                queue_worker.mark_failed(db_path(), job_id, message)
                raise HTTPException(503, message) from exc
        state(pid, 'queued', None)
        pool.submit(
            process, pid, req.get('words'), req.get('query', ''),
            req.get('language'), req.get('target_length', 'auto'),
            bool(req.get('auto_edit')), item['id'],
        )
    return item


# =============================================================================
# Natural-Language AI Auto-Edit, Social Formats, Exports & Templates
# =============================================================================

class AutoEditRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=2000)
    clip_index: int = Field(default=1, ge=1)
    aspect_ratio: str | None = Field(default=None, max_length=8)
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None
    broll_asset_ids: list[str] = Field(default_factory=list, max_length=6)


class TemplateCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default='', max_length=400)
    aspect_ratio: str = Field(default='9:16', max_length=8)
    prompt_preset: str = Field(default='', max_length=1000)
    brand_config: dict = Field(default_factory=dict)


@app.get('/api/social-formats')
def api_social_formats():
    return list(auto_edit.SOCIAL_FORMATS.values())


@app.post('/projects/{id}/auto-edit')
def project_auto_edit(id: str, body: AutoEditRequest, account: dict = Depends(current_account)):
    if not billing.is_feature_flag_enabled(db_path(), 'auto_edit', default=True):
        raise HTTPException(403, 'AI Auto-Edit is temporarily disabled.')
    auth.enforce_resolution(account, body.resolution)
    originals = clip_list(id, account['id'], require_write=True)
    if not 1 <= body.clip_index <= len(originals):
        raise HTTPException(404, 'Clip not found')
    clip = originals[body.clip_index - 1]
    p = ROOT / id
    source = p / 'source.mp4'
    probe = media_env.probe_media(source)
    from clipper import brandkit
    try:
        bk = brandkit.load_kit(ROOT, account['id'])
    except Exception:
        bk = None
    try:
        broll_items = brandkit.list_broll_assets(ROOT, account['id']) if hasattr(brandkit, 'list_broll_assets') else []
    except Exception:
        broll_items = []
    music_avail = brandkit.asset_file(ROOT, account['id'], 'music') is not None
    plan = auto_edit.compile_auto_edit_plan(
        body.prompt,
        clip=clip,
        source_duration=float(probe.get('duration') or clip.get('end') or 10.0),
        brand_kit=bk,
        available_broll=broll_items,
        broll_asset_ids=body.broll_asset_ids or None,
        music_available=music_avail,
        aspect_ratio=body.aspect_ratio,
        resolution=body.resolution,
    )
    rev = uuid.uuid4().hex
    out = p / f'edit-{rev}.mp4'
    try:
        with queue_worker.gpu_slot():
            rendered = auto_edit.render_auto_edit(source, clip, plan, out, root=ROOT, account_id=account['id'])
    except Exception as exc:
        out.unlink(missing_ok=True)
        raise HTTPException(500, _public_error_message(exc, default='Auto-Edit render failed. Please try again.', context='api_render'))

    stored = {
        'index': body.clip_index,
        'kind': 'auto_edit',
        'prompt': body.prompt,
        'ratio': plan['ratio'],
        'resolution': plan['resolution'],
        'encoder': rendered['encoder'],
        'duration': rendered['duration'],
        'width': rendered['width'],
        'height': rendered['height'],
        'effects_applied': rendered['effects_applied'],
        'plan': plan,
    }
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))
    billing.record_export(
        db_path(), account['id'], id, rev,
        kind='auto_edit',
        aspect_ratio=plan['ratio'],
        resolution=plan['resolution'],
        encoder=rendered['encoder'],
        duration_seconds=rendered['duration'],
        size_bytes=rendered['size_bytes'],
        effects_applied=rendered['effects_applied'],
    )
    billing.create_notification(
        db_path(), account['id'], 'export_complete',
        'Auto-Edit finished',
        f"Rendered {plan['ratio']} MP4 ({rendered['duration']}s) with {len(rendered['effects_applied'])} effect(s).",
        project_id=id,
    )
    return {
        'revision': rev,
        'download': f'/projects/{id}/edits/{rev}/download',
        'encoder': rendered['encoder'],
        'duration': rendered['duration'],
        'width': rendered['width'],
        'height': rendered['height'],
        'size_bytes': rendered['size_bytes'],
        'effects_applied': rendered['effects_applied'],
        'plan': plan,
    }


@app.get('/api/exports')
def api_list_exports(limit: int = 50, account: dict = Depends(current_account)):
    return billing.list_exports(db_path(), account['id'], limit=limit)


@app.get('/api/templates')
def api_list_templates(account: dict = Depends(current_account)):
    with closing(billing.connect(db_path())) as c:
        rows = c.execute(
            'SELECT * FROM editing_templates WHERE account_id=? ORDER BY updated_at DESC',
            (account['id'],),
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        try:
            d['brand_config'] = json.loads(d.pop('brand_json', '{}') or '{}')
        except Exception:
            d['brand_config'] = {}
        out.append(d)
    return out


@app.post('/api/templates', status_code=201)
def api_create_template(body: TemplateCreateRequest, account: dict = Depends(current_account)):
    tid = uuid.uuid4().hex
    now = accounts._utc_now()
    with closing(billing.connect(db_path())) as c, c:
        c.execute(
            'INSERT INTO editing_templates(id, account_id, name, description, aspect_ratio, prompt_preset, brand_json, created_at, updated_at) '
            'VALUES(?,?,?,?,?,?,?,?,?)',
            (tid, account['id'], body.name.strip(), body.description.strip(), body.aspect_ratio, body.prompt_preset.strip(), json.dumps(body.brand_config), now, now),
        )
    return {'id': tid, 'name': body.name.strip(), 'aspect_ratio': body.aspect_ratio, 'prompt_preset': body.prompt_preset.strip(), 'created_at': now}


@app.delete('/api/templates/{template_id}')
def api_delete_template(template_id: str, account: dict = Depends(current_account)):
    with closing(billing.connect(db_path())) as c, c:
        cur = c.execute('DELETE FROM editing_templates WHERE id=? AND account_id=?', (template_id, account['id']))
        if cur.rowcount == 0:
            raise HTTPException(404, 'Template not found')
    return {'deleted': True, 'id': template_id}


# =============================================================================
# Billing Extensions, Notifications & Support Tickets
# =============================================================================

class CreditPackCheckoutRequest(BaseModel):
    pack_id: str = Field(min_length=1, max_length=64)
    currency: str = Field(default='usd', min_length=3, max_length=3)


class SupportTicketRequest(BaseModel):
    subject: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=10, max_length=3000)


@app.post('/api/billing/credits/checkout')
def api_billing_credits_checkout(body: CreditPackCheckoutRequest, account: dict = Depends(current_account)):
    return billing.create_credit_pack_checkout(db_path(), account, body.pack_id, currency=body.currency)


@app.get('/api/billing/invoices')
def api_billing_invoices(limit: int = 50, account: dict = Depends(current_account)):
    return billing.list_invoices(db_path(), account['id'], limit=limit)


@app.get('/api/billing/credit-transactions')
def api_billing_credit_txs(limit: int = 50, account: dict = Depends(current_account)):
    return billing.list_credit_transactions(db_path(), account['id'], limit=limit)


@app.get('/api/notifications')
def api_notifications_list(limit: int = 40, account: dict = Depends(current_account)):
    items = billing.list_notifications(db_path(), account['id'], limit=limit)
    unread = sum(1 for n in items if not n.get('read_at'))
    return {'unread_count': unread, 'items': items}


@app.post('/api/notifications/{notification_id}/read')
def api_notification_read(notification_id: str, account: dict = Depends(current_account)):
    ok = billing.mark_notification_read(db_path(), account['id'], notification_id)
    if not ok:
        raise HTTPException(404, 'Notification not found')
    return {'read': True}


@app.post('/api/notifications/read-all')
def api_notifications_read_all(account: dict = Depends(current_account)):
    return {'marked': billing.mark_all_notifications_read(db_path(), account['id'])}


@app.get('/api/support/tickets')
def api_support_list(account: dict = Depends(current_account)):
    return billing.list_support_tickets(db_path(), account_id=account['id'])


@app.post('/api/support/tickets', status_code=201)
def api_support_create(body: SupportTicketRequest, account: dict = Depends(current_account)):
    return billing.create_support_ticket(db_path(), account['id'], account['email'], body.subject, body.message)


# =============================================================================
# Role-Protected Admin Panel Endpoints
# =============================================================================

class AdminCreditAdjustRequest(BaseModel):
    delta: int = Field(ge=-100000, le=100000)
    reason: str = Field(default='Admin adjustment', max_length=240)


class AdminUserUpdateRequest(BaseModel):
    role: Literal['user', 'admin'] | None = None
    plan: Literal['free', 'starter', 'pro', 'business'] | None = None


class AdminPlanUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    monthly_price_cents: int | None = Field(default=None, ge=0)
    annual_price_cents: int | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    minutes_allowance: int | None = Field(default=None, ge=0)
    storage_quota_gb: int | None = Field(default=None, ge=1)
    max_resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None
    watermark_free: bool | None = None
    max_team_seats: int | None = Field(default=None, ge=1)
    api_rate_limit: int | None = Field(default=None, ge=0)
    stripe_price_month: str | None = None
    stripe_price_year: str | None = None
    features: list[str] | None = None


class AdminFeatureUpdateRequest(BaseModel):
    enabled: bool
    description: str | None = None


class AdminSupportReplyRequest(BaseModel):
    status: Literal['open', 'in_progress', 'resolved', 'closed'] | None = None
    admin_reply: str | None = Field(default=None, max_length=3000)


@app.get('/api/admin/overview')
def api_admin_overview(account: dict = Depends(require_admin)):
    return admin.overview_stats(db_path(), ROOT)


@app.get('/api/admin/users')
def api_admin_users(account: dict = Depends(require_admin)):
    return admin.list_users_admin(db_path())


@app.post('/api/admin/users/{user_id}/credits')
def api_admin_adjust_credits(user_id: str, body: AdminCreditAdjustRequest, request: Request, account: dict = Depends(require_admin)):
    if body.delta == 0:
        raise HTTPException(422, 'Credit delta must be non-zero')
    updated = accounts.grant_extra_credits(db_path(), user_id, body.delta)
    if not updated:
        raise HTTPException(404, 'User not found')
    billing.record_credit_tx(db_path(), user_id, body.delta, 'admin_adjustment', body.reason)
    billing.create_notification(
        db_path(), user_id, 'credits',
        'Credit balance updated',
        f"An administrator adjusted your credits by {body.delta:+d} min: {body.reason}",
    )
    admin.log_admin_action(
        db_path(), account['id'], 'user.credits_adjusted',
        target_user_id=user_id, resource_type='account', resource_id=user_id,
        metadata={'delta': body.delta, 'reason': body.reason}, ip_address=_client_ip(request),
    )
    return updated


@app.patch('/api/admin/users/{user_id}')
def api_admin_update_user(user_id: str, body: AdminUserUpdateRequest, request: Request, account: dict = Depends(require_admin)):
    target = accounts.account(db_path(), user_id)
    if not target:
        raise HTTPException(404, 'User not found')
    if accounts.is_owner_account(target):
        # Owner is granted only by the local operator CLI, so HTTP admins cannot change it.
        admin.log_admin_action(
            db_path(), account['id'], 'user.update_blocked', target_user_id=user_id,
            metadata=body.model_dump(exclude_none=True), ip_address=_client_ip(request),
        )
        raise HTTPException(403, 'Owner accounts are managed by the server operator')
    if body.role is not None:
        target = accounts.set_role(db_path(), user_id, body.role) or target
    if body.plan is not None:
        target = accounts.set_plan(db_path(), user_id, body.plan) or target
    admin.log_admin_action(
        db_path(), account['id'], 'user.updated',
        target_user_id=user_id, resource_type='account', resource_id=user_id,
        metadata=body.model_dump(exclude_none=True), ip_address=_client_ip(request),
    )
    return target


@app.get('/api/admin/revenue')
def api_admin_revenue(account: dict = Depends(require_admin)):
    return admin.revenue_report(db_path())


@app.get('/api/admin/queue')
def api_admin_queue(status: str | None = None, limit: int = 100, account: dict = Depends(require_admin)):
    return {
        'queue': queue_worker.queue_status(),
        'jobs': queue_worker.list_jobs(db_path(), status=status, limit=limit),
    }


@app.post('/api/admin/jobs/{job_id}/retry')
def api_admin_retry_job(job_id: str, request: Request, account: dict = Depends(require_admin)):
    try:
        item = queue_worker.retry_job(db_path(), job_id, is_admin=True)
    except queue_worker.QueueCapacityError as exc:
        raise HTTPException(429, str(exc)) from exc
    if not item:
        raise HTTPException(404, 'Job not found')
    if not item.pop('_retry_queued', False):
        return item
    pid = item.get('project_id')
    if str(item.get('job_type') or '').startswith('openmotion_'):
        try:
            _submit_openmotion_job(item)
        except Exception as exc:
            queue_worker.mark_failed(db_path(), job_id, f'Retry failed: {str(exc)[:180]}')
            raise HTTPException(422, 'OpenMotion recovery information unavailable.')
    elif pid and (ROOT / pid / 'request.json').is_file():
        req = json.loads((ROOT / pid / 'request.json').read_text())
        state(pid, 'queued', None)
        pool.submit(
            process, pid, req.get('words'), req.get('query', ''),
            req.get('language'), req.get('target_length', 'auto'),
            bool(req.get('auto_edit')), item['id'],
        )
    admin.log_admin_action(
        db_path(), account['id'], 'job.retried',
        target_user_id=item.get('owner'), resource_type='job', resource_id=job_id,
        ip_address=_client_ip(request),
    )
    return item


@app.post('/api/admin/jobs/{job_id}/cancel')
def api_admin_cancel_job(job_id: str, request: Request, account: dict = Depends(require_admin)):
    item = queue_worker.cancel_job(db_path(), job_id, is_admin=True)
    if not item:
        raise HTTPException(404, 'Job not found')
    if item.get('project_id'):
        state(item['project_id'], 'canceled', 'Canceled by administrator')
    admin.log_admin_action(
        db_path(), account['id'], 'job.canceled',
        target_user_id=item.get('owner'), resource_type='job', resource_id=job_id,
        ip_address=_client_ip(request),
    )
    return item


@app.get('/api/admin/system')
def api_admin_system(account: dict = Depends(require_admin)):
    return telemetry.collect_system_telemetry(ROOT, db_path())


@app.get('/api/admin/plans')
def api_admin_plans(account: dict = Depends(require_admin)):
    return billing.get_plan_configs(db_path())


@app.put('/api/admin/plans/{plan_id}')
def api_admin_update_plan(plan_id: str, body: AdminPlanUpdateRequest, request: Request, account: dict = Depends(require_admin)):
    try:
        updated = billing.update_plan_config(db_path(), plan_id, body.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not updated:
        raise HTTPException(404, 'Plan not found')
    admin.log_admin_action(
        db_path(), account['id'], 'plan.updated',
        resource_type='plan', resource_id=plan_id,
        metadata=body.model_dump(exclude_none=True), ip_address=_client_ip(request),
    )
    return updated


@app.get('/api/admin/features')
def api_admin_features(account: dict = Depends(require_admin)):
    return billing.get_feature_flags(db_path())


@app.put('/api/admin/features/{flag_key}')
def api_admin_update_feature(flag_key: str, body: AdminFeatureUpdateRequest, request: Request, account: dict = Depends(require_admin)):
    updated = billing.set_feature_flag(db_path(), flag_key, body.enabled, description=body.description)
    admin.log_admin_action(
        db_path(), account['id'], 'feature.updated',
        resource_type='feature_flag', resource_id=flag_key,
        metadata=body.model_dump(exclude_none=True), ip_address=_client_ip(request),
    )
    return updated


@app.get('/api/admin/audit-logs')
def api_admin_audit_logs(limit: int = 100, account: dict = Depends(require_admin)):
    return admin.list_audit_logs(db_path(), limit=limit)


@app.get('/api/admin/support')
def api_admin_support(account: dict = Depends(require_admin)):
    return billing.list_support_tickets(db_path())


@app.patch('/api/admin/support/{ticket_id}')
def api_admin_support_reply(ticket_id: str, body: AdminSupportReplyRequest, request: Request, account: dict = Depends(require_admin)):
    try:
        updated = billing.update_support_ticket(db_path(), ticket_id, status=body.status, admin_reply=body.admin_reply)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not updated:
        raise HTTPException(404, 'Ticket not found')
    billing.create_notification(
        db_path(), updated['account_id'], 'support',
        f"Support update: {updated['subject']}",
        (body.admin_reply or f"Ticket status updated to {updated['status']}")[:300],
    )
    admin.log_admin_action(
        db_path(), account['id'], 'support.updated',
        target_user_id=updated['account_id'], resource_type='support_ticket', resource_id=ticket_id,
        metadata={'status': updated['status']}, ip_address=_client_ip(request),
    )
    return updated


# =============================================================================
# OpenMotion Motion-Graphics Auto-Edit Endpoints (Async Background Jobs)
# =============================================================================

_OM_VIDEO_EXTS = {'.mp4', '.mov', '.mkv', '.webm', '.m4v'}
_OM_LOGO_EXTS = {'.png', '.webp', '.jpg', '.jpeg'}
_OM_MAX_VIDEO_BYTES = 500 * 1024 * 1024
_OM_MAX_REF_BYTES = 200 * 1024 * 1024
_OM_MAX_LOGO_BYTES = 8 * 1024 * 1024


def _om_bool(val: str | bool | None, default: bool | None = None) -> bool | None:
    if val is None or val == '':
        return default
    if isinstance(val, bool):
        return val
    low = str(val).strip().lower()
    if low in ('1', 'true', 'yes', 'on'):
        return True
    if low in ('0', 'false', 'no', 'off'):
        return False
    return default


def _om_save_upload(upload: UploadFile, dest: Path, max_bytes: int, allowed_exts: set[str], label: str) -> None:
    ext = Path(upload.filename or '').suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(422, f'Unsupported {label} file type ({ext or "unknown"}). Allowed: {", ".join(sorted(allowed_exts))}')
    dest.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    with dest.open('wb') as fh:
        while chunk := upload.file.read(1024 * 1024):
            written += len(chunk)
            if written > max_bytes:
                dest.unlink(missing_ok=True)
                raise HTTPException(413, f'{label} exceeds {max_bytes // (1024 * 1024)} MiB limit.')
            fh.write(chunk)
    if written == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(422, f'Uploaded {label} file is empty.')


def _om_job_result(project_id: str, job_id: str, owner_id: str) -> dict | None:
    meta_file = ROOT / project_id / f'openmotion-{job_id}.json'
    if not meta_file.is_file():
        return None
    try:
        data = json.loads(meta_file.read_text(encoding='utf-8'))
    except Exception:
        return None
    if data.get('storage_key') and data.get('storage_backend') == 'r2':
        try:
            signed = storage.create_signed_download(db_path(), owner_id, data['storage_key'])
            data['signed_download_url'] = signed.get('download_url')
        except Exception:
            pass
    return data


def _om_format_job(item: dict) -> dict:
    pid = str(item.get('project_id') or '')
    jid = str(item.get('id') or '')
    out = dict(item)
    if pid and jid and item.get('status') == 'complete':
        out['result'] = _om_job_result(pid, jid, str(item.get('owner') or ''))
    else:
        out['result'] = None
    return out


def _submit_openmotion_job(item: dict) -> None:
    project_id = str(item.get('project_id') or '')
    job_id = str(item.get('id') or '')
    owner = str(item.get('owner') or '')
    payload = item.get('payload') or {}
    params = payload.get('render_params')
    if not re.fullmatch(r'[a-f0-9]{32}', project_id) or not re.fullmatch(r'[a-f0-9]{32}', job_id) or not owner or not isinstance(params, dict):
        raise ValueError('Missing saved OpenMotion render parameters')
    asset_dir = ROOT / project_id / f'openmotion-{job_id}-assets'
    def asset(key: str) -> str | None:
        name = payload.get(key)
        if not name:
            return None
        if not isinstance(name, str) or Path(name).name != name or not (asset_dir / name).is_file():
            raise ValueError('Saved OpenMotion asset is unavailable')
        return str(asset_dir / name)
    pool.submit(_run_openmotion_job, job_id, owner, project_id, int(params.get('clip_index') or 0), params, asset('logo_filename'), asset('reference_filename'))


def _run_openmotion_job(
    job_id: str,
    account_id: str,
    project_id: str,
    clip_index: int,
    params: dict,
    logo_file_str: str | None,
    ref_file_str: str | None,
) -> None:
    qdb = db_path()
    try:
        queue_worker.mark_running(qdb, job_id, 'Starting OpenMotion render pipeline')
        if queue_worker.is_canceled(qdb, job_id):
            return

        pdir = ROOT / project_id
        source = pdir / 'source.mp4'
        if not source.is_file():
            raise RuntimeError('Source video file is missing.')

        queue_worker.update_progress(qdb, job_id, progress_pct=12, step='preparing_source', message='Inspecting source footage')
        probe = media_env.probe_media(source)
        src_dur = float(probe.get('duration') or 1.0)

        # Build clip descriptor (clip_index == 0 means full uploaded video)
        clip: dict
        if clip_index > 0:
            manifest = pdir / 'manifest.json'
            if not manifest.is_file():
                raise RuntimeError('Project clip manifest is missing.')
            clips = json.loads(manifest.read_text(encoding='utf-8'))
            if not 1 <= clip_index <= len(clips):
                raise RuntimeError(f'Clip #{clip_index} not found in project.')
            clip = clips[clip_index - 1]
        else:
            words = []
            if (pdir / 'transcript.json').is_file():
                try:
                    t_data = json.loads((pdir / 'transcript.json').read_text(encoding='utf-8'))
                    words = t_data.get('words') or []
                except Exception:
                    words = []
            clip = {'start': 0.0, 'end': src_dur, 'words': words, 'title': params.get('headline') or ''}

        # Optional reference video analysis
        ref_profile = params.get('reference_profile')
        if ref_file_str and Path(ref_file_str).is_file():
            queue_worker.update_progress(qdb, job_id, progress_pct=26, step='analyzing_reference', message='Analyzing reference video pacing & color palette')
            ref_profile = openmotion.analyze_reference_video(Path(ref_file_str))

        if queue_worker.is_canceled(qdb, job_id):
            return

        queue_worker.update_progress(qdb, job_id, progress_pct=38, step='compiling_motion_md', message='Compiling Motion Package v0.2 & style plan')
        bk = None
        try:
            bk = brandkit.load_kit(ROOT, account_id)
        except Exception:
            bk = None

        eff_logo = Path(logo_file_str) if (logo_file_str and Path(logo_file_str).is_file()) else None
        if eff_logo is None:
            try:
                eff_logo = brandkit.asset_file(ROOT, account_id, 'logo')
            except Exception:
                eff_logo = None

        plan = openmotion.compile_motion_plan(
            style_id=str(params.get('style') or 'social_highlights'),
            clip=clip,
            source_duration=src_dur,
            mode=str(params.get('mode') or 'export'),
            platform=params.get('platform') or None,
            aspect_ratio=params.get('aspect_ratio') or None,
            resolution=params.get('resolution') or '1080p',
            prompt=str(params.get('prompt') or ''),
            brand_name=str(params.get('brand_name') or ''),
            primary_color=str(params.get('primary_color') or ''),
            accent_color=str(params.get('accent_color') or ''),
            headline=str(params.get('headline') or ''),
            subtitle=str(params.get('subtitle') or ''),
            outro_cta=str(params.get('outro_cta') or ''),
            include_intro=params.get('include_intro'),
            include_outro=params.get('include_outro'),
            captions_enabled=bool(params.get('captions_enabled', True)),
            background_music=params.get('background_music'),
            brand_kit=bk,
            has_logo=eff_logo is not None,
            reference_profile=ref_profile,
            engine=str(params.get('engine') or 'ffmpeg'),
            template=str(params.get('template') or ''),
        )

        # Persist portable Motion Package v0.2 files
        pkg_files = openmotion.build_motion_package_files(plan)
        pkg_dir = pdir / f'openmotion-{job_id}-pkg'
        pkg_dir.mkdir(parents=True, exist_ok=True)
        for fname, content in pkg_files.items():
            (pkg_dir / fname).write_text(content, encoding='utf-8')

        mode = plan['mode']
        out_mp4 = pdir / f'openmotion-{job_id}-{mode}.mp4'

        with queue_worker.gpu_slot():
            if queue_worker.is_canceled(qdb, job_id):
                return
            rendered = openmotion.render_openmotion(
                source,
                clip,
                plan,
                out_mp4,
                root=ROOT,
                account_id=account_id,
                logo_path=eff_logo,
                progress_cb=lambda pct, step, msg: queue_worker.update_progress(qdb, job_id, progress_pct=pct, step=step, message=msg),
                cancel_cb=lambda: queue_worker.is_canceled(qdb, job_id),
            )

        if queue_worker.is_canceled(qdb, job_id):
            out_mp4.unlink(missing_ok=True)
            return

        queue_worker.update_progress(qdb, job_id, progress_pct=94, step='saving_artifacts', message='Saving rendered video & Motion Package')

        storage_backend = 'local-private'
        storage_key = None
        if mode == 'export':
            rev_id = job_id
            # Also mirror as project revision so existing download/export flows work seamlessly
            rev_mp4 = pdir / f'edit-{rev_id}.mp4'
            try:
                shutil.copy2(out_mp4, rev_mp4)
                (pdir / f'edit-{rev_id}.json').write_text(json.dumps({
                    'index': clip_index,
                    'kind': 'openmotion',
                    'style_id': plan['style_id'],
                    'ratio': plan['ratio'],
                    'resolution': plan['resolution'],
                    'encoder': rendered['encoder'],
                    'duration': rendered['duration'],
                    'width': rendered['width'],
                    'height': rendered['height'],
                    'effects_applied': rendered['effects_applied'],
                }), encoding='utf-8')
            except Exception:
                pass

            try:
                key = storage.make_object_key(
                    account_id,
                    f"openmotion-{plan['style_id']}-{plan['ratio'].replace(':', 'x')}-{job_id[:8]}.mp4",
                    project_id=project_id,
                    kind='exports',
                )
                stored_obj = storage.store_file_private(
                    qdb, ROOT, account_id, key, out_mp4,
                    content_type='video/mp4',
                    project_id=project_id,
                    kind='exports',
                )
                storage_backend = stored_obj['backend']
                storage_key = stored_obj['key']
            except Exception:
                storage_backend = 'local-private'

            try:
                billing.record_export(
                    qdb, account_id, project_id, rev_id,
                    kind='openmotion',
                    aspect_ratio=plan['ratio'],
                    resolution=plan['resolution'],
                    encoder=rendered['encoder'],
                    duration_seconds=rendered['duration'],
                    size_bytes=rendered['size_bytes'],
                    effects_applied=rendered['effects_applied'],
                )
                billing.create_notification(
                    qdb, account_id, 'export_complete',
                    'OpenMotion export ready',
                    f"{plan['style_name']} ({plan['width']}x{plan['height']}, {rendered['duration']}s) is ready to download.",
                    project_id=project_id,
                )
            except Exception:
                pass

        result_payload = {
            'job_id': job_id,
            'project_id': project_id,
            'clip_index': clip_index,
            'mode': mode,
            'style_id': plan['style_id'],
            'style_name': plan['style_name'],
            'ratio': plan['ratio'],
            'platform': plan['platform'],
            'width': rendered['width'],
            'height': rendered['height'],
            'fps': rendered['fps'],
            'duration': rendered['duration'],
            'has_audio': rendered['has_audio'],
            'size_bytes': rendered['size_bytes'],
            'encoder': rendered['encoder'],
            'effects_applied': rendered['effects_applied'],
            'media_file': out_mp4.name,
            'media_url': f'/api/openmotion/jobs/{job_id}/media',
            'preview_url': f'/api/openmotion/jobs/{job_id}/media',
            'download_url': f'/api/openmotion/jobs/{job_id}/media?download=1',
            'package_url': f'/api/openmotion/jobs/{job_id}/package',
            'storage_backend': storage_backend,
            'storage_key': storage_key,
            'brand_name': plan['brand_name'],
            'primary_color': plan['primary_color'],
            'accent_color': plan['accent_color'],
            'motion_md': pkg_files['MOTION.md'],
            'design_md': pkg_files['DESIGN.md'],
            'reference_profile': ref_profile,
            'plan': plan,
        }
        (pdir / f'openmotion-{job_id}.json').write_text(json.dumps(result_payload, indent=2), encoding='utf-8')
        queue_worker.mark_complete(
            qdb, job_id,
            f"OpenMotion {mode} complete ({rendered['width']}x{rendered['height']}, {rendered['duration']}s via {rendered['encoder']})",
        )
    except Exception as exc:
        if queue_worker.is_canceled(qdb, job_id):
            return
        queue_worker.mark_failed(qdb, job_id, str(exc)[:400])
    finally:
        # Keep reference uploads for failed or canceled jobs so retry can reproduce them.
        try:
            item = queue_worker.get_job(qdb, job_id)
            if ref_file_str and item and item.get('status') == 'complete':
                Path(ref_file_str).unlink(missing_ok=True)
        except Exception:
            pass


@app.get('/api/openmotion/status')
def api_openmotion_status(account: dict = Depends(current_account)):
    st = openmotion.engine_status()
    st['storage'] = storage.storage_status()
    return st


@app.get('/api/openmotion/styles')
def api_openmotion_styles(account: dict = Depends(current_account)):
    return openmotion.list_styles_payload()


@app.post('/api/openmotion/analyze-reference')
def api_openmotion_analyze_reference(
    reference_video: UploadFile = File(...),
    account: dict = Depends(current_account),
):
    if not billing.is_feature_flag_enabled(db_path(), 'openmotion', default=True):
        raise HTTPException(403, 'OpenMotion Auto-Edit is temporarily disabled.')
    ref_dir = ROOT / '_openmotion' / account['id'] / 'refs'
    ref_id = uuid.uuid4().hex
    ext = Path(reference_video.filename or 'ref.mp4').suffix.lower() or '.mp4'
    temp_path = ref_dir / f'{ref_id}{ext}'
    try:
        _om_save_upload(reference_video, temp_path, _OM_MAX_REF_BYTES, _OM_VIDEO_EXTS, 'reference video')
        profile = openmotion.analyze_reference_video(temp_path)
        profile['reference_id'] = ref_id
        profile['filename'] = Path(reference_video.filename or 'reference.mp4').name[:120]
        (ref_dir / f'{ref_id}.json').write_text(json.dumps(profile, indent=2), encoding='utf-8')
        return profile
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, f'Could not analyze reference video: {str(exc)[:220]}')
    finally:
        temp_path.unlink(missing_ok=True)


@app.post('/api/openmotion/jobs', status_code=202)
def api_openmotion_create_job(
    style: str = Form('social_highlights'),
    mode: str = Form('preview'),
    project_id: str = Form(''),
    clip_index: int = Form(0),
    platform: str = Form(''),
    aspect_ratio: str = Form(''),
    resolution: str = Form('1080p'),
    prompt: str = Form(''),
    brand_name: str = Form(''),
    primary_color: str = Form(''),
    accent_color: str = Form(''),
    headline: str = Form(''),
    subtitle: str = Form(''),
    outro_cta: str = Form(''),
    include_intro: str = Form(''),
    include_outro: str = Form(''),
    captions_enabled: str = Form('true'),
    background_music: str = Form(''),
    save_brand_kit: str = Form('false'),
    reference_profile_json: str = Form(''),
    engine: str = Form('ffmpeg'),
    template: str = Form(''),
    video: UploadFile | None = File(None),
    logo: UploadFile | None = File(None),
    reference_video: UploadFile | None = File(None),
    account: dict = Depends(current_account),
):
    if not billing.is_feature_flag_enabled(db_path(), 'openmotion', default=True):
        raise HTTPException(403, 'OpenMotion Auto-Edit is temporarily disabled.')
    eff_mode = 'preview' if str(mode).strip().lower() == 'preview' else 'export'
    resolution = resolution.strip().lower()
    if resolution not in ('720p', '1080p', '1440p', '4k'):
        raise HTTPException(422, 'Unsupported export resolution.')
    if eff_mode == 'export':
        auth.enforce_resolution(account, resolution)
    if style not in openmotion.OPENMOTION_STYLES:
        raise HTTPException(422, f'Unknown OpenMotion style: {style}')

    eff_project_id = project_id.strip()
    eff_clip_index = max(0, int(clip_index or 0))
    aid = account['id']

    if video is not None and (video.filename or ''):
        eff_project_id = uuid.uuid4().hex
        pdir = ROOT / eff_project_id
        pdir.mkdir(parents=True, exist_ok=True)
        src_dest = pdir / 'source.mp4'
        try:
            _om_save_upload(video, src_dest, _OM_MAX_VIDEO_BYTES, _OM_VIDEO_EXTS, 'video')
            probe = media_env.probe_media(src_dest)
            if not probe.get('valid'):
                raise HTTPException(422, 'Uploaded file is not a valid video.')
            dur = float(probe.get('duration') or 1.0)
            title_stem = Path(video.filename or 'Uploaded Video').stem[:80]
            (pdir / 'meta.json').write_text(json.dumps({
                'title': title_stem,
                'origin': 'openmotion_upload',
                'source': probe,
                'clip_count': 1,
            }), encoding='utf-8')
            (pdir / 'manifest.json').write_text(json.dumps([
                {'start': 0.0, 'end': dur, 'score': 90, 'rank': 1, 'title': title_stem, 'words': []}
            ]), encoding='utf-8')
            with closing(db()) as c, c:
                c.execute('INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,NULL)', (eff_project_id, 'complete', aid))
            eff_clip_index = 0
        except Exception:
            shutil.rmtree(pdir, ignore_errors=True)
            raise
    else:
        if not eff_project_id or not re.fullmatch(r'[a-f0-9]{32}', eff_project_id):
            raise HTTPException(422, 'Provide either a valid project_id or upload a video file.')
        job(eff_project_id, aid, require_write=True)
        if not (ROOT / eff_project_id / 'source.mp4').is_file():
            raise HTTPException(404, 'Project source video not found.')

    job_id = uuid.uuid4().hex
    asset_dir = ROOT / eff_project_id / f'openmotion-{job_id}-assets'

    logo_saved: str | None = None
    if logo is not None and (logo.filename or ''):
        ext = Path(logo.filename or 'logo.png').suffix.lower() or '.png'
        logo_dest = asset_dir / f'logo{ext}'
        _om_save_upload(logo, logo_dest, _OM_MAX_LOGO_BYTES, _OM_LOGO_EXTS, 'logo')
        logo_saved = str(logo_dest)
        if _om_bool(save_brand_kit, False) and ext in ('.png', '.webp'):
            try:
                brandkit.store_asset(ROOT, aid, 'logo', logo.filename or f'logo{ext}', logo_dest.read_bytes())
            except Exception:
                pass

    if _om_bool(save_brand_kit, False) and (brand_name.strip() or accent_color.strip()):
        try:
            patch: dict = {}
            if brand_name.strip():
                patch['name'] = brand_name.strip()[:80]
            if re.fullmatch(r'#[0-9a-fA-F]{6}', accent_color.strip()):
                patch['accent'] = accent_color.strip().upper()
                patch['highlight'] = accent_color.strip().upper()
            if patch:
                brandkit.save_kit(ROOT, aid, patch)
        except Exception:
            pass

    ref_saved: str | None = None
    if reference_video is not None and (reference_video.filename or ''):
        ext = Path(reference_video.filename or 'ref.mp4').suffix.lower() or '.mp4'
        ref_dest = asset_dir / f'reference{ext}'
        _om_save_upload(reference_video, ref_dest, _OM_MAX_REF_BYTES, _OM_VIDEO_EXTS, 'reference video')
        ref_saved = str(ref_dest)

    ref_profile = None
    if reference_profile_json.strip():
        try:
            parsed = json.loads(reference_profile_json)
            if isinstance(parsed, dict):
                ref_profile = parsed
        except Exception:
            ref_profile = None

    params = {
        'style': style,
        'mode': eff_mode,
        'clip_index': eff_clip_index,
        'platform': platform.strip() or None,
        'aspect_ratio': aspect_ratio.strip() or None,
        'resolution': resolution.strip() or '1080p',
        'prompt': prompt.strip()[:1000],
        'brand_name': brand_name.strip()[:60],
        'primary_color': primary_color.strip()[:16],
        'accent_color': accent_color.strip()[:16],
        'headline': headline.strip()[:72],
        'subtitle': subtitle.strip()[:100],
        'outro_cta': outro_cta.strip()[:56],
        'include_intro': _om_bool(include_intro, None),
        'include_outro': _om_bool(include_outro, None),
        'captions_enabled': bool(_om_bool(captions_enabled, True)),
        'background_music': _om_bool(background_music, None),
        'reference_profile': ref_profile,
        'engine': render_engines.validate_engine(engine),
        'template': template.strip()[:64],
    }

    queued = queue_worker.enqueue_job(
        db_path(),
        owner=aid,
        project_id=eff_project_id,
        job_type=f'openmotion_{eff_mode}',
        plan=account.get('plan'),
        gpu_required=True,
        max_attempts=2,
        payload={
            'style': style,
            'mode': eff_mode,
            'clip_index': eff_clip_index,
            'aspect_ratio': params['aspect_ratio'],
            'platform': params['platform'],
            'brand_name': params['brand_name'],
            'render_params': params,
            'logo_filename': Path(logo_saved).name if logo_saved else None,
            'reference_filename': Path(ref_saved).name if ref_saved else None,
        },
        job_id=job_id,
    )
    pool.submit(_run_openmotion_job, job_id, aid, eff_project_id, eff_clip_index, params, logo_saved, ref_saved)
    return _om_format_job(queued)


@app.get('/api/openmotion/jobs')
def api_openmotion_list_jobs(limit: int = 30, account: dict = Depends(current_account)):
    rows = queue_worker.list_jobs(db_path(), owner=account['id'], job_type_prefix='openmotion_', limit=max(1, min(100, int(limit))))
    return {'jobs': [_om_format_job(r) for r in rows]}


@app.get('/api/openmotion/jobs/{job_id}')
def api_openmotion_get_job(job_id: str, account: dict = Depends(current_account)):
    item = queue_worker.get_job(db_path(), job_id)
    if not item or not str(item.get('job_type') or '').startswith('openmotion_'):
        raise HTTPException(404, 'OpenMotion job not found')
    if item['owner'] != account['id'] and account.get('role') != 'admin':
        raise HTTPException(403, 'Access denied')
    return _om_format_job(item)


@app.post('/api/openmotion/jobs/{job_id}/cancel')
def api_openmotion_cancel_job(job_id: str, account: dict = Depends(current_account)):
    item = queue_worker.get_job(db_path(), job_id)
    if not item or not str(item.get('job_type') or '').startswith('openmotion_'):
        raise HTTPException(404, 'OpenMotion job not found')
    try:
        updated = queue_worker.cancel_job(db_path(), job_id, owner=account['id'], is_admin=accounts.is_admin_account(account))
    except PermissionError:
        raise HTTPException(403, 'Access denied')
    return _om_format_job(updated or item)


@app.get('/api/openmotion/jobs/{job_id}/media')
def api_openmotion_media(job_id: str, download: int = 0, account: dict = Depends(current_account)):
    item = queue_worker.get_job(db_path(), job_id)
    if not item or not str(item.get('job_type') or '').startswith('openmotion_'):
        raise HTTPException(404, 'OpenMotion job not found')
    if item['owner'] != account['id'] and account.get('role') != 'admin':
        raise HTTPException(403, 'Access denied')
    pid = str(item.get('project_id') or '')
    meta = _om_job_result(pid, job_id, item['owner'])
    if not meta or not meta.get('media_file'):
        raise HTTPException(404, 'Rendered OpenMotion video is not ready yet')
    target = (ROOT / pid / str(meta['media_file'])).resolve()
    if not target.is_file():
        raise HTTPException(404, 'Rendered OpenMotion file missing')
    style_slug = re.sub(r'[^a-z0-9_-]+', '-', str(meta.get('style_id') or 'video'))
    filename = f'clipper-openmotion-{style_slug}-{job_id[:8]}.mp4'
    return FileResponse(
        target,
        media_type='video/mp4',
        filename=filename,
        headers={'Content-Disposition': f'{"attachment" if download else "inline"}; filename="{filename}"'},
    )


@app.get('/api/openmotion/jobs/{job_id}/package')
def api_openmotion_package(job_id: str, account: dict = Depends(current_account)):
    item = queue_worker.get_job(db_path(), job_id)
    if not item or not str(item.get('job_type') or '').startswith('openmotion_'):
        raise HTTPException(404, 'OpenMotion job not found')
    if item['owner'] != account['id'] and account.get('role') != 'admin':
        raise HTTPException(403, 'Access denied')
    pid = str(item.get('project_id') or '')
    pkg_dir = ROOT / pid / f'openmotion-{job_id}-pkg'
    if not pkg_dir.is_dir():
        raise HTTPException(404, 'Motion Package not found')
    files = {p.name: p.read_text(encoding='utf-8') for p in sorted(pkg_dir.iterdir()) if p.is_file()}
    zip_bytes = openmotion.build_motion_package_zip(files)
    filename = f'clipper-motion-package-{job_id[:8]}.zip'
    return StreamingResponse(
        io.BytesIO(zip_bytes),
        media_type='application/zip',
        headers={'Content-Disposition': f'attachment; filename="{filename}"'},
    )


# ── Pluggable Render Engines (FFmpeg / Remotion / HyperFrames) ───────────────

class EngineClipRequest(BaseModel):
    engine: Literal['remotion', 'hyperframes']
    template: str = Field(default='', max_length=64)
    props: dict[str, object] = Field(default_factory=dict)
    width: int = Field(default=1080, ge=320, le=3840)
    height: int = Field(default=1920, ge=320, le=3840)
    fps: int = Field(default=30, ge=12, le=60)
    duration_s: float = Field(default=3.0, ge=0.5, le=30.0)
    quality: Literal['draft', 'looks', 'delivery', 'standard', 'high'] = 'looks'


@app.get('/api/render/engines')
def api_render_engines(request: Request, refresh: int = 0):
    info = render_engines.probe_render_engines(refresh=bool(refresh))
    acct = _optional_account(request)
    if acct and accounts.is_admin_account(acct):
        return info
    return render_engines.sanitize_render_engines_for_public(info)


@app.get('/api/render/templates')
def api_render_templates(engine: str | None = None, refresh: int = 0):
    try:
        templates = render_engines.list_render_templates(engine=engine, refresh=bool(refresh))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return {'templates': templates}


_ENGINE_RENDERS: set[str] = set()  # accounts with an engine render running
_ENGINE_RENDERS_LOCK = threading.Lock()


@app.post('/api/render/engine-clip')
def api_render_engine_clip(body: EngineClipRequest, account: dict = Depends(current_account)):
    # Only text, colours and numbers from the request: media props would let the renderer fetch any URL.
    try:
        props = render_engines.public_render_props(body.engine, body.template, body.props)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    # Renders are heavy (up to 3840x3840 for 30 s): one at a time per account.
    with _ENGINE_RENDERS_LOCK:
        if account['id'] in _ENGINE_RENDERS:
            raise HTTPException(429, 'A render is already running for your account. Wait for it to finish.')
        _ENGINE_RENDERS.add(account['id'])
    clip_id = uuid.uuid4().hex
    out_dir = ROOT / 'render-clips' / account['id']
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f'{clip_id}.mp4'
    try:
        result = render_engines.render_with_engine(
            body.engine,
            body.template,
            props,
            out_path,
            width=body.width,
            height=body.height,
            fps=body.fps,
            duration_s=body.duration_s,
            quality=body.quality,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except RuntimeError as exc:
        raise HTTPException(503, str(exc))
    finally:
        with _ENGINE_RENDERS_LOCK:
            _ENGINE_RENDERS.discard(account['id'])
    try:
        watermark.stamp(out_path)
    except Exception as exc:
        out_path.unlink(missing_ok=True)
        raise HTTPException(500, _public_error_message(exc, default='Render failed. Please try again.', context='api_render'))
    return {
        'id': clip_id,
        'engine': result['engine'],
        'template': result['template'],
        'width': result['width'],
        'height': result['height'],
        'fps': result['fps'],
        'duration_s': result['duration_s'],
        'file_size': out_path.stat().st_size,
        'media_url': f'/api/render/engine-clip/{clip_id}/media',
    }


@app.get('/api/render/engine-clip/{clip_id}/media')
def api_render_engine_clip_media(clip_id: str, account: dict = Depends(current_account)):
    if not re.fullmatch(r'[a-f0-9]{32}', clip_id):
        raise HTTPException(400, 'Invalid clip id')
    target = ROOT / 'render-clips' / account['id'] / f'{clip_id}.mp4'
    if not target.is_file():
        raise HTTPException(404, 'Rendered clip not found')
    return FileResponse(target, media_type='video/mp4', filename=f'clipex-{clip_id[:8]}.mp4')


class GeneratorStoryboardRequest(BaseModel):
    title: str = ''
    lane: str = 'comedy'
    hook: str = ''
    premise: str = ''
    takeaway: str = ''
    prompt: str = ''
    style_preset: str = 'ricks_clips_stickman'
    target_duration_s: float = 20.13


class GeneratorShortRequest(BaseModel):
    storyboard_id: str | None = None
    storyboard: dict | None = None
    prompt: str = ''
    title: str = ''
    lane: str = 'comedy'
    hook: str = ''
    premise: str = ''
    takeaway: str = ''
    style_preset: str = 'ricks_clips_stickman'
    provider_mode: str = 'local_rig'
    voice: str | None = None
    qa_strict: bool = True


class GeneratorBatchRequest(BaseModel):
    manifest: dict | None = None
    manifest_path: str | None = None
    concepts: list[dict] | None = None
    channel: str = 'CLIPEX'
    style_preset: str = 'ricks_clips_stickman'
    provider_mode: str = 'local_rig'
    concurrency: int = 1
    auto_schedule_youtube: bool = False


class GeneratorYouTubeRequest(BaseModel):
    project_id: str | None = None
    mp4_path: str | None = None
    manifest_path: str | None = None
    concept_id: str | None = None
    title: str = 'CLIPEX Short'
    description: str = ''
    tags: list[str] = Field(default_factory=list)
    publish_at: str
    made_for_kids: bool = False


class GeneratorQuoteRequest(BaseModel):
    tier: str = 'free'
    prompt: str = 'stickman in a sunny park'


@app.get('/api/generator/presets', include_in_schema=False)
def api_generator_presets(account: dict = Depends(current_account)):
    return generator_service.presets_payload()


@app.get('/api/generator/status', include_in_schema=False)
def api_generator_status(account: dict = Depends(current_account)):
    payload = generator_service.presets_payload()
    if payload['engine'] == 'offline':
        return {'status': 'engine_offline', 'queued': True, **payload}
    return {'status': 'ready', 'queued': False, **payload}


@app.post('/api/generator/storyboards', status_code=201, include_in_schema=False)
def api_generator_storyboard(body: GeneratorStoryboardRequest, account: dict = Depends(current_account)):
    return generator_service.create_storyboard(ROOT, body.model_dump())


@app.post('/api/generator/shorts', status_code=202, include_in_schema=False)
def api_generator_short(body: GeneratorShortRequest, account: dict = Depends(current_account)):
    return generator_service.start_short(db_path(), ROOT, account['id'], body.model_dump())


@app.post('/api/generator/batches', status_code=202, include_in_schema=False)
def api_generator_batch(body: GeneratorBatchRequest, account: dict = Depends(current_account)):
    return generator_service.start_batch(db_path(), ROOT, account['id'], body.model_dump())


@app.get('/api/generator/jobs/{job_id}', include_in_schema=False)
def api_generator_job(job_id: str, account: dict = Depends(current_account)):
    if not re.fullmatch(r'[a-f0-9]{32}', job_id):
        raise HTTPException(404, 'Generation job not found')
    item = generator_service.read_job(db_path(), job_id, account['id'])
    if not item:
        raise HTTPException(404, 'Generation job not found')
    return item


@app.get('/api/generator/jobs/{job_id}/keyframes/{index}', include_in_schema=False)
def api_generator_keyframe(job_id: str, index: int, account: dict = Depends(current_account)):
    path = generator_service.keyframe_file(db_path(), job_id, account['id'], index)
    if not path:
        raise HTTPException(404, 'Keyframe not found')
    return FileResponse(path, media_type='image/png')


@app.post('/api/generator/jobs/{job_id}/keyframes/{index}/regenerate', include_in_schema=False)
def api_generator_regenerate(job_id: str, index: int, account: dict = Depends(current_account)):
    try:
        return generator_service.regenerate_keyframe(db_path(), ROOT, account['id'], job_id, index)
    except KeyError:
        raise HTTPException(404, 'Keyframe not found')
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc))


@app.post('/api/generator/quote', include_in_schema=False)
def api_generator_quote(body: GeneratorQuoteRequest, account: dict = Depends(current_account)):
    del account
    try:
        return generator_service.quote_tier(body.tier, body.prompt)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/generator/youtube', include_in_schema=False)
def api_generator_youtube(body: GeneratorYouTubeRequest, account: dict = Depends(current_account)):
    try:
        result = generator_service.schedule_youtube(db_path(), ROOT, account['id'], body.model_dump())
    except PermissionError as exc:
        raise HTTPException(403, str(exc))
    if result.get('status') == 'engine_offline':
        return result
    if result.get('ok') is False and result.get('error') and not result.get('uploaded'):
        # Quota stops and missing credentials are clean JSON, not a gateway 502.
        return result
    return result


# Desktop-only Stickman Creator. No legacy generator/batch/social route is
# invoked, and renderer input can never select a model, provider or local path.
def _native_stickman_owner(request: Request):
    _require_native_stickman(request)
    token = request.cookies.get(COOKIE)
    account = accounts.session_account(db_path(), token) if token else None
    if not account:
        raise HTTPException(401, 'Sign in to your local workspace first')
    return account['id']


@app.get('/api/native/stickman/status', include_in_schema=False)
def native_stickman_status(owner=Depends(_native_stickman_owner)):
    return native_stickman.status(ROOT)


@app.get('/api/native/stickman/jobs', include_in_schema=False)
def native_stickman_list(owner=Depends(_native_stickman_owner)):
    return {'jobs': native_stickman.list_jobs(db_path(), owner, ROOT)}


@app.post('/api/native/stickman/jobs', status_code=202, include_in_schema=False)
async def native_stickman_start(request: Request, owner=Depends(_native_stickman_owner)):
    # Read a tiny bounded JSON body only AFTER actual owner/nonce validation.
    import asyncio
    data = bytearray()
    lengths = request.headers.getlist('content-length')
    if len(lengths) > 1:
        raise HTTPException(400, 'Invalid local storyboard request.')
    try:
        if lengths and not 0 <= int(lengths[0]) <= 4096:
            raise HTTPException(413, 'Local storyboard request is too large.')
        if request.headers.get('content-type', '').split(';')[0].strip().lower() != 'application/json':
            raise ValueError()
        async def receive():
            async for chunk in request.stream():
                if len(data) + len(chunk) > 4096:
                    raise HTTPException(413, 'Local storyboard request is too large.')
                data.extend(chunk)
        await asyncio.wait_for(receive(), timeout=8)
        body = json.loads(data)
    except (ValueError, UnicodeError, asyncio.TimeoutError):
        raise HTTPException(400, 'Invalid local storyboard request.') from None
    finally:
        data.clear()
    try:
        return await run_in_threadpool(native_stickman.start, db_path(), ROOT, owner, body)
    except native_stickman.Invalid as exc:
        raise HTTPException(422, str(exc)) from None
    except native_stickman.Busy as exc:
        raise HTTPException(429, str(exc)) from None
    except native_stickman.Unavailable as exc:
        raise HTTPException(503, str(exc)) from None
    except (OSError, sqlite3.Error):
        raise HTTPException(503, 'The local Stickman engine is unavailable. Check the offline voice and retry.') from None


@app.get('/api/native/stickman/jobs/{job_id}', include_in_schema=False)
def native_stickman_read(job_id: str, owner=Depends(_native_stickman_owner)):
    job = native_stickman.read(db_path(), owner, job_id, ROOT)
    if not job:
        raise HTTPException(404, 'Local Stickman job not found')
    return job


@app.get('/api/native/stickman/jobs/{job_id}/media', include_in_schema=False)
def native_stickman_media(job_id: str, owner=Depends(_native_stickman_owner)):
    path = native_stickman.file(db_path(), ROOT, owner, job_id)
    if not path:
        raise HTTPException(404, 'Local Stickman media is not ready or was removed')
    return FileResponse(path, media_type='video/mp4',
                        filename=f'stickman-{job_id[:8]}.mp4', content_disposition_type='inline')


@app.get('/api/native/stickman/jobs/{job_id}/keyframes/{index}', include_in_schema=False)
def native_stickman_keyframe(job_id: str, index: int, owner=Depends(_native_stickman_owner)):
    path = native_stickman.file(db_path(), ROOT, owner, job_id, index)
    if not path:
        raise HTTPException(404, 'Local Stickman keyframe is not ready or was removed')
    return FileResponse(path, media_type='image/png')


@app.delete('/api/native/stickman/jobs/{job_id}', include_in_schema=False)
def native_stickman_delete(job_id: str, owner=Depends(_native_stickman_owner)):
    try:
        deleted = native_stickman.delete(db_path(), ROOT, owner, job_id)
    except native_stickman.Busy as exc:
        raise HTTPException(409, str(exc)) from None
    except native_stickman.Unavailable as exc:
        raise HTTPException(503, str(exc)) from None
    if not deleted:
        raise HTTPException(404, 'Local Stickman job not found')
    return {'deleted': True}
