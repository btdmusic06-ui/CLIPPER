"""Role-protected administration service and audit log persistence."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from clipper import accounts, billing, queue_worker, storage, telemetry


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
        '''CREATE TABLE IF NOT EXISTS admin_audit_logs(
            id TEXT PRIMARY KEY,
            actor_id TEXT,
            action TEXT NOT NULL,
            target_user_id TEXT,
            resource_type TEXT,
            resource_id TEXT,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            ip_address TEXT,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC)')
    c.commit()
    return c


def log_admin_action(
    path: Path | str,
    actor_id: str | None,
    action: str,
    *,
    target_user_id: str | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    metadata: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> dict[str, Any]:
    lid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO admin_audit_logs(id, actor_id, action, target_user_id, resource_type, resource_id, metadata_json, ip_address, created_at)
               VALUES(?,?,?,?,?,?,?,?,?)''',
            (lid, actor_id, action, target_user_id, resource_type, resource_id, json.dumps(metadata or {}), ip_address, now),
        )
    return {'id': lid, 'action': action, 'created_at': now}


def list_audit_logs(path: Path | str, limit: int = 100) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?',
            (max(1, min(500, int(limit))),),
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        try:
            d['metadata'] = json.loads(d.pop('metadata_json', '{}') or '{}')
        except Exception:
            d['metadata'] = {}
        out.append(d)
    return out


def overview_stats(path: Path | str, root: Path) -> dict[str, Any]:
    billing.connect(path).close()
    accounts.connect(path).close()
    queue_worker.connect(path).close()
    storage.connect(path).close()

    with closing(sqlite3.connect(path, timeout=30.0)) as c:
        c.row_factory = sqlite3.Row
        total_users = int(c.execute('SELECT COUNT(*) FROM accounts').fetchone()[0])
        active_users_7d = int(
            c.execute(
                "SELECT COUNT(*) FROM accounts WHERE last_active_at IS NOT NULL AND datetime(last_active_at) >= datetime('now', '-7 days')"
            ).fetchone()[0]
        )
        total_projects = 0
        if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
            total_projects = int(c.execute('SELECT COUNT(*) FROM jobs').fetchone()[0])

        active_subs_rows = c.execute(
            "SELECT plan, billing_interval, COUNT(*) AS cnt FROM subscriptions WHERE status IN ('active','trialing') GROUP BY plan, billing_interval"
        ).fetchall()
        plan_map = {p['plan_id']: p for p in billing.get_plan_configs(path)}
        active_subs = 0
        mrr_cents = 0
        for row in active_subs_rows:
            cnt = int(row['cnt'])
            active_subs += cnt
            cfg = plan_map.get(row['plan'])
            if cfg:
                if row['billing_interval'] == 'year':
                    mrr_cents += int(round((int(cfg['annual_price_cents']) / 12.0) * cnt))
                else:
                    mrr_cents += int(cfg['monthly_price_cents']) * cnt

        paid_revenue_cents = int(
            c.execute("SELECT COALESCE(SUM(amount_cents), 0) FROM invoices WHERE status='paid'").fetchone()[0]
        )
        open_tickets = int(
            c.execute("SELECT COUNT(*) FROM support_tickets WHERE status IN ('open','in_progress')").fetchone()[0]
        )
        queue_counts = {
            r['status']: int(r['cnt'])
            for r in c.execute('SELECT status, COUNT(*) AS cnt FROM processing_jobs GROUP BY status').fetchall()
        }
        storage_bytes = int(
            c.execute('SELECT COALESCE(SUM(size_bytes), 0) FROM storage_objects').fetchone()[0]
        )

    return {
        'total_users': total_users,
        'active_users_7d': active_users_7d,
        'total_projects': total_projects,
        'active_subscriptions': active_subs,
        'estimated_mrr_usd': round(mrr_cents / 100.0, 2),
        'paid_revenue_usd': round(paid_revenue_cents / 100.0, 2),
        'open_support_tickets': open_tickets,
        'queue': {
            'queued': queue_counts.get('queued', 0),
            'running': queue_counts.get('running', 0),
            'complete': queue_counts.get('complete', 0),
            'failed': queue_counts.get('failed', 0),
            'canceled': queue_counts.get('canceled', 0),
        },
        'storage_used_bytes': storage_bytes,
        'system': telemetry.collect_system_telemetry(root, path),
    }


def revenue_report(path: Path | str) -> dict[str, Any]:
    billing.connect(path).close()
    with closing(sqlite3.connect(path, timeout=30.0)) as c:
        c.row_factory = sqlite3.Row
        subs = [
            dict(r)
            for r in c.execute(
                'SELECT s.*, a.email FROM subscriptions s LEFT JOIN accounts a ON a.id=s.account_id ORDER BY s.updated_at DESC LIMIT 100'
            ).fetchall()
        ]
        invs = [
            dict(r)
            for r in c.execute(
                'SELECT i.*, a.email FROM invoices i LEFT JOIN accounts a ON a.id=i.account_id ORDER BY i.created_at DESC LIMIT 100'
            ).fetchall()
        ]
        paid_total = int(
            c.execute("SELECT COALESCE(SUM(amount_cents), 0) FROM invoices WHERE status='paid'").fetchone()[0]
        )
        failed_total = int(
            c.execute("SELECT COUNT(*) FROM invoices WHERE status IN ('open','uncollectible','failed','payment_failed')").fetchone()[0]
        )
    return {
        'paid_revenue_usd': round(paid_total / 100.0, 2),
        'failed_invoice_count': failed_total,
        'active_subscriptions': sum(1 for s in subs if s.get('status') in ('active', 'trialing')),
        'subscriptions': subs,
        'invoices': invs,
    }


def list_users_admin(path: Path | str) -> list[dict[str, Any]]:
    accounts.connect(path).close()
    storage.connect(path).close()
    with closing(sqlite3.connect(path, timeout=30.0)) as c:
        c.row_factory = sqlite3.Row
        rows = c.execute(
            'SELECT a.id, a.email, a.display_name, a.plan, a.role, a.used, a.extra_credits, a.retention_days, '
            'a.last_active_at, a.created_at, '
            'COALESCE((SELECT SUM(size_bytes) FROM storage_objects s WHERE s.owner=a.id), 0) AS storage_bytes '
            'FROM accounts a ORDER BY a.created_at DESC'
        ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            canonical = accounts.normalize_plan(d['plan'])
            d['plan'] = canonical
            d['allowance'] = accounts._plan_allowance(c, canonical) + int(d.get('extra_credits') or 0)
            d['remaining'] = max(0, d['allowance'] - int(d.get('used') or 0))
            out.append(d)
    return out
