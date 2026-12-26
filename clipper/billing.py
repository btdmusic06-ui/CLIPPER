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
    c = sqlite3.connect(path, timeout=30.0)
    c.row_factory = sqlite3.Row
    try:
        c.execute('PRAGMA journal_mode=WAL')
    except Exception:
        pass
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
    c.execute(
        '''CREATE TABLE IF NOT EXISTS plan_configs (
            plan_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            monthly_price_cents INTEGER NOT NULL,
            annual_price_cents INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'eur',
            minutes_allowance INTEGER NOT NULL,
            storage_quota_gb INTEGER NOT NULL,
            max_resolution TEXT NOT NULL,
            watermark_free INTEGER NOT NULL DEFAULT 1,
            max_team_seats INTEGER NOT NULL DEFAULT 1,
            api_rate_limit INTEGER NOT NULL DEFAULT 0,
            features_json TEXT NOT NULL,
            stripe_price_month TEXT,
            stripe_price_year TEXT,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS credit_packs (
            pack_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            minutes INTEGER NOT NULL,
            price_cents INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'eur',
            stripe_price_id TEXT,
            active INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS credit_transactions (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            project_id TEXT,
            delta INTEGER NOT NULL,
            balance_after INTEGER NOT NULL,
            tx_type TEXT NOT NULL,
            description TEXT NOT NULL,
            stripe_payment_intent_id TEXT,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_credit_tx_account ON credit_transactions(account_id, created_at DESC)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS invoices (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            stripe_invoice_id TEXT UNIQUE,
            amount_cents INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'eur',
            status TEXT NOT NULL,
            hosted_invoice_url TEXT,
            invoice_pdf TEXT,
            description TEXT,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_invoices_account ON invoices(account_id, created_at DESC)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            project_id TEXT,
            read_at TEXT,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_notifications_account ON notifications(account_id, created_at DESC)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS feature_flags (
            flag_key TEXT PRIMARY KEY,
            enabled INTEGER NOT NULL DEFAULT 1,
            description TEXT,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS support_tickets (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            email TEXT NOT NULL,
            subject TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            admin_reply TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS exports (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            project_id TEXT NOT NULL,
            revision TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'auto_edit',
            aspect_ratio TEXT,
            resolution TEXT,
            encoder TEXT,
            duration_seconds REAL,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            effects_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_exports_account ON exports(account_id, created_at DESC)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS editing_templates (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            aspect_ratio TEXT NOT NULL DEFAULT '9:16',
            prompt_preset TEXT NOT NULL DEFAULT '',
            brand_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )

    import json as _json
    now = _utc_now()
    default_storage = {'free': 2, 'starter': 25, 'pro': 100, 'business': 500}
    for item in PLAN_CATALOG:
        pid = item['id']
        ent = auth.PLAN_ENTITLEMENTS[pid]
        c.execute(
            '''INSERT OR IGNORE INTO plan_configs
               (plan_id, name, monthly_price_cents, annual_price_cents, currency, minutes_allowance,
                storage_quota_gb, max_resolution, watermark_free, max_team_seats, api_rate_limit,
                features_json, stripe_price_month, stripe_price_year, updated_at)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,?)''',
            (
                pid,
                item['name'],
                int(item['monthly_price_usd']) * 100,
                int(item['annual_price_usd']) * 100,
                'eur',
                int(ent['minutes']),
                default_storage.get(pid, 2),
                str(ent['max_resolution']),
                1 if ent['watermark_free'] else 0,
                int(ent['max_team_seats']),
                int(ent['api_rate_limit']),
                _json.dumps(sorted(ent['features'])),
                now,
            ),
        )
    for pack_id, name, minutes, price_cents in (
        ('pack_100', '100 Extra Minutes', 100, 1200),
        ('pack_300', '300 Extra Minutes', 300, 2900),
        ('pack_1000', '1000 Extra Minutes', 1000, 7900),
    ):
        c.execute(
            '''INSERT OR IGNORE INTO credit_packs(pack_id, name, minutes, price_cents, currency, stripe_price_id, active, updated_at)
               VALUES(?,?,?,?,'eur',NULL,1,?)''',
            (pack_id, name, minutes, price_cents, now),
        )
    for fkey, enabled, desc in (
        ('auto_edit', 1, 'Enable natural-language AI Auto-Edit rendering'),
        ('url_import', 1, 'Allow authorized HTTP/video URL import'),
        ('credit_packs', 1, 'Allow one-time AI credit pack purchases'),
        ('public_signup', 1, 'Allow new user account registration'),
    ):
        c.execute(
            '''INSERT OR IGNORE INTO feature_flags(flag_key, enabled, description, updated_at)
               VALUES(?,?,?,?)''',
            (fkey, enabled, desc, now),
        )
    c.commit()
    return c


def _secret_key() -> str:
    return (os.environ.get('STRIPE_SECRET_KEY') or '').strip()


def _webhook_secret() -> str:
    return (os.environ.get('STRIPE_WEBHOOK_SECRET') or '').strip()


def _public_url() -> str:
    return (os.environ.get('CLIPPER_PUBLIC_URL') or 'http://localhost:3000').strip().rstrip('/')


def _price_id(plan: str, interval: str, path: Path | str | None = None) -> str:
    if path is not None:
        try:
            with closing(connect(path)) as c:
                col = 'stripe_price_month' if interval == 'month' else 'stripe_price_year'
                row = c.execute(f'SELECT {col} FROM plan_configs WHERE plan_id=?', (plan,)).fetchone()
                if row and row[0]:
                    return str(row[0]).strip()
        except Exception:
            pass
    env_name = PRICE_ENV_MAP.get((plan, interval))
    return (os.environ.get(env_name, '') if env_name else '').strip()


def _plan_from_price_id(price_id: str | None, path: Path | str | None = None) -> tuple[str, str] | None:
    if not price_id:
        return None
    if path is not None:
        try:
            with closing(connect(path)) as c:
                row = c.execute(
                    'SELECT plan_id, stripe_price_month, stripe_price_year FROM plan_configs '
                    'WHERE stripe_price_month=? OR stripe_price_year=?',
                    (price_id, price_id),
                ).fetchone()
                if row:
                    interval = 'year' if row['stripe_price_year'] == price_id else 'month'
                    return str(row['plan_id']), interval
        except Exception:
            pass
    for (plan, interval), env_name in PRICE_ENV_MAP.items():
        val = (os.environ.get(env_name) or '').strip()
        if val and val == price_id:
            return plan, interval
    return None


def get_plan_configs(path: Path | str) -> list[dict[str, Any]]:
    import json as _json
    order = {'free': 0, 'starter': 1, 'pro': 2, 'business': 3}
    with closing(connect(path)) as c:
        rows = c.execute('SELECT * FROM plan_configs').fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d['watermark_free'] = bool(d['watermark_free'])
        try:
            d['features'] = _json.loads(d.pop('features_json', '[]') or '[]')
        except Exception:
            d['features'] = []
        d['monthly_price_usd'] = round(int(d['monthly_price_cents']) / 100.0, 2)
        d['annual_price_usd'] = round(int(d['annual_price_cents']) / 100.0, 2)
        out.append(d)
    out.sort(key=lambda x: order.get(x['plan_id'], 99))
    return out


def update_plan_config(path: Path | str, plan_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
    import json as _json
    clean_id = (plan_id or '').strip().lower()
    if clean_id not in ('free', 'starter', 'pro', 'business'):
        raise ValueError('Invalid plan_id')
    allowed_fields = {
        'name', 'monthly_price_cents', 'annual_price_cents', 'currency',
        'minutes_allowance', 'storage_quota_gb', 'max_resolution',
        'watermark_free', 'max_team_seats', 'api_rate_limit',
        'stripe_price_month', 'stripe_price_year',
    }
    sets: list[str] = []
    params: list[Any] = []
    for k, v in updates.items():
        if k == 'features' and isinstance(v, list):
            sets.append('features_json=?')
            params.append(_json.dumps([str(x) for x in v]))
        elif k in allowed_fields:
            if k == 'watermark_free':
                v = 1 if v else 0
            sets.append(f'{k}=?')
            params.append(v)
    if not sets:
        return next((p for p in get_plan_configs(path) if p['plan_id'] == clean_id), None)
    sets.append('updated_at=?')
    params.append(_utc_now())
    params.append(clean_id)
    with closing(connect(path)) as c, c:
        c.execute(f"UPDATE plan_configs SET {', '.join(sets)} WHERE plan_id=?", params)
    return next((p for p in get_plan_configs(path) if p['plan_id'] == clean_id), None)


def get_credit_packs(path: Path | str, *, active_only: bool = True) -> list[dict[str, Any]]:
    sql = 'SELECT * FROM credit_packs' + (' WHERE active=1' if active_only else '') + ' ORDER BY minutes ASC'
    with closing(connect(path)) as c:
        rows = c.execute(sql).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d['active'] = bool(d['active'])
        d['price_usd'] = round(int(d['price_cents']) / 100.0, 2)
        out.append(d)
    return out


def get_feature_flags(path: Path | str) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute('SELECT * FROM feature_flags ORDER BY flag_key ASC').fetchall()
    return [{'flag_key': r['flag_key'], 'enabled': bool(r['enabled']), 'description': r['description'] or '', 'updated_at': r['updated_at']} for r in rows]


def is_feature_flag_enabled(path: Path | str, flag_key: str, default: bool = True) -> bool:
    with closing(connect(path)) as c:
        row = c.execute('SELECT enabled FROM feature_flags WHERE flag_key=?', (flag_key,)).fetchone()
    return bool(row['enabled']) if row else default


def set_feature_flag(path: Path | str, flag_key: str, enabled: bool, description: str | None = None) -> dict[str, Any]:
    now = _utc_now()
    with closing(connect(path)) as c, c:
        existing = c.execute('SELECT description FROM feature_flags WHERE flag_key=?', (flag_key,)).fetchone()
        desc = description if description is not None else (existing['description'] if existing else '')
        c.execute(
            '''INSERT INTO feature_flags(flag_key, enabled, description, updated_at)
               VALUES(?,?,?,?)
               ON CONFLICT(flag_key) DO UPDATE SET enabled=excluded.enabled, description=excluded.description, updated_at=excluded.updated_at''',
            (flag_key, 1 if enabled else 0, desc, now),
        )
    return {'flag_key': flag_key, 'enabled': bool(enabled), 'description': desc, 'updated_at': now}


def record_credit_tx(
    path: Path | str,
    account_id: str,
    delta: int,
    tx_type: str,
    description: str,
    *,
    project_id: str | None = None,
    stripe_payment_intent_id: str | None = None,
) -> dict[str, Any]:
    acct = accounts.account(path, account_id)
    balance_after = int(acct['remaining']) if acct else 0
    tx_id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO credit_transactions(id, account_id, project_id, delta, balance_after, tx_type, description, stripe_payment_intent_id, created_at)
               VALUES(?,?,?,?,?,?,?,?,?)''',
            (tx_id, account_id, project_id, int(delta), balance_after, tx_type, description[:300], stripe_payment_intent_id, now),
        )
    return {'id': tx_id, 'delta': int(delta), 'balance_after': balance_after, 'tx_type': tx_type, 'created_at': now}


