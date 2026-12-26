"""Local account registry, sessions, plan quotas, and Stripe customer linkage."""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone

PLANS = {
    'free': 120,
    'starter': 150,
    'pro': 500,
    'business': 1500,
    # Legacy aliases preserved for backward compatibility
    'creator': 150,
    'agency': 1500,
}
PLAN_ALIASES = {'creator': 'starter', 'agency': 'business'}
SESSION_TTL = 7 * 24 * 3600
RESET_TOKEN_TTL = 1800
VALID_ROLES = ('user', 'admin', 'owner')


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _utc_day() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def normalize_plan(plan: str | None) -> str:
    key = (plan or 'free').strip().lower()
    key = PLAN_ALIASES.get(key, key)
    return key if key in ('free', 'starter', 'pro', 'business') else 'free'


def allowance_period(plan: str | None) -> str:
    return 'day' if normalize_plan(plan) == 'free' else 'month'


# While CLIPEX is free (CLIPPER_FREE_MODE=1), every account gets this plan's features and limits.
# The stored plan and Stripe subscriptions are left as they are, so turning the switch off restores them.
FREE_MODE_PLAN = 'business'


def free_mode() -> bool:
    return os.environ.get('CLIPPER_FREE_MODE', '').strip().lower() in ('1', 'true', 'yes', 'on')


def entitlement_plan(plan: str | None) -> str:
    """The plan whose features and limits apply to an account with this stored plan."""
    return FREE_MODE_PLAN if free_mode() else normalize_plan(plan)


def _tracks_usage_date(period: str) -> bool:
    # Monthly usage normally resets when Stripe renews a subscription. Free mode has no
    # renewal, so it resets on the calendar month and needs the date of the last charge.
    return period == 'day' or free_mode()


def _usage_rolled(period: str, usage_date: str | None) -> bool:
    if not usage_date:
        return False
    today = _utc_day()
    if period == 'day':
        return usage_date != today
    if free_mode():
        return usage_date[:7] != today[:7]
    return False


def legacy_admin_emails_set() -> bool:
    """True when the retired CLIPPER_ADMIN_EMAILS setting is still configured (it grants nothing now)."""
    return bool(os.environ.get('CLIPPER_ADMIN_EMAILS', '').strip())


def _stored_role(acct: dict | sqlite3.Row | None) -> str:
    if not acct:
        return 'user'
    keys = set(acct.keys())
    role = (acct['role'] or 'user') if 'role' in keys else 'user'
    role = str(role).strip().lower()
    return role if role in VALID_ROLES else 'user'


def is_owner_account(acct: dict | sqlite3.Row | None) -> bool:
    """True only for the stored platform-owner role (granted by the local operator CLI)."""
    return _stored_role(acct) == 'owner'


def is_admin_account(acct: dict | sqlite3.Row | None) -> bool:
    """Administrator-level rights come only from the stored role (admin or platform owner).

    An email address alone never makes an account privileged: addresses are not verified, so
    whoever registered a listed address first would have become admin. Grant admin with
    `clipper-admin promote <email>` or owner with `clipper-admin owner <email>` on the machine
    that runs the engine. Owner accounts get every premium entitlement without a subscription.
    """
    return _stored_role(acct) in ('admin', 'owner')


def is_admin_id(path, account_id: str | None) -> bool:
    if not account_id:
        return False
    with closing(connect(path)) as c:
        r = c.execute('SELECT email, role FROM accounts WHERE id=?', (account_id,)).fetchone()
        return is_admin_account(r)


def quota_exceeded_message(info: dict, required_minutes: int) -> str:
    plan = normalize_plan(info.get('plan'))
    who = 'free CLIPEX' if free_mode() else f"plan '{plan}'"
    if allowance_period(entitlement_plan(plan)) == 'day':
        return (
            f"Daily allowance exceeded: {who} allows {info['allowance']} minutes/day, "
            f"{info['remaining']} remaining, {required_minutes} required"
        )
    return (
        f"Monthly allowance exceeded: {who} allows {info['allowance']} minutes, "
        f"{info['remaining']} remaining, {required_minutes} required"
    )


