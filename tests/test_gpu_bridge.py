import asyncio
import base64
import json

import pytest

from clipper import accounts, api, gpu_bridge


@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    path = api.db_path()
    gpu_bridge.initialize(path)
    user = {'email': 'gpu@example.invalid', 'password': 'Temporary test only 123'}
    accounts.register(path, **user)

    def send(route, token='', method='GET', body=b'', content_type='application/json'):
        msg = dict(method=method, path=route, token=token, ip='test', range='', type=content_type,
                   body=base64.b64encode(body).decode())
        return asyncio.run(gpu_bridge.dispatch(api.app, path, msg))

    def login():
        return send('/auth/login', method='POST', body=json.dumps(user).encode())

    return path, user['email'], send, login


def test_grants_require_local_identity_and_valid_password(local):
    path, email, send, login = local
    assert gpu_bridge.manage(path, 'list') == []
    with pytest.raises(ValueError):
        gpu_bridge.manage(path, 'approve', 'other@example.invalid')
    assert login().status_code == 401
    assert send('/api/video-gen/jobs').status_code == 401
    assert gpu_bridge.manage(path, 'approve', email) == [email]
    wrong = json.dumps({'email': email, 'password': 'Incorrect password'}).encode()
    assert send('/auth/login', method='POST', body=wrong).status_code == 401
    session = login().extensions['login']
    assert send('/auth/session', session).json()['authenticated']
    assert send('/api/video-gen/jobs', session).json() == {'jobs': []}
    assert gpu_bridge.manage(path, 'revoke', email) == []
    assert send('/api/video-gen/jobs', session).status_code == 401
    gpu_bridge.manage(path, 'approve', email)
    assert send('/api/video-gen/jobs', session).status_code == 401


def test_bridge_denies_other_local_services_and_ends_session(local):
    path, email, send, login = local
    gpu_bridge.manage(path, 'approve', email)
    token = login().extensions['login']
    for route in ['/api/keys', '/auth/register', '/projects/import-url', '//example.org', '/api/video-gen/../keys']:
        assert send(route, token, 'POST').status_code == 404
    assert send('/projects/' + 'a' * 32, token).status_code == 404
    assert send('/auth/logout', token, 'POST').is_success
    assert send('/api/video-gen/jobs', token).status_code == 401


def test_narration_requires_approval_and_bounded_json_and_shares_voice_limit(local, monkeypatch):
    path, email, send, login = local
    route = '/api/voice-studio/narrate'
    body = json.dumps({'lines': ['Hello'], 'voice': 'en-US-AvaMultilingualNeural'}).encode()
    assert send(route, method='POST', body=body).status_code == 401
    gpu_bridge.manage(path, 'approve', email)
    token = login().extensions['login']
    assert send(route, token, 'POST', body, 'text/plain').status_code == 415
    assert send(route, token, 'POST', b' ' * 64_001).status_code == 415

    calls = []

    def narrate(lines, voice, **kwargs):
        calls.append(lines)
        return [{'audio': 'QQ==', 'words': []}]

    monkeypatch.setattr(api.voice_studio, 'narrate', narrate)
    monkeypatch.setattr(api.voice_studio, 'synthesize', lambda *_args, **_kwargs: b'mp3')
    response = send(route, token, 'POST', body)
    assert response.status_code == 200
    assert response.json() == {'lines': [{'audio': 'QQ==', 'words': []}]}
    monkeypatch.setitem(gpu_bridge.TOOL_LIMITS, '/api/voice-studio/speak', (3, 600.0))
    spoken = json.dumps({'text': 'Hello', 'voice': 'en-US-AvaMultilingualNeural'}).encode()
    assert send('/api/voice-studio/speak', token, 'POST', spoken).status_code == 429
    assert calls == [['Hello']]


def test_provider_requires_approved_account_and_proof_before_link(local):
    path, email, send, login = local
    google = {'provider': 'google', 'subject': 'google-id', 'verified_gmail': 'owner@gmail.com'}
    uid = accounts.register(path, 'owner@gmail.com', 'Temporary test only 123')
    assert gpu_bridge.provider_account(path, google) is None
    gpu_bridge.manage(path, 'approve', 'owner@gmail.com')
    assert gpu_bridge.provider_account(path, {**google, 'verified_gmail': None}) is None
    assert gpu_bridge.provider_account(path, google) == uid
    assert gpu_bridge.provider_account(path, {**google, 'subject': 'different'}) is None
    # A browser cannot provide a verified identity inside its ordinary login form.
    assert send('/auth/login', method='POST', body=json.dumps(google).encode()).status_code == 400
    for provider in ('github', 'discord', 'microsoft'):
        identity = {**google, 'provider': provider}
        assert gpu_bridge.provider_account(path, identity) is None
        assert gpu_bridge.provider_account(path, identity, uid) == uid
        assert gpu_bridge.provider_account(path, identity) == uid
        assert gpu_bridge.provider_account(path, identity, 'different') is None
    gpu_bridge.manage(path, 'revoke', 'owner@gmail.com')
    assert gpu_bridge.provider_account(path, google) is None
    assert gpu_bridge.provider_account(path, identity) is None


def test_provider_exchange_and_revocation(local):
    path, email, send, login = local
    gpu_bridge.manage(path, 'approve', email)
    msg = dict(method='POST', path='/auth/login', token='', ip='provider', range='', type='application/json',
               body='', identity={'provider': 'github', 'subject': '123'})
    def exchange(**fields):
        return asyncio.run(gpu_bridge.dispatch(api.app, path, {**msg, **fields}))
    assert exchange().status_code == 409
    encoded = base64.b64encode(json.dumps({'email': email, 'password': 'Temporary test only 123'}).encode()).decode()
    assert exchange(body=encoded).status_code == 200
    token = exchange().extensions['login']
    assert send('/auth/session', token).json()['authenticated']
    gpu_bridge.manage(path, 'revoke', email)
    assert exchange().status_code == 409
    assert send('/auth/session', token).status_code == 401