def list_credit_transactions(path: Path | str, account_id: str, limit: int = 50) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM credit_transactions WHERE account_id=? ORDER BY created_at DESC LIMIT ?',
            (account_id, max(1, min(200, int(limit)))),
        ).fetchall()
    return [dict(r) for r in rows]


def upsert_invoice(
    path: Path | str,
    account_id: str,
    *,
    stripe_invoice_id: str | None,
    amount_cents: int,
    currency: str = 'eur',
    status: str = 'paid',
    hosted_invoice_url: str | None = None,
    invoice_pdf: str | None = None,
    description: str = '',
) -> None:
    now = _utc_now()
    inv_id = uuid.uuid4().hex
    with closing(connect(path)) as c, c:
        if stripe_invoice_id:
            c.execute(
                '''INSERT INTO invoices(id, account_id, stripe_invoice_id, amount_cents, currency, status, hosted_invoice_url, invoice_pdf, description, created_at)
                   VALUES(?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(stripe_invoice_id) DO UPDATE SET status=excluded.status,
                     amount_cents=excluded.amount_cents, hosted_invoice_url=COALESCE(excluded.hosted_invoice_url, invoices.hosted_invoice_url),
                     invoice_pdf=COALESCE(excluded.invoice_pdf, invoices.invoice_pdf)''',
                (inv_id, account_id, stripe_invoice_id, int(amount_cents or 0), (currency or 'eur').lower(), status, hosted_invoice_url, invoice_pdf, description[:240], now),
            )
        else:
            c.execute(
                '''INSERT INTO invoices(id, account_id, stripe_invoice_id, amount_cents, currency, status, hosted_invoice_url, invoice_pdf, description, created_at)
                   VALUES(?,?,NULL,?,?,?,?,?,?,?)''',
                (inv_id, account_id, int(amount_cents or 0), (currency or 'eur').lower(), status, hosted_invoice_url, invoice_pdf, description[:240], now),
            )