def _plan_allowance(c: sqlite3.Connection, canonical: str) -> int:
    try:
        has_cfg = c.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='plan_configs'"
        ).fetchone()
        if has_cfg:
            row = c.execute(
                'SELECT minutes_allowance FROM plan_configs WHERE plan_id=?',
                (canonical,),
            ).fetchone()
            if row and row[0] is not None:
                return int(row[0])
    except Exception:
        pass
    return PLANS.get(canonical, PLANS['free'])


def connect(path):
    c = sqlite3.connect(path, timeout=30.0)
    c.row_factory = sqlite3.Row
    try:
        c.execute('PRAGMA journal_mode=WAL')
    except Exception:
        pass
    c.execute('CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,plan TEXT,used INTEGER DEFAULT 0)')
    c.execute('CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL,expires INTEGER NOT NULL)')
    c.execute(
        'CREATE TABLE IF NOT EXISTS password_reset_tokens('
        'token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER DEFAULT 0)'
    )
    cols = {r[1] for r in c.execute('PRAGMA table_info(accounts)')}
    migrations = [
        ('display_name', "TEXT DEFAULT ''"),
        ('stripe_customer_id', 'TEXT'),
        ('created_at', 'TEXT'),
        ('updated_at', 'TEXT'),
        ('period_start', 'INTEGER'),
        ('period_end', 'INTEGER'),
        ('role', "TEXT DEFAULT 'user'"),
        ('extra_credits', 'INTEGER DEFAULT 0'),
        ('retention_days', 'INTEGER DEFAULT 90'),
        ('last_active_at', 'TEXT'),
        ('usage_date', 'TEXT'),
    ]
    for col, col_def in migrations:
        if col not in cols:
            c.execute(f'ALTER TABLE accounts ADD COLUMN {col} {col_def}')
    c.execute('CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account)')
    c.execute('CREATE INDEX IF NOT EXISTS idx_reset_tokens_account ON password_reset_tokens(account_id)')
    c.execute(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_stripe_customer '
        'ON accounts(stripe_customer_id) WHERE stripe_customer_id IS NOT NULL'
    )
    c.commit()
    return c


def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def _format_account(r, c: sqlite3.Connection | None = None) -> dict:
    keys = set(r.keys())
    raw_plan = r['plan'] or 'free'
    canonical = normalize_plan(raw_plan)
    limits_plan = entitlement_plan(raw_plan)
    base_allowance = _plan_allowance(c, limits_plan) if c is not None else PLANS.get(limits_plan, PLANS['free'])
    extra_credits = int(r['extra_credits'] or 0) if 'extra_credits' in keys else 0
    total_allowance = base_allowance + extra_credits
    is_admin = is_admin_account(r)
    role_val = _stored_role(r)
    period = allowance_period(limits_plan)
    used = int(r['used'] or 0)
    usage_date = r['usage_date'] if 'usage_date' in keys else None
    if not is_admin and not free_mode() and _usage_rolled(period, usage_date):
        used = 0
    return {
        'id': r['id'],
        'email': r['email'],
        'display_name': r['display_name'] or '',
        'plan': canonical,
        'used': used,
        'allowance': total_allowance,
        'base_allowance': base_allowance,
        'extra_credits': extra_credits,
        'remaining': max(0, total_allowance - used),
        'allowance_period': period,
        'free_mode': free_mode(),
        'unlimited': is_admin,
        'role': role_val,
        'retention_days': int(r['retention_days'] or 90) if 'retention_days' in keys else 90,
        'last_active_at': r['last_active_at'] if 'last_active_at' in keys else None,
        'stripe_customer_id': r['stripe_customer_id'],
        'period_start': r['period_start'],
        'period_end': r['period_end'],
    }


def register(path, email, password, display_name: str = ''):
    email = email.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email) or len(email) > 254 or not 12 <= len(password) <= 128:
        raise ValueError('Invalid email or password length')
    clean_name = (display_name or '').strip()[:80]
    role = 'user'
    salt = secrets.token_hex(16)
    id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO accounts(id,email,password,plan,used,display_name,role,extra_credits,retention_days,last_active_at,created_at,updated_at) '
            'VALUES(?,?,?,?,0,?,?,0,90,?,?,?)',
            (id, email, salt + ':' + digest(password, salt), 'free', clean_name, role, now, now, now),
        )
    return id


