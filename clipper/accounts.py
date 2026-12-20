"""Local account registry, sessions, plan quotas, and Stripe customer linkage."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone

PLANS = {
    'free': 30,
    'starter': 150,
    'pro': 500,
    'business': 1500,
    # Legacy aliases preserved for backward compatibility
    'creator': 150,
    'agency': 1500,
}
PLAN_ALIASES = {'creator': 'starter', 'agency': 'business'}
SESSION_TTL = 7 * 24 * 3600


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_plan(plan: str | None) -> str:
    key = (plan or 'free').strip().lower()
    key = PLAN_ALIASES.get(key, key)
    return key if key in ('free', 'starter', 'pro', 'business') else 'free'


def connect(path):
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute('CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,plan TEXT,used INTEGER DEFAULT 0)')
    c.execute('CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL,expires INTEGER NOT NULL)')
    cols = {r[1] for r in c.execute('PRAGMA table_info(accounts)')}
    migrations = [
        ('display_name', "TEXT DEFAULT ''"),
        ('stripe_customer_id', 'TEXT'),
        ('created_at', 'TEXT'),
        ('updated_at', 'TEXT'),
        ('period_start', 'INTEGER'),
        ('period_end', 'INTEGER'),
    ]
    for col, col_def in migrations:
        if col not in cols:
            c.execute(f'ALTER TABLE accounts ADD COLUMN {col} {col_def}')
    c.execute('CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account)')
    c.execute(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_stripe_customer '
        'ON accounts(stripe_customer_id) WHERE stripe_customer_id IS NOT NULL'
    )
    c.commit()
    return c


def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def _format_account(r) -> dict:
    raw_plan = r['plan'] or 'free'
    canonical = normalize_plan(raw_plan)
    allowance = PLANS.get(canonical, PLANS['free'])
    return {
        'id': r['id'],
        'email': r['email'],
        'display_name': r['display_name'] or '',
        'plan': canonical,
        'used': int(r['used'] or 0),
        'allowance': allowance,
        'remaining': allowance - int(r['used'] or 0),
        'stripe_customer_id': r['stripe_customer_id'],
        'period_start': r['period_start'],
        'period_end': r['period_end'],
    }


def register(path, email, password, display_name: str = ''):
    email = email.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email) or len(email) > 254 or not 12 <= len(password) <= 128:
        raise ValueError('Invalid email or password length')
    clean_name = (display_name or '').strip()[:80]
    salt = secrets.token_hex(16)
    id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO accounts(id,email,password,plan,used,display_name,created_at,updated_at) VALUES(?,?,?,?,0,?,?,?)',
            (id, email, salt + ':' + digest(password, salt), 'free', clean_name, now, now),
        )
    return id


def verify(path, email, password):
    if len(password) > 128:
        return None
    with closing(connect(path)) as c:
        r = c.execute('SELECT * FROM accounts WHERE email=?', (email.strip().lower(),)).fetchone()
    if not r:
        return None
    salt, stored = r['password'].split(':')
    return r['id'] if hmac.compare_digest(stored, digest(password, salt)) else None


def verify_by_id(path, account_id: str, password: str) -> bool:
    if not password or len(password) > 128:
        return False
    with closing(connect(path)) as c:
        r = c.execute('SELECT password FROM accounts WHERE id=?', (account_id,)).fetchone()
    if not r:
        return False
    salt, stored = r['password'].split(':')
    return hmac.compare_digest(stored, digest(password, salt))


def update_password(path, account_id: str, new_password: str) -> bool:
    if not isinstance(new_password, str) or not 12 <= len(new_password) <= 128:
        raise ValueError('Password must be between 12 and 128 characters')
    salt = secrets.token_hex(16)
    now = _utc_now()
    with closing(connect(path)) as c, c:
        cur = c.execute(
            'UPDATE accounts SET password=?, updated_at=? WHERE id=?',
            (salt + ':' + digest(new_password, salt), now, account_id),
        )
        return cur.rowcount == 1


def charge(path, id, minutes):
    if type(minutes) != int or minutes <= 0:
        raise ValueError('Positive integer minutes required')
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        r = c.execute('SELECT plan,used FROM accounts WHERE id=?', (id,)).fetchone()
        if not r:
            return False
        allowance = PLANS.get(normalize_plan(r['plan']), PLANS['free'])
        if r['used'] + minutes > allowance:
            return False
        c.execute('UPDATE accounts SET used=used+? WHERE id=?', (minutes, id))
        return True


def refund(path, id, minutes):
    if type(minutes) != int or minutes <= 0:
        raise ValueError('Positive integer minutes required')
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('UPDATE accounts SET used=MAX(0,used-?) WHERE id=?', (minutes, id))
        return c.total_changes > 0


def overview(path):
    with closing(connect(path)) as c:
        return [dict(r) for r in c.execute('SELECT id,email,plan,used FROM accounts ORDER BY email')]


def account(path, id):
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT id,email,display_name,plan,used,stripe_customer_id,period_start,period_end FROM accounts WHERE id=?',
            (id,),
        ).fetchone()
    if not r:
        return None
    return _format_account(r)


def set_stripe_customer(path, account_id: str, customer_id: str) -> None:
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'UPDATE accounts SET stripe_customer_id=?, updated_at=? WHERE id=?',
            (customer_id, now, account_id),
        )


def find_by_stripe_customer(path, customer_id: str) -> dict | None:
    if not customer_id:
        return None
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT id,email,display_name,plan,used,stripe_customer_id,period_start,period_end FROM accounts WHERE stripe_customer_id=?',
            (customer_id,),
        ).fetchone()
    return _format_account(r) if r else None


def set_plan(
    path,
    account_id: str,
    plan: str,
    *,
    period_start: int | None = None,
    period_end: int | None = None,
    reset_usage: bool = False,
) -> dict | None:
    canonical = normalize_plan(plan)
    now = _utc_now()
    with closing(connect(path)) as c, c:
        r = c.execute('SELECT id, period_start, period_end FROM accounts WHERE id=?', (account_id,)).fetchone()
        if not r:
            return None
        new_ps = period_start if period_start is not None else r['period_start']
        new_pe = period_end if period_end is not None else r['period_end']
        if reset_usage:
            c.execute(
                'UPDATE accounts SET plan=?, used=0, period_start=?, period_end=?, updated_at=? WHERE id=?',
                (canonical, new_ps, new_pe, now, account_id),
            )
        else:
            c.execute(
                'UPDATE accounts SET plan=?, period_start=?, period_end=?, updated_at=? WHERE id=?',
                (canonical, new_ps, new_pe, now, account_id),
            )
    return account(path, account_id)


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(path, id, ttl=SESSION_TTL):
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with closing(connect(path)) as c, c:
        c.execute('DELETE FROM sessions WHERE expires<=?', (now,))
        c.execute('INSERT INTO sessions VALUES(?,?,?)', (_token_hash(token), id, now + ttl))
    return token


def session_account(path, token):
    if not token or not isinstance(token, str) or len(token) > 512:
        return None
    now = int(time.time())
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT a.id,a.email,a.display_name,a.plan,a.used,a.stripe_customer_id,a.period_start,a.period_end,s.expires '
            'FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token_hash=?',
            (_token_hash(token),),
        ).fetchone()
        if not r or r['expires'] <= now:
            if r:
                c.execute('DELETE FROM sessions WHERE token_hash=?', (_token_hash(token),))
                c.commit()
            return None
    return _format_account(r)


def revoke_session(path, token):
    if not token or not isinstance(token, str) or len(token) > 512:
        return False
    with closing(connect(path)) as c, c:
        return c.execute('DELETE FROM sessions WHERE token_hash=?', (_token_hash(token),)).rowcount == 1


def revoke_all_sessions(path, account_id: str, *, except_token: str | None = None) -> int:
    with closing(connect(path)) as c, c:
        if except_token:
            cur = c.execute(
                'DELETE FROM sessions WHERE account=? AND token_hash!=?',
                (account_id, _token_hash(except_token)),
            )
        else:
            cur = c.execute('DELETE FROM sessions WHERE account=?', (account_id,))
        return cur.rowcount
