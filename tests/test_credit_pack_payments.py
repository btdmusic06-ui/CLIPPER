"""Credit packs: the buyer cannot pick a cheaper currency, and credits need a real, full payment."""
from __future__ import annotations

import json
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, api
from test_billing import TEST_WH_SECRET, _register_and_login, _sign_stripe_payload, billing_env  # noqa: F401


@pytest.fixture
def shop(billing_env, monkeypatch):  # noqa: F811
    monkeypatch.setenv('STRIPE_SECRET_KEY', 'sk_test_mock_only_never_live')
    monkeypatch.setenv('STRIPE_WEBHOOK_SECRET', TEST_WH_SECRET)
    client = TestClient(api.app)
    _register_and_login(client, 'buyer@example.com')
    account_id = accounts.overview(api.db_path())[0]['id']
    return client, account_id


def test_checkout_uses_the_packs_currency_whatever_the_client_asks(shop):
    client, _ = shop
    with patch('stripe.Customer.create', return_value={'id': 'cus_1'}), \
         patch('stripe.checkout.Session.create', return_value={'id': 'cs_1', 'url': 'https://checkout.stripe.com/x'}) as session:
        r = client.post('/api/billing/credits/checkout', json={'pack_id': 'pack_1000', 'currency': 'php'})
    assert r.status_code == 200, r.text
    price = session.call_args.kwargs['line_items'][0]['price_data']
    assert price == {**price, 'currency': 'eur', 'unit_amount': 7900}


def _paid(client, account_id, n, **session):
    event = {
        'id': f'evt_pack_{n}',
        'type': session.pop('type', 'checkout.session.completed'),
        'data': {'object': {
            'id': f'cs_pack_{n}', 'mode': 'payment', 'customer': 'cus_1', 'payment_intent': f'pi_{n}',
            'amount_total': 7900, 'currency': 'eur', 'payment_status': 'paid',
            'metadata': {'account_id': account_id, 'kind': 'credit_pack', 'pack_id': 'pack_1000', 'minutes': '1000'},
            **session,
        }},
    }
    raw = json.dumps(event).encode()
    r = client.post('/api/billing/webhook', content=raw,
                    headers={'stripe-signature': _sign_stripe_payload(raw), 'content-type': 'application/json'})
    assert r.status_code == 200, r.text
    return client.get('/auth/me').json()['extra_credits']


def test_full_payment_in_the_right_currency_grants_the_pack(shop):
    client, account_id = shop
    assert _paid(client, account_id, 1) == 1000


@pytest.mark.parametrize('cheat', [
    {'currency': 'php'},                                     # paid 7900 centavos, about 1.3 EUR
    {'amount_total': 100},                                   # underpaid
    {'payment_status': 'unpaid'},                            # delayed method, not paid yet
    {'metadata': {'kind': 'credit_pack', 'pack_id': 'nope', 'minutes': '1000'}},  # no such pack
])
def test_no_credits_without_a_full_payment(shop, cheat):
    client, account_id = shop
    if 'metadata' in cheat:
        cheat = {'metadata': {**cheat['metadata'], 'account_id': account_id}}
    assert _paid(client, account_id, 2, **cheat) == 0


def test_minutes_come_from_the_pack_not_the_session_metadata(shop):
    client, account_id = shop
    meta = {'account_id': account_id, 'kind': 'credit_pack', 'pack_id': 'pack_100', 'minutes': '999999'}
    assert _paid(client, account_id, 3, amount_total=1200, metadata=meta) == 100


def test_delayed_payment_is_credited_when_it_succeeds(shop):
    client, account_id = shop
    assert _paid(client, account_id, 4, payment_status='unpaid') == 0
    assert _paid(client, account_id, 5, type='checkout.session.async_payment_succeeded') == 1000
