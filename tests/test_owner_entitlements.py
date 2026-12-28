"""Platform-owner entitlement tests: server-side role, audit, premium access and revocation."""
from __future__ import annotations

import hashlib
import hmac
import http.server
import json
import sqlite3
import threading
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, admin_cli, api, api_keys, auth, storage
from test_remote_mcp import _connect, _rpc
from test_wave_a import _register_and_login

PASSWORD = 'OwnerStrongPass123!'
SITE = 'https://clip.test'


@pytest.fixture()
def owner_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    old_root = api.ROOT
    api.ROOT = tmp_path / 'data'
    api.ROOT.mkdir(parents=True, exist_ok=True)
    auth.auth_rate_limiter.reset()
    api_keys.rate_limiter.reset()
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '1')
    monkeypatch.setenv('CLIPPER_PUBLIC_URL', SITE)
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE', '0')  # TestClient serves plain http
    monkeypatch.setenv('CLIPPER_ALLOW_LOCAL_WEBHOOKS', '1')
    monkeypatch.delenv('CLIPPER_FREE_MODE', raising=False)
    monkeypatch.delenv('CLIPPER_RATE_LIMIT', raising=False)
    monkeypatch.delenv('CLIPPER_ADMIN_EMAILS', raising=False)
    for var in (
        'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET',
        'STRIPE_PRICE_STARTER_MONTHLY', 'STRIPE_PRICE_STARTER_ANNUAL',
        'STRIPE_PRICE_PRO_MONTHLY', 'STRIPE_PRICE_PRO_ANNUAL',
        'STRIPE_PRICE_BUSINESS_MONTHLY', 'STRIPE_PRICE_BUSINESS_ANNUAL',
    ):
        monkeypatch.delenv(var, raising=False)
    try:
        yield {'root': api.ROOT, 'db': Path(api.db_path())}
    finally:
        api.ROOT = old_root
        auth.auth_rate_limiter.reset()
        api_keys.rate_limiter.reset()


def _account_id(path: Path, email: str) -> str:
    return [a for a in accounts.overview(path) if a['email'] == email][0]['id']


def _admin_audit(path: Path) -> list[dict]:
    with sqlite3.connect(path) as c:
        c.row_factory = sqlite3.Row
        return [dict(r) for r in c.execute('SELECT * FROM admin_audit_logs ORDER BY created_at, rowid')]


def _personal_audit(path: Path, account_id: str) -> list[dict]:
    with sqlite3.connect(path) as c:
        c.row_factory = sqlite3.Row
        rows = c.execute(
            'SELECT action, resource_type, resource_id, details FROM audit_logs WHERE actor_id=? ORDER BY created_at, rowid',
            (account_id,),
        ).fetchall()
    out = []
    for row in rows:
        item = dict(row)
        try:
            item['details'] = json.loads(item['details'] or '{}')
        except Exception:
            item['details'] = {}
        out.append(item)
    return out


class _WebhookReceiver(http.server.BaseHTTPRequestHandler):
    received: list[dict] = []

    def do_POST(self):
        length = int(self.headers.get('Content-Length', '0'))
        raw = self.rfile.read(length)
        type(self).received.append({'body': raw, 'headers': dict(self.headers)})
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'owner-hook-ok')

    def log_message(self, format, *args):
        pass