def list_invoices(path: Path | str, account_id: str, limit: int = 50) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM invoices WHERE account_id=? ORDER BY created_at DESC LIMIT ?',
            (account_id, max(1, min(100, int(limit)))),
        ).fetchall()
    return [dict(r) for r in rows]


def create_notification(
    path: Path | str,
    account_id: str,
    kind: str,
    title: str,
    body: str,
    *,
    project_id: str | None = None,
) -> dict[str, Any]:
    nid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO notifications(id, account_id, kind, title, body, project_id, read_at, created_at) VALUES(?,?,?,?,?,?,NULL,?)',
            (nid, account_id, kind, title[:160], body[:500], project_id, now),
        )
    return {'id': nid, 'kind': kind, 'title': title[:160], 'body': body[:500], 'project_id': project_id, 'read_at': None, 'created_at': now}


def list_notifications(path: Path | str, account_id: str, limit: int = 40) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM notifications WHERE account_id=? ORDER BY created_at DESC LIMIT ?',
            (account_id, max(1, min(100, int(limit)))),
        ).fetchall()
    return [dict(r) for r in rows]


def mark_notification_read(path: Path | str, account_id: str, notification_id: str) -> bool:
    with closing(connect(path)) as c, c:
        cur = c.execute(
            'UPDATE notifications SET read_at=? WHERE id=? AND account_id=?',
            (_utc_now(), notification_id, account_id),
        )
        return cur.rowcount == 1


