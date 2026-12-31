"""FastAPI routes for social media OAuth connections, direct video publishing, scheduling, and analytics."""
from __future__ import annotations

import html
import logging
import os
import re
from contextlib import closing
from pathlib import Path
from typing import Any, Callable, Literal
from urllib.parse import urlencode

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from pydantic import BaseModel, Field

from clipper import auth, social, social_hub, social_providers, social_relay
from clipper.social_providers import SocialProviderError

MAX_THUMBNAIL_BYTES = 10 * 1024 * 1024
_THUMBNAIL_READ_CHUNK = 1024 * 1024
_PUBLIC_SOCIAL_GET_RE = re.compile(
    r'^(?:/api/social/oauth/(?:' + '|'.join(social_providers.PLATFORMS) + r')/callback|/api/social/media/[A-Za-z0-9._-]+)$'
)


class _OAuthCallbackAccessFilter(logging.Filter):
    """Uvicorn access records include the request path and query in args[2]. Drops OAuth codes and signed URL tokens."""
    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) == 5 and isinstance(args[2], str):
            path, sep, _query = args[2].partition('?')
            if sep and (re.fullmatch(r'/api/social/oauth/[^/]+/callback', path)
                        or path == social_relay.RETURN_PATH or path == '/oauth/authorize'):
                record.args = (*args[:2], path, *args[3:])
            signed = re.match(r'/api/(?:storage/(?:upload|download)|social/media)/', path)
            if signed:
                record.args = (*args[:2], signed.group() + '[token]', *args[3:])
        return True


def is_public_social_request(method: str, path: str) -> bool:
    """True only for browser OAuth callbacks and signed media URLs (verified via state/HMAC token)."""
    return method in ('GET', 'HEAD') and bool(_PUBLIC_SOCIAL_GET_RE.match(path or ''))


class SocialOAuthStartRequest(BaseModel):
    desktop: bool = False
    return_to: str = Field(default='', max_length=300)
    reconnect_connection_id: str | None = Field(default=None, max_length=80)


class SocialPostTarget(BaseModel):
    social_account_id: str = Field(min_length=1, max_length=80)
    title: str | None = Field(default=None, max_length=255)
    caption: str | None = Field(default=None, max_length=5000)
    hashtags: list[str] | None = None
    privacy: str | None = Field(default=None, max_length=60)
    platform_options: dict[str, Any] | None = None
    thumbnail_path: str | None = Field(default=None, max_length=500)
    thumbnail_source: str | None = Field(default=None, max_length=80)


class SocialPostCreateRequest(BaseModel):
    project_id: str = Field(min_length=1, max_length=80)
    clip_index: int = Field(ge=1)
    edit_revision: str | None = Field(default=None, max_length=80)
    social_account_id: str | None = Field(default=None, max_length=80)
    title: str = Field(default='', max_length=255)
    caption: str = Field(default='', max_length=5000)
    hashtags: list[str] = Field(default_factory=list, max_length=30)
    privacy: str | None = Field(default=None, max_length=60)
    platform_options: dict[str, Any] = Field(default_factory=dict)
    thumbnail_path: str | None = Field(default=None, max_length=500)
    thumbnail_source: str | None = Field(default=None, max_length=80)
    mode: Literal['draft', 'scheduled', 'immediate'] = 'scheduled'
    scheduled_at: str | None = None
    timezone: str = Field(default='UTC', max_length=80)
    idempotency_key: str | None = Field(default=None, max_length=120)
    defer_immediate: bool = False
    targets: list[SocialPostTarget] | None = None


class SocialPostUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=255)
    caption: str | None = Field(default=None, max_length=5000)
    hashtags: list[str] | None = None
    privacy: str | None = Field(default=None, max_length=60)
    platform_options: dict[str, Any] | None = None
    thumbnail_path: str | None = Field(default=None, max_length=500)
    scheduled_at: str | None = None
    timezone: str | None = Field(default=None, max_length=80)
    status: Literal['draft', 'scheduled', 'cancelled'] | None = None


def _base_url(request: Request) -> str:
    return (os.environ.get('CLIPPER_PUBLIC_URL') or str(request.base_url)).strip().rstrip('/')


