"""The web connector Claude and ChatGPT use: OAuth sign-in, then MCP over HTTP."""
from __future__ import annotations

import base64
import hashlib
import json
import re
import secrets
import zipfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from clipper import api, ingestion
from test_wave_b import _create_completed_project, _register_and_login, env  # noqa: F401

CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
SITE = 'https://clip.test'


@pytest.fixture()
def client(env, monkeypatch):  # noqa: F811
    monkeypatch.setenv('CLIPPER_PUBLIC_URL', SITE)
    return TestClient(api.app, follow_redirects=False)


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    return verifier, challenge


def _register_app(client: TestClient, redirect: str = CALLBACK, name: str = 'Claude') -> str:
    r = client.post('/oauth/register', json={'redirect_uris': [redirect], 'client_name': name},
                    headers={'Origin': 'https://elsewhere.example'})
    assert r.status_code == 201, r.text
    return r.json()['client_id']


def _params(client_id: str, challenge: str, redirect: str = CALLBACK) -> dict:
    return {'response_type': 'code', 'client_id': client_id, 'redirect_uri': redirect, 'state': 'st-1',
            'code_challenge': challenge, 'code_challenge_method': 'S256', 'resource': f'{SITE}/mcp'}


def _consent(client: TestClient, params: dict, decision: str = 'allow'):
    page = client.get('/oauth/authorize', params=params)
    assert page.status_code == 200 and 'Allow access' in page.text, page.text
    hidden = dict(re.findall(r'name="(\w+)" value="([^"]*)"', page.text))
    return client.post('/oauth/authorize', data=dict(hidden, decision=decision))


def _exchange(client: TestClient, client_id: str, code: str, verifier: str, redirect: str = CALLBACK):
    return client.post('/oauth/token', data={'grant_type': 'authorization_code', 'client_id': client_id,
                                             'code': code, 'code_verifier': verifier, 'redirect_uri': redirect})


def _connect(client: TestClient) -> str:
    client_id, (verifier, challenge) = _register_app(client), _pkce()
    sent = _consent(client, _params(client_id, challenge))
    assert sent.status_code == 303
    back = parse_qs(urlsplit(sent.headers['location']).query)
    assert sent.headers['location'].startswith(CALLBACK)
    assert back['state'] == ['st-1'] and back['iss'] == [SITE]
    token = _exchange(client, client_id, back['code'][0], verifier)
    assert token.status_code == 200, token.text
    assert _exchange(client, client_id, back['code'][0], verifier).json()['error'] == 'invalid_grant'
    return token.json()['access_token']


