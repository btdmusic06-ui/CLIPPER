"""Official OAuth 2.0 and video publishing adapters for YouTube, TikTok, Instagram, Facebook, LinkedIn, and X.

Every adapter calls the platform's documented official endpoints directly using ``httpx``.
No mock accounts, stubbed connections, or fake publish results exist here.
When a platform's developer credentials are absent, configuration checks report the
exact missing environment variables and platform review requirements.
"""
from __future__ import annotations

import base64
import hashlib
import mimetypes
import os
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

PLATFORMS = ('youtube', 'tiktok', 'instagram', 'facebook', 'linkedin', 'x')
TIKTOK_DIRECT_POST_SCOPE = 'video.publish'
META_GRAPH_VERSION = 'v22.0'
DEFAULT_LINKEDIN_VERSION = '202603'
MAX_HTTP_TIMEOUT = 120.0
DEFAULT_POLL_INTERVAL = 2.0
MAX_POLL_ATTEMPTS = 45


class SocialProviderError(RuntimeError):
    """Structured error from an official social platform API."""

    def __init__(
        self,
        message: str,
        *,
        platform: str = '',
        status_code: int | None = None,
        transient: bool = False,
        auth_required: bool = False,
        error_code: str = '',
        action: str = '',
    ) -> None:
        super().__init__(message)
        self.platform = platform
        self.status_code = status_code
        self.transient = transient
        self.auth_required = auth_required
        self.error_code = error_code
        self.action = action


@dataclass(frozen=True)
class PlatformSpec:
    id: str
    label: str
    env_vars: tuple[str, ...]
    optional_env_vars: tuple[str, ...]
    scopes: tuple[str, ...]
    docs_url: str
    api_tier: str
    review_requirements: str
    supports_refresh: bool
    supports_thumbnail: bool
    supports_analytics: bool
    supports_title: bool
    supports_direct_upload: bool
    requires_public_media_url: bool
    max_caption_length: int
    max_title_length: int
    max_video_mb: int
    recommended_ratios: tuple[str, ...]
    privacy_options: tuple[str, ...]
    default_privacy: str
    notes: str = ''


PLATFORM_SPECS: dict[str, PlatformSpec] = {
    'youtube': PlatformSpec(
        id='youtube',
        label='YouTube Shorts',
        env_vars=('YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'),
        optional_env_vars=(),
        scopes=(
            'https://www.googleapis.com/auth/youtube.upload',
            'https://www.googleapis.com/auth/youtube.readonly',
        ),
        docs_url='https://developers.google.com/youtube/data/guides/authentication',
        api_tier='Free quota (100 uploads/day for the whole project by default)',
        review_requirements='Google OAuth verification is needed for more than 100 users and to remove the unverified-app warning. A YouTube API audit is only needed for more than 100 uploads a day.',
        supports_refresh=True,
        supports_thumbnail=True,
        supports_analytics=True,
        supports_title=True,
        supports_direct_upload=True,
        requires_public_media_url=False,
        max_caption_length=5000,
        max_title_length=100,
        max_video_mb=256000,
        recommended_ratios=('9:16', '16:9'),
        privacy_options=('private', 'unlisted', 'public'),
        default_privacy='private',
        notes='Supports Shorts and standard videos via resumable upload plus custom thumbnails.',
    ),
    'tiktok': PlatformSpec(
        id='tiktok',
        label='TikTok',
        env_vars=('TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'),
        optional_env_vars=('TIKTOK_DIRECT_POST',),
        scopes=('user.info.basic', 'video.upload'),
        docs_url='https://developers.tiktok.com/doc/content-posting-api-get-started',
        api_tier='Free developer access (audit required for Direct Post to public profiles)',
        review_requirements='TikTok Login Kit + Content Posting API review required. Unaudited apps must post as inbox drafts or SELF_ONLY private posts.',
        supports_refresh=True,
        supports_thumbnail=False,
        supports_analytics=False,
        supports_title=True,
        supports_direct_upload=True,
        requires_public_media_url=False,
        max_caption_length=2200,
        max_title_length=150,
        max_video_mb=4096,
        recommended_ratios=('9:16',),
        privacy_options=('SELF_ONLY', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'PUBLIC_TO_EVERYONE'),
        default_privacy='SELF_ONLY',
        notes='Uses FILE_UPLOAD chunked upload directly from CLIPEX. Choose direct_post or inbox_draft mode.',
    ),
    'instagram': PlatformSpec(
        id='instagram',
        label='Instagram Reels',
        env_vars=('INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET'),
        optional_env_vars=(),
        scopes=('instagram_business_basic', 'instagram_business_content_publish', 'instagram_business_manage_insights'),
        docs_url='https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login',
        api_tier='Free Meta developer app (requires Business or Creator Instagram account)',
        review_requirements='Meta App Review required for instagram_business_content_publish and instagram_business_manage_insights before non-tester accounts can connect.',
        supports_refresh=True,
        supports_thumbnail=False,
        supports_analytics=True,
        supports_title=False,
        supports_direct_upload=False,
        requires_public_media_url=True,
        max_caption_length=2200,
        max_title_length=0,
        max_video_mb=1024,
        recommended_ratios=('9:16', '4:5'),
        privacy_options=('public',),
        default_privacy='public',
        notes='Meta Graph API fetches Reels from a publicly reachable HTTPS video_url (configure R2 or HTTPS CLIPPER_PUBLIC_URL).',
    ),
    'facebook': PlatformSpec(
        id='facebook',
        label='Facebook',
        env_vars=('FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'),
        optional_env_vars=(),
        scopes=('pages_show_list', 'pages_read_engagement', 'pages_manage_posts'),
        docs_url='https://developers.facebook.com/docs/video-api/guides/publishing',
        api_tier='Free Meta developer app (publishes to Facebook Pages, not personal profiles)',
        review_requirements='Meta App Review required for pages_show_list, pages_read_engagement, and pages_manage_posts for non-tester accounts.',
        supports_refresh=True,
        supports_thumbnail=True,
        supports_analytics=True,
        supports_title=True,
        supports_direct_upload=True,
        requires_public_media_url=False,
        max_caption_length=63206,
        max_title_length=255,
        max_video_mb=10240,
        recommended_ratios=('9:16', '16:9', '1:1', '4:5'),
        privacy_options=('public',),
        default_privacy='public',
        notes='Connects every authorized Facebook Page as its own account. Supports Reels (3-phase upload) and Page feed videos.',
    ),
    'linkedin': PlatformSpec(
        id='linkedin',
        label='LinkedIn',
        env_vars=('LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'),
        optional_env_vars=('LINKEDIN_API_VERSION', 'LINKEDIN_ENABLE_ORG_SCOPES'),
        scopes=('openid', 'profile', 'w_member_social'),
        docs_url='https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api',
        api_tier='Free Share on LinkedIn product (Community Management API approval needed for Company Pages & analytics)',
        review_requirements='Enable "Sign In with LinkedIn using OpenID Connect" and "Share on LinkedIn". Company Page posting requires approved Community Management API access and LINKEDIN_ENABLE_ORG_SCOPES=1.',
        supports_refresh=True,
        supports_thumbnail=True,
        supports_analytics=False,
        supports_title=True,
        supports_direct_upload=True,
        requires_public_media_url=False,
        max_caption_length=3000,
        max_title_length=200,
        max_video_mb=5120,
        recommended_ratios=('1:1', '16:9', '9:16'),
        privacy_options=('PUBLIC', 'CONNECTIONS'),
        default_privacy='PUBLIC',
        notes='Uses LinkedIn REST Videos API chunked upload with ETag finalization and POST /rest/posts.',
    ),
    'x': PlatformSpec(
        id='x',
        label='X',
        env_vars=('X_CLIENT_ID', 'X_CLIENT_SECRET'),
        optional_env_vars=(),
        scopes=('tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'),
        docs_url='https://docs.x.com/x-api/media/quickstart/media-upload-chunked',
        api_tier='Paid X API tier required for reliable posting/analytics (Basic or higher / pay-per-use credits)',
        review_requirements='Enable OAuth 2.0 User Authentication (Web App, confidential client) with media.write and tweet.write scopes in the X Developer Portal.',
        supports_refresh=True,
        supports_thumbnail=False,
        supports_analytics=True,
        supports_title=False,
        supports_direct_upload=True,
        requires_public_media_url=False,
        max_caption_length=280,
        max_title_length=0,
        max_video_mb=512,
        recommended_ratios=('16:9', '9:16', '1:1'),
        privacy_options=('public',),
        default_privacy='public',
        notes='Uses X API v2 chunked media upload (/2/media/upload/initialize, append, finalize, STATUS) and POST /2/tweets.',
    ),
}


@dataclass
class OAuthAccountResult:
    platform_account_id: str
    account_type: str
    username: str
    display_name: str
    avatar_url: str
    access_token: str
    refresh_token: str | None = None
    expires_in: int | None = None
    scopes: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class PublishResult:
    remote_post_id: str
    remote_post_url: str = ''
    remote_container_id: str = ''
    status_detail: str = ''
    raw: dict[str, Any] = field(default_factory=dict)


def linkedin_api_version() -> str:
    val = (os.environ.get('LINKEDIN_API_VERSION') or DEFAULT_LINKEDIN_VERSION).strip()
    return val if len(val) == 6 and val.isdigit() else DEFAULT_LINKEDIN_VERSION


def linkedin_org_scopes_enabled() -> bool:
    return (os.environ.get('LINKEDIN_ENABLE_ORG_SCOPES') or '').strip().lower() in ('1', 'true', 'yes', 'on')


def get_spec(platform: str) -> PlatformSpec:
    p = (platform or '').strip().lower()
    if p not in PLATFORM_SPECS:
        raise ValueError(f'Unsupported social platform: {platform}')
    return PLATFORM_SPECS[p]


def credentials(platform: str) -> tuple[str, str]:
    spec = get_spec(platform)
    first = (os.environ.get(spec.env_vars[0]) or '').strip()
    second = (os.environ.get(spec.env_vars[1]) or '').strip()
    return first, second