def mark_all_notifications_read(path: Path | str, account_id: str) -> int:
    with closing(connect(path)) as c, c:
        cur = c.execute(
            'UPDATE notifications SET read_at=? WHERE account_id=? AND read_at IS NULL',
            (_utc_now(), account_id),
        )
        return cur.rowcount


def record_export(
    path: Path | str,
    account_id: str,
    project_id: str,
    revision: str,
    *,
    kind: str = 'auto_edit',
    aspect_ratio: str | None = None,
    resolution: str | None = None,
    encoder: str | None = None,
    duration_seconds: float | None = None,
    size_bytes: int = 0,
    effects_applied: list[str] | None = None,
) -> dict[str, Any]:
    import json as _json
    eid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO exports(id, account_id, project_id, revision, kind, aspect_ratio, resolution, encoder, duration_seconds, size_bytes, effects_json, created_at)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
            (eid, account_id, project_id, revision, kind, aspect_ratio, resolution, encoder, duration_seconds, int(size_bytes), _json.dumps(effects_applied or []), now),
        )
    return {'id': eid, 'revision': revision, 'created_at': now}


def list_exports(path: Path | str, account_id: str, limit: int = 50) -> list[dict[str, Any]]:
    import json as _json
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM exports WHERE account_id=? ORDER BY created_at DESC LIMIT ?',
            (account_id, max(1, min(100, int(limit)))),
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        try:
            d['effects_applied'] = _json.loads(d.pop('effects_json', '[]') or '[]')
        except Exception:
            d['effects_applied'] = []
        d['download'] = f"/projects/{d['project_id']}/edits/{d['revision']}/download"
        out.append(d)
    return out


def create_support_ticket(path: Path | str, account_id: str, email: str, subject: str, message: str) -> dict[str, Any]:
    tid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            "INSERT INTO support_tickets(id, account_id, email, subject, message, status, admin_reply, created_at, updated_at) VALUES(?,?,?,?,?,'open',NULL,?,?)",
            (tid, account_id, email, subject.strip()[:160], message.strip()[:3000], now, now),
        )
    return {'id': tid, 'account_id': account_id, 'email': email, 'subject': subject.strip()[:160], 'message': message.strip()[:3000], 'status': 'open', 'admin_reply': None, 'created_at': now, 'updated_at': now}


