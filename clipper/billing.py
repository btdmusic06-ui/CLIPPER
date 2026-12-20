"""Real Stripe Checkout Sessions, Customer Portal, Webhook verification, and SQLite subscription sync."""
from __future__ import annotations

import os
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import stripe
from fastapi import HTTPException

from clipper import accounts, auth

PRICE_ENV_MAP: dict[tuple[str, str], str] = {
    ('starter', 'month'): 'STRIPE_PRICE_STARTER_MONTHLY',
    ('starter', 'year'): 'STRIPE_PRICE_STARTER_ANNUAL',
    ('pro', 'month'): 'STRIPE_PRICE_PRO_MONTHLY',
    ('pro', 'year'): 'STRIPE_PRICE_PRO_ANNUAL',
    ('business', 'month'): 'STRIPE_PRICE_BUSINESS_MONTHLY',
    ('business', 'year'): 'STRIPE_PRICE_BUSINESS_ANNUAL',
}

PLAN_CATALOG: list[dict[str, Any]] = [
    {'id': 'free', 'name': 'Free', 'monthly_price_usd': 0, 'annual_price_usd': 0},
    {'id': 'starter', 'name': 'Starter', 'monthly_price_usd': 19, 'annual_price_usd': 180},
    {'id': 'pro', 'name': 'Pro', 'monthly_price_usd': 49, 'annual_price_usd': 468},
    {'id': 'business', 'name': 'Business', 'monthly_price_usd': 149, 'annual_price_usd': 1428},
]

