"""Test helper, not a test: runs CLIPEX with stand-ins for Google and TikTok.

    python tests/social_link_server.py <port>

The account that signs in is taken from the authorization code: "acme" is an account that
allows everything, "acme+partial" one that left the upload permission unticked. Accounts
listed in <CLIPPER_DATA>/withdrawn.txt have taken their permission back.
"""
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs

import httpx
import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from clipper import api, social_providers  # noqa: E402

DATA = Path(os.environ['CLIPPER_DATA'])
YT = 'https://www.googleapis.com/auth/youtube.'


def provider(request: httpx.Request) -> httpx.Response:
    url, body = str(request.url), request.read()
    form = {k: v[0] for k, v in parse_qs(body.decode('latin-1')).items()} if b'=' in body[:200] else {}
    bearer = (request.headers.get('authorization') or '').removeprefix('Bearer ')
    with (DATA / 'provider.log').open('a', encoding='utf-8') as log:
        log.write(json.dumps({'method': request.method, 'url': url, 'form': form, 'bearer': bearer,
                              'body': body.decode('latin-1')[:600] if not form else ''}) + '\n')
    gone = (DATA / 'withdrawn.txt').read_text().split() if (DATA / 'withdrawn.txt').exists() else []
    who = bearer.split('-', 2)[-1]

    if url in ('https://oauth2.googleapis.com/token', 'https://open.tiktokapis.com/v2/oauth/token/'):
        google = 'google' in url
        if form['grant_type'] == 'refresh_token':
            name = form['refresh_token'].split('-', 2)[-1]
            if name in gone:
                return httpx.Response(400, json={'error': 'invalid_grant', 'error_description': 'Token has been expired or revoked.'})
            return httpx.Response(200, json={'access_token': f'PROVIDERTOKEN-access2-{name}', 'expires_in': 3600})
        name, _, extra = form['code'].partition('+')
        if name == 'broken':
            return httpx.Response(401, json={'error': 'invalid_client', 'error_description': 'The OAuth client secret is wrong.'})
        if google:
            scopes = f'{YT}readonly' + ('' if extra else f' {YT}upload')
        else:
            scopes = 'user.info.basic' if extra else 'user.info.basic,video.upload'
        return httpx.Response(200, json={'access_token': f'PROVIDERTOKEN-access-{name}', 'refresh_token': f'PROVIDERTOKEN-refresh-{name}',
                                         'expires_in': 3600, 'scope': scopes, 'open_id': f'tt_{name}'})
    if url.startswith('https://www.googleapis.com/youtube/v3/channels'):
        channel = 'acme' if who.startswith('acme-manager-') else who
        return httpx.Response(200, json={'items': [{'id': f'UC{channel}', 'snippet': {'title': f'{channel.title()} Channel', 'customUrl': f'@{channel}'}}]})
    if url.startswith('https://open.tiktokapis.com/v2/user/info/'):
        if 'username' in url:  # needs a scope CLIPEX does not have
            return httpx.Response(401, json={'error': {'code': 'scope_not_authorized'}})
        return httpx.Response(200, json={'data': {'user': {'open_id': f'tt_{who}', 'display_name': f'{who.title()} TikTok'}}, 'error': {'code': 'ok'}})
    if url.endswith('/creator_info/query/'):
        return httpx.Response(200, json={'data': {'creator_username': who, 'privacy_level_options': ['SELF_ONLY']}, 'error': {'code': 'ok'}})
    if 'uploadType=resumable' in url:
        return httpx.Response(200, headers={'Location': 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1'})
    if 'upload_id=1' in url:
        return httpx.Response(200, json={'id': 'yt_video_1'})
    if url.endswith('/video/init/'):
        return httpx.Response(200, json={'data': {'publish_id': 'tt_draft_1', 'upload_url': 'https://open-upload.tiktokapis.com/video/?t=1'}, 'error': {'code': 'ok'}})
    if url.startswith('https://open-upload.tiktokapis.com/'):
        return httpx.Response(201)
    if url.endswith('/status/fetch/'):
        return httpx.Response(200, json={'data': {'status': 'SEND_TO_USER_INBOX'}, 'error': {'code': 'ok'}})
    if url.endswith('/revoke') or url.endswith('/revoke/'):
        return httpx.Response(200, json={})
    return httpx.Response(404, json={'error': f'unexpected {request.method} {url}'})


social_providers._client = lambda client, timeout=0: (
    (client, False) if client is not None else (httpx.Client(transport=httpx.MockTransport(provider)), True))

if __name__ == '__main__':
    uvicorn.run(api.app, host='127.0.0.1', port=int(sys.argv[1]), log_level='warning')