# Setup details for the people who run CLIPEX. Customers only learn whether a platform can be connected.
_OPERATOR_FIELDS = ('missing_env', 'required_env', 'optional_env', 'scopes', 'redirect_uri', 'docs_url', 'api_tier',
                    'review_requirements', 'notes')


def _callback_html(
    title: str, heading: str, message: str, ok: bool, status_code: int = 200, *, in_app: bool = False,
) -> HTMLResponse:
    link = '' if in_app else '<a href="/studio">Return to CLIPEX Studio</a>'
    accent = '#34d399' if ok else '#fb7185'
    return HTMLResponse(
        f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#08080a;color:#eee;font:15px/1.55 system-ui,Segoe UI,sans-serif;padding:24px;box-sizing:border-box}}
main{{width:100%;max-width:420px;background:#141418;border:1px solid #2a2a32;border-radius:20px;padding:28px;text-align:center}}
.dot{{width:10px;height:10px;border-radius:999px;background:{accent};display:inline-block;margin-right:8px}}
h1{{font-size:20px;margin:0 0 10px}}p{{color:#a8a8b3;margin:0 0 18px}}
a{{display:inline-block;padding:10px 16px;border-radius:10px;background:#ececec;color:#09090b;text-decoration:none;font-weight:600;font-size:13px}}</style></head>
<body><main><h1><span class="dot"></span>{html.escape(heading)}</h1><p>{html.escape(message)}</p>
{link}</main></body></html>''',
        status_code=status_code,
        headers={'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "frame-ancestors 'none'"},
    )


def install(
    app: FastAPI,
    *,
    db_path: Callable[[], Path],
    root_dir: Callable[[], Path],
    current_account: Callable,
    clip_list: Callable,
) -> None:
    access_logger = logging.getLogger('uvicorn.access')
    if not any(isinstance(f, _OAuthCallbackAccessFilter) for f in access_logger.filters):
        access_logger.addFilter(_OAuthCallbackAccessFilter())
    social_hub.install(app, db_path=db_path, base_url=_base_url)

    def enforce_publishing(account: dict, connection_ids: list[str] | None = None) -> None:
        # An installed app cannot know the customer's plan. For accounts connected through hosted
        # CLIPEX, the hosted backend checks it when connecting and again for every upload.
        if not social_relay.has_linked_accounts(db_path(), account['id'], connection_ids):
            auth.enforce_feature(account, 'publishing')

    def enforce_post(account: dict, post_id: str) -> None:
        post = social.get_post(db_path(), account['id'], post_id)
        enforce_publishing(account, [post['social_account_id']] if post else [])

    @app.get('/api/social/platforms')
    def api_social_platforms(request: Request, account: dict = Depends(current_account)):
        out = social.platform_statuses(db_path(), base_url=_base_url(request))
        hosted = social_relay.availability() if social_relay.hub_url() else {}
        operator = auth.is_admin(account)
        for item in out['platforms']:
            if item['id'] in hosted:
                item.update(configured=hosted[item['id']], missing_env=[],
                            redirect_uri=social.redirect_uri_for(item['id'], social_relay.hub_url()))
            if not operator:
                for name in _OPERATOR_FIELDS:
                    item.pop(name, None)
        if not operator:
            # A fixed list, so that diagnostics added later stay with operators.
            out = {k: out[k] for k in ('platforms', 'public_media_ready')}
        return {**out, 'operator': operator}

    @app.get('/api/social/accounts')
    def api_social_accounts(platform: str | None = None, account: dict = Depends(current_account)):
        social_relay.sync_quietly(db_path(), account['id'])
        return {'accounts': social.list_connections(db_path(), account['id'], platform=platform)}

    @app.post('/api/social/oauth/{platform}/start')
    def api_social_oauth_start(
        platform: str,
        request: Request,
        body: SocialOAuthStartRequest = SocialOAuthStartRequest(),
        account: dict = Depends(current_account),
    ):
        relayed = social_relay.enabled(platform)
        if not relayed:
            auth.enforce_feature(account, 'publishing')
        try:
            if relayed:
                return social_relay.start(
                    db_path(),
                    owner=account['id'],
                    platform=platform,
                    port=int((request.scope.get('server') or ('', 0))[1] or 80),
                    reconnect_id=body.reconnect_connection_id,
                )
            return social.start_oauth(
                db_path(),
                owner=account['id'],
                platform=platform,
                base_url=_base_url(request),
                return_to=body.return_to,
                desktop=body.desktop,
                reconnect_connection_id=body.reconnect_connection_id,
            )
        except SocialProviderError as exc:
            spec = social_providers.get_spec(platform)
            detail: dict[str, Any] = {
                'code': exc.error_code or 'oauth_unavailable',
                'message': str(exc),
                'platform': spec.id,
            }
            if auth.is_admin(account) and not relayed:
                detail.update(missing_env=social_providers.missing_env_vars(spec.id), docs_url=spec.docs_url)
            raise HTTPException(status_code=exc.status_code or 503, detail=detail)
        except ValueError as exc:
            raise HTTPException(422, str(exc))

    @app.get('/api/social/oauth/flows/{flow_id}')
    def api_social_oauth_flow_status(flow_id: str, request: Request, account: dict = Depends(current_account)):
        poll_token = (request.headers.get('x-flow-token') or '').strip()
        poll = social_relay.poll if social_relay.hub_url() else social.poll_desktop_flow
        res = poll(db_path(), owner=account['id'], flow_id=flow_id, poll_token=poll_token)
        if res is None and social_relay.hub_url():
            res = social.poll_desktop_flow(db_path(), owner=account['id'], flow_id=flow_id, poll_token=poll_token)
        if res is None:
            raise HTTPException(404, 'OAuth flow not found or invalid token')
        return res

    @app.get(social_relay.RETURN_PATH)
    def api_social_link_return(state: str = '', code: str = '', error: str = ''):
        """Installed app only: the browser comes back from CLIPEX sign-in and goes on to the provider."""
        try:
            target = social_relay.finish_sign_in(db_path(), state=state, code=code, error=error)
        except SocialProviderError as exc:
            return _callback_html('Not connected', 'Account not connected', f'{exc} You can close this tab.', ok=False,
                                  status_code=exc.status_code or 400, in_app=True)
        return RedirectResponse(target, status_code=303, headers={'Cache-Control': 'no-store'})

    @app.get('/api/social/oauth/{platform}/callback')
    def api_social_oauth_callback(
        platform: str,
        state: str = '',
        code: str | None = None,
        error: str | None = None,
        error_description: str | None = None,
    ):
        try:
            res = social.complete_oauth(
                db_path(),
                platform=platform,
                state=state,
                code=code,
                error=error,
                error_description=error_description,
            )
        except SocialProviderError as exc:
            return _callback_html(
                'Connection failed',
                'Could not connect account',
                str(exc),
                ok=False,
                status_code=exc.status_code or 400,
            )
        except ValueError as exc:
            return _callback_html('Connection failed', 'Unsupported platform', str(exc), ok=False, status_code=400)

        label = social_providers.get_spec(platform).label
        if res['desktop']:
            if res['ok']:
                count = len(res['connections'])
                msg = f'Connected {count} {label} account{"s" if count != 1 else ""}. You can close this tab and return to the CLIPEX app.'
                return _callback_html('Account connected', f'{label} connected', msg, ok=True, in_app=True)
            return _callback_html(
                'Not connected',
                f'{label} not connected',
                f'{res["error"]} You can close this tab and return to the CLIPEX app.',
                ok=False,
                status_code=400,
                in_app=True,
            )

        target = res.get('return_to') or '/studio?tool=socials'
        joiner = '&' if '?' in target else '?'
        query = urlencode({
            'social_oauth': 'ok' if res['ok'] else 'error',
            'platform': platform,
            'count': len(res['connections']),
            **({'error': res['error']} if not res['ok'] and res.get('error') else {}),
        })
        return RedirectResponse(target + joiner + query, status_code=303, headers={'Cache-Control': 'no-store'})

    @app.post('/api/social/accounts/{connection_id}/refresh')
    def api_social_account_refresh(connection_id: str, account: dict = Depends(current_account)):
        enforce_publishing(account, [connection_id])
        try:
            return social.refresh_connection_token(db_path(), account['id'], connection_id)
        except ValueError as exc:
            raise HTTPException(404, str(exc))
        except SocialProviderError as exc:
            raise HTTPException(status_code=exc.status_code or 400, detail={'code': exc.error_code or 'refresh_failed', 'message': str(exc)})

    @app.delete('/api/social/accounts/{connection_id}')
    def api_social_account_disconnect(connection_id: str, account: dict = Depends(current_account)):
        try:
            updated = social.disconnect_connection(db_path(), account['id'], connection_id)
        except SocialProviderError as exc:
            raise HTTPException(status_code=exc.status_code or 503, detail={'code': exc.error_code or 'disconnect_failed', 'message': str(exc)})
        if not updated:
            raise HTTPException(404, 'Social account not found')
        return updated

    @app.post('/api/social/thumbnails/upload', status_code=201)
    async def api_social_thumbnail_upload(
        file: UploadFile = File(...),
        account: dict = Depends(current_account),
    ):
        enforce_publishing(account)
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = await file.read(_THUMBNAIL_READ_CHUNK)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_THUMBNAIL_BYTES:
                raise HTTPException(413, 'Thumbnail must be 10 MB or smaller')
            chunks.append(chunk)
        data = b''.join(chunks)
        if not data:
            raise HTTPException(422, 'Thumbnail file is empty')
        try:
            stored_path = social.store_custom_thumbnail(root_dir(), account['id'], data, file.filename or 'thumb.jpg')
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        return {'thumbnail_path': stored_path, 'filename': file.filename or 'thumb.jpg', 'size_bytes': len(data)}

    @app.get('/api/social/posts')
    def api_social_posts_list(
        platform: str | None = None,
        status: str | None = None,
        project_id: str | None = None,
        account: dict = Depends(current_account),
    ):
        return {
            'posts': social.list_posts(
                db_path(),
                account['id'],
                platform=platform,
                status=status,
                project_id=project_id,
            )
        }

    @app.get('/api/social/posts/{post_id}')
    def api_social_post_get(post_id: str, account: dict = Depends(current_account)):
        post = social.get_post(db_path(), account['id'], post_id)
        if not post:
            raise HTTPException(404, 'Social post not found')
        return post

    @app.post('/api/social/posts', status_code=201)
    async def api_social_posts_create(body: SocialPostCreateRequest, account: dict = Depends(current_account)):
        enforce_publishing(account, [t.social_account_id for t in body.targets or []] or [body.social_account_id or ''])
        items = clip_list(body.project_id, account['id'])
        if not 1 <= body.clip_index <= len(items):
            raise HTTPException(404, 'Clip not found')

        targets = body.targets or []
        if not targets:
            if not body.social_account_id:
                raise HTTPException(422, 'Select at least one connected social account.')
            targets = [SocialPostTarget(
                social_account_id=body.social_account_id,
                title=body.title,
                caption=body.caption,
                hashtags=body.hashtags,
                privacy=body.privacy,
                platform_options=body.platform_options,
                thumbnail_path=body.thumbnail_path,
                thumbnail_source=body.thumbnail_source,
            )]

        # Validate all target policies before creating/claiming any post. An
        # invalid YouTube audience in a mixed batch must not publish TikTok first.
        for t in targets:
            acct = social.get_connection(db_path(), account['id'], t.social_account_id)
            if not acct:
                raise HTTPException(422, 'Connected social account not found')
            opts = body.platform_options if t.platform_options is None else t.platform_options
            try:
                social_providers.check_post_mode(acct['platform'], opts, acct['scopes'])
            except SocialProviderError as exc:
                raise HTTPException(422, str(exc)) from exc
        created: list[dict[str, Any]] = []
        for idx, t in enumerate(targets):
            idem = None
            if body.idempotency_key:
                idem = body.idempotency_key if len(targets) == 1 else f'{body.idempotency_key}:{t.social_account_id}:{idx}'
            try:
                post = social.create_post(
                    db_path(),
                    root_dir(),
                    owner=account['id'],
                    social_account_id=t.social_account_id,
                    project_id=body.project_id,
                    clip_index=body.clip_index,
                    edit_revision=body.edit_revision,
                    title=body.title if t.title is None else t.title,
                    caption=body.caption if t.caption is None else t.caption,
                    hashtags=body.hashtags if t.hashtags is None else t.hashtags,
                    thumbnail_path=body.thumbnail_path if t.thumbnail_path is None else t.thumbnail_path,
                    thumbnail_source=body.thumbnail_source if t.thumbnail_source is None else t.thumbnail_source,
                    privacy=body.privacy if t.privacy is None else t.privacy,
                    platform_options=body.platform_options if t.platform_options is None else t.platform_options,
                    mode=body.mode,
                    scheduled_at=body.scheduled_at,
                    tz_name=body.timezone,
                    idempotency_key=idem,
                )
            except ValueError as exc:
                raise HTTPException(422, str(exc))
            if body.mode == 'immediate' and not body.defer_immediate and not post.get('duplicate') and post.get('status') != 'published':
                claimed, queued_post = social.claim_post_for_immediate_publish(db_path(), account['id'], post['id'])
                if queued_post:
                    post = queued_post
                if claimed:
                    social.enqueue_claimed_post(db_path(), root_dir(), post['id'])
            created.append(post)

        return {'posts': created, 'post': created[0]}

    @app.patch('/api/social/posts/{post_id}')
    def api_social_post_update(post_id: str, body: SocialPostUpdateRequest, account: dict = Depends(current_account)):
        enforce_post(account, post_id)
        try:
            updated = social.update_post(
                db_path(),
                root_dir(),
                account['id'],
                post_id,
                body.model_dump(exclude_unset=True),
            )
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        if not updated:
            raise HTTPException(404, 'Social post not found')
        return updated

    @app.post('/api/social/posts/{post_id}/publish-now')
    def api_social_post_publish_now(post_id: str, account: dict = Depends(current_account)):
        enforce_post(account, post_id)
        try:
            claimed, updated = social.claim_post_for_immediate_publish(db_path(), account['id'], post_id)
        except ValueError as exc:
            raise HTTPException(409, str(exc))
        if not updated:
            raise HTTPException(404, 'Social post not found')
        if claimed:
            social.enqueue_claimed_post(db_path(), root_dir(), post_id)
        return updated

    @app.post('/api/social/posts/{post_id}/retry')
    def api_social_post_retry(post_id: str, account: dict = Depends(current_account)):
        enforce_post(account, post_id)
        try:
            updated = social.retry_post(db_path(), account['id'], post_id)
        except ValueError as exc:
            raise HTTPException(409, str(exc))
        if not updated:
            raise HTTPException(404, 'Social post not found')
        return updated

    @app.delete('/api/social/posts/{post_id}')
    def api_social_post_cancel(post_id: str, account: dict = Depends(current_account)):
        if not social.cancel_post(db_path(), account['id'], post_id):
            raise HTTPException(404, 'Cancellable social post not found')
        return {'id': post_id, 'status': 'cancelled'}

    @app.post('/api/social/posts/{post_id}/analytics/sync')
    def api_social_post_analytics_sync(post_id: str, account: dict = Depends(current_account)):
        enforce_post(account, post_id)
        try:
            updated = social.sync_post_analytics(db_path(), account['id'], post_id)
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        except SocialProviderError as exc:
            raise HTTPException(status_code=exc.status_code or 400, detail={'message': str(exc)})
        if not updated:
            raise HTTPException(404, 'Social post not found')
        return updated

    @app.get('/api/social/analytics')
    def api_social_analytics(account: dict = Depends(current_account)):
        return social.analytics_summary(db_path(), account['id'])

    @app.get('/api/social/media/{token}')
    def api_social_media_fetch(token: str):
        try:
            payload = social.verify_social_media_token(token)
        except (ValueError, HTTPException) as exc:
            raise HTTPException(403, str(exc))
        post_id = str(payload.get('post_id') or '')
        owner = str(payload.get('owner') or '')
        with closing(social.connect(db_path())) as c:
            row = c.execute(
                'SELECT project_id, clip_index, edit_revision FROM social_posts WHERE id=? AND owner=?',
                (post_id, owner),
            ).fetchone()
        if not row:
            raise HTTPException(404, 'Media not found')
        try:
            video_path = social.resolve_clip_video_path(
                root_dir(),
                row['project_id'],
                int(row['clip_index']),
                row['edit_revision'],
            )
        except FileNotFoundError:
            raise HTTPException(404, 'Rendered clip MP4 missing')
        return FileResponse(video_path, media_type='video/mp4', filename=f'clipex-{post_id[:8]}.mp4')
