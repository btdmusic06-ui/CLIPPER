"""Durable persistent background job queue (Redis optional + SQLite WAL).

Supports:
- Subscription-based priority ordering (business > pro > starter > free)
- GPU concurrency semaphore (max 1 GPU job by default)
- Live progress percentages, step names, ETA estimation, timestamped logs
- Cooperative cancellation & automatic retries with backoff
- Restart recovery of interrupted running/queued jobs
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

LOG = logging.getLogger('uvicorn.error')

PLAN_PRIORITY = {
    'business': 100,
    'pro': 70,
    'starter': 40,
    'free': 10,
}

_GPU_SEMAPHORE = threading.BoundedSemaphore(max(1, int(os.environ.get('CLIPPER_MAX_GPU_JOBS') or 1)))
_REDIS_CHECK_CACHE: dict[str, Any] = {'url': '', 'ok': False, 'checked_at': 0.0}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _redis_url() -> str:
    return (os.environ.get('REDIS_URL') or '').strip()


def _redis_client():
    url = _redis_url()
    if not url:
        return None
    now = time.monotonic()
    if _REDIS_CHECK_CACHE['url'] == url and (now - _REDIS_CHECK_CACHE['checked_at']) < 15.0 and not _REDIS_CHECK_CACHE['ok']:
        return None
    try:
        import redis

        client = redis.Redis.from_url(url, socket_connect_timeout=1.0, socket_timeout=1.0, decode_responses=True)
        client.ping()
        _REDIS_CHECK_CACHE.update({'url': url, 'ok': True, 'checked_at': now})
        return client
    except Exception:
        _REDIS_CHECK_CACHE.update({'url': url, 'ok': False, 'checked_at': now})
        return None


def queue_status() -> dict[str, Any]:
    has_redis_url = bool(_redis_url())
    client = _redis_client() if has_redis_url else None
    redis_ok = client is not None
    return {
        'backend': 'redis' if redis_ok else 'sqlite-wal',
        'redis_configured': has_redis_url,
        'redis_connected': redis_ok,
        'max_gpu_jobs': max(1, int(os.environ.get('CLIPPER_MAX_GPU_JOBS') or 1)),
        'max_cpu_jobs': max(1, int(os.environ.get('CLIPPER_MAX_CPU_JOBS') or 2)),
    }


def priority_for_plan(plan: str | None) -> int:
    key = (plan or 'free').strip().lower()
    aliases = {'creator': 'starter', 'agency': 'business'}
    return PLAN_PRIORITY.get(aliases.get(key, key), 10)


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path, timeout=30.0)
    c.row_factory = sqlite3.Row
    try:
        c.execute('PRAGMA journal_mode=WAL')
    except Exception:
        pass
    c.execute(
        '''CREATE TABLE IF NOT EXISTS processing_jobs(
            id TEXT PRIMARY KEY,
            project_id TEXT,
            owner TEXT NOT NULL,
            job_type TEXT NOT NULL DEFAULT 'clip_project',
            priority INTEGER NOT NULL DEFAULT 10,
            status TEXT NOT NULL DEFAULT 'queued',
            progress_pct INTEGER NOT NULL DEFAULT 0,
            current_step TEXT NOT NULL DEFAULT 'queued',
            eta_seconds INTEGER,
            attempts INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 3,
            gpu_required INTEGER NOT NULL DEFAULT 1,
            payload_json TEXT NOT NULL DEFAULT '{}',
            logs_json TEXT NOT NULL DEFAULT '[]',
            error TEXT,
            started_at REAL,
            completed_at REAL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_pjobs_status_prio ON processing_jobs(status, priority DESC, created_at ASC)')
    c.execute('CREATE INDEX IF NOT EXISTS idx_pjobs_owner ON processing_jobs(owner, created_at DESC)')
    c.execute('CREATE INDEX IF NOT EXISTS idx_pjobs_project ON processing_jobs(project_id)')
    c.commit()
    return c


def _append_log(logs_json: str | None, message: str, step: str | None = None) -> str:
    try:
        logs = json.loads(logs_json or '[]')
        if not isinstance(logs, list):
            logs = []
    except Exception:
        logs = []
    logs.append({'ts': _utc_now(), 'step': step or '', 'message': str(message)[:500]})
    return json.dumps(logs[-120:])


def _format_job(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    try:
        d['logs'] = json.loads(d.pop('logs_json', '[]') or '[]')
    except Exception:
        d['logs'] = []
    try:
        d['payload'] = json.loads(d.pop('payload_json', '{}') or '{}')
    except Exception:
        d['payload'] = {}
    d['gpu_required'] = bool(d.get('gpu_required'))
    return d


def _publish_event(job_id: str, data: dict[str, Any]) -> None:
    client = _redis_client()
    if client is None:
        return
    try:
        client.publish('clipper:jobs:events', json.dumps({'job_id': job_id, **data}))
    except Exception:
        pass


def enqueue_job(
    path: Path | str,
    *,
    owner: str,
    project_id: str | None = None,
    job_type: str = 'clip_project',
    plan: str | None = 'free',
    gpu_required: bool = True,
    max_attempts: int = 3,
    payload: dict[str, Any] | None = None,
    job_id: str | None = None,
) -> dict[str, Any]:
    jid = job_id or uuid.uuid4().hex
    prio = priority_for_plan(plan)
    now = _utc_now()
    logs_json = _append_log('[]', f'Job queued (priority {prio}, plan {plan or "free"})', 'queued')
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO processing_jobs
               (id, project_id, owner, job_type, priority, status, progress_pct, current_step, eta_seconds,
                attempts, max_attempts, gpu_required, payload_json, logs_json, error, created_at, updated_at)
               VALUES(?,?,?,?,?,?,?,?,NULL,0,?,?,?,?,NULL,?,?)''',
            (
                jid,
                project_id,
                owner,
                job_type,
                prio,
                'queued',
                0,
                'queued',
                max(1, int(max_attempts)),
                1 if gpu_required else 0,
                json.dumps(payload or {}),
                logs_json,
                now,
                now,
            ),
        )
    client = _redis_client()
    if client is not None:
        try:
            score = -prio * 1_000_000_000_000 + time.time()
            client.zadd('clipper:jobs:queue', {jid: score})
        except Exception:
            pass
    _publish_event(jid, {'status': 'queued', 'progress_pct': 0, 'step': 'queued'})
    return get_job(path, jid) or {'id': jid, 'status': 'queued', 'priority': prio}


def get_job(path: Path | str, job_id: str) -> dict[str, Any] | None:
    with closing(connect(path)) as c:
        row = c.execute('SELECT * FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
    return _format_job(row) if row else None


def get_job_for_project(path: Path | str, project_id: str) -> dict[str, Any] | None:
    with closing(connect(path)) as c:
        row = c.execute(
            'SELECT * FROM processing_jobs WHERE project_id=? ORDER BY created_at DESC LIMIT 1',
            (project_id,),
        ).fetchone()
    return _format_job(row) if row else None


def list_jobs(
    path: Path | str,
    *,
    owner: str | None = None,
    status: str | None = None,
    job_type_prefix: str | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if owner:
        clauses.append('owner=?')
        params.append(owner)
    if status:
        clauses.append('status=?')
        params.append(status)
    if job_type_prefix:
        clauses.append('substr(job_type, 1, ?) = ?')
        params.extend([len(job_type_prefix), job_type_prefix])
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ''
    params.append(max(1, min(200, int(limit))))
    with closing(connect(path)) as c:
        rows = c.execute(
            f'SELECT * FROM processing_jobs {where} ORDER BY priority DESC, created_at DESC LIMIT ?',
            params,
        ).fetchall()
    return [_format_job(r) for r in rows]


def mark_running(path: Path | str, job_id: str, message: str = 'Worker started processing') -> None:
    now_ts = time.time()
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT attempts, logs_json FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return
        logs = _append_log(row['logs_json'], message, 'starting')
        c.execute(
            '''UPDATE processing_jobs
               SET status='running', attempts=attempts+1, progress_pct=MAX(progress_pct, 5),
                   current_step='starting', started_at=COALESCE(started_at, ?),
                   error=NULL, logs_json=?, updated_at=?
               WHERE id=? AND status!='canceled' ''',
            (now_ts, logs, now_iso, job_id),
        )
    _publish_event(job_id, {'status': 'running', 'step': 'starting', 'progress_pct': 5})


def update_progress(
    path: Path | str,
    job_id: str,
    *,
    progress_pct: int,
    step: str,
    message: str | None = None,
) -> None:
    pct = max(0, min(100, int(progress_pct)))
    now_ts = time.time()
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT status, started_at, logs_json FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row or row['status'] == 'canceled':
            return
        eta = None
        if row['started_at'] and 0 < pct < 100:
            elapsed = max(0.5, now_ts - float(row['started_at']))
            eta = int(round(elapsed * ((100 - pct) / pct)))
        logs = _append_log(row['logs_json'], message or f'Step: {step} ({pct}%)', step)
        c.execute(
            '''UPDATE processing_jobs
               SET progress_pct=?, current_step=?, eta_seconds=?, logs_json=?, updated_at=?
               WHERE id=?''',
            (pct, step, eta, logs, now_iso, job_id),
        )
    _publish_event(job_id, {'progress_pct': pct, 'step': step, 'eta_seconds': eta})


def mark_complete(path: Path | str, job_id: str, message: str = 'Completed successfully') -> None:
    now_ts = time.time()
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT logs_json FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return
        logs = _append_log(row['logs_json'], message, 'complete')
        c.execute(
            '''UPDATE processing_jobs
               SET status='complete', progress_pct=100, current_step='complete',
                   eta_seconds=0, completed_at=?, error=NULL, logs_json=?, updated_at=?
               WHERE id=? AND status!='canceled' ''',
            (now_ts, logs, now_iso, job_id),
        )
    client = _redis_client()
    if client is not None:
        try:
            client.zrem('clipper:jobs:queue', job_id)
        except Exception:
            pass
    _publish_event(job_id, {'status': 'complete', 'progress_pct': 100, 'step': 'complete'})


def mark_failed(path: Path | str, job_id: str, error_msg: str) -> None:
    now_ts = time.time()
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT logs_json, status FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row or row['status'] == 'canceled':
            return
        logs = _append_log(row['logs_json'], f'Failed: {error_msg}', 'failed')
        c.execute(
            '''UPDATE processing_jobs
               SET status='failed', current_step='failed', eta_seconds=NULL,
                   completed_at=?, error=?, logs_json=?, updated_at=?
               WHERE id=?''',
            (now_ts, str(error_msg)[:500], logs, now_iso, job_id),
        )
    client = _redis_client()
    if client is not None:
        try:
            client.zrem('clipper:jobs:queue', job_id)
        except Exception:
            pass
    _publish_event(job_id, {'status': 'failed', 'error': str(error_msg)[:500]})


def mark_needs_source(path: Path | str, job_id: str, message: str) -> None:
    """Pause an old blocked link import without deleting source or project data."""
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT status,logs_json FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row or row['status'] in ('complete', 'canceled'):
            return
        logs = _append_log(row['logs_json'], str(message)[:500], 'needs_source')
        c.execute(
            "UPDATE processing_jobs SET status='needs_source', current_step='needs_source', eta_seconds=NULL,"
            "error=?, logs_json=?, updated_at=? WHERE id=?",
            (str(message)[:500], logs, now_iso, job_id),
        )
    client = _redis_client()
    if client is not None:
        try:
            client.zrem('clipper:jobs:queue', job_id)
        except Exception:
            pass
    _publish_event(job_id, {'status': 'needs_source', 'error': str(message)[:500]})


def is_canceled(path: Path | str, job_id: str | None) -> bool:
    if not job_id:
        return False
    with closing(connect(path)) as c:
        row = c.execute('SELECT status FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
    return bool(row and row['status'] == 'canceled')


def cancel_job(path: Path | str, job_id: str, *, owner: str | None = None, is_admin: bool = False) -> dict[str, Any] | None:
    now_ts = time.time()
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        row = c.execute('SELECT * FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return None
        if owner and not is_admin and row['owner'] != owner:
            raise PermissionError('Access denied to job')
        if row['status'] in ('complete', 'canceled'):
            return _format_job(row)
        logs = _append_log(row['logs_json'], 'Job canceled by user/admin', 'canceled')
        c.execute(
            '''UPDATE processing_jobs
               SET status='canceled', current_step='canceled', eta_seconds=NULL,
                   completed_at=?, logs_json=?, updated_at=?
               WHERE id=?''',
            (now_ts, logs, now_iso, job_id),
        )
    client = _redis_client()
    if client is not None:
        try:
            client.zrem('clipper:jobs:queue', job_id)
        except Exception:
            pass
    return get_job(path, job_id)


class QueueCapacityError(RuntimeError):
    """The processing queue is full, independently of billing state."""


def require_free_clip_slot(c: sqlite3.Connection, owner: str) -> None:
    # The caller holds BEGIN IMMEDIATE; both imports and requeues use this table.
    total, owned = c.execute("SELECT COUNT(*), COALESCE(SUM(owner=?),0) FROM jobs WHERE status IN ('queued','processing')", (owner,)).fetchone()
    if total >= 16 or owned >= 2:
        raise QueueCapacityError('Processing queue is busy. Wait for a current project to finish or cancel it.')


def retry_job(path: Path | str, job_id: str, *, owner: str | None = None, is_admin: bool = False) -> dict[str, Any] | None:
    now_iso = _utc_now()
    with closing(connect(path)) as c, c:
        # Lock the state check and transition together, so only one caller dispatches.
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT * FROM processing_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return None
        if owner and not is_admin and row['owner'] != owner:
            raise PermissionError('Access denied to job')
        if row['status'] not in ('failed', 'canceled'):
            result = _format_job(row)
            result['_retry_queued'] = False
            return result
        from clipper import accounts
        if accounts.free_mode() and row['job_type'] == 'clip_project' and row['project_id']:
            if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
                project = c.execute('SELECT status,owner FROM jobs WHERE id=?', (row['project_id'],)).fetchone()
                if project and project['owner'] == row['owner'] and project['status'] not in ('queued','processing'):
                    require_free_clip_slot(c, row['owner'])
                    c.execute("UPDATE jobs SET status='queued', error=NULL WHERE id=?", (row['project_id'],))
        logs = _append_log(row['logs_json'], 'Job manually queued for retry', 'queued')
        c.execute(
            '''UPDATE processing_jobs
               SET status='queued', progress_pct=0, current_step='queued', eta_seconds=NULL,
                   error=NULL, started_at=NULL, completed_at=NULL, logs_json=?, updated_at=?
               WHERE id=?''',
            (logs, now_iso, job_id),
        )
        result = _format_job(c.execute('SELECT * FROM processing_jobs WHERE id=?', (job_id,)).fetchone())
        result['_retry_queued'] = True
        return result


def gpu_slot():
    """Context manager serializing heavy GPU workloads."""
    return _GPU_SEMAPHORE


def recover_interrupted_jobs(
    path: Path | str,
    submit_fn: Callable[[dict[str, Any]], None],
) -> list[str]:
    """Re-queue stale running/queued jobs in priority order after a server restart."""
    now_iso = _utc_now()
    recovered: list[dict[str, Any]] = []
    with closing(connect(path)) as c, c:
        rows = c.execute(
            "SELECT * FROM processing_jobs WHERE status IN ('queued','running') "
            "ORDER BY priority DESC, created_at ASC"
        ).fetchall()
        for r in rows:
            if r['status'] == 'running':
                logs = _append_log(r['logs_json'], 'Recovered after server restart', 'queued')
                c.execute(
                    "UPDATE processing_jobs SET status='queued', current_step='queued', logs_json=?, updated_at=? WHERE id=?",
                    (logs, now_iso, r['id']),
                )
            fresh = c.execute('SELECT * FROM processing_jobs WHERE id=?', (r['id'],)).fetchone()
            if fresh:
                recovered.append(_format_job(fresh))

    submitted_ids: list[str] = []
    for item in recovered:
        try:
            submit_fn(item)
            submitted_ids.append(item['id'])
        except Exception as exc:
            mark_failed(path, item['id'], f'Recovery failed: {str(exc)[:180]}')
    return submitted_ids


def delete_project_jobs(path: Path | str, project_id: str) -> None:
    with closing(connect(path)) as c, c:
        c.execute('DELETE FROM processing_jobs WHERE project_id=?', (project_id,))
