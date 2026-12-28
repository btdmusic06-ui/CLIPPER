"""Comprehensive tests for encrypted social OAuth, all 6 official publishing adapters, retries, deduplication, analytics, desktop handoff, and entitlements."""
from __future__ import annotations

import base64
import hashlib
import json
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from clipper import accounts, api, social, social_crypto, social_providers
from clipper.social_providers import SocialProviderError

PASSWORD = 'TestPassword!12345'


def _register_and_login(client: TestClient, email: str, password: str = PASSWORD) -> dict:
    r = client.post('/auth/register', json={'email': email, 'password': password})
    assert r.status_code == 201, r.text
    login = client.post('/auth/login', json={'email': email, 'password': password})
    assert login.status_code == 200, login.text
    return login.json()


def _account_id(db_path: Path, email: str) -> str:
    with closing(accounts.connect(db_path)) as c:
        row = c.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()
    assert row is not None
    return str(row['id'])


TEST_PROJECT_ID = '0123456789abcdef0123456789abcdef'


def _make_sample_project(root: Path, db_path: Path, owner_id: str, project_id: str = TEST_PROJECT_ID) -> tuple[Path, Path]:
    proj_dir = root / project_id
    proj_dir.mkdir(parents=True, exist_ok=True)
    video = proj_dir / 'clip-1.mp4'
    video.write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'X' * 4096)
    thumb = proj_dir / 'thumb-1.jpg'
    thumb.write_bytes(b'\xff\xd8\xff\xe0' + b'T' * 256)
    (proj_dir / 'manifest.json').write_text(
        json.dumps([{'start': 0.0, 'end': 10.0, 'words': [{'text': 'Hello', 'start': 0.0, 'end': 0.5}, {'text': 'world', 'start': 0.5, 'end': 1.0}]}]),
        encoding='utf-8',
    )
    with closing(api.db()) as c, c:
        c.execute('INSERT OR REPLACE INTO jobs (id, status, error, owner) VALUES (?, ?, NULL, ?)', (project_id, 'complete', owner_id))
    return video, thumb


@pytest.fixture()
def social_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '1')
    monkeypatch.setenv('CLIPPER_FREE_MODE', '0')
    monkeypatch.setenv('CLIPPER_SOCIAL_FAST_POLL', '1')
    monkeypatch.setenv('CLIPPER_PUBLIC_URL', 'https://app.clipex.test')
    monkeypatch.setenv('CLIPPER_SOCIAL_MEDIA_BASE_URL', '')
    monkeypatch.setenv('CLIPPER_TOKEN_ENCRYPTION_KEY', Fernet.generate_key().decode('ascii'))
    for var in (
        'YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET',
        'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET',
        'INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET',
        'FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET',
        'LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET',
        'X_CLIENT_ID', 'X_CLIENT_SECRET',
        'R2_ACCOUNT_ID', 'R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY',
    ):
        monkeypatch.delenv(var, raising=False)
    social.stop_social_worker()
    yield tmp_path, api.db_path()
    social.stop_social_worker()