def missing_env_vars(platform: str) -> list[str]:
    spec = get_spec(platform)
    return [name for name in spec.env_vars if not (os.environ.get(name) or '').strip()]


def is_configured(platform: str) -> bool:
    return len(missing_env_vars(platform)) == 0


def requested_scopes(platform: str) -> list[str]:
    """What the consent screen asks for. TikTok rejects a sign-in that names a permission the app
    doesn't have, so `video.publish` is only added where Direct Post is switched on for the app."""
    scopes = list(get_spec(platform).scopes)
    if platform == 'tiktok' and (os.environ.get('TIKTOK_DIRECT_POST') or '').strip().lower() in ('1', 'true', 'yes', 'on'):
        scopes.append(TIKTOK_DIRECT_POST_SCOPE)
    return scopes


YOUTUBE_AUDIENCE_REQUIRED = 'Choose whether this YouTube video is made for kids or not made for kids before publishing or scheduling.'


def has_youtube_audience(options: Any) -> bool:
    # bool is deliberately exact: int 0/1, strings and null are not consent.
    return isinstance(options, dict) and type(options.get('made_for_kids')) is bool


def require_youtube_audience(platform: str, options: Any) -> None:
    if platform == 'youtube' and not has_youtube_audience(options):
        raise SocialProviderError(YOUTUBE_AUDIENCE_REQUIRED, platform='youtube', error_code='made_for_kids_required')


def check_post_mode(platform: str, options: dict[str, Any] | None, granted: list[str]) -> None:
    require_youtube_audience(platform, options)
    if platform == 'tiktok' and str((options or {}).get('tiktok_mode') or '').strip().lower() == 'direct_post' \
            and TIKTOK_DIRECT_POST_SCOPE not in granted:
        raise SocialProviderError(
            'This TikTok account is connected for drafts only. Choose Inbox draft, then finish the post in the TikTok app.',
            platform='tiktok', error_code='direct_post_unavailable',
        )


def generate_pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode('ascii')).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b'=').decode('ascii')
    return verifier, challenge


def code_challenge_for(platform: str, verifier: str) -> str:
    """The S256 challenge in the encoding this platform checks: TikTok wants hex, the others RFC 7636 base64url."""
    digest = hashlib.sha256(verifier.encode('ascii'))
    if platform == 'tiktok':
        return digest.hexdigest()
    return base64.urlsafe_b64encode(digest.digest()).rstrip(b'=').decode('ascii')


def _poll_sleep(seconds: float) -> None:
    if os.environ.get('CLIPPER_SOCIAL_FAST_POLL', '').strip() == '1':
        time.sleep(min(seconds, 0.01))
    else:
        time.sleep(max(0.1, min(seconds, 15.0)))


def _client(http_client: httpx.Client | None, timeout: float = MAX_HTTP_TIMEOUT) -> tuple[httpx.Client, bool]:
    if http_client is not None:
        return http_client, False
    return httpx.Client(timeout=timeout, follow_redirects=False), True


def _raise_for_response(resp: httpx.Response, platform: str, action: str) -> None:
    if 200 <= resp.status_code < 300:
        return
    status = resp.status_code
    detail = ''
    err_code = ''
    reasons: set[str] = set()
    try:
        body = resp.json()
        if isinstance(body, dict):
            if isinstance(body.get('error'), dict):
                err_code = str(body['error'].get('code') or body['error'].get('status') or body['error'].get('type') or '')
                detail = str(body['error'].get('message') or body['error'].get('error_description') or '')
                entries = body['error'].get('errors')
                if isinstance(entries, list):
                    reasons = {str(item.get('reason') or '') for item in entries if isinstance(item, dict)}
                    # Preserve a reason for diagnostic classification; never display it directly.
                    if len(reasons) == 1:
                        err_code = next(iter(reasons)) or err_code
            elif body.get('error_description'):
                err_code = str(body.get('error') or '')
                detail = str(body['error_description'])
            elif body.get('message'):
                err_code = str(body.get('status') or body.get('code') or '')
                detail = str(body['message'])
            elif body.get('detail'):
                detail = str(body['detail'])
            elif body.get('error'):
                detail = str(body['error'])
    except Exception:
        detail = (resp.text or '')[:300]
    # Google's documented authenticatedUserAccountSuspended error is a platform restriction,
    # not a broken OAuth client. Match only a channel-lookup 403, never arbitrary failures.
    if platform == 'youtube' and action == 'channel lookup' and status == 403 and (
        'authenticatedUserAccountSuspended' in reasons
        or detail.strip().rstrip('.').casefold() == 'the youtube account of the authenticated user is suspended'
    ):
        raise SocialProviderError(
            'This YouTube account is suspended. Restore its access through YouTube before reconnecting. '
            'CLIPEX cannot remove this restriction.',
            platform='youtube',
            error_code='youtube_account_suspended',
            action=action,
        )
    msg = f'{get_spec(platform).label} {action} failed ({status})'
    if detail:
        msg += f': {detail[:300]}'
    lower = (err_code + ' ' + detail).lower()
    auth_required = status == 401 or 'invalid_grant' in lower or 'expired' in lower and 'token' in lower
    transient = status in (429, 500, 502, 503, 504)
    raise SocialProviderError(
        msg,
        platform=platform,
        status_code=status,
        transient=transient,
        auth_required=auth_required,
        error_code=err_code,
        action=action,
    )


def _tiktok_check_error(data: dict[str, Any], action: str) -> None:
    err = data.get('error') if isinstance(data, dict) else None
    if not isinstance(err, dict):
        return
    code = str(err.get('code') or '')
    if not code or code == 'ok':
        return
    msg = str(err.get('message') or code)
    auth_required = code in ('access_token_invalid', 'token_expired', 'scope_not_authorized')
    transient = code in ('rate_limit_exceeded', 'internal_error', 'server_error')
    raise SocialProviderError(
        f'TikTok {action} failed ({code}): {msg[:260]}',
        platform='tiktok',
        transient=transient,
        auth_required=auth_required,
        error_code=code,
    )


def _safe_json(resp: httpx.Response, platform: str, action: str) -> dict[str, Any]:
    try:
        data = resp.json()
    except Exception as exc:
        raise SocialProviderError(f'{get_spec(platform).label} {action} returned invalid JSON', platform=platform) from exc
    if not isinstance(data, dict):
        raise SocialProviderError(f'{get_spec(platform).label} {action} returned unexpected payload', platform=platform)
    return data


def _format_caption(caption: str, hashtags: list[str] | None, max_len: int) -> str:
    base = (caption or '').strip()
    tags = []
    for raw in hashtags or []:
        t = str(raw).strip()
        if not t:
            continue
        if not t.startswith('#'):
            t = '#' + t.lstrip('#').replace(' ', '')
        if t.lower() not in base.lower():
            tags.append(t)
    full = base
    if tags:
        suffix = ' '.join(tags)
        full = f'{base}\n\n{suffix}' if base else suffix
    return full[:max_len] if max_len > 0 else full


def _guess_image_mime(path: Path) -> str:
    mime, _ = mimetypes.guess_type(str(path))
    if mime in ('image/jpeg', 'image/png', 'image/webp'):
        return mime
    return 'image/jpeg'


def _iter_file(path: Path, chunk_size: int = 1024 * 1024):
    """Yield file bytes in bounded chunks so large video uploads do not buffer into RAM."""
    with path.open('rb') as fh:
        while True:
            chunk = fh.read(chunk_size)
            if not chunk:
                break
            yield chunk


# ---------------------------------------------------------------------------
# OAuth Authorization URLs
# ---------------------------------------------------------------------------

def build_authorize_url(
    platform: str,
    *,
    redirect_uri: str,
    state: str,
    code_challenge: str,
) -> str:
    spec = get_spec(platform)
    client_id, _ = credentials(platform)
    if not client_id:
        raise SocialProviderError(
            f'{spec.label} OAuth is not configured. Missing: {", ".join(missing_env_vars(platform))}',
            platform=platform,
            status_code=503,
            error_code='not_configured',
        )

    if platform == 'youtube':
        params = {
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ' '.join(spec.scopes),
            'state': state,
            'access_type': 'offline',
            'include_granted_scopes': 'true',
            # Always offer the account chooser, so a second channel can be added.
            'prompt': 'select_account consent',
            'code_challenge': code_challenge,
            'code_challenge_method': 'S256',
        }
        return 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode(params)

    if platform == 'tiktok':
        params = {
            'client_key': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ','.join(requested_scopes(platform)),
            'state': state,
            'disable_auto_auth': '1',  # always show the page, so the user can pick another account
            'code_challenge': code_challenge,
            'code_challenge_method': 'S256',
        }
        return 'https://www.tiktok.com/v2/auth/authorize/?' + urlencode(params)

    if platform == 'instagram':
        params = {
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ','.join(spec.scopes),
            'state': state,
            'enable_fb_login': '0',
            'force_authentication': '1',
        }
        return 'https://www.instagram.com/oauth/authorize?' + urlencode(params)

    if platform == 'facebook':
        params = {
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ','.join(spec.scopes),
            'state': state,
        }
        return f'https://www.facebook.com/{META_GRAPH_VERSION}/dialog/oauth?' + urlencode(params)

    if platform == 'linkedin':
        scopes = list(spec.scopes)
        if linkedin_org_scopes_enabled():
            scopes.extend(['r_organization_social', 'w_organization_social', 'rw_organization_admin'])
        params = {
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ' '.join(scopes),
            'state': state,
        }
        return 'https://www.linkedin.com/oauth/v2/authorization?' + urlencode(params)

    if platform == 'x':
        params = {
            'client_id': client_id,
            'redirect_uri': redirect_uri,
            'response_type': 'code',
            'scope': ' '.join(spec.scopes),
            'state': state,
            'code_challenge': code_challenge,
            'code_challenge_method': 'S256',
        }
        return 'https://x.com/i/oauth2/authorize?' + urlencode(params)

    raise ValueError(f'Unsupported social platform: {platform}')