def test_owner_gets_premium_features_and_api_key_mcp_webhook_lifecycle(owner_env, monkeypatch):
    root = owner_env['root']
    path = owner_env['db']

    free_client = TestClient(api.app)
    _register_and_login(free_client, 'normal-free@example.com', PASSWORD)
    owner_client = TestClient(api.app, follow_redirects=False)
    _register_and_login(owner_client, 'platform-owner@example.com', PASSWORD)
    owner_id = _account_id(path, 'platform-owner@example.com')

    # Before the server-side grant, the owner account is a normal free customer and is blocked.
    blocked = owner_client.post('/api/keys', json={'name': 'Before grant'})
    assert blocked.status_code == 403
    assert blocked.json()['detail']['code'] == 'upgrade_required'
    assert blocked.json()['detail']['message'] == "Feature 'api_keys' requires the Pro plan or higher."
    before = owner_client.get('/auth/me').json()
    assert before['role'] == 'user' and before['plan'] == 'free'
    assert 'api_keys' not in before['entitlements']['features']

    # Only the local operator CLI can grant owner, and it requires an existing account.
    assert admin_cli.main(['owner', 'missing-owner@example.com', '--data', str(root)]) == 1
    assert owner_client.get('/auth/me').json()['role'] == 'user'
    assert admin_cli.main(['owner', 'platform-owner@example.com', '--data', str(root)]) == 0

    me = owner_client.get('/auth/me').json()
    assert me['role'] == 'owner'
    assert me['plan'] == 'free'  # no paid subscription or plan rewrite is needed
    assert me['unlimited'] is True
    assert me['entitlements']['unlimited'] is True
    assert me['entitlements']['max_resolution'] == '4k'
    assert me['entitlements']['api_rate_limit'] == 300
    assert me['entitlements']['max_team_seats'] >= 10
    assert me['entitlements']['features'] == sorted(auth.BUSINESS_FEATURES)
    assert {'api_keys', 'teams', 'ai_producer', 'dubbing'} <= set(me['entitlements']['features'])

    # Normal customers keep their restrictions.
    free_me = free_client.get('/auth/me').json()
    assert free_me['role'] == 'user' and free_me['unlimited'] is False
    assert 'api_keys' not in free_me['entitlements']['features']
    assert free_client.post('/api/keys', json={'name': 'Free key'}).status_code == 403
    assert free_client.post('/api/webhooks', json={'url': 'https://example.com/hook'}).status_code == 403
    assert free_client.get('/api/admin/users').status_code == 403

    # Server-side entitlement checks cover every premium feature, resolution, minutes and storage.
    owner_acct = accounts.account(path, owner_id)
    for feature in auth.BUSINESS_FEATURES:
        assert auth.has_feature(owner_acct, feature)
        auth.enforce_feature(owner_acct, feature)
    auth.enforce_resolution(owner_acct, '4k')
    assert accounts.charge(path, owner_id, 5000) is True
    storage.check_quota(path, owner_id, 'free', 100 * 1024 * 1024 * 1024)

    # Owner grant is audited; the owner can also use admin endpoints because owner is admin-level.
    logs = _admin_audit(path)
    grant = [log for log in logs if log['action'] == 'cli.role.owner' and log['target_user_id'] == owner_id]
    assert len(grant) == 1
    assert json.loads(grant[0]['metadata_json']) == {'email': 'platform-owner@example.com'}
    assert owner_client.get('/api/admin/users').status_code == 200
    audit_api = owner_client.get('/api/admin/audit-logs').json()
    assert any(log['action'] == 'cli.role.owner' for log in audit_api)

    # API key creation + bearer authentication (including the owner's 300 req/min limit).
    created_key = owner_client.post('/api/keys', json={'name': 'Owner CI', 'scopes': ['read', 'write']})
    assert created_key.status_code == 201, created_key.text
    key_data = created_key.json()
    raw_key, key_id = key_data['key'], key_data['id']
    assert raw_key.startswith('clp_')

    bearer = TestClient(api.app)
    response = bearer.get('/auth/me', headers={'Authorization': f'Bearer {raw_key}'})
    assert response.status_code == 200, response.text
    assert response.json()['email'] == 'platform-owner@example.com'
    assert response.json()['role'] == 'owner'
    assert response.headers['X-RateLimit-Limit'] == '300'
    assert response.headers['X-RateLimit-Remaining'] == '299'
    assert bearer.get('/api/keys', headers={'Authorization': f'Bearer {raw_key}'}).status_code == 200

    # Event webhook creation + signed test delivery for the owner.
    _WebhookReceiver.received.clear()
    server = http.server.HTTPServer(('127.0.0.1', 0), _WebhookReceiver)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        wh_secret = 'owner_test_webhook_secret_123'
        webhook = owner_client.post('/api/webhooks', json={
            'url': f'http://127.0.0.1:{port}/hook',
            'events': ['project.completed', 'webhook.test'],
            'secret': wh_secret,
        })
        assert webhook.status_code == 201, webhook.text
        webhook_id = webhook.json()['id']
        delivery = owner_client.post(f'/api/webhooks/{webhook_id}/test')
        assert delivery.status_code == 200, delivery.text
        assert delivery.json()['success'] is True and delivery.json()['status_code'] == 200
        assert len(_WebhookReceiver.received) == 1
        expected = 'sha256=' + hmac.new(wh_secret.encode(), _WebhookReceiver.received[0]['body'], hashlib.sha256).hexdigest()
        received_headers = {k.lower(): v for k, v in _WebhookReceiver.received[0]['headers'].items()}
        assert hmac.compare_digest(expected, received_headers['x-clipper-signature'])
        assert owner_client.delete(f'/api/webhooks/{webhook_id}').status_code == 200
    finally:
        server.shutdown()
        server.server_close()

    # MCP OAuth connection for the owner: consent, token exchange, tools/list, then revocation.
    mcp_token = _connect(owner_client)
    mcp_client = TestClient(api.app)
    started = _rpc(mcp_client, mcp_token, 'initialize', {'protocolVersion': '2025-06-18'})
    assert started['protocolVersion'] == '2025-06-18'
    tools = _rpc(mcp_client, mcp_token, 'tools/list')['tools']
    assert {'search_videos', 'import_video', 'get_project', 'get_clips'} <= {t['name'] for t in tools}

    listed = owner_client.get('/api/keys').json()['keys']
    assert any(k['id'] == key_id and k['name'] == 'Owner CI' for k in listed)
    mcp_key = [k for k in listed if k['name'] == 'Claude connection']
    assert len(mcp_key) == 1

    # Personal audit trail includes API key and webhook lifecycle; MCP key creation is attributed.
    audit_actions = [entry['action'] for entry in _personal_audit(path, owner_id)]
    assert audit_actions.count('api_key.created') >= 2
    assert 'webhook.created' in audit_actions and 'webhook.deleted' in audit_actions
    mcp_audit = [e for e in _personal_audit(path, owner_id)
                 if e['action'] == 'api_key.created' and e['details'].get('source') == 'oauth_mcp']
    assert len(mcp_audit) == 1

    # Revoke both the direct API key and the MCP connection key: both stop authenticating.
    revoked = owner_client.delete(f'/api/keys/{key_id}')
    assert revoked.status_code == 200 and revoked.json()['revoked'] is True
    assert bearer.get('/auth/me', headers={'Authorization': f'Bearer {raw_key}'}).status_code == 401
    assert any(k['id'] == key_id and k['revoked_at'] for k in owner_client.get('/api/keys').json()['keys'])

    assert owner_client.delete(f"/api/keys/{mcp_key[0]['id']}").status_code == 200
    denied_mcp = mcp_client.post('/mcp', headers={'Authorization': f'Bearer {mcp_token}'},
                                 json={'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'})
    assert denied_mcp.status_code == 401 and 'invalid_token' in denied_mcp.headers['www-authenticate']
    audit_actions = [entry['action'] for entry in _personal_audit(path, owner_id)]
    assert audit_actions.count('api_key.revoked') >= 2

    # Subscription state changes (as Stripe webhooks write them) do not remove owner entitlement.
    accounts.set_plan(path, owner_id, 'pro')
    mid = owner_client.get('/auth/me').json()
    assert mid['plan'] == 'pro' and mid['role'] == 'owner' and mid['entitlements']['unlimited'] is True
    accounts.set_plan(path, owner_id, 'free')
    after_plan = owner_client.get('/auth/me').json()
    assert after_plan['plan'] == 'free' and after_plan['role'] == 'owner'
    assert after_plan['entitlements']['features'] == sorted(auth.BUSINESS_FEATURES)

    # Removing the owner role restores normal customer restrictions and is audited.
    assert admin_cli.main(['demote', 'platform-owner@example.com', '--data', str(root)]) == 0
    demoted = owner_client.get('/auth/me').json()
    assert demoted['role'] == 'user' and demoted['unlimited'] is False
    assert 'api_keys' not in demoted['entitlements']['features']
    after_demote = owner_client.post('/api/keys', json={'name': 'After demote'})
    assert after_demote.status_code == 403 and after_demote.json()['detail']['code'] == 'upgrade_required'
    revoke = [log for log in _admin_audit(path) if log['action'] == 'cli.role.user' and log['target_user_id'] == owner_id]
    assert len(revoke) == 1


