"""Comprehensive tests for Task D: Stripe Billing, Webhooks, Idempotency & Plan Entitlements.
Never calls live Stripe APIs: Stripe SDK calls are mocked for Checkout/Portal, and
webhook signature verification uses real stripe.Webhook.construct_event with a local test secret.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import subprocess
import time
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, api, auth, billing, media_env

TEST_WH_SECRET = 'whsec_test_local_clipper_signing_key_12345'


def _sign_stripe_payload(payload_bytes: bytes, secret: str = TEST_WH_SECRET, ts: int | None = None) -> str:
    timestamp = int(time.time()) if ts is None else ts
    signed = f'{timestamp}.'.encode('utf-8') + payload_bytes
    sig = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).hexdigest()
    return f't={timestamp},v1={sig}'


def _register_and_login(client: TestClient, email: str, password: str = 'SuperSecurePass123!') -> dict:
    r = client.post('/auth/register', json={'email': email, 'password': password, 'display_name': 'Tester'})
    assert r.status_code == 201, r.text
    r2 = client.post('/auth/login', json={'email': email, 'password': password})
    assert r2.status_code == 200, r2.text
    return r2.json()


def _make_tiny_video(path: Path, duration: float = 2.0) -> None:
    ff = media_env.ffmpeg_bin()
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-f', 'lavfi', '-i', f'color=c=blue:size=160x120:rate=10:duration={duration}',
            '-f', 'lavfi', '-i', f'sine=frequency=440:sample_rate=48000:duration={duration}',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(path),
        ],
        check=True,
        timeout=30,
    )


@pytest.fixture()
def billing_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    old_root = api.ROOT
    api.ROOT = tmp_path / 'data'
    api.ROOT.mkdir(parents=True, exist_ok=True)
    auth.auth_rate_limiter.reset()

    # Explicitly clear all STRIPE_* env vars so tests never touch host secrets
    for var in (
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'STRIPE_PRICE_STARTER_MONTHLY',
        'STRIPE_PRICE_STARTER_ANNUAL',
        'STRIPE_PRICE_PRO_MONTHLY',
        'STRIPE_PRICE_PRO_ANNUAL',
        'STRIPE_PRICE_BUSINESS_MONTHLY',
        'STRIPE_PRICE_BUSINESS_ANNUAL',
    ):
        monkeypatch.delenv(var, raising=False)

    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '1')
    monkeypatch.setenv('CLIPPER_PUBLIC_URL', 'https://clipper-wheat.vercel.app')
    monkeypatch.delenv('CLIPPER_FREE_MODE', raising=False)

    try:
        yield {'root': api.ROOT, 'tmp': tmp_path}
    finally:
        api.ROOT = old_root
        auth.auth_rate_limiter.reset()


def test_unconfigured_stripe_fallback(billing_env):
    client = TestClient(api.app)
    _register_and_login(client, 'unconf@example.com')

    st = client.get('/api/billing/status')
    assert st.status_code == 200
    data = st.json()
    assert data['configured'] is False
    assert data['mode'] == 'unconfigured'
    assert data['webhook_configured'] is False
    assert all(p['checkout_enabled'] is False for p in data['plans'])

    co = client.post('/api/billing/checkout', json={'plan': 'pro', 'interval': 'month'})
    assert co.status_code == 503
    assert co.json()['detail']['error'] == 'billing_not_configured'

    po = client.post('/api/billing/portal')
    assert po.status_code == 503
    assert po.json()['detail']['error'] == 'billing_not_configured'

    wh = client.post('/api/billing/webhook', content=b'{}')
    assert wh.status_code == 503
    assert wh.json()['detail']['error'] == 'webhook_not_configured'


def test_checkout_and_portal_with_mocked_stripe_sdk(billing_env, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv('STRIPE_SECRET_KEY', 'sk_test_mock_only_never_live')
    monkeypatch.setenv('STRIPE_WEBHOOK_SECRET', TEST_WH_SECRET)
    monkeypatch.setenv('STRIPE_PRICE_PRO_MONTHLY', 'price_pro_month_test')
    monkeypatch.setenv('STRIPE_PRICE_PRO_ANNUAL', 'price_pro_year_test')

    client = TestClient(api.app)
    _register_and_login(client, 'buyer@example.com')

    st = client.get('/api/billing/status').json()
    assert st['configured'] is True
    assert st['mode'] == 'test'
    pro_plan = next(p for p in st['plans'] if p['id'] == 'pro')
    assert pro_plan['checkout_enabled'] is True
    assert pro_plan['intervals'] == {'month': True, 'year': True}

    # Portal before having a customer -> 400 no_billing_customer
    no_cust = client.post('/api/billing/portal')
    assert no_cust.status_code == 400
    assert no_cust.json()['detail']['error'] == 'no_billing_customer'

    # Checkout creates Stripe customer + Checkout Session with CLIPPER_PUBLIC_URL redirects
    with patch('stripe.Customer.create', return_value={'id': 'cus_test_001'}) as mock_cust,          patch('stripe.checkout.Session.create', return_value={'id': 'cs_test_123', 'url': 'https://checkout.stripe.com/c/pay/cs_test_123'}) as mock_sess:
        co = client.post('/api/billing/checkout', json={'plan': 'pro', 'interval': 'month'})
        assert co.status_code == 200, co.text
        assert co.json() == {'url': 'https://checkout.stripe.com/c/pay/cs_test_123', 'session_id': 'cs_test_123'}
        mock_cust.assert_called_once()
        kwargs = mock_sess.call_args.kwargs
        assert kwargs['customer'] == 'cus_test_001'
        assert kwargs['line_items'] == [{'price': 'price_pro_month_test', 'quantity': 1}]
        assert kwargs['success_url'].startswith('https://clipper-wheat.vercel.app/account/billing?checkout=success')
        assert kwargs['cancel_url'] == 'https://clipper-wheat.vercel.app/pricing?checkout=canceled'
        assert kwargs['metadata']['plan'] == 'pro'
        assert 'account_id' in kwargs['metadata']

    # Portal now works using persisted stripe_customer_id
    with patch('stripe.billing_portal.Session.create', return_value={'url': 'https://billing.stripe.com/p/session/test'}) as mock_portal:
        po = client.post('/api/billing/portal')
        assert po.status_code == 200, po.text
        assert po.json() == {'url': 'https://billing.stripe.com/p/session/test'}
        assert mock_portal.call_args.kwargs['customer'] == 'cus_test_001'
        assert mock_portal.call_args.kwargs['return_url'] == 'https://clipper-wheat.vercel.app/account/billing'


def test_webhook_signature_idempotency_and_subscription_lifecycle(billing_env, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv('STRIPE_SECRET_KEY', 'sk_test_mock_only_never_live')
    monkeypatch.setenv('STRIPE_WEBHOOK_SECRET', TEST_WH_SECRET)
    monkeypatch.setenv('STRIPE_PRICE_PRO_MONTHLY', 'price_pro_month_test')

    client = TestClient(api.app)
    _register_and_login(client, 'sub@example.com')
    acct_id = accounts.overview(api.db_path())[0]['id']

    # Missing signature -> 400
    r_miss = client.post('/api/billing/webhook', content=b'{}', headers={'Origin': 'https://stripe.com'})
    assert r_miss.status_code == 400
    assert r_miss.json()['detail']['error'] == 'missing_signature'

    # Tampered signature -> 400 (also verifies same_origin exemption with external Origin header!)
    r_bad = client.post(
        '/api/billing/webhook',
        content=b'{"id":"evt_bad"}',
        headers={'stripe-signature': 't=123,v1=deadbeef', 'Origin': 'https://stripe.com'},
    )
    assert r_bad.status_code == 400
    assert r_bad.json()['detail']['error'] == 'invalid_signature'

    def _send_event(event_dict: dict):
        raw = json.dumps(event_dict).encode('utf-8')
        sig = _sign_stripe_payload(raw)
        return client.post(
            '/api/billing/webhook',
            content=raw,
            headers={'stripe-signature': sig, 'content-type': 'application/json'},
        )

    # 1. checkout.session.completed -> upgrades to pro (500 min)
    ev1 = {
        'id': 'evt_checkout_001',
        'type': 'checkout.session.completed',
        'data': {
            'object': {
                'id': 'cs_test_1',
                'customer': 'cus_lifecycle_1',
                'subscription': 'sub_lifecycle_1',
                'client_reference_id': acct_id,
                'metadata': {'account_id': acct_id, 'plan': 'pro', 'interval': 'month'},
                'current_period_start': 1700000000,
                'current_period_end': 1702592000,
            }
        },
    }
    res1 = _send_event(ev1)
    assert res1.status_code == 200, res1.text
    assert res1.json()['duplicate'] is False
    assert accounts.account(api.db_path(), acct_id)['plan'] == 'pro'
    assert accounts.account(api.db_path(), acct_id)['allowance'] == 500

    # 2. Idempotency replay of evt_checkout_001
    res1_dup = _send_event(ev1)
    assert res1_dup.status_code == 200
    assert res1_dup.json()['duplicate'] is True

    # Simulate some usage on Pro
    assert accounts.charge(api.db_path(), acct_id, 40) is True
    assert accounts.account(api.db_path(), acct_id)['used'] == 40

    # 3. customer.subscription.updated with advancing current_period_start -> resets used to 0 & logs usage_ledger
    ev2 = {
        'id': 'evt_sub_upd_002',
        'type': 'customer.subscription.updated',
        'data': {
            'object': {
                'id': 'sub_lifecycle_1',
                'customer': 'cus_lifecycle_1',
                'status': 'active',
                'current_period_start': 1702592000,
                'current_period_end': 1705184000,
                'cancel_at_period_end': False,
                'items': {'data': [{'price': {'id': 'price_pro_month_test', 'recurring': {'interval': 'month'}}}]},
                'metadata': {'account_id': acct_id, 'plan': 'pro', 'interval': 'month'},
            }
        },
    }
    assert _send_event(ev2).status_code == 200
    assert accounts.account(api.db_path(), acct_id)['used'] == 0
    ledger = billing.list_usage_ledger(api.db_path(), acct_id)
    assert any(row['reason'] == 'period.reset' for row in ledger)

    # 4. invoice.payment_failed -> past_due
    ev3 = {
        'id': 'evt_inv_fail_003',
        'type': 'invoice.payment_failed',
        'data': {'object': {'id': 'in_1', 'customer': 'cus_lifecycle_1'}},
    }
    assert _send_event(ev3).status_code == 200
    me_billing = client.get('/api/billing/me').json()
    assert me_billing['subscription']['status'] == 'past_due'
    assert me_billing['account']['plan'] == 'pro'

    # 5. customer.subscription.deleted -> canceled + downgraded to free (120 min/day)
    ev4 = {
        'id': 'evt_sub_del_004',
        'type': 'customer.subscription.deleted',
        'data': {'object': {'id': 'sub_lifecycle_1', 'customer': 'cus_lifecycle_1', 'status': 'canceled'}},
    }
    assert _send_event(ev4).status_code == 200
    acct_after = accounts.account(api.db_path(), acct_id)
    assert acct_after['plan'] == 'free'
    assert acct_after['allowance'] == 120
    assert acct_after['allowance_period'] == 'day'
    assert billing.get_subscription(api.db_path(), acct_id)['status'] == 'canceled'


def test_entitlement_gates_legacy_aliases_and_402_quota_exceeded(billing_env):
    client = TestClient(api.app)
    _register_and_login(client, 'gated@example.com')
    acct_id = accounts.overview(api.db_path())[0]['id']

    # Legacy alias normalization check
    assert accounts.normalize_plan('creator') == 'starter'
    assert accounts.normalize_plan('agency') == 'business'

    # Free user blocked on Pro features (API keys, AI Producer) -> 403 upgrade_required
    r_key = client.post('/api/keys', json={'name': 'Blocked Key'})
    assert r_key.status_code == 403
    d_key = r_key.json()['detail']
    assert d_key['code'] == 'upgrade_required'
    assert d_key['required_plan'] == 'pro'
    assert d_key['upgrade_url'] == '/pricing'

    # Upgrade to Pro -> API keys succeed, Teams still blocked (requires Business)
    accounts.set_plan(api.db_path(), acct_id, 'pro')
    assert client.post('/api/keys', json={'name': 'Pro Key'}).status_code == 201

    r_team = client.post('/api/teams', json={'name': 'Pro Team Blocked'})
    assert r_team.status_code == 403
    assert r_team.json()['detail']['code'] == 'upgrade_required'
    assert r_team.json()['detail']['required_plan'] == 'business'

    # Upgrade via legacy alias 'agency' -> normalizes to 'business' -> Teams succeed
    accounts.set_plan(api.db_path(), acct_id, 'agency')
    assert accounts.account(api.db_path(), acct_id)['plan'] == 'business'
    assert client.post('/api/teams', json={'name': 'Business Studio'}).status_code == 201

    # Minute exhaustion -> structured 402 quota_exceeded (free = 120 min/day)
    accounts.set_plan(api.db_path(), acct_id, 'free', reset_usage=True)
    assert accounts.charge(api.db_path(), acct_id, 120) is True
    vid = billing_env['tmp'] / 'tiny.mp4'
    _make_tiny_video(vid, duration=2.0)
    with vid.open('rb') as fh:
        r_402 = client.post(
            '/projects',
            files={'video': ('tiny.mp4', fh, 'video/mp4')},
            data={'transcript': json.dumps([{'start': 0.1, 'end': 1.5, 'text': 'hello'}])},
        )
    assert r_402.status_code == 402, r_402.text
    d_402 = r_402.json()['detail']
    assert d_402['code'] == 'quota_exceeded'
    assert d_402['current_plan'] == 'free'
    assert d_402['allowance'] == 120
    assert d_402['allowance_period'] == 'day'
    assert 'Daily allowance exceeded' in d_402['message']
    assert '120 minutes/day' in d_402['message']
    assert d_402['remaining'] == 0
    assert d_402['upgrade_url'] == '/pricing'


def test_clip_download_1440p_and_4k_gating_and_real_dimensions(billing_env):
    client = TestClient(api.app)
    _register_and_login(client, 'uhd@example.com')
    acct_id = accounts.overview(api.db_path())[0]['id']

    vid = billing_env['tmp'] / 'sample_2s.mp4'
    _make_tiny_video(vid, duration=2.0)
    transcript = [
        {'start': 0.1, 'end': 0.8, 'text': 'Ultra'},
        {'start': 0.8, 'end': 1.5, 'text': 'sharp'},
        {'start': 1.5, 'end': 1.9, 'text': 'video.'},
    ]
    with vid.open('rb') as fh:
        create = client.post(
            '/projects',
            files={'video': ('sample_2s.mp4', fh, 'video/mp4')},
            data={'transcript': json.dumps(transcript)},
        )
    assert create.status_code == 202, create.text
    pid = create.json()['id']

    for _ in range(120):
        st = client.get(f'/projects/{pid}').json()['status']
        if st in ('complete', 'failed'):
            break
        time.sleep(0.1)
    assert st == 'complete'

    # Free user blocked on 1440p and 4k
    for res in ('1440p', '4k'):
        denied = client.get(f'/projects/{pid}/clips/1/download?resolution={res}')
        assert denied.status_code == 403, denied.text
        detail = denied.json()['detail']
        assert detail['code'] == 'upgrade_required'
        assert detail['required_plan'] == 'pro'
        assert detail['upgrade_url'] == '/pricing'

    # Starter user allowed 1080p, blocked on 1440p and 4k
    accounts.set_plan(api.db_path(), acct_id, 'starter')
    ok_1080 = client.get(f'/projects/{pid}/clips/1/download?resolution=1080p')
    assert ok_1080.status_code == 200 and ok_1080.headers['content-type'].startswith('video/mp4')
    for res in ('1440p', '4k'):
        denied = client.get(f'/projects/{pid}/clips/1/download?resolution={res}')
        assert denied.status_code == 403
        assert denied.json()['detail']['required_plan'] == 'pro'

    # Pro user gets real 1440x2560 (cached on repeat) and 2160x3840 MP4 downloads
    accounts.set_plan(api.db_path(), acct_id, 'pro')
    dl_1440 = client.get(f'/projects/{pid}/clips/1/download?resolution=1440p')
    assert dl_1440.status_code == 200, dl_1440.text
    cached_1440 = api.ROOT / pid / 'clip-1-1440p.mp4'
    assert cached_1440.is_file()
    probe_1440 = media_env.probe_media(cached_1440)
    assert int(probe_1440['width']) == 1440 and int(probe_1440['height']) == 2560
    mtime_1440 = cached_1440.stat().st_mtime_ns
    dl_1440_again = client.get(f'/projects/{pid}/clips/1/download?resolution=1440p')
    assert dl_1440_again.status_code == 200
    assert cached_1440.stat().st_mtime_ns == mtime_1440

    dl_4k = client.get(f'/projects/{pid}/clips/1/download?resolution=4k')
    assert dl_4k.status_code == 200, dl_4k.text
    cached_4k = api.ROOT / pid / 'clip-1-4k.mp4'
    probe_4k = media_env.probe_media(cached_4k)
    assert int(probe_4k['width']) == 2160 and int(probe_4k['height']) == 3840

    # Verify ASS PlayRes stays at base 1080x1920 for crisp vector-scaled 4K captions
    edit_4k = client.post(
        f'/projects/{pid}/clips/1/edits',
        json={'start': 0.1, 'end': 1.9, 'ratio': '9:16', 'resolution': '4k', 'brand': {'style': 'pop'}},
    )
    assert edit_4k.status_code == 200, edit_4k.text
    rev_4k = edit_4k.json()['revision']
    ass_text = (api.ROOT / pid / f'edit-{rev_4k}.ass').read_text(encoding='utf8')
    assert 'PlayResX: 1080' in ass_text and 'PlayResY: 1920' in ass_text

    # Verify Multi-Clip Producer supports 4K render for Pro
    prod = client.post(
        f'/projects/{pid}/produce',
        json={'max_clips': 1, 'aspect_ratio': '9:16', 'resolution': '4k', 'render': True},
    )
    assert prod.status_code == 200, prod.text
    prod_data = prod.json()
    assert prod_data['resolution'] == '4k'
    assert prod_data['rendered_revisions'][0]['resolution'] == '4k'
    prod_rev = prod_data['rendered_revisions'][0]['revision']
    prod_json = json.loads((api.ROOT / pid / f'edit-{prod_rev}.json').read_text())
    assert prod_json['resolution'] == '4k'


def test_free_daily_quota_120_min_and_rollover_and_paid_plans_unchanged(billing_env):
    path = api.db_path()
    # 1. Free user can process a 46-minute video (and up to 120 min/day), blocked above 120
    free_id = accounts.register(path, 'daily-free@example.com', 'StrongPassword123!')
    assert accounts.charge(path, free_id, 46) is True
    acct = accounts.account(path, free_id)
    assert acct['allowance'] == 120
    assert acct['allowance_period'] == 'day'
    assert acct['used'] == 46
    assert acct['remaining'] == 74
    assert accounts.charge(path, free_id, 74) is True
    assert accounts.charge(path, free_id, 1) is False

    # 2. Daily rollover on a new UTC day resets free usage to 0
    with accounts.closing(accounts.connect(path)) as c, c:
        c.execute("UPDATE accounts SET usage_date='2000-01-01' WHERE id=?", (free_id,))
    rolled = accounts.account(path, free_id)
    assert rolled['used'] == 0
    assert rolled['remaining'] == 120
    assert accounts.charge(path, free_id, 46) is True
    assert accounts.account(path, free_id)['used'] == 46

    # 3. Paid plans (starter=150/mo, pro=500/mo, business=1500/mo) remain untouched
    for plan_id, expected_min in (('starter', 150), ('pro', 500), ('business', 1500)):
        uid = accounts.register(path, f'{plan_id}-check@example.com', 'StrongPassword123!')
        accounts.set_plan(path, uid, plan_id, reset_usage=True)
        info = accounts.account(path, uid)
        assert info['allowance'] == expected_min
        assert info['allowance_period'] == 'month'
        assert accounts.charge(path, uid, expected_min) is True
        assert accounts.charge(path, uid, 1) is False


def test_free_mode_gives_every_account_business_limits(billing_env, monkeypatch: pytest.MonkeyPatch):
    path = api.db_path()
    uid = accounts.register(path, 'free-mode@example.com', 'StrongPassword123!')
    acct = accounts.account(path, uid)
    assert not auth.has_feature(acct, 'ai_producer')

    monkeypatch.setenv('CLIPPER_FREE_MODE', '1')
    acct = accounts.account(path, uid)
    assert acct['plan'] == 'free'  # the stored plan is untouched
    assert acct['free_mode'] is True
    assert acct['allowance'] == 1500
    assert acct['allowance_period'] == 'month'
    for feature in auth.BUSINESS_FEATURES:
        assert auth.has_feature(acct, feature)
        auth.enforce_feature(acct, feature)
    auth.enforce_resolution(acct, '4k')
    ent = auth.entitlements_for_plan('free')
    assert ent['plan'] == 'free'
    assert ent['free_mode'] is True
    assert ent['max_resolution'] == '4k'
    assert ent['watermark_free'] is False  # every video carries the CLIPEX mark
    assert ent['features'] == sorted(auth.BUSINESS_FEATURES)
    assert auth.api_rate_limit_for_plan('free') == 300

    # Free processing never consumes or resets the user's historical credit data.
    with accounts.closing(accounts.connect(path)) as c, c:
        c.execute("UPDATE accounts SET used=97, extra_credits=23, usage_date='2000-01-15' WHERE id=?", (uid,))
    assert accounts.charge(path, uid, 1500) is True
    assert accounts.charge(path, uid, 1) is True
    assert accounts.refund(path, uid, 30) is True
    assert not accounts.charge(path, 'unknown', 1)
    with accounts.closing(accounts.connect(path)) as c:
        row = c.execute('SELECT used, extra_credits, usage_date, plan FROM accounts WHERE id=?', (uid,)).fetchone()
        assert tuple(row) == (97, 23, '2000-01-15', 'free')

    # Turning the switch off restores the stored plan's limits
    monkeypatch.delenv('CLIPPER_FREE_MODE')
    acct = accounts.account(path, uid)
    assert acct['allowance'] == 143
    assert acct['allowance_period'] == 'day'
    assert acct['extra_credits'] == 23
    assert not auth.has_feature(acct, 'ai_producer')


def test_free_mode_shows_in_auth_me(billing_env, monkeypatch: pytest.MonkeyPatch):
    client = TestClient(api.app)
    _register_and_login(client, 'free-mode-api@example.com')
    me = client.get('/auth/me').json()
    assert me['free_mode'] is False
    assert 'ai_producer' not in me['entitlements']['features']
    monkeypatch.setenv('CLIPPER_FREE_MODE', '1')
    me = client.get('/auth/me').json()
    assert me['free_mode'] is True
    assert me['plan'] == 'free'
    assert me['entitlements']['features'] == sorted(auth.BUSINESS_FEATURES)
    assert me['entitlements']['max_resolution'] == '4k'


def test_admin_unlimited_allowance_and_entitlement_bypass(billing_env, monkeypatch: pytest.MonkeyPatch):
    path = api.db_path()
    # Admin via role == 'admin' even while on 'free' plan
    admin_client = TestClient(api.app)
    _register_and_login(admin_client, 'boss-admin@example.com')
    admin_id = [a for a in accounts.overview(path) if a['email'] == 'boss-admin@example.com'][0]['id']
    accounts.set_role(path, admin_id, 'admin')

    # Exceeds 120-minute free cap repeatedly without error
    assert accounts.charge(path, admin_id, 200) is True
    assert accounts.charge(path, admin_id, 500) is True
    assert accounts.account(path, admin_id)['unlimited'] is True

    # Admin bypasses feature, resolution, and storage quota caps even on 'free' plan
    admin_acct = accounts.account(path, admin_id)
    auth.enforce_feature(admin_acct, 'teams')
    auth.enforce_feature(admin_acct, 'ai_producer')
    auth.enforce_resolution(admin_acct, '4k')
    from clipper import storage
    storage.check_quota(path, admin_id, 'free', 100 * 1024 * 1024 * 1024)

    me = admin_client.get('/auth/me').json()
    assert me['role'] == 'admin'
    assert me['unlimited'] is True
    assert me['entitlements']['unlimited'] is True
    assert me['entitlements']['max_resolution'] == '4k'
    assert me['entitlements']['watermark_free'] is False
    assert 'teams' in me['entitlements']['features']

    # The retired CLIPPER_ADMIN_EMAILS setting grants nothing: an unverified address is not proof of ownership
    monkeypatch.setenv('CLIPPER_ADMIN_EMAILS', 'env-admin@example.com')
    env_admin_id = accounts.register(path, 'env-admin@example.com', 'StrongPassword123!')
    assert accounts.verify(path, 'env-admin@example.com', 'StrongPassword123!') == env_admin_id
    env_acct = accounts.account(path, env_admin_id)
    assert env_acct['role'] == 'user'
    assert env_acct['unlimited'] is False
    # Only the stored role, set by the machine owner, grants admin
    assert accounts.set_role_by_email(path, 'env-admin@example.com', 'admin')['role'] == 'admin'
    assert accounts.charge(path, env_admin_id, 300) is True
    env_acct = accounts.account(path, env_admin_id)
    assert env_acct['unlimited'] is True
    auth.enforce_resolution(env_acct, '4k')
    auth.enforce_feature(env_acct, 'teams')


def test_free_launch_no_credit_requirement_or_purchase_and_bounded_queue(billing_env, monkeypatch):
    client = TestClient(api.app)
    _register_and_login(client, 'free-launch@example.com')
    path = api.db_path()
    uid = accounts.overview(path)[0]['id']
    with accounts.closing(accounts.connect(path)) as c, c:
        c.execute("UPDATE accounts SET used=5000, extra_credits=17, usage_date='2026-12-01' WHERE id=?", (uid,))
    billing.record_usage(path, uid, 11, 'history')
    billing.record_credit_tx(path, uid, -11, 'history', 'Historical use')
    before = (billing.list_usage_ledger(path, uid), billing.list_credit_transactions(path, uid))
    monkeypatch.setenv('CLIPPER_FREE_MODE', '1')
    monkeypatch.setenv('STRIPE_SECRET_KEY', 'sk_test_mock_only_no_network')
    monkeypatch.setenv('STRIPE_PRICE_PRO_MONTHLY', 'price_mock')
    with patch('stripe.Customer.create', side_effect=AssertionError('Must never contact Stripe')), patch('stripe.checkout.Session.create', side_effect=AssertionError('Must never create Checkout')):
        for route, payload in [('/api/billing/checkout', {'plan':'pro','interval':'month'}), ('/api/billing/credits/checkout', {'pack_id':'test'})]:
            denied=client.post(route,json=payload)
            assert denied.status_code == 403, denied.text
            assert denied.json()['detail']['code'] == 'free_mode'
        catalog=client.get('/api/billing/status').json()
        assert catalog['free_mode'] and catalog['credit_packs']==[]
        assert [p['id'] for p in catalog['plans']]==['free']
        assert all(not p['checkout_enabled'] for p in catalog['plans'])
    assert client.get('/auth/me').json()['entitlements']['max_resolution']=='4k'
    # Real checked local file; pause only worker submission to deterministically exercise queue admission.
    vid=billing_env['tmp']/'free.mp4'
    _make_tiny_video(vid, duration=2)
    with patch.object(api.pool, 'submit') as submit:
        for _ in range(2):
            with vid.open('rb') as f:
                r=client.post('/projects',files={'video':('free.mp4',f,'video/mp4')},data={'transcript':json.dumps([{'start':.1,'end':1.5,'text':'hello'}])})
            assert r.status_code==202, r.text
            assert r.json()['billed_minutes']==0
        with vid.open('rb') as f:
            r=client.post('/projects',files={'video':('free.mp4',f,'video/mp4')})
        assert r.status_code==429,r.text
        assert submit.call_count==2
        # Failed existing projects cannot bypass the same admission bound via Retry.
        pid='8'*32
        req=api.ROOT/pid
        req.mkdir()
        (req/'request.json').write_text('{}')
        with api.closing(api.db()) as c,c:
            c.execute("INSERT INTO jobs(id,status,error,owner) VALUES(?,'failed','test',?)",(pid,uid))
        api.queue_worker.enqueue_job(path,owner=uid,project_id=pid,job_id=pid,job_type='clip_project')
        api.queue_worker.mark_failed(path,pid,'test')
        blocked=client.post('/api/jobs/'+pid+'/retry')
        assert blocked.status_code==429,blocked.text
        assert api.queue_worker.get_job(path,pid)['status']=='failed'
        with api.closing(api.db()) as c,c:
            c.execute("UPDATE jobs SET status='complete' WHERE id=(SELECT id FROM jobs WHERE status='queued' AND owner=? LIMIT 1)",(uid,))
        resumed=client.post('/api/jobs/'+pid+'/retry')
        assert resumed.status_code==200,resumed.text
        assert api.queue_worker.get_job(path,pid)['status']=='queued'
        assert submit.call_count==3
    with accounts.closing(accounts.connect(path)) as c:
        row=c.execute('SELECT used,extra_credits,usage_date,plan FROM accounts WHERE id=?',(uid,)).fetchone()
        assert tuple(row)==(5000,17,'2026-12-01','free')
    assert before==(billing.list_usage_ledger(path,uid),billing.list_credit_transactions(path,uid))
    # Owner records are still protected; paid checkout guard applies only after auth.
    assert TestClient(api.app).get('/auth/me').status_code==401
