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

    def send(route, token='', method='GET', body=b''):
        msg = dict(method=method, path=route, token=token, ip='test', range='', type='application/json',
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