# ---------------------------------------------------------------------------
# OAuth Code Exchange (returns 1..N connected accounts; Facebook/LinkedIn can return multiple Pages/Orgs)
# ---------------------------------------------------------------------------

def exchange_code(
    platform: str,
    *,
    code: str,
    redirect_uri: str,
    code_verifier: str,
    http_client: httpx.Client | None = None,
) -> list[OAuthAccountResult]:
    client_id, client_secret = credentials(platform)
    if not client_id or not client_secret:
        raise SocialProviderError(
            f'{get_spec(platform).label} OAuth is not configured.',
            platform=platform,
            status_code=503,
            error_code='not_configured',
        )
    client, owns = _client(http_client)
    try:
        if platform == 'youtube':
            return _exchange_youtube(client, client_id, client_secret, code, redirect_uri, code_verifier)
        if platform == 'tiktok':
            return _exchange_tiktok(client, client_id, client_secret, code, redirect_uri, code_verifier)
        if platform == 'instagram':
            return _exchange_instagram(client, client_id, client_secret, code, redirect_uri)
        if platform == 'facebook':
            return _exchange_facebook(client, client_id, client_secret, code, redirect_uri)
        if platform == 'linkedin':
            return _exchange_linkedin(client, client_id, client_secret, code, redirect_uri)
        if platform == 'x':
            return _exchange_x(client, client_id, client_secret, code, redirect_uri, code_verifier)
        raise ValueError(f'Unsupported social platform: {platform}')
    finally:
        if owns:
            client.close()


def _require_scopes(platform: str, granted: list[str], needed: tuple[tuple[str, ...], ...]) -> None:
    """Both consent screens let people untick permissions. Each group needs at least one granted scope."""
    if granted and not all(any(scope in granted for scope in group) for group in needed):
        raise SocialProviderError(
            f'{get_spec(platform).label} was not connected because a permission was left unticked. '
            'Try again and allow every permission CLIPEX asks for.',
            platform=platform,
            error_code='permissions_missing',
        )


def _exchange_youtube(
    client: httpx.Client,
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
    code_verifier: str,
) -> list[OAuthAccountResult]:
    tok_resp = client.post(
        'https://oauth2.googleapis.com/token',
        data={
            'code': code,
            'client_id': client_id,
            'client_secret': client_secret,
            'redirect_uri': redirect_uri,
            'grant_type': 'authorization_code',
            'code_verifier': code_verifier,
        },
    )
    _raise_for_response(tok_resp, 'youtube', 'token exchange')
    tok = _safe_json(tok_resp, 'youtube', 'token exchange')
    access_token = str(tok.get('access_token') or '')
    if not access_token:
        raise SocialProviderError('YouTube token exchange did not return access_token', platform='youtube')
    scopes = str(tok.get('scope') or '').split()
    _require_scopes('youtube', scopes, (
        ('https://www.googleapis.com/auth/youtube.upload',),
        ('https://www.googleapis.com/auth/youtube.readonly',),  # needed to show which channel it is
    ))

    ch_resp = client.get(
        'https://www.googleapis.com/youtube/v3/channels',
        params={'part': 'snippet', 'mine': 'true'},
        headers={'Authorization': f'Bearer {access_token}'},
    )
    _raise_for_response(ch_resp, 'youtube', 'channel lookup')
    items = _safe_json(ch_resp, 'youtube', 'channel lookup').get('items') or []
    if not items:
        raise SocialProviderError(
            'No YouTube channel found on this Google account. Create a channel on YouTube first.',
            platform='youtube',
        )
    out: list[OAuthAccountResult] = []
    for item in items:
        snippet = item.get('snippet') or {}
        thumbs = snippet.get('thumbnails') or {}
        avatar = (thumbs.get('high') or thumbs.get('medium') or thumbs.get('default') or {}).get('url') or ''
        handle = str(snippet.get('customUrl') or snippet.get('title') or item['id'])
        out.append(OAuthAccountResult(
            platform_account_id=str(item['id']),
            account_type='channel',
            username=handle,
            display_name=str(snippet.get('title') or handle),
            avatar_url=str(avatar),
            access_token=access_token,
            refresh_token=tok.get('refresh_token'),
            expires_in=int(tok.get('expires_in') or 3600),
            scopes=scopes,
            metadata={'channel_id': str(item['id']), 'custom_url': snippet.get('customUrl') or ''},
        ))
    return out


def _exchange_tiktok(
    client: httpx.Client,
    client_key: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
    code_verifier: str,
) -> list[OAuthAccountResult]:
    tok_resp = client.post(
        'https://open.tiktokapis.com/v2/oauth/token/',
        data={
            'client_key': client_key,
            'client_secret': client_secret,
            'code': code,
            'grant_type': 'authorization_code',
            'redirect_uri': redirect_uri,
            'code_verifier': code_verifier,
        },
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
    )
    _raise_for_response(tok_resp, 'tiktok', 'token exchange')
    tok = _safe_json(tok_resp, 'tiktok', 'token exchange')
    if tok.get('error'):
        raise SocialProviderError(
            f"TikTok token exchange failed ({tok.get('error')}): {tok.get('error_description') or ''}",
            platform='tiktok',
            status_code=400,
            error_code=str(tok.get('error')),
        )
    access_token = str(tok.get('access_token') or '')
    if not access_token:
        raise SocialProviderError('TikTok token exchange did not return access_token', platform='tiktok')
    open_id = str(tok.get('open_id') or '')
    scopes = [s.strip() for s in str(tok.get('scope') or '').replace(',', ' ').split() if s.strip()]
    _require_scopes('tiktok', scopes, (('user.info.basic',), ('video.upload',)))

    user_info: dict[str, Any] = {}
    u_resp = client.get(
        'https://open.tiktokapis.com/v2/user/info/',
        # `username` needs the user.info.profile scope, and asking for it without that scope
        # fails the whole request. The username comes from creator_info below instead.
        params={'fields': 'open_id,union_id,avatar_url,display_name'},
        headers={'Authorization': f'Bearer {access_token}'},
    )
    if u_resp.status_code == 200:
        u_data = _safe_json(u_resp, 'tiktok', 'user info')
        _tiktok_check_error(u_data, 'user info')
        user_info = ((u_data.get('data') or {}).get('user')) or {}

    creator_info: dict[str, Any] = {}
    try:
        # Only answered for accounts that allow Direct Post.
        c_resp = client.post(
            'https://open.tiktokapis.com/v2/post/publish/creator_info/query/',
            json={},
            headers={'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json; charset=UTF-8'},
        ) if TIKTOK_DIRECT_POST_SCOPE in scopes else None
        if c_resp is not None and c_resp.status_code == 200:
            c_data = _safe_json(c_resp, 'tiktok', 'creator info')
            _tiktok_check_error(c_data, 'creator info')
            creator_info = c_data.get('data') or {}
    except SocialProviderError:
        creator_info = {}

    acct_id = str(user_info.get('open_id') or open_id)
    if not acct_id:
        raise SocialProviderError('TikTok did not return open_id', platform='tiktok')
    display_name = str(user_info.get('display_name') or creator_info.get('creator_nickname') or '')
    username = str(user_info.get('username') or creator_info.get('creator_username') or display_name or acct_id)
    display_name = display_name or username
    avatar = str(user_info.get('avatar_url') or creator_info.get('creator_avatar_url') or '')
    return [OAuthAccountResult(
        platform_account_id=acct_id,
        account_type='creator',
        username=username,
        display_name=display_name,
        avatar_url=avatar,
        access_token=access_token,
        refresh_token=tok.get('refresh_token'),
        expires_in=int(tok.get('expires_in') or 86400),
        scopes=scopes,
        metadata={
            'open_id': acct_id,
            'privacy_level_options': creator_info.get('privacy_level_options') or ['SELF_ONLY'],
            'comment_disabled': bool(creator_info.get('comment_disabled', False)),
            'duet_disabled': bool(creator_info.get('duet_disabled', False)),
            'stitch_disabled': bool(creator_info.get('stitch_disabled', False)),
            'max_video_post_duration_sec': creator_info.get('max_video_post_duration_sec'),
        },
    )]


def _exchange_instagram(
    client: httpx.Client,
    app_id: str,
    app_secret: str,
    code: str,
    redirect_uri: str,
) -> list[OAuthAccountResult]:
    short_resp = client.post(
        'https://api.instagram.com/oauth/access_token',
        data={
            'client_id': app_id,
            'client_secret': app_secret,
            'grant_type': 'authorization_code',
            'redirect_uri': redirect_uri,
            'code': code,
        },
    )
    _raise_for_response(short_resp, 'instagram', 'token exchange')
    short_data = _safe_json(short_resp, 'instagram', 'token exchange')
    short_token = str(short_data.get('access_token') or '')
    if not short_token:
        raise SocialProviderError('Instagram token exchange did not return access_token', platform='instagram')

    # Upgrade to a 60-day long-lived token immediately.
    ll_resp = client.get(
        'https://graph.instagram.com/access_token',
        params={
            'grant_type': 'ig_exchange_token',
            'client_secret': app_secret,
            'access_token': short_token,
        },
    )
    _raise_for_response(ll_resp, 'instagram', 'long-lived token exchange')
    ll_data = _safe_json(ll_resp, 'instagram', 'long-lived token exchange')
    access_token = str(ll_data.get('access_token') or short_token)
    expires_in = int(ll_data.get('expires_in') or 5184000)

    me_resp = client.get(
        f'https://graph.instagram.com/{META_GRAPH_VERSION}/me',
        params={
            'fields': 'user_id,id,username,name,profile_picture_url,account_type',
            'access_token': access_token,
        },
    )
    _raise_for_response(me_resp, 'instagram', 'profile lookup')
    me = _safe_json(me_resp, 'instagram', 'profile lookup')
    ig_id = str(me.get('user_id') or me.get('id') or short_data.get('user_id') or '')
    if not ig_id:
        raise SocialProviderError('Instagram profile lookup did not return user_id', platform='instagram')
    username = str(me.get('username') or ig_id)
    acct_type = str(me.get('account_type') or 'BUSINESS').lower()
    raw_perms = short_data.get('permissions') or list(PLATFORM_SPECS['instagram'].scopes)
    scopes = raw_perms if isinstance(raw_perms, list) else [s.strip() for s in str(raw_perms).split(',') if s.strip()]
    return [OAuthAccountResult(
        platform_account_id=ig_id,
        account_type=acct_type,
        username=username,
        display_name=str(me.get('name') or username),
        avatar_url=str(me.get('profile_picture_url') or ''),
        access_token=access_token,
        refresh_token=None,
        expires_in=expires_in,
        scopes=scopes,
        metadata={'ig_user_id': ig_id, 'account_type': acct_type},
    )]