def verify(path, email, password):
    if len(password) > 128:
        return None
    with closing(connect(path)) as c, c:
        r = c.execute('SELECT * FROM accounts WHERE email=?', (email.strip().lower(),)).fetchone()
        if not r:
            return None
        salt, stored = r['password'].split(':')
        if not hmac.compare_digest(stored, digest(password, salt)):
            return None
        c.execute('UPDATE accounts SET last_active_at=? WHERE id=?', (_utc_now(), r['id']))
        return r['id']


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
        r = c.execute('SELECT email,role,plan,used,extra_credits,usage_date FROM accounts WHERE id=?', (id,)).fetchone()
        if not r:
            return False
        # Free operation must not consume or reset historical paid usage or credits.
        if free_mode():
            return True
        if is_admin_account(r):
            c.execute('UPDATE accounts SET used=used+?, last_active_at=? WHERE id=?', (minutes, _utc_now(), id))
            return True
        limits_plan = entitlement_plan(r['plan'])
        period = allowance_period(limits_plan)
        today = _utc_day()
        current_used = int(r['used'] or 0)
        rolled = _usage_rolled(period, r['usage_date'])
        if rolled:
            current_used = 0
        allowance = _plan_allowance(c, limits_plan) + int(r['extra_credits'] or 0)
        if current_used + minutes > allowance:
            if rolled:
                c.execute('UPDATE accounts SET used=0, usage_date=? WHERE id=?', (today, id))
            return False
        if _tracks_usage_date(period):
            c.execute(
                'UPDATE accounts SET used=?, usage_date=?, last_active_at=? WHERE id=?',
                (current_used + minutes, today, _utc_now(), id),
            )
        else:
            c.execute('UPDATE accounts SET used=used+?, last_active_at=? WHERE id=?', (minutes, _utc_now(), id))
        return True


def refund(path, id, minutes):
    if type(minutes) != int or minutes <= 0:
        raise ValueError('Positive integer minutes required')
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        if free_mode():
            return c.execute('SELECT 1 FROM accounts WHERE id=?', (id,)).fetchone() is not None
        c.execute('UPDATE accounts SET used=MAX(0,used-?) WHERE id=?', (minutes, id))
        return c.total_changes > 0


def overview(path):
    with closing(connect(path)) as c:
        return [dict(r) for r in c.execute('SELECT id,email,display_name,plan,role,used,extra_credits,last_active_at,created_at FROM accounts ORDER BY email')]


def account(path, id):
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT id,email,display_name,plan,used,extra_credits,role,retention_days,last_active_at,stripe_customer_id,period_start,period_end,usage_date '
            'FROM accounts WHERE id=?',
            (id,),
        ).fetchone()
        if not r:
            return None
        return _format_account(r, c)


def set_role(path, account_id: str, role: str) -> dict | None:
    clean_role = (role or '').strip().lower()
    if clean_role not in VALID_ROLES:
        raise ValueError('Role must be user, admin, or owner')
    now = _utc_now()
    with closing(connect(path)) as c, c:
        cur = c.execute('UPDATE accounts SET role=?, updated_at=? WHERE id=?', (clean_role, now, account_id))
        if cur.rowcount == 0:
            return None
    return account(path, account_id)


def set_role_by_email(path, email: str, role: str) -> dict | None:
    """Set an existing account's role by its email. None when no account has that email."""
    with closing(connect(path)) as c:
        r = c.execute('SELECT id FROM accounts WHERE email=?', ((email or '').strip().lower(),)).fetchone()
    return set_role(path, r['id'], role) if r else None


def list_admin_emails(path) -> list[str]:
    with closing(connect(path)) as c:
        return [r['email'] for r in c.execute("SELECT email FROM accounts WHERE role='admin' ORDER BY email")]


def list_owner_emails(path) -> list[str]:
    with closing(connect(path)) as c:
        return [r['email'] for r in c.execute("SELECT email FROM accounts WHERE role='owner' ORDER BY email")]