def _set_all_platform_creds(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv('YOUTUBE_CLIENT_ID', 'yt-cid')
    monkeypatch.setenv('YOUTUBE_CLIENT_SECRET', 'yt-sec')
    monkeypatch.setenv('TIKTOK_CLIENT_KEY', 'tt-key')
    monkeypatch.setenv('TIKTOK_CLIENT_SECRET', 'tt-sec')
    monkeypatch.setenv('INSTAGRAM_APP_ID', 'ig-app')
    monkeypatch.setenv('INSTAGRAM_APP_SECRET', 'ig-sec')
    monkeypatch.setenv('FACEBOOK_APP_ID', 'fb-app')
    monkeypatch.setenv('FACEBOOK_APP_SECRET', 'fb-sec')
    monkeypatch.setenv('LINKEDIN_CLIENT_ID', 'li-cid')
    monkeypatch.setenv('LINKEDIN_CLIENT_SECRET', 'li-sec')
    monkeypatch.setenv('X_CLIENT_ID', 'x-cid')
    monkeypatch.setenv('X_CLIENT_SECRET', 'x-sec')


def _transport_for_all_platforms(recorded: list[tuple[str, str, dict[str, str], bytes]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        body = request.read()
        recorded.append((request.method, url, dict(request.headers), body))

        # --- YouTube ---
        if url == 'https://oauth2.googleapis.com/token':
            if b'grant_type=refresh_token' in body:
                return httpx.Response(200, json={'access_token': 'yt-access-refreshed', 'expires_in': 3600})
            return httpx.Response(200, json={'access_token': 'yt-access-1', 'refresh_token': 'yt-refresh-1', 'expires_in': 3600, 'scope': 'openid https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly'})
        if url.startswith('https://www.googleapis.com/youtube/v3/channels'):
            return httpx.Response(200, json={'items': [{'id': 'UC123', 'snippet': {'title': 'Clipex YT', 'customUrl': '@clipexyt', 'thumbnails': {'high': {'url': 'https://img.test/yt.png'}}}}]})
        if url.startswith('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable'):
            return httpx.Response(200, headers={'Location': 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc123'})
        if url == 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc123':
            return httpx.Response(200, json={'id': 'yt_vid_99'})
        if url.startswith('https://www.googleapis.com/upload/youtube/v3/thumbnails/set'):
            return httpx.Response(200, json={'items': [{}]})
        if url.startswith('https://www.googleapis.com/youtube/v3/videos?part=statistics'):
            return httpx.Response(200, json={'items': [{'id': 'yt_vid_99', 'statistics': {'viewCount': '1200', 'likeCount': '95', 'commentCount': '14'}}]})
        if url == 'https://oauth2.googleapis.com/revoke':
            return httpx.Response(200)

        # --- TikTok ---
        if url == 'https://open.tiktokapis.com/v2/oauth/token/':
            if b'refresh_token' in body:
                return httpx.Response(200, json={'access_token': 'tt-access-2', 'refresh_token': 'tt-refresh-2', 'expires_in': 86400})
            return httpx.Response(200, json={'access_token': 'tt-access-1', 'refresh_token': 'tt-refresh-1', 'expires_in': 86400, 'open_id': 'tt_open_1', 'scope': 'user.info.basic,video.upload,video.publish'})
        if url.startswith('https://open.tiktokapis.com/v2/user/info/'):
            return httpx.Response(200, json={'data': {'user': {'open_id': 'tt_open_1', 'username': 'clipex_tt', 'display_name': 'Clipex TT', 'avatar_url': 'https://img.test/tt.png'}}, 'error': {'code': 'ok'}})
        if url == 'https://open.tiktokapis.com/v2/post/publish/creator_info/query/':
            return httpx.Response(200, json={'data': {'creator_username': 'clipex_tt', 'privacy_level_options': ['SELF_ONLY', 'PUBLIC_TO_EVERYONE']}, 'error': {'code': 'ok'}})
        if url in ('https://open.tiktokapis.com/v2/post/publish/video/init/', 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/'):
            return httpx.Response(200, json={'data': {'publish_id': 'tt_pub_42', 'upload_url': 'https://open-upload.tiktokapis.com/video/?tok=1'}, 'error': {'code': 'ok'}})
        if url.startswith('https://open-upload.tiktokapis.com/video/'):
            return httpx.Response(201)
        if url == 'https://open.tiktokapis.com/v2/post/publish/status/fetch/':
            return httpx.Response(200, json={'data': {'status': 'PUBLISH_COMPLETE'}, 'error': {'code': 'ok'}})
        if url == 'https://open.tiktokapis.com/v2/oauth/revoke/':
            return httpx.Response(200, json={'error': {'code': 'ok'}})

        # --- Instagram ---
        if url == 'https://api.instagram.com/oauth/access_token':
            return httpx.Response(200, json={'access_token': 'ig-short', 'user_id': '17841400001', 'permissions': ['instagram_business_basic', 'instagram_business_content_publish']})
        if url.startswith('https://graph.instagram.com/access_token'):
            return httpx.Response(200, json={'access_token': 'ig-long-1', 'expires_in': 5184000})
        if url.startswith('https://graph.instagram.com/refresh_access_token'):
            return httpx.Response(200, json={'access_token': 'ig-long-2', 'expires_in': 5184000})
        if url.startswith('https://graph.instagram.com/v22.0/me'):
            return httpx.Response(200, json={'user_id': '17841400001', 'username': 'clipex.ig', 'name': 'Clipex IG', 'profile_picture_url': 'https://img.test/ig.png', 'account_type': 'BUSINESS'})
        if url == 'https://graph.instagram.com/v22.0/17841400001/media':
            return httpx.Response(200, json={'id': 'ig_cont_1'})
        if url.startswith('https://graph.instagram.com/v22.0/ig_cont_1'):
            return httpx.Response(200, json={'status_code': 'FINISHED'})
        if url == 'https://graph.instagram.com/v22.0/17841400001/media_publish':
            return httpx.Response(200, json={'id': 'ig_media_77'})
        if url.startswith('https://graph.instagram.com/v22.0/ig_media_77/insights'):
            return httpx.Response(200, json={'data': [
                {'name': 'plays', 'values': [{'value': 840}]},
                {'name': 'reach', 'values': [{'value': 620}]},
                {'name': 'likes', 'values': [{'value': 73}]},
                {'name': 'comments', 'values': [{'value': 6}]},
                {'name': 'shares', 'values': [{'value': 12}]},
                {'name': 'saved', 'values': [{'value': 19}]},
            ]})
        if url.startswith('https://graph.instagram.com/v22.0/ig_media_77'):
            return httpx.Response(200, json={'permalink': 'https://www.instagram.com/reel/ig_media_77/'})

        # --- Facebook ---
        if url.startswith('https://graph.facebook.com/v22.0/oauth/access_token'):
            if 'fb_exchange_token' in url:
                return httpx.Response(200, json={'access_token': 'fb-user-long', 'expires_in': 5184000})
            return httpx.Response(200, json={'access_token': 'fb-user-short'})
        if url.startswith('https://graph.facebook.com/v22.0/me/accounts'):
            return httpx.Response(200, json={'data': [
                {'id': 'pg_1', 'name': 'Clipex Main', 'username': 'clipexmain', 'category': 'Media', 'access_token': 'fb-page-tok-1', 'picture': {'data': {'url': 'https://img.test/fb1.png'}}},
                {'id': 'pg_2', 'name': 'Clipex Clips', 'username': 'clipexclips', 'category': 'Video', 'access_token': 'fb-page-tok-2', 'picture': {'data': {'url': 'https://img.test/fb2.png'}}},
            ]})
        if url == 'https://graph.facebook.com/v22.0/pg_1/video_reels':
            if b'upload_phase=start' in body:
                return httpx.Response(200, json={'video_id': 'fb_reel_55', 'upload_url': 'https://rupload.facebook.com/video-upload/v22.0/fb_reel_55'})
            return httpx.Response(200, json={'success': True})
        if url == 'https://rupload.facebook.com/video-upload/v22.0/fb_reel_55':
            return httpx.Response(200, json={'success': True})
        if url.startswith('https://graph.facebook.com/v22.0/fb_reel_55/video_insights'):
            return httpx.Response(200, json={'data': [
                {'name': 'total_video_views', 'values': [{'value': 410}]},
                {'name': 'total_video_impressions_unique', 'values': [{'value': 300}]},
            ]})

        # --- LinkedIn ---
        if url == 'https://www.linkedin.com/oauth/v2/accessToken':
            return httpx.Response(200, json={'access_token': 'li-access-1', 'expires_in': 5184000, 'scope': 'openid profile w_member_social'})
        if url == 'https://api.linkedin.com/v2/userinfo':
            return httpx.Response(200, json={'sub': 'li_user_9', 'name': 'Clipex LI', 'email': 'owner@clipex.test', 'picture': 'https://img.test/li.png'})
        if url == 'https://api.linkedin.com/rest/videos?action=initializeUpload':
            return httpx.Response(200, json={'value': {
                'video': 'urn:li:video:12345',
                'uploadToken': 'li-up-tok',
                'uploadInstructions': [{'firstByte': 0, 'lastByte': 4111, 'uploadUrl': 'https://www.linkedin.com/dms-uploads/part1'}],
                'thumbnailUploadUrl': 'https://www.linkedin.com/dms-uploads/thumb1',
            }})
        if url == 'https://www.linkedin.com/dms-uploads/part1':
            return httpx.Response(201, headers={'ETag': '"etag-part-1"'})
        if url == 'https://www.linkedin.com/dms-uploads/thumb1':
            return httpx.Response(201)
        if url == 'https://api.linkedin.com/rest/videos?action=finalizeUpload':
            return httpx.Response(200)
        if url.startswith('https://api.linkedin.com/rest/videos/urn%3Ali%3Avideo%3A12345'):
            return httpx.Response(200, json={'status': 'AVAILABLE'})
        if url == 'https://api.linkedin.com/rest/posts':
            return httpx.Response(201, headers={'x-restli-id': 'urn:li:ugcPost:987654'})

        # --- X ---
        if url == 'https://api.x.com/2/oauth2/token':
            return httpx.Response(200, json={'access_token': 'x-access-1', 'refresh_token': 'x-refresh-1', 'expires_in': 7200, 'scope': 'tweet.read tweet.write users.read media.write offline.access'})
        if url.startswith('https://api.x.com/2/users/me'):
            return httpx.Response(200, json={'data': {'id': 'x_u_1', 'username': 'clipex_x', 'name': 'Clipex X', 'profile_image_url': 'https://img.test/x.png'}})
        if url == 'https://api.x.com/2/media/upload/initialize':
            return httpx.Response(200, json={'data': {'id': 'x_med_88', 'media_key': '13_x_med_88'}})
        if url == 'https://api.x.com/2/media/upload/x_med_88/append':
            return httpx.Response(204)
        if url == 'https://api.x.com/2/media/upload/x_med_88/finalize':
            return httpx.Response(200, json={'data': {'id': 'x_med_88', 'processing_info': {'state': 'pending', 'check_after_secs': 0}}})
        if url.startswith('https://api.x.com/2/media/upload?command=STATUS&media_id=x_med_88'):
            return httpx.Response(200, json={'data': {'processing_info': {'state': 'succeeded'}}})
        if url == 'https://api.x.com/2/tweets':
            return httpx.Response(201, json={'data': {'id': 'x_tw_555', 'text': 'hello'}})
        if url.startswith('https://api.x.com/2/tweets/x_tw_555'):
            return httpx.Response(200, json={'data': {'public_metrics': {'impression_count': 2400, 'like_count': 130, 'reply_count': 11, 'retweet_count': 18, 'quote_count': 4, 'bookmark_count': 22}}})
        if url == 'https://api.x.com/2/oauth2/revoke':
            return httpx.Response(200)

        return httpx.Response(404, json={'error': f'Unexpected URL {request.method} {url}'})

    return httpx.MockTransport(handler)


def test_unconfigured_platforms_fail_honestly_and_encryption_rotation(social_env, monkeypatch):
    root, db_path = social_env
    client = TestClient(api.app)
    _register_and_login(client, 'owner@example.com')
    owner_id = _account_id(db_path, 'owner@example.com')
    accounts.set_role(db_path, owner_id, 'owner')

    meta = client.get('/api/social/platforms')
    assert meta.status_code == 200
    platforms = meta.json()['platforms']
    assert len(platforms) == 6
    assert all(p['configured'] is False for p in platforms)
    assert all(p['missing_env'] for p in platforms)

    # Zero fake connections when credentials are missing.
    start = client.post('/api/social/oauth/youtube/start', json={})
    assert start.status_code == 503
    assert 'YOUTUBE_CLIENT_ID' in start.json()['detail']['missing_env']
    assert client.get('/api/social/accounts').json()['accounts'] == []

    # Key rotation + tamper detection.
    old_key = Fernet.generate_key().decode('ascii')
    new_key = Fernet.generate_key().decode('ascii')
    monkeypatch.setenv('CLIPPER_TOKEN_ENCRYPTION_KEY', old_key)
    ct = social_crypto.encrypt_secret('super-secret-oauth-token', db_path)
    assert ct and ct.startswith('v1:') and 'super-secret-oauth-token' not in ct

    monkeypatch.setenv('CLIPPER_TOKEN_ENCRYPTION_KEY', f'{new_key},{old_key}')
    assert social_crypto.decrypt_secret(ct, db_path) == 'super-secret-oauth-token'
    rotated = social_crypto.rotate_secret(ct, db_path)
    assert rotated and rotated != ct
    monkeypatch.setenv('CLIPPER_TOKEN_ENCRYPTION_KEY', new_key)
    assert social_crypto.decrypt_secret(rotated, db_path) == 'super-secret-oauth-token'

    with pytest.raises(social_crypto.TokenDecryptionError):
        social_crypto.decrypt_secret(rotated[:-4] + 'AAAA', db_path)

    # Owner entitlement vs normal free customer restriction.
    free_client = TestClient(api.app)
    _register_and_login(free_client, 'free-user@example.com')
    monkeypatch.setenv('YOUTUBE_CLIENT_ID', 'yt-cid')
    monkeypatch.setenv('YOUTUBE_CLIENT_SECRET', 'yt-sec')
    blocked = free_client.post('/api/social/oauth/youtube/start', json={})
    assert blocked.status_code == 403
    assert blocked.json()['detail']['code'] == 'upgrade_required'
    assert owner_id != _account_id(db_path, 'free-user@example.com')


def test_all_six_platforms_oauth_encryption_publish_refresh_analytics_and_revoke(social_env, monkeypatch):
    root, db_path = social_env
    _set_all_platform_creds(monkeypatch)
    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'owner@example.com')
    owner_id = _account_id(db_path, 'owner@example.com')
    accounts.set_role(db_path, owner_id, 'owner')
    _, thumb = _make_sample_project(root, db_path, owner_id)

    recorded: list[tuple[str, str, dict[str, str], bytes]] = []
    mock_http = httpx.Client(transport=_transport_for_all_platforms(recorded))

    # Connect all 6 platforms (with desktop flow on YouTube and multi-page discovery on Facebook).
    connected_by_platform: dict[str, list[dict]] = {}
    for pid in social_providers.PLATFORMS:
        started = social.start_oauth(
            db_path,
            owner=owner_id,
            platform=pid,
            base_url='https://app.clipex.test',
            desktop=(pid == 'youtube'),
        )
        qs = parse_qs(urlsplit(started['authorize_url']).query)
        state = qs['state'][0]
        if pid in ('youtube', 'tiktok', 'x'):
            assert qs['code_challenge_method'] == ['S256']
            assert len(qs['code_challenge'][0]) >= 43

        res = social.complete_oauth(db_path, platform=pid, state=state, code=f'code-{pid}', http_client=mock_http)
        assert res['ok'] is True
        connected_by_platform[pid] = res['connections']

        # State replay MUST be rejected.
        with pytest.raises(SocialProviderError):
            social.complete_oauth(db_path, platform=pid, state=state, code=f'code-{pid}', http_client=mock_http)

        # Desktop handoff flow requires matching poll token.
        if pid == 'youtube':
            assert social.poll_desktop_flow(db_path, owner=owner_id, flow_id=started['flow_id'], poll_token='wrong') is None
            polled = social.poll_desktop_flow(db_path, owner=owner_id, flow_id=started['flow_id'], poll_token=started['poll_token'])
            assert polled and polled['status'] == 'connected'
            assert len(polled['connections']) == 1

    # Facebook connected TWO Pages (multiple accounts per platform).
    assert len(connected_by_platform['facebook']) == 2

    # Raw SQLite MUST NOT contain plaintext tokens, and API DTO MUST omit token columns.
    with closing(sqlite3.connect(db_path)) as c:
        rows = c.execute('SELECT access_token_enc, refresh_token_enc FROM social_accounts').fetchall()
    for acc_enc, ref_enc in rows:
        assert acc_enc and acc_enc.startswith('v1:')
        for secret_val in ('yt-access-1', 'tt-access-1', 'ig-long-1', 'fb-page-tok-1', 'li-access-1', 'x-access-1'):
            assert secret_val not in acc_enc
            if ref_enc:
                assert secret_val not in ref_enc
    listed = owner_client.get('/api/social/accounts').json()['accounts']
    assert len(listed) == 7
    for item in listed:
        assert 'access_token_enc' not in item
        assert 'refresh_token_enc' not in item
        assert item['avatar_url'].startswith('https://img.test/')

    # Cross-account isolation: another user sees zero accounts.
    other_client = TestClient(api.app)
    _register_and_login(other_client, 'other@example.com')
    assert other_client.get('/api/social/accounts').json()['accounts'] == []

    # Publish a clip to ALL 6 platforms with platform-specific metadata + duplicate prevention.
    published_posts: dict[str, dict] = {}
    for pid in social_providers.PLATFORMS:
        acct = connected_by_platform[pid][0]
        opts = {'tiktok_mode': 'direct_post'} if pid == 'tiktok' else ({'facebook_format': 'reel'} if pid == 'facebook' else ({'made_for_kids': False} if pid == 'youtube' else {}))
        post = social.create_post(
            db_path,
            root,
            owner=owner_id,
            social_account_id=acct['id'],
            project_id=TEST_PROJECT_ID,
            clip_index=1,
            title=f'Title for {pid}',
            caption=f'Caption for {pid}',
            hashtags=['clipex', '#shorts'],
            thumbnail_path=str(thumb) if pid in ('youtube', 'linkedin') else None,
            platform_options=opts,
            mode='immediate',
            tz_name='Europe/Madrid',
            idempotency_key=f'idem-{pid}',
        )
        # Idempotency key prevents duplicate posts.
        dup = social.create_post(
            db_path,
            root,
            owner=owner_id,
            social_account_id=acct['id'],
            project_id=TEST_PROJECT_ID,
            clip_index=1,
            mode='immediate',
            platform_options=opts,
            idempotency_key=f'idem-{pid}',
        )
        assert dup['id'] == post['id'] and dup.get('duplicate') is True

        pub = social.publish_post_now(db_path, root, owner_id, post['id'], http_client=mock_http)
        assert pub and pub['status'] == 'published', f'{pid}: {pub}'
        assert pub['remote_post_id']
        published_posts[pid] = pub

        # Re-calling publish_post_now must never re-upload.
        calls_before = len(recorded)
        again = social.publish_post_now(db_path, root, owner_id, post['id'], http_client=mock_http)
        assert again['remote_post_id'] == pub['remote_post_id']
        assert len(recorded) == calls_before

    # Verify official API nuances hit during publish.
    urls_hit = [u for _, u, _, _ in recorded]
    assert any('/upload/youtube/v3/thumbnails/set' in u for u in urls_hit)
    assert any('/v2/post/publish/creator_info/query/' in u for u in urls_hit)
    assert any('rupload.facebook.com/video-upload/v22.0/fb_reel_55' in u for u in urls_hit)
    assert any('api.linkedin.com/rest/posts' in u for u in urls_hit)
    assert any('api.x.com/2/media/upload/x_med_88/finalize' in u for u in urls_hit)
    assert any('api.x.com/2/tweets' in u for u in urls_hit)
    li_post_headers = [h for m, u, h, _ in recorded if u == 'https://api.linkedin.com/rest/posts'][0]
    assert li_post_headers.get('linkedin-version') == '202603'
    assert li_post_headers.get('x-restli-protocol-version') == '2.0.0'

    # Analytics sync across platforms supporting metrics.
    for pid, expected_views in (('youtube', 1200), ('instagram', 840), ('facebook', 410), ('x', 2400)):
        synced = social.sync_post_analytics(db_path, owner_id, published_posts[pid]['id'], http_client=mock_http)
        assert synced and synced['analytics']['supported'] is True
        assert synced['analytics']['views'] == expected_views
    summary = owner_client.get('/api/social/analytics').json()
    assert summary['totals']['published'] == 6
    assert summary['totals']['views'] == 840 + 410 + 2400
    assert summary['by_platform']['youtube']['views'] == 0

    # Token refresh (YouTube + Instagram) and upstream revoke on disconnect.
    yt_id = connected_by_platform['youtube'][0]['id']
    refreshed = social.refresh_connection_token(db_path, owner_id, yt_id, http_client=mock_http)
    assert refreshed['status'] == 'connected'
    disc = social.disconnect_connection(db_path, owner_id, yt_id, http_client=mock_http)
    assert disc and disc['status'] == 'disconnected' and disc['revoked_upstream'] is True
    with closing(sqlite3.connect(db_path)) as c:
        assert not c.execute('SELECT 1 FROM social_accounts WHERE id=?', (yt_id,)).fetchone()
        post = c.execute('SELECT status, title, remote_post_id, remote_post_url, analytics_json FROM social_posts WHERE social_account_id=?', (yt_id,)).fetchone()
        log = ' '.join(r[0] for r in c.execute("SELECT details FROM audit_logs WHERE details LIKE '%youtube%'"))
    assert post[0] == 'published' and post[1] and post[2:] == (None, None, None)
    assert connected_by_platform['youtube'][0]['username'] not in log and published_posts['youtube']['remote_post_id'] not in log

    # An account that never granted Direct Post can only send drafts.
    with closing(sqlite3.connect(db_path)) as c, c:
        c.execute("UPDATE social_accounts SET scopes_json=? WHERE platform='tiktok'", (json.dumps(['user.info.basic', 'video.upload']),))
    tt = connected_by_platform['tiktok'][0]['id']
    direct = owner_client.post('/api/social/posts', json={
        'social_account_id': tt, 'project_id': published_posts['tiktok']['project_id'], 'clip_index': 1,
        'title': 'No', 'mode': 'draft', 'platform_options': {'tiktok_mode': 'direct_post'}})
    assert direct.status_code == 422 and 'drafts only' in direct.text

    # The other platforms still keep a disconnected account in the list.
    li_id = connected_by_platform['linkedin'][0]['id']
    social.disconnect_connection(db_path, owner_id, li_id, http_client=mock_http)
    assert social.get_connection(db_path, owner_id, li_id)['status'] == 'disconnected'

    # Deleting the CLIPEX account erases every platform.
    social.forget_owner(db_path, owner_id, http_client=mock_http)
    with closing(sqlite3.connect(db_path)) as c:
        for table in ('social_accounts', 'social_posts', 'social_publish_attempts', 'social_oauth_states', 'social_desktop_flows'):
            assert c.execute(f'SELECT COUNT(*) FROM {table} WHERE owner=?', (owner_id,)).fetchone()[0] == 0, table


def test_retry_backoff_stale_lock_recovery_and_instagram_https_guard(social_env, monkeypatch):
    root, db_path = social_env
    _set_all_platform_creds(monkeypatch)
    monkeypatch.setenv('CLIPPER_PUBLIC_URL', 'http://127.0.0.1:8000')
    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'retry@example.com')
    owner_id = _account_id(db_path, 'retry@example.com')
    accounts.set_role(db_path, owner_id, 'owner')
    _make_sample_project(root, db_path, owner_id)

    # Connect Instagram and confirm it fails honestly when only http://127.0.0.1 is available.
    calls: list[str] = []
    def flakey_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        calls.append(url)
        if url == 'https://api.instagram.com/oauth/access_token':
            return httpx.Response(200, json={'access_token': 's', 'user_id': 'ig1'})
        if url.startswith('https://graph.instagram.com/access_token'):
            return httpx.Response(200, json={'access_token': 'l', 'expires_in': 3600})
        if url.startswith('https://graph.instagram.com/v22.0/me'):
            return httpx.Response(200, json={'user_id': 'ig1', 'username': 'ig1'})
        if url == 'https://oauth2.googleapis.com/token':
            return httpx.Response(200, json={'access_token': 'yt1', 'refresh_token': 'ytr', 'expires_in': 3600})
        if url.startswith('https://www.googleapis.com/youtube/v3/channels'):
            return httpx.Response(200, json={'items': [{'id': 'UC1', 'snippet': {'title': 'YT1'}}]})
        if url.startswith('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable'):
            # Fail transiently with 503 on first attempt, succeed on second!
            yt_inits = sum(1 for u in calls if 'uploadType=resumable' in u)
            if yt_inits == 1:
                return httpx.Response(503, json={'error': {'message': 'Backend unavailable'}})
            return httpx.Response(200, headers={'Location': 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=ok2'})
        if url == 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=ok2':
            return httpx.Response(200, json={'id': 'yt_retry_ok'})
        return httpx.Response(404)

    http = httpx.Client(transport=httpx.MockTransport(flakey_handler))
    ig_st = social.start_oauth(db_path, owner=owner_id, platform='instagram', base_url='http://127.0.0.1:8000')
    ig_acct = social.complete_oauth(db_path, platform='instagram', state=parse_qs(urlsplit(ig_st['authorize_url']).query)['state'][0], code='c', http_client=http)['connections'][0]
    ig_post = social.create_post(db_path, root, owner=owner_id, social_account_id=ig_acct['id'], project_id=TEST_PROJECT_ID, clip_index=1, mode='immediate')
    ig_res = social.publish_post_now(db_path, root, owner_id, ig_post['id'], http_client=http)
    assert ig_res and ig_res['status'] == 'failed'
    assert 'HTTPS' in (ig_res['last_error'] or '')

    # YouTube transient 503 -> scheduled retry with backoff -> stale lock recovery -> success.
    yt_st = social.start_oauth(db_path, owner=owner_id, platform='youtube', base_url='http://127.0.0.1:8000')
    yt_acct = social.complete_oauth(db_path, platform='youtube', state=parse_qs(urlsplit(yt_st['authorize_url']).query)['state'][0], code='c', http_client=http)['connections'][0]
    yt_post = social.create_post(db_path, root, owner=owner_id, social_account_id=yt_acct['id'], project_id=TEST_PROJECT_ID, clip_index=1, mode='immediate', platform_options={'made_for_kids':False})
    res1 = social.sweep_due_posts(db_path, root, http_client=http)
    assert len(res1) == 1 and res1[0]['status'] == 'scheduled' and res1[0]['next_retry_at'] is not None
    assert res1[0]['attempts'] == 1

    # Simulate stale publishing lock older than STALE_LOCK_SECONDS.
    old_lock = (datetime.now(timezone.utc) - timedelta(minutes=20)).isoformat()
    with closing(social.connect(db_path)) as c, c:
        c.execute("UPDATE social_posts SET status='publishing', locked_at=?, next_retry_at=NULL WHERE id=?", (old_lock, yt_post['id']))
    res2 = social.sweep_due_posts(db_path, root, http_client=http)
    assert len(res2) == 1 and res2[0]['status'] == 'published' and res2[0]['remote_post_id'] == 'yt_retry_ok'
    assert len(res2[0]['attempt_history']) == 2


def test_gateway_hmac_exemptions_thumb_cap_async_dispatch_and_streaming(social_env, monkeypatch):
    root, db_path = social_env
    _set_all_platform_creds(monkeypatch)
    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'review@example.com')
    owner_id = _account_id(db_path, 'review@example.com')
    accounts.set_role(db_path, owner_id, 'owner')
    video_path, _ = _make_sample_project(root, db_path, owner_id)

    # Thumbnail upload cap returns 413 for >10 MB and 422 for empty payload.
    too_big = owner_client.post(
        '/api/social/thumbnails/upload',
        files={'file': ('big.jpg', b'a' * (10 * 1024 * 1024 + 1), 'image/jpeg')},
    )
    assert too_big.status_code == 413
    empty = owner_client.post(
        '/api/social/thumbnails/upload',
        files={'file': ('empty.jpg', b'', 'image/jpeg')},
    )
    assert empty.status_code == 422

    # Non-blocking immediate HTTP publish queues claimed posts without blocking on upload.
    enqueued: list[str] = []
    monkeypatch.setattr(social, 'enqueue_claimed_post', lambda _db, _root, pid: enqueued.append(pid))
    http_mock = httpx.Client(transport=_transport_for_all_platforms([]))
    yt_st = social.start_oauth(db_path, owner=owner_id, platform='youtube', base_url='https://app.clipex.test')
    yt_acct = social.complete_oauth(
        db_path, platform='youtube',
        state=parse_qs(urlsplit(yt_st['authorize_url']).query)['state'][0],
        code='c', http_client=http_mock,
    )['connections'][0]
    fb_st = social.start_oauth(db_path, owner=owner_id, platform='facebook', base_url='https://app.clipex.test')
    fb_accts = social.complete_oauth(
        db_path, platform='facebook',
        state=parse_qs(urlsplit(fb_st['authorize_url']).query)['state'][0],
        code='c', http_client=http_mock,
    )['connections']

    # Confirm audit entries were written outside the transaction for both single and multi-page connects.
    with closing(sqlite3.connect(db_path)) as c:
        audits = c.execute("SELECT action FROM audit_logs WHERE action='social.account.connected'").fetchall()
    assert len(audits) == 3

    created = owner_client.post('/api/social/posts', json={
        'project_id': TEST_PROJECT_ID,
        'clip_index': 1,
        'mode': 'immediate',
        'idempotency_key': 'stable-modal-key-1',
        'targets': [
            {'social_account_id': yt_acct['id'], 'title': 'YT', 'caption': 'cap', 'platform_options':{'made_for_kids':False}},
            {'social_account_id': fb_accts[0]['id'], 'caption': 'cap'},
        ],
    })
    assert created.status_code == 201, created.text
    posts = created.json()['posts']
    assert len(posts) == 2
    assert all(p['status'] == 'publishing' for p in posts)
    assert enqueued == [p['id'] for p in posts]

    # Re-submitting the same idempotency key does NOT create or enqueue duplicate posts.
    dup = owner_client.post('/api/social/posts', json={
        'project_id': TEST_PROJECT_ID,
        'clip_index': 1,
        'mode': 'immediate',
        'idempotency_key': 'stable-modal-key-1',
        'targets': [
            {'social_account_id': yt_acct['id'], 'title': 'YT', 'caption': 'cap', 'platform_options':{'made_for_kids':False}},
            {'social_account_id': fb_accts[0]['id'], 'caption': 'cap'},
        ],
    })
    assert dup.status_code == 201
    assert [p['id'] for p in dup.json()['posts']] == [p['id'] for p in posts]
    assert len(enqueued) == 2

    # Draft -> publish-now returns immediately with status='publishing' and enqueues once.
    draft = owner_client.post('/api/social/posts', json={
        'project_id': TEST_PROJECT_ID,
        'clip_index': 1,
        'mode': 'draft',
        'social_account_id': yt_acct['id'],
        'caption': 'draft cap',
        'platform_options': {'made_for_kids':False},
    }).json()['post']
    assert draft['status'] == 'draft'
    pn1 = owner_client.post(f"/api/social/posts/{draft['id']}/publish-now")
    assert pn1.status_code == 200 and pn1.json()['status'] == 'publishing'
    pn2 = owner_client.post(f"/api/social/posts/{draft['id']}/publish-now")
    assert pn2.status_code == 200 and pn2.json()['status'] == 'publishing'
    assert enqueued.count(draft['id']) == 1

    # Streaming upload helper yields bounded chunks without loading the whole file.
    chunks = list(social_providers._iter_file(video_path, chunk_size=1024))
    assert len(chunks) > 1 and all(len(ch) <= 1024 for ch in chunks)
    assert b''.join(chunks) == video_path.read_bytes()

    # Gateway HMAC check exempts GET OAuth callback and GET signed media only.
    monkeypatch.setenv('CLIPPER_REQUIRE_GATEWAY_HMAC', '1')
    monkeypatch.setenv('CLIPPER_GATEWAY_SECRET', 'test-gateway-hmac-secret-value')
    cb = owner_client.get('/api/social/oauth/youtube/callback?state=invalid-state')
    assert cb.status_code == 400 and 'state' in cb.text.lower()
    med = owner_client.get('/api/social/media/not-a-valid-token')
    assert med.status_code == 403 and 'signature' in med.text.lower()
    blocked_list = owner_client.get('/api/social/accounts')
    assert blocked_list.status_code in (401, 403)
    assert 'gateway' in blocked_list.text.lower() or 'signature' in blocked_list.text.lower()
    blocked_post_cb = owner_client.post('/api/social/oauth/youtube/callback?state=invalid-state')
    assert blocked_post_cb.status_code in (401, 403)
    assert 'gateway' in blocked_post_cb.text.lower() or 'signature' in blocked_post_cb.text.lower()


def test_tiktok_asks_only_for_what_the_app_has(monkeypatch):
    monkeypatch.setenv('TIKTOK_CLIENT_KEY', 'key')
    monkeypatch.setenv('TIKTOK_CLIENT_SECRET', 'secret')
    monkeypatch.delenv('TIKTOK_DIRECT_POST', raising=False)

    def query():
        return parse_qs(urlsplit(social_providers.build_authorize_url(
            'tiktok', redirect_uri='http://127.0.0.1:18100/api/social/oauth/tiktok/callback', state='s',
            code_challenge=social_providers.code_challenge_for('tiktok', 'verifier'))).query)
    assert query()['scope'] == ['user.info.basic,video.upload']
    assert query()['code_challenge'] == [hashlib.sha256(b'verifier').hexdigest()]
    monkeypatch.setenv('TIKTOK_DIRECT_POST', '1')
    assert query()['scope'] == ['user.info.basic,video.upload,video.publish']


@pytest.mark.parametrize(('reason', 'provider_message', 'expected_status', 'suspended'), [
    ('authenticatedUserAccountSuspended', 'PRIVATE_PROVIDER_DETAIL', 400, True),
    ('forbidden', 'The YouTube account of the authenticated user is suspended.', 400, True),
    ('insufficientPermissions', 'PRIVATE_PROVIDER_DETAIL', 502, False),
])
def test_youtube_callback_suspension_mapping_and_safe_diagnostics(
    social_env, monkeypatch, caplog, reason, provider_message, expected_status, suspended,
):
    _, db_path = social_env
    _set_all_platform_creds(monkeypatch)
    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'owner@example.com')
    owner_id = _account_id(db_path, 'owner@example.com')
    accounts.set_role(db_path, owner_id, 'owner')
    started = social.start_oauth(
        db_path, owner=owner_id, platform='youtube', base_url='https://app.clipex.test', desktop=True,
    )
    state = parse_qs(urlsplit(started['authorize_url']).query)['state'][0]
    calls = []

    def provider(request):
        calls.append(request.url.path)
        if str(request.url) == 'https://oauth2.googleapis.com/token':
            return httpx.Response(200, json={
                'access_token': 'PRIVATE_ACCESS_TOKEN',
                'refresh_token': 'PRIVATE_REFRESH_TOKEN',
                'expires_in': 3600,
                'scope': 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
            })
        assert request.url.path == '/youtube/v3/channels'
        return httpx.Response(403, json={'error': {
            'code': 403, 'message': provider_message, 'errors': [{'reason': reason}],
        }})

    with httpx.Client(transport=httpx.MockTransport(provider)) as mock_http:
        monkeypatch.setattr(social_providers, '_client', lambda *args, **kwargs: (mock_http, False))
        response = owner_client.get('/api/social/oauth/youtube/callback',
                                    params={'state': state, 'code': 'PRIVATE_AUTH_CODE'})
        assert response.status_code == expected_status
        assert response.headers['referrer-policy'] == 'no-referrer'
        assert ('This YouTube account is suspended.' in response.text) == suspended
        if suspended:
            assert 'Restore its access through YouTube before reconnecting.' in response.text
            assert 'code=youtube_account_suspended' in caplog.text
        else:
            assert 'could not complete the connection' in response.text
            assert 'action=channel lookup status=403 code=insufficientPermissions' in caplog.text

        poll = social.poll_desktop_flow(db_path, owner=owner_id, flow_id=started['flow_id'],
                                       poll_token=started['poll_token'])
        assert poll is not None and poll['status'] == 'error' and not poll['connections']
        assert ('This YouTube account is suspended.' in poll['error']) == suspended
        assert social.list_connections(db_path, owner_id, 'youtube') == []
        assert len(calls) == 2

        replay = owner_client.get('/api/social/oauth/youtube/callback',
                                  params={'state': state, 'code': 'PRIVATE_AUTH_CODE'})
        assert replay.status_code == 400
        assert 'already used' in replay.text
        assert len(calls) == 2

    for private in ('PRIVATE_PROVIDER_DETAIL', 'PRIVATE_ACCESS_TOKEN', 'PRIVATE_REFRESH_TOKEN',
                    'PRIVATE_AUTH_CODE', state):
        assert private not in response.text
        assert private not in poll['error']
        assert private not in caplog.text


def test_oauth_callback_access_query_is_redacted():
    import logging
    from clipper import social_api, social_relay
    for path in ('/api/social/oauth/youtube/callback', social_relay.RETURN_PATH, '/oauth/authorize'):
        record = logging.LogRecord('uvicorn.access', logging.INFO, __file__, 1,
                                   '%s - "%s %s HTTP/%s" %d',
                                   ('127.0.0.1', 'GET', path + '?state=PRIVATE_STATE&code=PRIVATE_CODE', '1.1', 400),
                                   None)
        assert social_api._OAuthCallbackAccessFilter().filter(record)
        assert path in record.getMessage()
        assert 'PRIVATE_STATE' not in record.getMessage()
        assert 'PRIVATE_CODE' not in record.getMessage()


def test_oauth_authorization_error_does_not_log_provider_description(social_env, monkeypatch, caplog):
    _, db_path = social_env
    _set_all_platform_creds(monkeypatch)
    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'owner@example.com')
    owner = _account_id(db_path, 'owner@example.com')
    started = social.start_oauth(db_path, owner=owner, platform='youtube',
                                 base_url='https://app.clipex.test', desktop=True)
    state = parse_qs(urlsplit(started['authorize_url']).query)['state'][0]
    response = owner_client.get('/api/social/oauth/youtube/callback', params={
        'state': state, 'error': 'server_error', 'error_description': 'PRIVATE_PROVIDER_DESCRIPTION',
    })
    assert response.status_code == 400
    assert 'could not complete the connection' in response.text
    assert 'code=server_error' in caplog.text
    assert 'PRIVATE_PROVIDER_DESCRIPTION' not in response.text + caplog.text
@pytest.mark.parametrize('bad_options', [{}, {'made_for_kids': None}, {'made_for_kids': 'false'},
                                         {'made_for_kids': 'true'}, {'made_for_kids': 0},
                                         {'made_for_kids': 1}, {'made_for_kids': []}])
def test_youtube_provider_requires_real_boolean_before_any_network(tmp_path,bad_options):
    video=tmp_path/'clip.mp4'
    video.write_bytes(b'local-test-video')
    client=httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail('must not contact provider')))
    with pytest.raises(SocialProviderError,match='made for kids'):
        social_providers.publish_video(
            'youtube', access_token='synthetic', video_path=video, title='Test',
            caption='', hashtags=[], privacy='private', account_metadata={},
            platform_account_id='synthetic', platform_options=bad_options, http_client=client)
    client.close()


def test_youtube_audience_api_and_old_worker_job_pause(social_env,monkeypatch):
    root, db_path=social_env
    _set_all_platform_creds(monkeypatch)
    client=TestClient(api.app)
    _register_and_login(client,'policy-audience@example.test')
    owner=_account_id(db_path,'policy-audience@example.test')
    accounts.set_role(db_path,owner,'owner')
    _make_sample_project(root,db_path,owner)
    recorded=[]
    mock_http=httpx.Client(transport=_transport_for_all_platforms(recorded))
    conns={}
    for platform in ('youtube','tiktok'):
        start=social.start_oauth(db_path,owner=owner,platform=platform,base_url='https://app.clipex.test',desktop=False)
        state=parse_qs(urlsplit(start['authorize_url']).query)['state'][0]
        connected=social.complete_oauth(db_path,platform=platform,state=state,code='synthetic-code',http_client=mock_http)
        assert connected['ok']
        conns[platform]=connected['connections'][0]['id']
    base=dict(project_id=TEST_PROJECT_ID,clip_index=1,title='Test',
              social_account_id=conns['youtube'],privacy='private')
    future=(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()
    for mode in ('draft','scheduled','immediate'):
        for opts in ({}, {'made_for_kids': None}, {'made_for_kids':'false'}, {'made_for_kids':0}):
            r=client.post('/api/social/posts',json={**base,'mode':mode,'scheduled_at':future,
                           'platform_options':opts,'defer_immediate':True})
            assert r.status_code==422,r.text
    # Invalid YouTube in a mixed batch must not create even the first TikTok row.
    mixed={**base,'mode':'draft','targets':[{'social_account_id':conns['tiktok']},
            {'social_account_id':conns['youtube'],'platform_options':{}}]}
    assert client.post('/api/social/posts',json=mixed).status_code==422
    with closing(social.connect(db_path)) as c:
        assert c.execute('SELECT COUNT(*) FROM social_posts').fetchone()[0]==0
    # The actual Google API payload preserves false AND true, never coerces.
    for value in (False,True):
        created=client.post('/api/social/posts',json={**base,'mode':'draft','platform_options':{'made_for_kids':value}})
        assert created.status_code==201,created.text
        post_id=created.json()['post']['id']
        r=social.publish_post_now(db_path,root,owner,post_id,http_client=mock_http)
        assert r['status']=='published',r
        payloads=[json.loads(body) for method,url,headers,body in recorded if method=='POST' and 'upload/youtube/v3/videos?uploadType=resumable' in url]
        assert payloads[-1]['status']['selfDeclaredMadeForKids'] is value
    # Existing unclassified scheduled items must stop before token refresh/upload.
    created=client.post('/api/social/posts',json={**base,'mode':'scheduled','scheduled_at':future,
                       'platform_options':{'made_for_kids':False}})
    assert created.status_code==201,created.text
    old=created.json()['post']['id']
    past=(datetime.now(timezone.utc)-timedelta(minutes=1)).isoformat()
    with closing(social.connect(db_path)) as c,c:
        c.execute("UPDATE social_posts SET platform_options_json='{}',scheduled_at=? WHERE id=?",(past,old))
    assert old not in social.claim_due_posts(db_path)
    assert social.get_post(db_path,owner,old)['status']=='needs_audience'
    assert client.post('/api/social/posts/'+old+'/retry').status_code==409
    assert client.post('/api/social/posts/'+old+'/publish-now').status_code==409
    # Explicitly consent later -> draft, not an automatic old scheduled publish.
    corrected=client.patch('/api/social/posts/'+old,json={'platform_options':{'made_for_kids':True}})
    assert corrected.status_code==200,corrected.text
    assert corrected.json()['status']=='draft' and corrected.json()['scheduled_at'] is None
    assert old not in social.claim_due_posts(db_path)
    # A worker handed an old already-claimed row still must NOT refresh or publish.
    with closing(social.connect(db_path)) as c,c:
        c.execute("UPDATE social_posts SET platform_options_json='{}',status='publishing' WHERE id=?",(old,))
    monkeypatch.setattr(social,'ensure_valid_access_token',lambda *a,**k:pytest.fail('old row must not refresh'))
    assert social.execute_claimed_post(db_path,root,old,http_client=mock_http)['status']=='needs_audience'
    mock_http.close()