def _exchange_facebook(
    client: httpx.Client,
    app_id: str,
    app_secret: str,
    code: str,
    redirect_uri: str,
) -> list[OAuthAccountResult]:
    short_resp = client.get(
        f'https://graph.facebook.com/{META_GRAPH_VERSION}/oauth/access_token',
        params={
            'client_id': app_id,
            'client_secret': app_secret,
            'redirect_uri': redirect_uri,
            'code': code,
        },
    )
    _raise_for_response(short_resp, 'facebook', 'token exchange')
    short_tok = str(_safe_json(short_resp, 'facebook', 'token exchange').get('access_token') or '')
    if not short_tok:
        raise SocialProviderError('Facebook token exchange did not return access_token', platform='facebook')

    ll_resp = client.get(
        f'https://graph.facebook.com/{META_GRAPH_VERSION}/oauth/access_token',
        params={
            'grant_type': 'fb_exchange_token',
            'client_id': app_id,
            'client_secret': app_secret,
            'fb_exchange_token': short_tok,
        },
    )
    _raise_for_response(ll_resp, 'facebook', 'long-lived token exchange')
    ll_data = _safe_json(ll_resp, 'facebook', 'long-lived token exchange')
    user_token = str(ll_data.get('access_token') or short_tok)
    user_expires = int(ll_data.get('expires_in') or 5184000)

    pages_resp = client.get(
        f'https://graph.facebook.com/{META_GRAPH_VERSION}/me/accounts',
        params={
            'fields': 'id,name,username,category,access_token,picture{url}',
            'access_token': user_token,
        },
    )
    _raise_for_response(pages_resp, 'facebook', 'pages lookup')
    pages = _safe_json(pages_resp, 'facebook', 'pages lookup').get('data') or []
    if not pages:
        raise SocialProviderError(
            'No Facebook Pages were authorized. Facebook publishing requires a Facebook Page with CREATE_CONTENT access.',
            platform='facebook',
        )
    out: list[OAuthAccountResult] = []
    for page in pages:
        page_token = str(page.get('access_token') or '')
        page_id = str(page.get('id') or '')
        if not page_id or not page_token:
            continue
        picture = ((page.get('picture') or {}).get('data') or {}).get('url') or ''
        name = str(page.get('name') or page_id)
        username = str(page.get('username') or name)
        out.append(OAuthAccountResult(
            platform_account_id=page_id,
            account_type='page',
            username=username,
            display_name=name,
            avatar_url=str(picture),
            access_token=page_token,
            refresh_token=user_token,
            expires_in=user_expires,
            scopes=list(PLATFORM_SPECS['facebook'].scopes),
            metadata={'page_id': page_id, 'category': str(page.get('category') or '')},
        ))
    if not out:
        raise SocialProviderError('No usable Facebook Page tokens were returned.', platform='facebook')
    return out


def _exchange_linkedin(
    client: httpx.Client,
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
) -> list[OAuthAccountResult]:
    tok_resp = client.post(
        'https://www.linkedin.com/oauth/v2/accessToken',
        data={
            'grant_type': 'authorization_code',
            'code': code,
            'redirect_uri': redirect_uri,
            'client_id': client_id,
            'client_secret': client_secret,
        },
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
    )
    _raise_for_response(tok_resp, 'linkedin', 'token exchange')
    tok = _safe_json(tok_resp, 'linkedin', 'token exchange')
    access_token = str(tok.get('access_token') or '')
    if not access_token:
        raise SocialProviderError('LinkedIn token exchange did not return access_token', platform='linkedin')
    expires_in = int(tok.get('expires_in') or 5184000)
    scopes = [s.strip() for s in str(tok.get('scope') or '').replace(',', ' ').split() if s.strip()]

    ui_resp = client.get(
        'https://api.linkedin.com/v2/userinfo',
        headers={'Authorization': f'Bearer {access_token}'},
    )
    _raise_for_response(ui_resp, 'linkedin', 'userinfo lookup')
    ui = _safe_json(ui_resp, 'linkedin', 'userinfo lookup')
    sub = str(ui.get('sub') or '')
    if not sub:
        raise SocialProviderError('LinkedIn userinfo did not return sub identifier', platform='linkedin')
    name = str(ui.get('name') or f"{ui.get('given_name', '')} {ui.get('family_name', '')}".strip() or sub)
    results = [OAuthAccountResult(
        platform_account_id=sub,
        account_type='person',
        username=str(ui.get('email') or name),
        display_name=name,
        avatar_url=str(ui.get('picture') or ''),
        access_token=access_token,
        refresh_token=tok.get('refresh_token'),
        expires_in=expires_in,
        scopes=scopes,
        metadata={'author_urn': f'urn:li:person:{sub}'},
    )]

    # Optional Company Pages when approved Community Management API scopes are enabled.
    if linkedin_org_scopes_enabled() and 'rw_organization_admin' in scopes:
        try:
            ver = linkedin_api_version()
            acl_resp = client.get(
                'https://api.linkedin.com/rest/organizationAcls',
                params={'q': 'roleAssignee', 'role': 'ADMINISTRATOR', 'state': 'APPROVED'},
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Linkedin-Version': ver,
                    'X-Restli-Protocol-Version': '2.0.0',
                },
            )
            if acl_resp.status_code == 200:
                for el in _safe_json(acl_resp, 'linkedin', 'org ACL lookup').get('elements') or []:
                    org_urn = str(el.get('organization') or '')
                    if not org_urn.startswith('urn:li:organization:'):
                        continue
                    org_id = org_urn.rsplit(':', 1)[-1]
                    results.append(OAuthAccountResult(
                        platform_account_id=f'org:{org_id}',
                        account_type='organization',
                        username=f'org:{org_id}',
                        display_name=f'LinkedIn Page ({org_id})',
                        avatar_url='',
                        access_token=access_token,
                        refresh_token=tok.get('refresh_token'),
                        expires_in=expires_in,
                        scopes=scopes,
                        metadata={'author_urn': org_urn},
                    ))
        except Exception:
            pass
    return results


def _exchange_x(
    client: httpx.Client,
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
    code_verifier: str,
) -> list[OAuthAccountResult]:
    basic = base64.b64encode(f'{client_id}:{client_secret}'.encode('utf-8')).decode('ascii')
    tok_resp = client.post(
        'https://api.x.com/2/oauth2/token',
        data={
            'code': code,
            'grant_type': 'authorization_code',
            'redirect_uri': redirect_uri,
            'code_verifier': code_verifier,
            'client_id': client_id,
        },
        headers={
            'Authorization': f'Basic {basic}',
            'Content-Type': 'application/x-www-form-urlencoded',
        },
    )
    _raise_for_response(tok_resp, 'x', 'token exchange')
    tok = _safe_json(tok_resp, 'x', 'token exchange')
    access_token = str(tok.get('access_token') or '')
    if not access_token:
        raise SocialProviderError('X token exchange did not return access_token', platform='x')

    me_resp = client.get(
        'https://api.x.com/2/users/me',
        params={'user.fields': 'id,name,username,profile_image_url'},
        headers={'Authorization': f'Bearer {access_token}'},
    )
    _raise_for_response(me_resp, 'x', 'profile lookup')
    me = (_safe_json(me_resp, 'x', 'profile lookup').get('data')) or {}
    user_id = str(me.get('id') or '')
    if not user_id:
        raise SocialProviderError('X profile lookup did not return user id', platform='x')
    scopes = str(tok.get('scope') or '').split()
    return [OAuthAccountResult(
        platform_account_id=user_id,
        account_type='user',
        username=str(me.get('username') or user_id),
        display_name=str(me.get('name') or me.get('username') or user_id),
        avatar_url=str(me.get('profile_image_url') or ''),
        access_token=access_token,
        refresh_token=tok.get('refresh_token'),
        expires_in=int(tok.get('expires_in') or 7200),
        scopes=scopes,
        metadata={'user_id': user_id},
    )]


# ---------------------------------------------------------------------------
# Token Refresh & Revoke
# ---------------------------------------------------------------------------

def youtube_channel_profile(access_token: str, channel_id: str, *, http_client: httpx.Client | None = None) -> dict[str, Any]:
    """Refresh only the channel identity authorized by this existing OAuth grant."""
    client, owns = _client(http_client, timeout=15.0)
    try:
        resp = client.get('https://www.googleapis.com/youtube/v3/channels',
                          params={'part': 'snippet', 'mine': 'true'},
                          headers={'Authorization': f'Bearer {access_token}'})
        _raise_for_response(resp, 'youtube', 'channel validation')
        items = _safe_json(resp, 'youtube', 'channel validation').get('items')
        if not isinstance(items, list):
            raise SocialProviderError('YouTube validation returned an invalid answer.', platform='youtube', transient=True)
        item = next((i for i in items if i.get('id') == channel_id), None)
        if not item:
            raise SocialProviderError('YouTube channel authorization is no longer available.', platform='youtube', auth_required=True, error_code='channel_not_authorized')
        snippet = item.get('snippet') or {}
        thumbs = snippet.get('thumbnails') or {}
        handle = str(snippet.get('customUrl') or snippet.get('title') or channel_id)
        return {'username': handle, 'display_name': str(snippet.get('title') or handle),
                'avatar_url': str((thumbs.get('high') or thumbs.get('medium') or thumbs.get('default') or {}).get('url') or ''),
                'metadata': {'channel_id': channel_id, 'custom_url': snippet.get('customUrl') or ''}}
    finally:
        if owns:
            client.close()


