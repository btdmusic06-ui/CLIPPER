"""Hosted side of social account linking for installed CLIPEX apps.

The hosted backend owns the YouTube and TikTok developer credentials, runs the provider
sign-in and stores the encrypted tokens. An installed app signs in once through
/oauth/authorize with scope "social" and gets a key that opens only the routes below.
It can list, connect, refresh and disconnect that customer's own accounts, and borrow a
short-lived access token to upload a clip straight from the PC. Refresh tokens and the
developer credentials are never returned.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field

from clipper import api_keys, auth, social, social_providers
from clipper.social_providers import SocialProviderError

LINK_PLATFORMS = ('youtube', 'tiktok')
REQUESTS_PER_MINUTE = 240


class LinkStartRequest(BaseModel):
    reconnect_connection_id: str | None = Field(default=None, max_length=80)


def _problem(exc: SocialProviderError, fallback: int = 400) -> HTTPException:
    return HTTPException(
        status_code=exc.status_code or fallback,
        detail={'code': exc.error_code or 'social_error', 'message': str(exc), 'auth_required': exc.auth_required},
    )


def install(app: FastAPI, *, db_path: Callable[[], Path], base_url: Callable[[Request], str]) -> None:

    def linked_account(request: Request, response: Response) -> dict[str, Any]:
        header = request.headers.get('authorization') or ''
        info = api_keys.authenticate_bearer(db_path(), header[7:].strip()) if header.lower().startswith('bearer ') else None
        # An ordinary API key, even an admin one, is not enough: these routes hand out access tokens.
        if not info or api_keys.SOCIAL_LINK_SCOPE not in info['_api_key']['scopes']:
            raise HTTPException(401, 'Sign in to CLIPEX again to use your social accounts')
        if not api_keys.rate_limiter.check(info['_api_key']['id'], limit_override=REQUESTS_PER_MINUTE)[0]:
            raise HTTPException(429, 'Too many requests. Wait a minute.')
        response.headers['Cache-Control'] = 'no-store'
        return info

    def own_connection(account: dict[str, Any], connection_id: str) -> dict[str, Any]:
        found = social.get_connection(db_path(), account['id'], connection_id)
        if not found or found['platform'] not in LINK_PLATFORMS:
            raise HTTPException(404, 'Social account not found')
        return found

    @app.get('/api/social/link/availability')
    def link_availability():
        """Public: which connect buttons an installed app can offer. Says nothing about why one is off."""
        return {'platforms': {p: social_providers.is_configured(p) for p in LINK_PLATFORMS}}

    @app.post('/api/social/link/{platform}/start')
    def link_start(platform: str, request: Request, body: LinkStartRequest = LinkStartRequest(),
                   account: dict = Depends(linked_account)):
        if platform not in LINK_PLATFORMS:
            raise HTTPException(404, 'Unsupported social platform')
        auth.enforce_feature(account, 'publishing')
        try:
            return social.start_oauth(
                db_path(), owner=account['id'], platform=platform, base_url=base_url(request), desktop=True,
                reconnect_connection_id=body.reconnect_connection_id,
            )
        except SocialProviderError as exc:
            raise _problem(exc, 503)
        except ValueError as exc:
            raise HTTPException(422, str(exc))

    @app.get('/api/social/link/flows/{flow_id}')
    def link_flow(flow_id: str, request: Request, account: dict = Depends(linked_account)):
        found = social.poll_desktop_flow(
            db_path(), owner=account['id'], flow_id=flow_id,
            poll_token=(request.headers.get('x-flow-token') or '').strip(),
        )
        if found is None:
            raise HTTPException(404, 'Connection request not found')
        return found

    @app.get('/api/social/link/accounts')
    def link_accounts(account: dict = Depends(linked_account)):
        return {'accounts': [a for a in social.list_connections(db_path(), account['id'])
                             if a['platform'] in LINK_PLATFORMS]}

    @app.post('/api/social/link/accounts/{connection_id}/token')
    def link_token(connection_id: str, account: dict = Depends(linked_account)):
        """A short-lived access token for one upload. This is where the plan is checked for desktop publishing."""
        auth.enforce_feature(account, 'publishing')
        own_connection(account, connection_id)
        try:
            token, row = social.ensure_valid_access_token(db_path(), account['id'], connection_id)
        except SocialProviderError as exc:
            raise _problem(exc)
        return {'access_token': token, 'expires_at': row['token_expires_at']}

    @app.post('/api/social/link/accounts/{connection_id}/refresh')
    def link_refresh(connection_id: str, account: dict = Depends(linked_account)):
        own_connection(account, connection_id)
        try:
            return social.refresh_connection_token(db_path(), account['id'], connection_id)
        except SocialProviderError as exc:
            raise _problem(exc)

    @app.delete('/api/social/link/accounts/{connection_id}')
    def link_disconnect(connection_id: str, account: dict = Depends(linked_account)):
        own_connection(account, connection_id)
        return social.disconnect_connection(db_path(), account['id'], connection_id)

    @app.delete('/api/social/link', status_code=204)
    def link_sign_out(account: dict = Depends(linked_account)):
        api_keys.revoke_key(db_path(), account['id'], account['_api_key']['id'])
        return Response(status_code=204)