def update_profile(path, account_id: str, *, display_name: str | None = None, retention_days: int | None = None) -> dict | None:
    updates: list[str] = []
    params: list[object] = []
    if display_name is not None:
        updates.append('display_name=?')
        params.append(display_name.strip()[:80])
    if retention_days is not None:
        if not isinstance(retention_days, int) or not 1 <= retention_days <= 3650:
            raise ValueError('Retention days must be between 1 and 3650')
        updates.append('retention_days=?')
        params.append(retention_days)
    if not updates:
        return account(path, account_id)
    updates.append('updated_at=?')
    params.append(_utc_now())
    params.append(account_id)
    with closing(connect(path)) as c, c:
        cur = c.execute(f"UPDATE accounts SET {', '.join(updates)} WHERE id=?", params)
        if cur.rowcount == 0:
            return None
    return account(path, account_id)


def grant_extra_credits(path, account_id: str, delta: int) -> dict | None:
    if not isinstance(delta, int) or delta == 0:
        raise ValueError('Non-zero integer credit delta required')
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT extra_credits FROM accounts WHERE id=?', (account_id,)).fetchone()
        if not row:
            return None
        new_extra = max(0, int(row['extra_credits'] or 0) + delta)
        c.execute('UPDATE accounts SET extra_credits=?, updated_at=? WHERE id=?', (new_extra, now, account_id))
    return account(path, account_id)


def create_password_reset(path, email: str, *, ttl: int = RESET_TOKEN_TTL) -> str | None:
    clean_email = (email or '').strip().lower()
    if not clean_email:
        return None
    now = int(time.time())
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT id FROM accounts WHERE email=?', (clean_email,)).fetchone()
        if not row:
            return None
        c.execute('DELETE FROM password_reset_tokens WHERE expires<=? OR used=1', (now,))
        raw_token = secrets.token_urlsafe(32)
        c.execute(
            'INSERT INTO password_reset_tokens(token_hash, account_id, expires, used) VALUES(?,?,?,0)',
            (_token_hash(raw_token), row['id'], now + ttl),
        )
        return raw_token


def consume_password_reset(path, token: str, new_password: str) -> str | None:
    if not token or not isinstance(token, str) or len(token) > 512:
        raise ValueError('Invalid reset token')
    if not isinstance(new_password, str) or not 12 <= len(new_password) <= 128:
        raise ValueError('Password must be between 12 and 128 characters')
    now = int(time.time())
    token_h = _token_hash(token)
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute(
            'SELECT account_id, expires, used FROM password_reset_tokens WHERE token_hash=?',
            (token_h,),
        ).fetchone()
        if not row or row['used'] or int(row['expires']) <= now:
            return None
        account_id = row['account_id']
        salt = secrets.token_hex(16)
        c.execute(
            'UPDATE accounts SET password=?, updated_at=? WHERE id=?',
            (salt + ':' + digest(new_password, salt), _utc_now(), account_id),
        )
        c.execute('UPDATE password_reset_tokens SET used=1 WHERE token_hash=?', (token_h,))
        c.execute('DELETE FROM sessions WHERE account=?', (account_id,))
        return account_id


def delete_account(path, account_id: str) -> bool:
    with closing(connect(path)) as c, c:
        c.execute('DELETE FROM sessions WHERE account=?', (account_id,))
        c.execute('DELETE FROM password_reset_tokens WHERE account_id=?', (account_id,))
        cur = c.execute('DELETE FROM accounts WHERE id=?', (account_id,))
        return cur.rowcount == 1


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
            'SELECT id,email,display_name,plan,used,extra_credits,role,retention_days,last_active_at,stripe_customer_id,period_start,period_end,usage_date '
            'FROM accounts WHERE stripe_customer_id=?',
            (customer_id,),
        ).fetchone()
        return _format_account(r, c) if r else None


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
            new_usage_date = _utc_day() if allowance_period(canonical) == 'day' else None
            c.execute(
                'UPDATE accounts SET plan=?, used=0, usage_date=?, period_start=?, period_end=?, updated_at=? WHERE id=?',
                (canonical, new_usage_date, new_ps, new_pe, now, account_id),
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
            'SELECT a.id,a.email,a.display_name,a.plan,a.used,a.extra_credits,a.role,a.retention_days,a.last_active_at,'
            'a.stripe_customer_id,a.period_start,a.period_end,a.usage_date,s.expires '
            'FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token_hash=?',
            (_token_hash(token),),
        ).fetchone()
        if not r or r['expires'] <= now:
            if r:
                c.execute('DELETE FROM sessions WHERE token_hash=?', (_token_hash(token),))
                c.commit()
            return None
        return _format_account(r, c)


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