def test_owner_role_cannot_be_escalated_through_http_or_env(owner_env, monkeypatch):
    root = owner_env['root']
    path = owner_env['db']

    # Registration never accepts a role or plan from the request body.
    client = TestClient(api.app)
    r = client.post('/auth/register', json={
        'email': 'wannabe@example.com', 'password': PASSWORD,
        'display_name': 'Wannabe', 'role': 'owner', 'plan': 'business',
    })
    assert r.status_code == 201, r.text
    r2 = client.post('/auth/login', json={'email': 'wannabe@example.com', 'password': PASSWORD})
    assert r2.status_code == 200, r2.text
    attacker_id = _account_id(path, 'wannabe@example.com')
    assert r2.json()['role'] == 'user' and r2.json()['plan'] == 'free'
    assert client.post('/api/keys', json={'name': 'Escalation'}).status_code == 403

    # Profile updates ignore role/plan fields.
    updated = client.patch('/auth/profile', json={
        'display_name': 'Still A Customer', 'role': 'owner', 'plan': 'business', 'is_owner': True,
    })
    assert updated.status_code == 200, updated.text
    assert updated.json()['role'] == 'user' and updated.json()['plan'] == 'free'
    assert client.post('/api/keys', json={'name': 'Escalation'}).status_code == 403

    # Environment email allowlists grant nothing, including an owner-looking one.
    monkeypatch.setenv('CLIPPER_OWNER_EMAILS', 'env-owner@example.com')
    env_client = TestClient(api.app)
    _register_and_login(env_client, 'env-owner@example.com', PASSWORD)
    env_me = env_client.get('/auth/me').json()
    assert env_me['role'] == 'user' and env_me['unlimited'] is False
    assert 'api_keys' not in env_me['entitlements']['features']
    assert env_client.post('/api/keys', json={'name': 'Env key'}).status_code == 403

    # A normal user cannot reach admin endpoints, including trying to promote themselves.
    assert client.get('/api/admin/users').status_code == 403
    for payload in ({'role': 'owner'}, {'role': 'admin'}, {'plan': 'business'}):
        resp = client.patch(f'/api/admin/users/{attacker_id}', json=payload)
        assert resp.status_code in (403, 422), resp.text
    assert accounts.account(path, attacker_id)['role'] == 'user'
    assert client.post('/api/keys', json={'name': 'Escalation'}).status_code == 403

    # A real admin still cannot mint an owner through the HTTP admin API, nor modify an owner.
    admin_client = TestClient(api.app)
    _register_and_login(admin_client, 'staff-admin@example.com', PASSWORD)
    assert admin_cli.main(['promote', 'staff-admin@example.com', '--data', str(root)]) == 0
    assert admin_client.get('/api/admin/users').status_code == 200
    for payload in ({'role': 'owner'}, {'role': 'owner', 'plan': 'business'}):
        resp = admin_client.patch(f'/api/admin/users/{attacker_id}', json=payload)
        assert resp.status_code == 422, resp.text
    assert accounts.account(path, attacker_id)['role'] == 'user'

    owner_client = TestClient(api.app)
    _register_and_login(owner_client, 'real-owner@example.com', PASSWORD)
    owner_id = _account_id(path, 'real-owner@example.com')
    assert admin_cli.main(['owner', 'real-owner@example.com', '--data', str(root)]) == 0
    assert admin_client.patch(f'/api/admin/users/{owner_id}', json={'role': 'user'}).status_code == 403
    assert admin_client.patch(f'/api/admin/users/{owner_id}', json={'plan': 'free'}).status_code == 403
    assert admin_client.patch(f'/api/admin/users/{owner_id}', json={'role': 'user', 'plan': 'free'}).status_code == 403
    # Even the owner session cannot demote the owner over HTTP; only the local CLI can.
    assert owner_client.patch(f'/api/admin/users/{owner_id}', json={'role': 'user'}).status_code == 403
    assert accounts.account(path, owner_id)['role'] == 'owner'
    assert owner_client.post('/api/keys', json={'name': 'Still Owner'}).status_code == 201

    blocked = [log for log in _admin_audit(path) if log['action'] == 'user.update_blocked' and log['target_user_id'] == owner_id]
    assert len(blocked) == 4
    assert all(log['actor_id'] in {_account_id(path, 'staff-admin@example.com'), owner_id} for log in blocked)
    assert any(log['actor_id'] == _account_id(path, 'staff-admin@example.com') for log in blocked)