def list_support_tickets(path: Path | str, *, account_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        if account_id:
            rows = c.execute('SELECT * FROM support_tickets WHERE account_id=? ORDER BY created_at DESC LIMIT ?', (account_id, max(1, min(200, int(limit))))).fetchall()
        else:
            rows = c.execute('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT ?', (max(1, min(200, int(limit))),)).fetchall()
    return [dict(r) for r in rows]


def update_support_ticket(path: Path | str, ticket_id: str, *, status: str | None = None, admin_reply: str | None = None) -> dict[str, Any] | None:
    sets = ['updated_at=?']
    params: list[Any] = [_utc_now()]
    if status is not None:
        if status not in ('open', 'in_progress', 'resolved', 'closed'):
            raise ValueError('Invalid ticket status')
        sets.append('status=?')
        params.append(status)
    if admin_reply is not None:
        sets.append('admin_reply=?')
        params.append(admin_reply.strip()[:3000])
    params.append(ticket_id)
    with closing(connect(path)) as c, c:
        cur = c.execute(f"UPDATE support_tickets SET {', '.join(sets)} WHERE id=?", params)
        if cur.rowcount == 0:
            return None
        row = c.execute('SELECT * FROM support_tickets WHERE id=?', (ticket_id,)).fetchone()
    return dict(row) if row else None


def billing_status(path: Path | str | None = None) -> dict[str, Any]:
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

    if accounts.free_mode():
        # Never market or enable purchases during free operation. Existing Stripe
        # linkage/portal and authenticated admin history remain intact.
        return {'configured': configured, 'mode': mode, 'webhook_configured': bool(wh),
                'free_mode': True, 'plans': [{'id': 'free', 'name': 'Free',
                'minutes': 0, 'monthly_price_usd': 0, 'annual_price_usd': 0,
                'checkout_enabled': False, 'entitlements': auth.entitlements_for_plan('free')}],
                'credit_packs': []}

    db_plans = {p['plan_id']: p for p in get_plan_configs(path)} if path is not None else {}
    packs = get_credit_packs(path) if path is not None else []
    plans_out: list[dict[str, Any]] = []
    for item in PLAN_CATALOG:
        pid = item['id']
        ent = auth.entitlements_for_plan(pid)
        cfg = db_plans.get(pid)
        monthly_usd = cfg['monthly_price_usd'] if cfg else item['monthly_price_usd']
        annual_usd = cfg['annual_price_usd'] if cfg else item['annual_price_usd']
        minutes = int(cfg['minutes_allowance']) if cfg else ent['minutes']
        if pid == 'free':
            plans_out.append({
                'id': pid,
                'name': cfg['name'] if cfg else item['name'],
                'minutes': minutes,
                'monthly_price_usd': 0,
                'annual_price_usd': 0,
                'checkout_enabled': False,
                'entitlements': {**ent, 'minutes': minutes},
            })
        else:
            has_month = bool(configured and _price_id(pid, 'month', path))
            has_year = bool(configured and _price_id(pid, 'year', path))
            plans_out.append({
                'id': pid,
                'name': cfg['name'] if cfg else item['name'],
                'minutes': minutes,
                'monthly_price_usd': monthly_usd,
                'annual_price_usd': annual_usd,
                'checkout_enabled': bool(has_month or has_year),
                'intervals': {'month': has_month, 'year': has_year},
                'entitlements': {**ent, 'minutes': minutes},
            })

    return {
        'configured': configured,
        'mode': mode,
        'webhook_configured': bool(wh),
        'plans': plans_out,
        'credit_packs': packs,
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
    status = billing_status(path)
    return {
        'account': {
            'email': account['email'],
            'display_name': account.get('display_name', ''),
            'plan': accounts.normalize_plan(account.get('plan')),
            'role': account.get('role', 'user'),
            'used': account['used'],
            'allowance': account['allowance'],
            'extra_credits': account.get('extra_credits', 0),
            'remaining': account['remaining'],
            'allowance_period': account.get('allowance_period', accounts.allowance_period(account.get('plan'))),
            'unlimited': bool(account.get('unlimited') or accounts.is_admin_account(account)),
            'retention_days': account.get('retention_days', 90),
            'free_mode': accounts.free_mode(),
        },
        'entitlements': auth.entitlements_for_plan(account.get('plan'), is_admin=accounts.is_admin_account(account)),
        'subscription': sub,
        'billing_configured': status['configured'],
        'billing_mode': status['mode'],
        'portal_available': bool(status['configured'] and account.get('stripe_customer_id')),
        'usage_ledger': list_usage_ledger(path, account['id'], limit=20),
        'credit_packs': status.get('credit_packs', []),
        'credit_transactions': list_credit_transactions(path, account['id'], limit=20),
        'invoices': list_invoices(path, account['id'], limit=20),
    }


def create_checkout_session(path: Path | str, account: dict[str, Any], plan: str, interval: str = 'month') -> dict[str, Any]:
    if accounts.free_mode():
        raise HTTPException(403, detail={'code': 'free_mode', 'message': 'CLIPEX is free. Purchases are disabled.'})
    clean_plan = (plan or '').strip().lower()
    clean_interval = (interval or 'month').strip().lower()
    if clean_plan not in ('starter', 'pro', 'business') or clean_interval not in ('month', 'year'):
        raise HTTPException(422, 'Invalid plan or billing interval')

    key = _secret_key()
    price_id = _price_id(clean_plan, clean_interval, path)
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


def _extract_plan_interval(sub_obj: Any, path: Path | str | None = None) -> tuple[str, str]:
    items = _get_field(sub_obj, 'items')
    data_list = _get_field(items, 'data') if items else None
    if data_list and len(data_list) > 0:
        first = data_list[0]
        price = _get_field(first, 'price')
        price_id = _get_field(price, 'id')
        mapped = _plan_from_price_id(price_id, path)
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


def create_credit_pack_checkout(path: Path | str, account: dict[str, Any], pack_id: str, currency: str = 'eur') -> dict[str, Any]:
    if accounts.free_mode():
        raise HTTPException(403, detail={'code': 'free_mode', 'message': 'CLIPEX is free. Purchases are disabled.'})
    if not is_feature_flag_enabled(path, 'credit_packs', default=True):
        raise HTTPException(403, 'Credit pack purchases are currently disabled.')
    pack = next((p for p in get_credit_packs(path, active_only=True) if p['pack_id'] == pack_id), None)
    if not pack:
        raise HTTPException(404, 'Credit pack not found')
    key = _secret_key()
    if not key:
        raise HTTPException(
            status_code=503,
            detail={'error': 'billing_not_configured', 'detail': 'Stripe billing is not configured on this instance.'},
        )
    stripe.api_key = key
    customer_id = account.get('stripe_customer_id')
    if not customer_id:
        customer = stripe.Customer.create(email=account['email'], metadata={'account_id': account['id']})
        customer_id = customer['id'] if isinstance(customer, dict) else customer.id
        accounts.set_stripe_customer(path, account['id'], customer_id)

    base = _public_url()
    line_item: dict[str, Any]
    if pack.get('stripe_price_id'):
        line_item = {'price': pack['stripe_price_id'], 'quantity': 1}
    else:
        # Always the pack's own currency. `currency` from the client used to be honoured, which
        # let anyone pay the EUR price in a much weaker currency (7900 PHP centavos for 7900 EUR cents).
        # The argument is kept so old clients still work, but it is ignored.
        line_item = {
            'price_data': {
                'currency': (pack.get('currency') or 'eur').lower(),
                'unit_amount': int(pack['price_cents']),
                'product_data': {'name': f"CLIPPER — {pack['name']}"},
            },
            'quantity': 1,
        }
    session = stripe.checkout.Session.create(
        mode='payment',
        customer=customer_id,
        line_items=[line_item],
        client_reference_id=account['id'],
        metadata={
            'account_id': account['id'],
            'kind': 'credit_pack',
            'pack_id': pack['pack_id'],
            'minutes': str(pack['minutes']),
        },
        success_url=f'{base}/account/billing?credits=success&session_id={{CHECKOUT_SESSION_ID}}',
        cancel_url=f'{base}/account/billing?credits=canceled',
    )
    return {
        'url': session['url'] if isinstance(session, dict) else session.url,
        'session_id': session['id'] if isinstance(session, dict) else session.id,
    }


def _paid_credit_pack(path: Path | str, data_obj: Any, meta: Any) -> dict[str, Any] | None:
    """The credit pack a checkout session really paid for, or None.

    Credits are granted only when Stripe says the session is paid, and, for packs priced here
    (no Stripe price id), only when the amount and currency match the pack. The minutes come from
    the pack, never from the session metadata.
    """
    if str(_get_field(data_obj, 'payment_status') or '') != 'paid':
        return None  # e.g. bank transfers: credited on checkout.session.async_payment_succeeded
    pack_id = str(_get_field(meta, 'pack_id') or '')
    pack = next((p for p in get_credit_packs(path, active_only=False) if p['pack_id'] == pack_id), None)
    if not pack:
        return None
    if not pack.get('stripe_price_id'):
        currency = str(_get_field(data_obj, 'currency') or '').lower()
        amount = int(_get_field(data_obj, 'amount_total') or 0)
        if currency != str(pack.get('currency') or 'eur').lower() or amount < int(pack['price_cents']):
            return None
    return pack


def _handle_event(path: Path | str, event_type: str, data_obj: Any) -> None:
    if event_type in ('checkout.session.completed', 'checkout.session.async_payment_succeeded'):
        account_id = _resolve_account_id(path, data_obj)
        customer_id = str(_get_field(data_obj, 'customer') or '')
        if not account_id:
            return
        if customer_id:
            accounts.set_stripe_customer(path, account_id, customer_id)
        meta = _get_field(data_obj, 'metadata') or {}
        is_pack = _get_field(data_obj, 'mode') == 'payment' or _get_field(meta, 'kind') == 'credit_pack'
        if event_type == 'checkout.session.async_payment_succeeded' and not is_pack:
            return  # subscriptions are activated by checkout.session.completed
        if is_pack:
            pack = _paid_credit_pack(path, data_obj, meta)
            minutes = int(pack['minutes']) if pack else 0
            if minutes > 0:
                accounts.grant_extra_credits(path, account_id, minutes)
                record_credit_tx(
                    path,
                    account_id,
                    minutes,
                    'credit_pack_purchase',
                    f"Purchased {minutes} extra minutes ({_get_field(meta, 'pack_id') or 'pack'})",
                    stripe_payment_intent_id=str(_get_field(data_obj, 'payment_intent') or '') or None,
                )
                upsert_invoice(
                    path,
                    account_id,
                    stripe_invoice_id=str(_get_field(data_obj, 'id') or '') or None,
                    amount_cents=int(_get_field(data_obj, 'amount_total') or 0),
                    currency=str(_get_field(data_obj, 'currency') or 'eur'),
                    status='paid',
                    description=f"Credit pack: {minutes} extra minutes",
                )
                create_notification(
                    path,
                    account_id,
                    'billing',
                    'Credits added',
                    f'{minutes} extra AI processing minutes have been added to your balance.',
                )
            return
        if not customer_id:
            return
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
        create_notification(
            path,
            account_id,
            'billing',
            'Subscription activated',
            f'Your {plan.title()} plan is now active.',
        )
    elif event_type in ('customer.subscription.created', 'customer.subscription.updated'):
        account_id = _resolve_account_id(path, data_obj)
        customer_id = str(_get_field(data_obj, 'customer') or '')
        if not account_id or not customer_id:
            return
        accounts.set_stripe_customer(path, account_id, customer_id)
        plan, interval = _extract_plan_interval(data_obj, path)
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
        upsert_invoice(
            path,
            account_id,
            stripe_invoice_id=str(_get_field(data_obj, 'id') or '') or None,
            amount_cents=int(_get_field(data_obj, 'amount_due') or 0),
            currency=str(_get_field(data_obj, 'currency') or 'eur'),
            status='payment_failed',
            hosted_invoice_url=_get_field(data_obj, 'hosted_invoice_url'),
            invoice_pdf=_get_field(data_obj, 'invoice_pdf'),
            description='Subscription renewal payment failed',
        )
        create_notification(
            path,
            account_id,
            'warning',
            'Payment failed',
            'We could not process your latest subscription invoice. Please update your payment method.',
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
        upsert_invoice(
            path,
            account_id,
            stripe_invoice_id=str(_get_field(data_obj, 'id') or '') or None,
            amount_cents=int(_get_field(data_obj, 'amount_paid') or 0),
            currency=str(_get_field(data_obj, 'currency') or 'eur'),
            status='paid',
            hosted_invoice_url=_get_field(data_obj, 'hosted_invoice_url'),
            invoice_pdf=_get_field(data_obj, 'invoice_pdf'),
            description='Subscription invoice paid',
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