def refresh_token(
    platform: str,
    *,
    access_token: str,
    refresh_tok: str | None,
    account_type: str = '',
    platform_account_id: str = '',
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    client_id, client_secret = credentials(platform)
    if not client_id or not client_secret:
        raise SocialProviderError(
            f'{get_spec(platform).label} OAuth credentials are missing.',
            platform=platform,
            status_code=503,
            error_code='not_configured',
        )
    client, owns = _client(http_client, timeout=30.0)
    try:
        if platform == 'youtube':
            if not refresh_tok:
                raise SocialProviderError('No YouTube refresh token available. Reconnect the account.', platform='youtube', auth_required=True)
            resp = client.post(
                'https://oauth2.googleapis.com/token',
                data={
                    'client_id': client_id,
                    'client_secret': client_secret,
                    'refresh_token': refresh_tok,
                    'grant_type': 'refresh_token',
                },
            )
            _raise_for_response(resp, 'youtube', 'token refresh')
            data = _safe_json(resp, 'youtube', 'token refresh')
            if 'scope' in data and not set(requested_scopes('youtube')) <= set(str(data.get('scope') or '').split()):
                raise SocialProviderError('YouTube authorization no longer grants the required permissions.',platform='youtube',auth_required=True,error_code='permissions_missing')
            return {
                'access_token': data['access_token'],
                'refresh_token': data.get('refresh_token') or refresh_tok,
                'expires_in': int(data.get('expires_in') or 3600),
            }

        if platform == 'tiktok':
            if not refresh_tok:
                raise SocialProviderError('No TikTok refresh token available. Reconnect the account.', platform='tiktok', auth_required=True)
            resp = client.post(
                'https://open.tiktokapis.com/v2/oauth/token/',
                data={
                    'client_key': client_id,
                    'client_secret': client_secret,
                    'grant_type': 'refresh_token',
                    'refresh_token': refresh_tok,
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
            )
            _raise_for_response(resp, 'tiktok', 'token refresh')
            data = _safe_json(resp, 'tiktok', 'token refresh')
            if data.get('error'):
                raise SocialProviderError(
                    f"TikTok token refresh failed ({data.get('error')}): {data.get('error_description') or ''}",
                    platform='tiktok',
                    auth_required=True,
                    error_code=str(data.get('error')),
                )
            return {
                'access_token': data['access_token'],
                'refresh_token': data.get('refresh_token') or refresh_tok,
                'expires_in': int(data.get('expires_in') or 86400),
            }

        if platform == 'instagram':
            resp = client.get(
                'https://graph.instagram.com/refresh_access_token',
                params={'grant_type': 'ig_refresh_token', 'access_token': access_token},
            )
            _raise_for_response(resp, 'instagram', 'token refresh')
            data = _safe_json(resp, 'instagram', 'token refresh')
            return {
                'access_token': data['access_token'],
                'refresh_token': None,
                'expires_in': int(data.get('expires_in') or 5184000),
            }

        if platform == 'facebook':
            if not refresh_tok:
                raise SocialProviderError('No Facebook user token available to refresh Page access. Reconnect the account.', platform='facebook', auth_required=True)
            ll_resp = client.get(
                f'https://graph.facebook.com/{META_GRAPH_VERSION}/oauth/access_token',
                params={
                    'grant_type': 'fb_exchange_token',
                    'client_id': client_id,
                    'client_secret': client_secret,
                    'fb_exchange_token': refresh_tok,
                },
            )
            _raise_for_response(ll_resp, 'facebook', 'token refresh')
            ll = _safe_json(ll_resp, 'facebook', 'token refresh')
            new_user_tok = str(ll.get('access_token') or refresh_tok)
            if account_type == 'page' and platform_account_id:
                p_resp = client.get(
                    f'https://graph.facebook.com/{META_GRAPH_VERSION}/{platform_account_id}',
                    params={'fields': 'access_token', 'access_token': new_user_tok},
                )
                _raise_for_response(p_resp, 'facebook', 'page token refresh')
                new_page_tok = str(_safe_json(p_resp, 'facebook', 'page token refresh').get('access_token') or '')
                if not new_page_tok:
                    raise SocialProviderError('Facebook page token refresh failed. Reconnect the Page.', platform='facebook', auth_required=True)
                return {
                    'access_token': new_page_tok,
                    'refresh_token': new_user_tok,
                    'expires_in': int(ll.get('expires_in') or 5184000),
                }
            return {
                'access_token': new_user_tok,
                'refresh_token': new_user_tok,
                'expires_in': int(ll.get('expires_in') or 5184000),
            }

        if platform == 'linkedin':
            if not refresh_tok:
                raise SocialProviderError('LinkedIn did not issue a refresh token for this account. Reconnect the account.', platform='linkedin', auth_required=True)
            resp = client.post(
                'https://www.linkedin.com/oauth/v2/accessToken',
                data={
                    'grant_type': 'refresh_token',
                    'refresh_token': refresh_tok,
                    'client_id': client_id,
                    'client_secret': client_secret,
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
            )
            _raise_for_response(resp, 'linkedin', 'token refresh')
            data = _safe_json(resp, 'linkedin', 'token refresh')
            return {
                'access_token': data['access_token'],
                'refresh_token': data.get('refresh_token') or refresh_tok,
                'expires_in': int(data.get('expires_in') or 5184000),
            }

        if platform == 'x':
            if not refresh_tok:
                raise SocialProviderError('No X refresh token available. Reconnect with offline.access scope.', platform='x', auth_required=True)
            basic = base64.b64encode(f'{client_id}:{client_secret}'.encode('utf-8')).decode('ascii')
            resp = client.post(
                'https://api.x.com/2/oauth2/token',
                data={
                    'grant_type': 'refresh_token',
                    'refresh_token': refresh_tok,
                    'client_id': client_id,
                },
                headers={
                    'Authorization': f'Basic {basic}',
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
            )
            _raise_for_response(resp, 'x', 'token refresh')
            data = _safe_json(resp, 'x', 'token refresh')
            return {
                'access_token': data['access_token'],
                'refresh_token': data.get('refresh_token') or refresh_tok,
                'expires_in': int(data.get('expires_in') or 7200),
            }

        raise ValueError(f'Unsupported social platform: {platform}')
    finally:
        if owns:
            client.close()


def revoke_token(
    platform: str,
    *,
    access_token: str | None,
    refresh_tok: str | None = None,
    http_client: httpx.Client | None = None,
) -> bool:
    """Best-effort official upstream token revocation during disconnect."""
    token_to_revoke = refresh_tok or access_token
    if not token_to_revoke:
        return False
    client_id, client_secret = credentials(platform)
    client, owns = _client(http_client, timeout=15.0)
    try:
        if platform == 'youtube':
            resp = client.post(
                'https://oauth2.googleapis.com/revoke',
                data={'token': token_to_revoke},
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
            )
            if resp.status_code == 200:
                return True
            # A definitive invalid token is already unusable; do not retry an
            # unknown 400/configuration problem as a successful revocation.
            if resp.status_code == 400:
                try:
                    return resp.json().get('error') == 'invalid_token'
                except ValueError:
                    return False
            return False
        if platform == 'tiktok' and client_id and client_secret:
            resp = client.post(
                'https://open.tiktokapis.com/v2/oauth/revoke/',
                data={'client_key': client_id, 'client_secret': client_secret, 'token': access_token or token_to_revoke},
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
            )
            return resp.status_code == 200
        if platform == 'x' and client_id and client_secret:
            basic = base64.b64encode(f'{client_id}:{client_secret}'.encode('utf-8')).decode('ascii')
            resp = client.post(
                'https://api.x.com/2/oauth2/revoke',
                data={'token': token_to_revoke},
                headers={'Authorization': f'Basic {basic}', 'Content-Type': 'application/x-www-form-urlencoded'},
            )
            return resp.status_code == 200
        return False
    except Exception:
        return False
    finally:
        if owns:
            client.close()


# ---------------------------------------------------------------------------
# Publishing Adapters
# ---------------------------------------------------------------------------

def publish_video(
    platform: str,
    *,
    access_token: str,
    video_path: Path,
    title: str,
    caption: str,
    hashtags: list[str] | None,
    privacy: str | None,
    account_metadata: dict[str, Any],
    platform_account_id: str,
    account_type: str = '',
    thumbnail_path: Path | None = None,
    public_media_url: str | None = None,
    platform_options: dict[str, Any] | None = None,
    http_client: httpx.Client | None = None,
) -> PublishResult:
    if not video_path.is_file():
        raise SocialProviderError('Rendered video file not found for publishing', platform=platform)
    require_youtube_audience(platform, platform_options)
    opts = platform_options or {}
    client, owns = _client(http_client, timeout=MAX_HTTP_TIMEOUT)
    try:
        if platform == 'youtube':
            return _publish_youtube(client, access_token, video_path, title, caption, hashtags, privacy, thumbnail_path, opts)
        if platform == 'tiktok':
            return _publish_tiktok(client, access_token, video_path, title, caption, hashtags, privacy, account_metadata, public_media_url, opts)
        if platform == 'instagram':
            return _publish_instagram(client, access_token, platform_account_id, caption, hashtags, public_media_url, opts)
        if platform == 'facebook':
            return _publish_facebook(client, access_token, platform_account_id, video_path, title, caption, hashtags, thumbnail_path, opts)
        if platform == 'linkedin':
            return _publish_linkedin(client, access_token, platform_account_id, account_type, account_metadata, video_path, title, caption, hashtags, privacy, thumbnail_path, opts)
        if platform == 'x':
            return _publish_x(client, access_token, video_path, caption, hashtags, opts)
        raise ValueError(f'Unsupported social platform: {platform}')
    except httpx.TimeoutException as exc:
        raise SocialProviderError(f'{get_spec(platform).label} upload timed out: {exc}', platform=platform, transient=True) from exc
    except httpx.TransportError as exc:
        raise SocialProviderError(f'{get_spec(platform).label} network error: {exc}', platform=platform, transient=True) from exc
    finally:
        if owns:
            client.close()


def _publish_youtube(
    client: httpx.Client,
    access_token: str,
    video_path: Path,
    title: str,
    caption: str,
    hashtags: list[str] | None,
    privacy: str | None,
    thumbnail_path: Path | None,
    opts: dict[str, Any],
) -> PublishResult:
    require_youtube_audience('youtube', opts)
    file_size = video_path.stat().st_size
    safe_title = (title or caption or 'CLIPEX Video').strip()[:100]
    description = _format_caption(caption, hashtags, 5000)
    tags = [t.lstrip('#').strip() for t in (hashtags or []) if t.strip()][:20]
    vis = privacy if privacy in ('private', 'unlisted', 'public') else 'private'
    snippet: dict[str, Any] = {
        'title': safe_title,
        'description': description,
        'categoryId': str(opts.get('category_id') or '22'),
    }
    if tags:
        snippet['tags'] = tags
    status_obj: dict[str, Any] = {
        'privacyStatus': vis,
        'selfDeclaredMadeForKids': opts['made_for_kids'],
    }
    init_resp = client.post(
        'https://www.googleapis.com/upload/youtube/v3/videos',
        params={'uploadType': 'resumable', 'part': 'snippet,status'},
        json={'snippet': snippet, 'status': status_obj},
        headers={
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': str(file_size),
            'X-Upload-Content-Type': 'video/mp4',
        },
    )
    _raise_for_response(init_resp, 'youtube', 'upload initialize')
    upload_url = init_resp.headers.get('location') or init_resp.headers.get('Location')
    if not upload_url:
        raise SocialProviderError('YouTube resumable upload did not return a Location header', platform='youtube')

    up_resp = client.put(
        upload_url,
        content=_iter_file(video_path),
        headers={
            'Content-Type': 'video/mp4',
            'Content-Length': str(file_size),
        },
    )
    _raise_for_response(up_resp, 'youtube', 'video upload')
    created = _safe_json(up_resp, 'youtube', 'video upload')
    video_id = str(created.get('id') or '')
    if not video_id:
        raise SocialProviderError('YouTube upload succeeded without returning a video id', platform='youtube')

    thumb_detail = ''
    if thumbnail_path and thumbnail_path.is_file():
        mime = _guess_image_mime(thumbnail_path)
        t_resp = client.post(
            'https://www.googleapis.com/upload/youtube/v3/thumbnails/set',
            params={'videoId': video_id},
            content=thumbnail_path.read_bytes(),
            headers={'Authorization': f'Bearer {access_token}', 'Content-Type': mime},
        )
        if 200 <= t_resp.status_code < 300:
            thumb_detail = 'custom thumbnail uploaded'
        else:
            thumb_detail = f'thumbnail skipped ({t_resp.status_code})'

    return PublishResult(
        remote_post_id=video_id,
        remote_post_url=f'https://www.youtube.com/watch?v={video_id}',
        status_detail=thumb_detail,
        raw={'id': video_id, 'privacy': vis},
    )


def _publish_tiktok(
    client: httpx.Client,
    access_token: str,
    video_path: Path,
    title: str,
    caption: str,
    hashtags: list[str] | None,
    privacy: str | None,
    account_metadata: dict[str, Any],
    public_media_url: str | None,
    opts: dict[str, Any],
) -> PublishResult:
    file_size = video_path.stat().st_size
    publish_mode = str(opts.get('tiktok_mode') or 'inbox_draft').strip().lower()
    if publish_mode not in ('direct_post', 'inbox_draft'):
        publish_mode = 'inbox_draft'

    # Refresh creator_info when doing direct posts to honor TikTok privacy/interaction rules.
    allowed_privacy = list(account_metadata.get('privacy_level_options') or ['SELF_ONLY'])
    if publish_mode == 'direct_post':
        c_resp = client.post(
            'https://open.tiktokapis.com/v2/post/publish/creator_info/query/',
            json={},
            headers={'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json; charset=UTF-8'},
        )
        if c_resp.status_code == 200:
            c_data = _safe_json(c_resp, 'tiktok', 'creator info')
            _tiktok_check_error(c_data, 'creator info')
            opts_from_api = (c_data.get('data') or {}).get('privacy_level_options')
            if isinstance(opts_from_api, list) and opts_from_api:
                allowed_privacy = opts_from_api

    chosen_privacy = privacy if privacy in allowed_privacy else (allowed_privacy[0] if allowed_privacy else 'SELF_ONLY')
    full_caption = _format_caption(caption or title, hashtags, 2200)
    use_pull = publish_mode == 'direct_post' and bool(opts.get('use_pull_url')) and bool(public_media_url and public_media_url.startswith('https://'))

    if use_pull:
        source_info: dict[str, Any] = {'source': 'PULL_FROM_URL', 'video_url': public_media_url}
        chunk_size = 0
        total_chunks = 0
    else:
        # TikTok requires chunk sizes between 5 MB and 64 MB (except single chunk <= file_size).
        chunk_size = file_size if file_size <= 64 * 1024 * 1024 else 10 * 1024 * 1024
        total_chunks = max(1, (file_size + chunk_size - 1) // chunk_size)
        source_info = {
            'source': 'FILE_UPLOAD',
            'video_size': file_size,
            'chunk_size': chunk_size,
            'total_chunk_count': total_chunks,
        }

    if publish_mode == 'direct_post':
        init_url = 'https://open.tiktokapis.com/v2/post/publish/video/init/'
        payload: dict[str, Any] = {
            'post_info': {
                'title': full_caption,
                'privacy_level': chosen_privacy,
                'disable_duet': bool(opts.get('disable_duet', False)),
                'disable_comment': bool(opts.get('disable_comment', False)),
                'disable_stitch': bool(opts.get('disable_stitch', False)),
            },
            'source_info': source_info,
        }
    else:
        init_url = 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/'
        payload = {'source_info': source_info}

    init_resp = client.post(
        init_url,
        json=payload,
        headers={'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json; charset=UTF-8'},
    )
    _raise_for_response(init_resp, 'tiktok', 'publish initialize')
    init_data = _safe_json(init_resp, 'tiktok', 'publish initialize')
    _tiktok_check_error(init_data, 'publish initialize')
    data_obj = init_data.get('data') or {}
    publish_id = str(data_obj.get('publish_id') or '')
    if not publish_id:
        raise SocialProviderError('TikTok did not return publish_id', platform='tiktok')

    if not use_pull:
        upload_url = str(data_obj.get('upload_url') or '')
        if not upload_url:
            raise SocialProviderError('TikTok FILE_UPLOAD did not return upload_url', platform='tiktok')
        with video_path.open('rb') as fh:
            for idx in range(total_chunks):
                start = idx * chunk_size
                chunk = fh.read(chunk_size)
                end = start + len(chunk) - 1
                up_resp = client.put(
                    upload_url,
                    content=chunk,
                    headers={
                        'Content-Type': 'video/mp4',
                        'Content-Length': str(len(chunk)),
                        'Content-Range': f'bytes {start}-{end}/{file_size}',
                    },
                )
                _raise_for_response(up_resp, 'tiktok', f'chunk {idx + 1} upload')

    # Poll TikTok async processing status.
    status_detail = publish_mode
    for _ in range(MAX_POLL_ATTEMPTS):
        s_resp = client.post(
            'https://open.tiktokapis.com/v2/post/publish/status/fetch/',
            json={'publish_id': publish_id},
            headers={'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json; charset=UTF-8'},
        )
        _raise_for_response(s_resp, 'tiktok', 'status fetch')
        s_data = _safe_json(s_resp, 'tiktok', 'status fetch')
        _tiktok_check_error(s_data, 'status fetch')
        st = s_data.get('data') or {}
        state = str(st.get('status') or '')
        if state in ('PUBLISH_COMPLETE', 'SEND_TO_USER_INBOX'):
            status_detail = state
            break
        if state == 'FAILED':
            reason = str(st.get('fail_reason') or 'unknown failure')
            raise SocialProviderError(f'TikTok video processing failed: {reason}', platform='tiktok', error_code=reason)
        _poll_sleep(DEFAULT_POLL_INTERVAL)

    return PublishResult(
        remote_post_id=publish_id,
        remote_container_id=publish_id,
        status_detail=status_detail,
        raw={'publish_id': publish_id, 'mode': publish_mode, 'status': status_detail},
    )


def _publish_instagram(
    client: httpx.Client,
    access_token: str,
    ig_user_id: str,
    caption: str,
    hashtags: list[str] | None,
    public_media_url: str | None,
    opts: dict[str, Any],
) -> PublishResult:
    if not public_media_url or not public_media_url.startswith('https://'):
        raise SocialProviderError(
            'Instagram Reels API requires a publicly reachable HTTPS video_url. Configure Cloudflare R2 or an HTTPS CLIPPER_PUBLIC_URL before publishing to Instagram.',
            platform='instagram',
            status_code=422,
            error_code='public_media_url_required',
        )
    full_caption = _format_caption(caption, hashtags, 2200)
    form_data: dict[str, str] = {
        'media_type': 'REELS',
        'video_url': public_media_url,
        'caption': full_caption,
        'share_to_feed': 'true' if opts.get('share_to_feed', True) else 'false',
        'access_token': access_token,
    }
    create_resp = client.post(
        f'https://graph.instagram.com/{META_GRAPH_VERSION}/{ig_user_id}/media',
        data=form_data,
    )
    _raise_for_response(create_resp, 'instagram', 'container create')
    container_id = str(_safe_json(create_resp, 'instagram', 'container create').get('id') or '')
    if not container_id:
        raise SocialProviderError('Instagram did not return a Reel container id', platform='instagram')

    finished = False
    for _ in range(MAX_POLL_ATTEMPTS):
        st_resp = client.get(
            f'https://graph.instagram.com/{META_GRAPH_VERSION}/{container_id}',
            params={'fields': 'status_code,status', 'access_token': access_token},
        )
        _raise_for_response(st_resp, 'instagram', 'container status')
        st = _safe_json(st_resp, 'instagram', 'container status')
        code = str(st.get('status_code') or '')
        if code == 'FINISHED':
            finished = True
            break
        if code in ('ERROR', 'EXPIRED'):
            raise SocialProviderError(
                f"Instagram Reel processing {code.lower()}: {st.get('status') or ''}",
                platform='instagram',
                error_code=code,
            )
        _poll_sleep(DEFAULT_POLL_INTERVAL)
    if not finished:
        raise SocialProviderError(
            'Instagram Reel container did not finish processing in time.',
            platform='instagram',
            transient=True,
        )

    pub_resp = client.post(
        f'https://graph.instagram.com/{META_GRAPH_VERSION}/{ig_user_id}/media_publish',
        data={'creation_id': container_id, 'access_token': access_token},
    )
    _raise_for_response(pub_resp, 'instagram', 'media publish')
    media_id = str(_safe_json(pub_resp, 'instagram', 'media publish').get('id') or '')
    if not media_id:
        raise SocialProviderError('Instagram media_publish did not return a media id', platform='instagram')

    permalink = ''
    try:
        p_resp = client.get(
            f'https://graph.instagram.com/{META_GRAPH_VERSION}/{media_id}',
            params={'fields': 'permalink', 'access_token': access_token},
        )
        if p_resp.status_code == 200:
            permalink = str(_safe_json(p_resp, 'instagram', 'permalink lookup').get('permalink') or '')
    except Exception:
        pass

    return PublishResult(
        remote_post_id=media_id,
        remote_post_url=permalink,
        remote_container_id=container_id,
        status_detail='PUBLISHED',
        raw={'id': media_id, 'container_id': container_id},
    )


def _publish_facebook(
    client: httpx.Client,
    page_access_token: str,
    page_id: str,
    video_path: Path,
    title: str,
    caption: str,
    hashtags: list[str] | None,
    thumbnail_path: Path | None,
    opts: dict[str, Any],
) -> PublishResult:
    file_size = video_path.stat().st_size
    description = _format_caption(caption, hashtags, 63206)
    fb_format = str(opts.get('facebook_format') or 'reel').strip().lower()

    if fb_format == 'video':
        # Standard Page Feed video upload (supports title + custom thumbnail).
        start_resp = client.post(
            f'https://graph-video.facebook.com/{META_GRAPH_VERSION}/{page_id}/videos',
            data={'upload_phase': 'start', 'file_size': str(file_size), 'access_token': page_access_token},
        )
        _raise_for_response(start_resp, 'facebook', 'video start')
        start_data = _safe_json(start_resp, 'facebook', 'video start')
        session_id = str(start_data.get('upload_session_id') or '')
        video_id = str(start_data.get('video_id') or '')
        if not session_id or not video_id:
            raise SocialProviderError('Facebook video start did not return upload_session_id/video_id', platform='facebook')

        start_offset = int(start_data.get('start_offset') or 0)
        end_offset = int(start_data.get('end_offset') or file_size)
        with video_path.open('rb') as fh:
            while start_offset < end_offset:
                fh.seek(start_offset)
                chunk = fh.read(max(1, end_offset - start_offset))
                tr_resp = client.post(
                    f'https://graph-video.facebook.com/{META_GRAPH_VERSION}/{page_id}/videos',
                    data={
                        'upload_phase': 'transfer',
                        'upload_session_id': session_id,
                        'start_offset': str(start_offset),
                        'access_token': page_access_token,
                    },
                    files={'video_file_chunk': ('video.mp4', chunk, 'application/octet-stream')},
                )
                _raise_for_response(tr_resp, 'facebook', 'video transfer')
                tr_data = _safe_json(tr_resp, 'facebook', 'video transfer')
                next_start = int(tr_data.get('start_offset') or end_offset)
                next_end = int(tr_data.get('end_offset') or file_size)
                if next_start <= start_offset and next_start < file_size:
                    break
                start_offset, end_offset = next_start, next_end

        finish_data: dict[str, Any] = {
            'upload_phase': 'finish',
            'upload_session_id': session_id,
            'description': description,
            'published': 'true',
            'access_token': page_access_token,
        }
        if title:
            finish_data['title'] = title[:255]
        files = None
        if thumbnail_path and thumbnail_path.is_file():
            files = {'thumb': (thumbnail_path.name, thumbnail_path.read_bytes(), _guess_image_mime(thumbnail_path))}
        fin_resp = client.post(
            f'https://graph-video.facebook.com/{META_GRAPH_VERSION}/{page_id}/videos',
            data=finish_data,
            files=files,
        )
        _raise_for_response(fin_resp, 'facebook', 'video finish')
        return PublishResult(
            remote_post_id=video_id,
            remote_post_url=f'https://www.facebook.com/{page_id}/videos/{video_id}',
            status_detail='PUBLISHED_VIDEO',
            raw={'video_id': video_id, 'format': 'video'},
        )

    # Default: Facebook Reels 3-phase upload.
    start_resp = client.post(
        f'https://graph.facebook.com/{META_GRAPH_VERSION}/{page_id}/video_reels',
        data={'upload_phase': 'start', 'access_token': page_access_token},
    )
    _raise_for_response(start_resp, 'facebook', 'reel start')
    start_data = _safe_json(start_resp, 'facebook', 'reel start')
    video_id = str(start_data.get('video_id') or '')
    upload_url = str(start_data.get('upload_url') or f'https://rupload.facebook.com/video-upload/{META_GRAPH_VERSION}/{video_id}')
    if not video_id:
        raise SocialProviderError('Facebook reel start did not return video_id', platform='facebook')

    up_resp = client.post(
        upload_url,
        content=_iter_file(video_path),
        headers={
            'Authorization': f'OAuth {page_access_token}',
            'offset': '0',
            'file_size': str(file_size),
            'Content-Length': str(file_size),
            'Content-Type': 'application/octet-stream',
        },
    )
    _raise_for_response(up_resp, 'facebook', 'reel transfer')

    fin_resp = client.post(
        f'https://graph.facebook.com/{META_GRAPH_VERSION}/{page_id}/video_reels',
        data={
            'upload_phase': 'finish',
            'video_id': video_id,
            'video_state': 'PUBLISHED',
            'description': description,
            'access_token': page_access_token,
        },
    )
    _raise_for_response(fin_resp, 'facebook', 'reel finish')
    return PublishResult(
        remote_post_id=video_id,
        remote_post_url=f'https://www.facebook.com/reel/{video_id}',
        status_detail='PUBLISHED_REEL',
        raw={'video_id': video_id, 'format': 'reel'},
    )


def _publish_linkedin(
    client: httpx.Client,
    access_token: str,
    platform_account_id: str,
    account_type: str,
    account_metadata: dict[str, Any],
    video_path: Path,
    title: str,
    caption: str,
    hashtags: list[str] | None,
    privacy: str | None,
    thumbnail_path: Path | None,
    opts: dict[str, Any],
) -> PublishResult:
    ver = linkedin_api_version()
    api_headers = {
        'Authorization': f'Bearer {access_token}',
        'Linkedin-Version': ver,
        'X-Restli-Protocol-Version': '2.0.0',
        'Content-Type': 'application/json',
    }
    author_urn = str(account_metadata.get('author_urn') or '')
    if not author_urn:
        if account_type == 'organization' or platform_account_id.startswith('org:'):
            author_urn = f"urn:li:organization:{platform_account_id.removeprefix('org:')}"
        else:
            author_urn = f'urn:li:person:{platform_account_id}'

    file_size = video_path.stat().st_size
    has_thumb = bool(thumbnail_path and thumbnail_path.is_file())
    init_resp = client.post(
        'https://api.linkedin.com/rest/videos?action=initializeUpload',
        json={
            'initializeUploadRequest': {
                'owner': author_urn,
                'fileSizeBytes': file_size,
                'uploadCaptions': False,
                'uploadThumbnail': has_thumb,
            }
        },
        headers=api_headers,
    )
    _raise_for_response(init_resp, 'linkedin', 'video initializeUpload')
    val = (_safe_json(init_resp, 'linkedin', 'video initializeUpload').get('value')) or {}
    video_urn = str(val.get('video') or '')
    upload_token = str(val.get('uploadToken') or '')
    instructions = val.get('uploadInstructions') or []
    if not video_urn or not instructions:
        raise SocialProviderError('LinkedIn initializeUpload did not return video URN or uploadInstructions', platform='linkedin')

    part_ids: list[str] = []
    with video_path.open('rb') as fh:
        for idx, inst in enumerate(instructions):
            first_byte = int(inst['firstByte'])
            last_byte = int(inst['lastByte'])
            fh.seek(first_byte)
            chunk = fh.read(max(0, last_byte - first_byte + 1))
            put_resp = client.put(
                inst['uploadUrl'],
                content=chunk,
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Linkedin-Version': ver,
                    'Content-Type': 'application/octet-stream',
                },
            )
            _raise_for_response(put_resp, 'linkedin', f'video part {idx + 1} upload')
            etag = (put_resp.headers.get('etag') or put_resp.headers.get('ETag') or '').strip().strip('"')
            part_ids.append(etag)

    thumb_upload_url = str(val.get('thumbnailUploadUrl') or '')
    if has_thumb and thumb_upload_url and thumbnail_path:
        t_resp = client.put(
            thumb_upload_url,
            content=thumbnail_path.read_bytes(),
            headers={'Content-Type': _guess_image_mime(thumbnail_path)},
        )
        if not (200 <= t_resp.status_code < 300):
            raise SocialProviderError(f'LinkedIn thumbnail upload failed ({t_resp.status_code})', platform='linkedin')

    fin_resp = client.post(
        'https://api.linkedin.com/rest/videos?action=finalizeUpload',
        json={
            'finalizeUploadRequest': {
                'video': video_urn,
                'uploadToken': upload_token,
                'uploadedPartIds': part_ids,
            }
        },
        headers=api_headers,
    )
    _raise_for_response(fin_resp, 'linkedin', 'video finalizeUpload')

    # Wait until LinkedIn reports video AVAILABLE.
    encoded_urn = video_urn.replace(':', '%3A')
    for _ in range(MAX_POLL_ATTEMPTS):
        st_resp = client.get(f'https://api.linkedin.com/rest/videos/{encoded_urn}', headers=api_headers)
        if st_resp.status_code == 200:
            st = _safe_json(st_resp, 'linkedin', 'video status')
            status = str(st.get('status') or '')
            if status == 'AVAILABLE':
                break
            if status in ('PROCESSING_FAILED', 'FAILED'):
                raise SocialProviderError('LinkedIn video processing failed', platform='linkedin', error_code=status)
        _poll_sleep(DEFAULT_POLL_INTERVAL)

    commentary = _format_caption(caption, hashtags, 3000)
    visibility = privacy if privacy in ('PUBLIC', 'CONNECTIONS') else 'PUBLIC'
    media_obj: dict[str, Any] = {'id': video_urn}
    if title:
        media_obj['title'] = title[:200]
    post_resp = client.post(
        'https://api.linkedin.com/rest/posts',
        json={
            'author': author_urn,
            'commentary': commentary,
            'visibility': visibility,
            'distribution': {
                'feedDistribution': 'MAIN_FEED',
                'targetEntities': [],
                'thirdPartyDistributionChannels': [],
            },
            'content': {'media': media_obj},
            'lifecycleState': 'PUBLISHED',
            'isReshareDisabledByAuthor': bool(opts.get('disable_reshare', False)),
        },
        headers=api_headers,
    )
    _raise_for_response(post_resp, 'linkedin', 'post create')
    post_urn = post_resp.headers.get('x-restli-id') or post_resp.headers.get('X-RestLi-Id') or ''
    if not post_urn:
        try:
            body = post_resp.json()
            if isinstance(body, dict):
                post_urn = str(body.get('id') or '')
        except Exception:
            pass
    post_urn = post_urn or video_urn
    post_url = f'https://www.linkedin.com/feed/update/{post_urn}/' if post_urn.startswith('urn:li:') else ''
    return PublishResult(
        remote_post_id=post_urn,
        remote_post_url=post_url,
        remote_container_id=video_urn,
        status_detail='PUBLISHED',
        raw={'post_urn': post_urn, 'video_urn': video_urn},
    )


def _publish_x(
    client: httpx.Client,
    access_token: str,
    video_path: Path,
    caption: str,
    hashtags: list[str] | None,
    opts: dict[str, Any],
) -> PublishResult:
    file_size = video_path.stat().st_size
    headers = {'Authorization': f'Bearer {access_token}'}

    init_resp = client.post(
        'https://api.x.com/2/media/upload/initialize',
        json={
            'media_type': 'video/mp4',
            'total_bytes': file_size,
            'media_category': 'tweet_video',
        },
        headers={**headers, 'Content-Type': 'application/json'},
    )
    _raise_for_response(init_resp, 'x', 'media initialize')
    init_data = (_safe_json(init_resp, 'x', 'media initialize').get('data')) or {}
    media_id = str(init_data.get('id') or '')
    if not media_id:
        raise SocialProviderError('X media initialize did not return data.id', platform='x')

    chunk_size = 4 * 1024 * 1024
    with video_path.open('rb') as fh:
        seg = 0
        while True:
            chunk = fh.read(chunk_size)
            if not chunk:
                break
            app_resp = client.post(
                f'https://api.x.com/2/media/upload/{media_id}/append',
                data={'segment_index': str(seg)},
                files={'media': ('chunk.mp4', chunk, 'application/octet-stream')},
                headers=headers,
            )
            _raise_for_response(app_resp, 'x', f'media append chunk {seg}')
            seg += 1

    fin_resp = client.post(
        f'https://api.x.com/2/media/upload/{media_id}/finalize',
        headers=headers,
    )
    _raise_for_response(fin_resp, 'x', 'media finalize')
    fin_body = _safe_json(fin_resp, 'x', 'media finalize')
    proc = (fin_body.get('data') or fin_body).get('processing_info')

    attempts = 0
    while isinstance(proc, dict) and proc.get('state') in ('pending', 'in_progress') and attempts < MAX_POLL_ATTEMPTS:
        wait_s = float(proc.get('check_after_secs') or DEFAULT_POLL_INTERVAL)
        _poll_sleep(wait_s)
        attempts += 1
        st_resp = client.get(
            'https://api.x.com/2/media/upload',
            params={'command': 'STATUS', 'media_id': media_id},
            headers=headers,
        )
        _raise_for_response(st_resp, 'x', 'media status')
        st_body = _safe_json(st_resp, 'x', 'media status')
        proc = (st_body.get('data') or st_body).get('processing_info')
        if isinstance(proc, dict) and proc.get('state') == 'failed':
            err = proc.get('error') or {}
            raise SocialProviderError(
                f"X media processing failed: {err.get('message') or err.get('name') or 'unknown'}",
                platform='x',
            )

    text = _format_caption(caption, hashtags, 280)
    tweet_payload: dict[str, Any] = {
        'text': text,
        'media': {'media_ids': [media_id]},
    }
    if opts.get('reply_settings') in ('following', 'mentionedUsers', 'subscribers', 'verified'):
        tweet_payload['reply_settings'] = opts['reply_settings']
    tw_resp = client.post(
        'https://api.x.com/2/tweets',
        json=tweet_payload,
        headers={**headers, 'Content-Type': 'application/json'},
    )
    _raise_for_response(tw_resp, 'x', 'post create')
    tw = (_safe_json(tw_resp, 'x', 'post create').get('data')) or {}
    tweet_id = str(tw.get('id') or '')
    if not tweet_id:
        raise SocialProviderError('X post create did not return tweet id', platform='x')
    return PublishResult(
        remote_post_id=tweet_id,
        remote_post_url=f'https://x.com/i/web/status/{tweet_id}',
        remote_container_id=media_id,
        status_detail='PUBLISHED',
        raw={'tweet_id': tweet_id, 'media_id': media_id},
    )


# ---------------------------------------------------------------------------
# Analytics Fetching (where officially supported by the platform API)
# ---------------------------------------------------------------------------

def fetch_post_analytics(
    platform: str,
    *,
    access_token: str,
    remote_post_id: str,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    spec = get_spec(platform)
    if not spec.supports_analytics:
        return {'supported': False, 'reason': f'{spec.label} public API does not provide per-post analytics for this app scope.'}
    client, owns = _client(http_client, timeout=30.0)
    try:
        if platform == 'youtube':
            resp = client.get(
                'https://www.googleapis.com/youtube/v3/videos',
                params={'part': 'statistics', 'id': remote_post_id},
                headers={'Authorization': f'Bearer {access_token}'},
            )
            _raise_for_response(resp, 'youtube', 'analytics fetch')
            items = _safe_json(resp, 'youtube', 'analytics fetch').get('items')
            if not isinstance(items,list) or any(not isinstance(i,dict) for i in items):
                raise SocialProviderError('YouTube analytics response was incomplete; try again.',platform='youtube',transient=True)
            item = next((i for i in items if i.get('id') == remote_post_id), None)
            if not item:
                return {'supported': False, 'reason': 'YouTube video is no longer available.', 'gone': True}
            stats = item.get('statistics') or {}
            # Missing/hidden counts are not zero and are not estimates.
            return {'supported': True, **{k: int(stats[v]) for k,v in
                    (('views','viewCount'),('likes','likeCount'),('comments','commentCount')) if v in stats and stats[v] is not None}}

        if platform == 'instagram':
            resp = client.get(
                f'https://graph.instagram.com/{META_GRAPH_VERSION}/{remote_post_id}/insights',
                params={'metric': 'plays,reach,likes,comments,shares,saved', 'access_token': access_token},
            )
            _raise_for_response(resp, 'instagram', 'insights fetch')
            metrics: dict[str, int] = {}
            for item in _safe_json(resp, 'instagram', 'insights fetch').get('data') or []:
                vals = item.get('values') or []
                if vals and isinstance(vals[0], dict):
                    metrics[str(item.get('name'))] = int(vals[0].get('value') or 0)
            return {
                'supported': True,
                'views': metrics.get('plays', 0),
                'reach': metrics.get('reach', 0),
                'likes': metrics.get('likes', 0),
                'comments': metrics.get('comments', 0),
                'shares': metrics.get('shares', 0),
                'saves': metrics.get('saved', 0),
            }

        if platform == 'facebook':
            resp = client.get(
                f'https://graph.facebook.com/{META_GRAPH_VERSION}/{remote_post_id}/video_insights',
                params={'access_token': access_token},
            )
            _raise_for_response(resp, 'facebook', 'video insights fetch')
            metrics = {}
            for item in _safe_json(resp, 'facebook', 'video insights fetch').get('data') or []:
                vals = item.get('values') or []
                if vals and isinstance(vals[0], dict) and isinstance(vals[0].get('value'), (int, float)):
                    metrics[str(item.get('name'))] = int(vals[0]['value'])
            return {
                'supported': True,
                'views': metrics.get('total_video_views', 0),
                'reach': metrics.get('total_video_impressions_unique', 0),
                'watch_time_ms': metrics.get('total_video_view_total_time', 0),
            }

        if platform == 'x':
            resp = client.get(
                f'https://api.x.com/2/tweets/{remote_post_id}',
                params={'tweet.fields': 'public_metrics'},
                headers={'Authorization': f'Bearer {access_token}'},
            )
            _raise_for_response(resp, 'x', 'tweet metrics fetch')
            pm = ((_safe_json(resp, 'x', 'tweet metrics fetch').get('data')) or {}).get('public_metrics') or {}
            return {
                'supported': True,
                'views': int(pm.get('impression_count') or 0),
                'likes': int(pm.get('like_count') or 0),
                'comments': int(pm.get('reply_count') or 0),
                'shares': int(pm.get('retweet_count') or 0) + int(pm.get('quote_count') or 0),
                'saves': int(pm.get('bookmark_count') or 0),
            }

        return {'supported': False, 'reason': 'Not supported on this platform.'}
    finally:
        if owns:
            client.close()