def _rpc(client: TestClient, token: str, method: str, params: dict | None = None):
    r = client.post('/mcp', headers={'Authorization': f'Bearer {token}'},
                    json={'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params or {}})
    assert r.status_code == 200, r.text
    return r.json()['result']


def _tool(client: TestClient, token: str, name: str, **arguments):
    result = _rpc(client, token, 'tools/call', {'name': name, 'arguments': arguments})
    return json.loads(result['content'][0]['text']), result['isError']


def test_discovery_points_an_ai_app_to_the_sign_in(client):
    refused = client.post('/mcp', json={'jsonrpc': '2.0', 'id': 1, 'method': 'initialize'})
    assert refused.status_code == 401
    assert f'resource_metadata="{SITE}/.well-known/oauth-protected-resource"' in refused.headers['www-authenticate']
    resource = client.get('/.well-known/oauth-protected-resource').json()
    assert resource['resource'] == f'{SITE}/mcp' and resource['authorization_servers'] == [SITE]
    server = client.get('/.well-known/oauth-authorization-server').json()
    assert server['issuer'] == SITE and server['code_challenge_methods_supported'] == ['S256']
    assert server['registration_endpoint'] == f'{SITE}/oauth/register'
    assert client.get('/mcp').status_code == 405


def test_sign_in_then_use_the_tools(client, env, monkeypatch):  # noqa: F811
    _register_and_login(client, 'connector@example.com')
    pid = _create_completed_project(client, env['video'], env['words'])
    token = _connect(client)
    client.cookies.clear()  # from here on only the token identifies the person

    started = _rpc(client, token, 'initialize', {'protocolVersion': '2025-06-18'})
    assert started['protocolVersion'] == '2025-06-18' and 'import_video' in started['instructions']
    notified = client.post('/mcp', headers={'Authorization': f'Bearer {token}'},
                           json={'jsonrpc': '2.0', 'method': 'notifications/initialized'})
    assert notified.status_code == 202

    tools = {t['name']: t for t in _rpc(client, token, 'tools/list')['tools']}
    assert {'import_video', 'get_project', 'edit_clip', 'get_clips'} <= set(tools)
    assert 'search_videos' not in tools
    assert tools['get_clips']['annotations']['readOnlyHint'] is True

    project, failed = _tool(client, token, 'get_project', project_id=pid)
    assert not failed and project['status'] == 'complete'
    clips, failed = _tool(client, token, 'get_clips', project_id=pid)
    assert not failed and clips[0]['download'] == f'{SITE}/projects/{pid}/clips/1/download'
    assert 'words' not in clips[0]

    edit, failed = _tool(client, token, 'edit_clip', project_id=pid, clip_index=1,
                         prompt='karaoke captions, progress bar, vertical')
    assert not failed, edit
    assert edit['download'].startswith(f'{SITE}/projects/{pid}/edits/') and edit['effects_applied']
    downloaded = client.get(urlsplit(edit['download']).path, headers={'Authorization': f'Bearer {token}'})
    assert downloaded.status_code == 200 and downloaded.headers['content-type'].startswith('video/mp4')

    monkeypatch.setattr(ingestion, '_pinned_connection', lambda *a: pytest.fail('watch URL must not be fetched'))
    found, failed = _tool(client, token, 'search_videos', q='moon')
    assert failed
    result, failed = _tool(client, token, 'import_video', url='https://youtu.be/abc')
    assert failed

    names = {p['name'] for p in _rpc(client, token, 'prompts/list')['prompts']}
    assert names == {'clip-long-video', 'clean-cut-captions', 'motion-graphics-broll', 'hooks-and-thumbnails'}
    prompt = _rpc(client, token, 'prompts/get', {'name': 'clip-long-video', 'arguments': {'request': 'my podcast'}})
    assert 'import_video' in prompt['messages'][0]['content']['text']
    assert 'my podcast' in prompt['messages'][0]['content']['text']


def test_connection_is_listed_and_can_be_revoked(client):
    _register_and_login(client, 'revoke@example.com')
    token = _connect(client)
    keys = client.get('/api/keys').json()['keys']
    assert [k['name'] for k in keys] == ['Claude connection']
    assert client.delete(f"/api/keys/{keys[0]['id']}").status_code in (200, 204)
    r = client.post('/mcp', headers={'Authorization': f'Bearer {token}'},
                    json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    assert r.status_code == 401 and 'invalid_token' in r.headers['www-authenticate']


def test_remote_connections_get_no_twistclip_tools(client, monkeypatch):
    """TwistClip tools drive this computer's TwistClip engine with the operator's token, so no remote
    account may list or call them; only the local stdio server offers them."""
    from clipper.mcp_server import ClipperMCPServer

    def must_not_run(self, name, args):
        raise AssertionError(f'remote /mcp reached the local TwistClip engine ({name})')
    monkeypatch.setattr(ClipperMCPServer, '_call_twistclip', must_not_run)

    _register_and_login(client, 'remote@example.com')
    token = _connect(client)
    client.cookies.clear()

    assert 'twistclip' not in _rpc(client, token, 'initialize', {'protocolVersion': '2025-06-18'})['instructions']
    names = {t['name'] for t in _rpc(client, token, 'tools/list')['tools']}
    assert names and not any(n.startswith('twistclip_') for n in names)
    for name, args in (('twistclip_status', {}), ('twistclip_create_project', {'path': 'C:\\Users'})):
        data, failed = _tool(client, token, name, **args)
        assert failed and 'Unknown tool' in data['error']


def test_one_account_cannot_read_another(client, env):  # noqa: F811
    _register_and_login(client, 'owner@example.com')
    pid = _create_completed_project(client, env['video'], env['words'])
    client.cookies.clear()
    _register_and_login(client, 'stranger@example.com')
    token = _connect(client)
    _, failed = _tool(client, token, 'get_clips', project_id=pid)
    assert failed


def test_refusals(client):
    for bad in ('http://evil.example/cb', 'javascript:alert(1)', 'https://a@evil.example/cb'):
        assert client.post('/oauth/register', json={'redirect_uris': [bad]}).status_code == 400, bad
    client_id, (verifier, challenge) = _register_app(client), _pkce()

    signed_out = client.get('/oauth/authorize', params=_params(client_id, challenge))
    assert signed_out.status_code == 200 and 'Sign in to CLIPPER' in signed_out.text

    _register_and_login(client, 'careful@example.com')
    # An unregistered return address is never redirected to.
    wrong = client.get('/oauth/authorize', params=_params(client_id, challenge, 'https://evil.example/cb'))
    assert wrong.status_code == 400 and 'location' not in wrong.headers
    params = _params(client_id, challenge)
    forged = client.post('/oauth/authorize', data=dict(params, decision='allow', csrf='0' * 64))
    assert forged.status_code == 403
    foreign = client.post('/oauth/authorize', data=dict(params, decision='allow'),
                          headers={'Origin': 'https://evil.example'})
    assert foreign.status_code == 403

    denied = _consent(client, params, decision='deny')
    assert 'error=access_denied' in denied.headers['location']

    sent = _consent(client, params)
    code = parse_qs(urlsplit(sent.headers['location']).query)['code'][0]
    assert _exchange(client, client_id, code, 'x' * 60).json()['error'] == 'invalid_grant'
    # A failed attempt spends the code.
    assert _exchange(client, client_id, code, verifier).json()['error'] == 'invalid_grant'


def test_desktop_apps_may_change_loopback_port(client):
    _register_and_login(client, 'loopback@example.com')
    client_id = _register_app(client, 'http://localhost/callback', 'Claude Code')
    _, challenge = _pkce()
    page = client.get('/oauth/authorize', params=_params(client_id, challenge, 'http://localhost:53124/callback'))
    assert page.status_code == 200 and 'Allow access' in page.text


def test_free_plan_is_told_to_upgrade(client, monkeypatch):
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '1')
    _register_and_login(client, 'free@example.com')
    client_id = _register_app(client)
    _, challenge = _pkce()
    page = client.get('/oauth/authorize', params=_params(client_id, challenge))
    assert page.status_code == 403 and 'Upgrade needed' in page.text


def test_website_skill_downloads_match_the_source():
    """Run scripts/build_skills.py after editing a skill."""
    root = Path(__file__).resolve().parent.parent
    sources = sorted((root / 'clipper' / 'skills').glob('*/SKILL.md'))
    assert len(sources) == 4
    for source in sources:
        name, text = source.parent.name, source.read_bytes().replace(b'\r\n', b'\n')
        published = root / 'web' / 'public' / 'skills'
        assert (published / f'{name}.md').read_bytes().replace(b'\r\n', b'\n') == text, name
        with zipfile.ZipFile(published / f'{name}.zip') as archive:
            assert archive.read(f'{name}/SKILL.md') == text, name