ACTIVE_SUB_STATUSES = frozenset({'active', 'trialing', 'past_due'})


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS subscriptions (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL UNIQUE,
            stripe_customer_id TEXT NOT NULL,
            stripe_subscription_id TEXT UNIQUE,
            plan TEXT NOT NULL,
            billing_interval TEXT NOT NULL DEFAULT 'month',
            status TEXT NOT NULL,
            current_period_start INTEGER,
            current_period_end INTEGER,
            cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions(stripe_customer_id)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS stripe_events (
            event_id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            received_at TEXT NOT NULL,
            processed_at TEXT,
            status TEXT NOT NULL,
            error TEXT
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS usage_ledger (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            project_id TEXT,
            delta_minutes INTEGER NOT NULL,
            reason TEXT NOT NULL,
            period_start INTEGER,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_usage_ledger_account ON usage_ledger(account_id, created_at DESC)')
    c.commit()
    return c


def _secret_key() -> str:
    return (os.environ.get('STRIPE_SECRET_KEY') or '').strip()


def _webhook_secret() -> str:
    return (os.environ.get('STRIPE_WEBHOOK_SECRET') or '').strip()


def _public_url() -> str:
    return (os.environ.get('CLIPPER_PUBLIC_URL') or 'http://localhost:3000').strip().rstrip('/')


def _price_id(plan: str, interval: str) -> str:
    env_name = PRICE_ENV_MAP.get((plan, interval))
    return (os.environ.get(env_name, '') if env_name else '').strip()


def _plan_from_price_id(price_id: str | None) -> tuple[str, str] | None:
    if not price_id:
        return None
    for (plan, interval), env_name in PRICE_ENV_MAP.items():
        val = (os.environ.get(env_name) or '').strip()
        if val and val == price_id:
            return plan, interval
    return None


def billing_status() -> dict[str, Any]:
    key = _secret_key()
    wh = _webhook_secret()
    if not key:
        mode = 'unconfigured'
        configured = False
    elif key.startswith('sk_live_'):
        mode = 'live'
        configured = True
    elif key.startswith('sk_test_'):
        mode = 'test'
        configured = True
    else:
        mode = 'test'
        configured = True

    plans_out: list[dict[str, Any]] = []
    for item in PLAN_CATALOG:
        pid = item['id']
        ent = auth.entitlements_for_plan(pid)
        if pid == 'free':
            plans_out.append({
                'id': pid,
                'name': item['name'],
                'minutes': ent['minutes'],
                'monthly_price_usd': 0,
                'annual_price_usd': 0,
                'checkout_enabled': False,
                'entitlements': ent,
            })
        else:
            has_month = bool(configured and _price_id(pid, 'month'))
            has_year = bool(configured and _price_id(pid, 'year'))
            plans_out.append({
                'id': pid,
                'name': item['name'],
                'minutes': ent['minutes'],
                'monthly_price_usd': item['monthly_price_usd'],
                'annual_price_usd': item['annual_price_usd'],
                'checkout_enabled': bool(has_month or has_year),
                'intervals': {'month': has_month, 'year': has_year},
                'entitlements': ent,
            })

    return {
        'configured': configured,
        'mode': mode,
        'webhook_configured': bool(wh),
        'plans': plans_out,
    }


def get_subscription(path: Path | str, account_id: str) -> dict[str, Any] | None:
    with closing(connect(path)) as c:
        r = c.execute('SELECT * FROM subscriptions WHERE account_id=?', (account_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d['cancel_at_period_end'] = bool(d['cancel_at_period_end'])
    return d


def record_usage(
    path: Path | str,
    account_id: str,
    delta_minutes: int,
    reason: str,
    project_id: str | None = None,
    period_start: int | None = None,
) -> None:
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO usage_ledger(id,account_id,project_id,delta_minutes,reason,period_start,created_at) VALUES(?,?,?,?,?,?,?)',
            (uuid.uuid4().hex, account_id, project_id, int(delta_minutes), reason, period_start, now),
        )


def list_usage_ledger(path: Path | str, account_id: str, limit: int = 25) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT id, project_id, delta_minutes, reason, period_start, created_at FROM usage_ledger WHERE account_id=? ORDER BY created_at DESC LIMIT ?',
            (account_id, max(1, min(100, int(limit)))),
        ).fetchall()
    return [dict(r) for r in rows]


def billing_me(path: Path | str, account: dict[str, Any]) -> dict[str, Any]:
    sub = get_subscription(path, account['id'])
    status = billing_status()
    return {
        'account': {
            'email': account['email'],
            'display_name': account.get('display_name', ''),
            'plan': accounts.normalize_plan(account.get('plan')),
            'used': account['used'],
            'allowance': account['allowance'],
            'remaining': account['remaining'],
        },
        'entitlements': auth.entitlements_for_plan(account.get('plan')),
        'subscription': sub,
        'billing_configured': status['configured'],
        'billing_mode': status['mode'],
        'portal_available': bool(status['configured'] and account.get('stripe_customer_id')),
        'usage_ledger': list_usage_ledger(path, account['id'], limit=20),
    }


def create_checkout_session(path: Path | str, account: dict[str, Any], plan: str, interval: str = 'month') -> dict[str, Any]:
    clean_plan = (plan or '').strip().lower()
    clean_interval = (interval or 'month').strip().lower()
    if clean_plan not in ('starter', 'pro', 'business') or clean_interval not in ('month', 'year'):
        raise HTTPException(422, 'Invalid plan or billing interval')

    key = _secret_key()
    price_id = _price_id(clean_plan, clean_interval)
    if not key or not price_id:
        raise HTTPException(
            status_code=503,
            detail={
                'error': 'billing_not_configured',
                'detail': 'Stripe billing is not configured on this instance.',
            },
        )

    stripe.api_key = key
    customer_id = account.get('stripe_customer_id')
    if not customer_id:
        customer = stripe.Customer.create(
            email=account['email'],
            metadata={'account_id': account['id']},
        )
        customer_id = customer['id'] if isinstance(customer, dict) else customer.id
        accounts.set_stripe_customer(path, account['id'], customer_id)

    base = _public_url()
    session = stripe.checkout.Session.create(
        mode='subscription',
        customer=customer_id,
        line_items=[{'price': price_id, 'quantity': 1}],
        allow_promotion_codes=True,
        client_reference_id=account['id'],
        metadata={'account_id': account['id'], 'plan': clean_plan, 'interval': clean_interval},
        subscription_data={'metadata': {'account_id': account['id'], 'plan': clean_plan, 'interval': clean_interval}},
        success_url=f'{base}/account/billing?checkout=success&session_id={{CHECKOUT_SESSION_ID}}',
        cancel_url=f'{base}/pricing?checkout=canceled',
    )
    url = session['url'] if isinstance(session, dict) else session.url
    sid = session['id'] if isinstance(session, dict) else session.id
    return {'url': url, 'session_id': sid}


def create_portal_session(path: Path | str, account: dict[str, Any]) -> dict[str, Any]:
    key = _secret_key()
    if not key:
        raise HTTPException(
            status_code=503,
            detail={
                'error': 'billing_not_configured',
                'detail': 'Stripe billing is not configured on this instance.',
            },
        )
    customer_id = account.get('stripe_customer_id')
    if not customer_id:
        raise HTTPException(
            status_code=400,
            detail={
                'error': 'no_billing_customer',
                'detail': 'No active billing profile found. Choose a plan first.',
            },
        )
    stripe.api_key = key
    base = _public_url()
    session = stripe.billing_portal.Session.create(
        customer=customer_id,
        return_url=f'{base}/account/billing',
    )
    url = session['url'] if isinstance(session, dict) else session.url
    return {'url': url}


def _get_field(obj: Any, key: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _upsert_subscription(
    path: Path | str,
    *,
    account_id: str,
    customer_id: str,
    subscription_id: str | None,
    plan: str,
    interval: str,
    status: str,
    period_start: int | None,
    period_end: int | None,
    cancel_at_period_end: bool,
) -> None:
    canonical = accounts.normalize_plan(plan)
    now = _utc_now()
    acct = accounts.account(path, account_id)
    prev_period_start = acct.get('period_start') if acct else None
    period_advanced = (
        period_start is not None
        and prev_period_start is not None
        and int(period_start) > int(prev_period_start)
    )

    with closing(connect(path)) as c, c:
        existing = c.execute('SELECT id FROM subscriptions WHERE account_id=?', (account_id,)).fetchone()
        sub_row_id = existing['id'] if existing else uuid.uuid4().hex
        c.execute(
            '''INSERT INTO subscriptions
               (id, account_id, stripe_customer_id, stripe_subscription_id, plan, billing_interval, status,
                current_period_start, current_period_end, cancel_at_period_end, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(account_id) DO UPDATE SET
                 stripe_customer_id=excluded.stripe_customer_id,
                 stripe_subscription_id=COALESCE(excluded.stripe_subscription_id, subscriptions.stripe_subscription_id),
                 plan=excluded.plan,
                 billing_interval=excluded.billing_interval,
                 status=excluded.status,
                 current_period_start=excluded.current_period_start,
                 current_period_end=excluded.current_period_end,
                 cancel_at_period_end=excluded.cancel_at_period_end,
                 updated_at=excluded.updated_at''',
            (
                sub_row_id,
                account_id,
                customer_id,
                subscription_id,
                canonical,
                interval,
                status,
                period_start,
                period_end,
                1 if cancel_at_period_end else 0,
                now,
            ),
        )

    effective_plan = canonical if status in ACTIVE_SUB_STATUSES else 'free'
    accounts.set_plan(
        path,
        account_id,
        effective_plan,
        period_start=period_start,
        period_end=period_end,
        reset_usage=period_advanced,
    )
    if period_advanced:
        record_usage(path, account_id, 0, 'period.reset', period_start=period_start)


def _resolve_account_id(path: Path | str, data_obj: Any) -> str | None:
    meta = _get_field(data_obj, 'metadata') or {}
    acct_id = _get_field(meta, 'account_id') or _get_field(data_obj, 'client_reference_id')
    if acct_id and accounts.account(path, acct_id):
        return acct_id
    customer_id = _get_field(data_obj, 'customer')
    if customer_id:
        found = accounts.find_by_stripe_customer(path, str(customer_id))
        if found:
            return found['id']
    return None


def _extract_plan_interval(sub_obj: Any) -> tuple[str, str]:
    items = _get_field(sub_obj, 'items')
    data_list = _get_field(items, 'data') if items else None
    if data_list and len(data_list) > 0:
        first = data_list[0]
        price = _get_field(first, 'price')
        price_id = _get_field(price, 'id')
        mapped = _plan_from_price_id(price_id)
        if mapped:
            return mapped
        recurring = _get_field(price, 'recurring')
        interval = _get_field(recurring, 'interval') or 'month'
    else:
        interval = 'month'
    meta = _get_field(sub_obj, 'metadata') or {}
    plan = accounts.normalize_plan(_get_field(meta, 'plan') or 'starter')
    interval = _get_field(meta, 'interval') or interval
    if interval not in ('month', 'year'):
        interval = 'month'
    return plan, interval


def _handle_event(path: Path | str, event_type: str, data_obj: Any) -> None:
    if event_type == 'checkout.session.completed':
        account_id = _resolve_account_id(path, data_obj)
        customer_id = str(_get_field(data_obj, 'customer') or '')
        if not account_id or not customer_id:
            return
        accounts.set_stripe_customer(path, account_id, customer_id)
        meta = _get_field(data_obj, 'metadata') or {}
        plan = accounts.normalize_plan(_get_field(meta, 'plan') or 'starter')
        interval = _get_field(meta, 'interval') or 'month'
        sub_id = _get_field(data_obj, 'subscription')
        _upsert_subscription(
            path,
            account_id=account_id,
            customer_id=customer_id,
            subscription_id=str(sub_id) if sub_id else None,
            plan=plan,
            interval=interval if interval in ('month', 'year') else 'month',
            status='active',
            period_start=_get_field(data_obj, 'current_period_start'),
            period_end=_get_field(data_obj, 'current_period_end'),
            cancel_at_period_end=False,
        )
    elif event_type in ('customer.subscription.created', 'customer.subscription.updated'):
        account_id = _resolve_account_id(path, data_obj)
        customer_id = str(_get_field(data_obj, 'customer') or '')
        if not account_id or not customer_id:
            return
        accounts.set_stripe_customer(path, account_id, customer_id)
        plan, interval = _extract_plan_interval(data_obj)
        _upsert_subscription(
            path,
            account_id=account_id,
            customer_id=customer_id,
            subscription_id=str(_get_field(data_obj, 'id') or ''),
            plan=plan,
            interval=interval,
            status=str(_get_field(data_obj, 'status') or 'active'),
            period_start=_get_field(data_obj, 'current_period_start'),
            period_end=_get_field(data_obj, 'current_period_end'),
            cancel_at_period_end=bool(_get_field(data_obj, 'cancel_at_period_end', False)),
        )
    elif event_type == 'customer.subscription.deleted':
        account_id = _resolve_account_id(path, data_obj)
        customer_id = str(_get_field(data_obj, 'customer') or '')
        if not account_id:
            return
        _upsert_subscription(
            path,
            account_id=account_id,
            customer_id=customer_id,
            subscription_id=str(_get_field(data_obj, 'id') or ''),
            plan='free',
            interval='month',
            status='canceled',
            period_start=_get_field(data_obj, 'current_period_start'),
            period_end=_get_field(data_obj, 'current_period_end'),
            cancel_at_period_end=False,
        )
    elif event_type == 'invoice.payment_failed':
        account_id = _resolve_account_id(path, data_obj)
        if not account_id:
            return
        with closing(connect(path)) as c, c:
            c.execute(
                "UPDATE subscriptions SET status='past_due', updated_at=? WHERE account_id=?",
                (_utc_now(), account_id),
            )
    elif event_type == 'invoice.paid':
        account_id = _resolve_account_id(path, data_obj)
        if not account_id:
            return
        acct = accounts.account(path, account_id)
        period_start = _get_field(data_obj, 'period_start')
        period_end = _get_field(data_obj, 'period_end')
        prev_ps = acct.get('period_start') if acct else None
        advanced = period_start is not None and prev_ps is not None and int(period_start) > int(prev_ps)
        with closing(connect(path)) as c, c:
            c.execute(
                "UPDATE subscriptions SET status='active', current_period_start=COALESCE(?,current_period_start), "
                "current_period_end=COALESCE(?,current_period_end), updated_at=? WHERE account_id=?",
                (period_start, period_end, _utc_now(), account_id),
            )
        if advanced and acct:
            accounts.set_plan(
                path,
                account_id,
                acct['plan'],
                period_start=period_start,
                period_end=period_end,
                reset_usage=True,
            )
            record_usage(path, account_id, 0, 'period.reset', period_start=period_start)


def process_webhook(path: Path | str, payload: bytes, sig_header: str | None) -> dict[str, Any]:
    wh_secret = _webhook_secret()
    if not wh_secret:
        raise HTTPException(
            status_code=503,
            detail={'error': 'webhook_not_configured', 'detail': 'Stripe webhook secret is not configured.'},
        )
    if not sig_header:
        raise HTTPException(status_code=400, detail={'error': 'missing_signature'})

    sig_exc_types = tuple(
        t for t in (
            ValueError,
            getattr(stripe, 'SignatureVerificationError', None),
            getattr(getattr(stripe, 'error', None), 'SignatureVerificationError', None),
        )
        if isinstance(t, type)
    )
    try:
        event = stripe.Webhook.construct_event(payload, sig_header, wh_secret)
    except sig_exc_types:
        raise HTTPException(status_code=400, detail={'error': 'invalid_signature'})

    event_id = str(_get_field(event, 'id') or '')
    event_type = str(_get_field(event, 'type') or '')
    data_obj = _get_field(_get_field(event, 'data'), 'object')
    now = _utc_now()

    with closing(connect(path)) as c, c:
        existing = c.execute('SELECT status FROM stripe_events WHERE event_id=?', (event_id,)).fetchone()
        if existing and existing['status'] == 'processed':
            return {'received': True, 'duplicate': True, 'event_id': event_id}
        c.execute(
            '''INSERT INTO stripe_events(event_id, event_type, received_at, processed_at, status, error)
               VALUES(?,?,?,NULL,'processing',NULL)
               ON CONFLICT(event_id) DO UPDATE SET status='processing', error=NULL''',
            (event_id, event_type, now),
        )

    try:
        _handle_event(path, event_type, data_obj)
    except Exception as exc:
        with closing(connect(path)) as c, c:
            c.execute(
                "UPDATE stripe_events SET status='failed', error=? WHERE event_id=?",
                (str(exc)[:300], event_id),
            )
        raise HTTPException(500, 'Webhook processing failed')

    with closing(connect(path)) as c, c:
        c.execute(
            "UPDATE stripe_events SET status='processed', processed_at=? WHERE event_id=?",
            (_utc_now(), event_id),
        )
    return {'received': True, 'duplicate': False, 'event_id': event_id, 'event_type': event_type}
