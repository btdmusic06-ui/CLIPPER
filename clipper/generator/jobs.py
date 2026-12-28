"""SQLite job records and the offline generation queue."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(db_path: Path | str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA journal_mode=WAL')
    conn.execute(
        '''CREATE TABLE IF NOT EXISTS generation_jobs(
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            kind TEXT NOT NULL,
            status TEXT NOT NULL,
            stage TEXT,
            shot_index INTEGER DEFAULT 0,
            qa_retries INTEGER DEFAULT 0,
            project_id TEXT,
            mp4_path TEXT,
            workdir TEXT,
            qa_report TEXT,
            payload TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )
    conn.execute(
        '''CREATE TABLE IF NOT EXISTS generation_offline_queue(
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            owner TEXT NOT NULL,
            tool TEXT NOT NULL,
            payload TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL
        )'''
    )
    return conn


def create_job(db_path: Path | str, *, owner: str, kind: str, payload: dict[str, Any], status: str = 'queued', workdir: str | None = None) -> dict[str, Any]:
    job_id = uuid.uuid4().hex
    now = _now()
    with closing(connect(db_path)) as conn, conn:
        conn.execute(
            '''INSERT INTO generation_jobs(
                id, owner, kind, status, stage, shot_index, qa_retries, project_id, mp4_path, workdir, qa_report, payload, error, created_at, updated_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (job_id, owner, kind, status, 'queued', 0, 0, None, None, workdir, None, json.dumps(payload), None, now, now),
        )
    return get_job(db_path, job_id) or {'id': job_id, 'status': status}


def update_job(db_path: Path | str, job_id: str, **fields: Any) -> None:
    allowed = {'status', 'stage', 'shot_index', 'qa_retries', 'project_id', 'mp4_path', 'workdir', 'qa_report', 'error', 'payload'}
    sets = []
    values: list[Any] = []
    for key, value in fields.items():
        if key not in allowed:
            continue
        if key in ('qa_report', 'payload') and not isinstance(value, str):
            value = json.dumps(value)
        sets.append(f'{key}=?')
        values.append(value)
    if not sets:
        return
    sets.append('updated_at=?')
    values.append(_now())
    values.append(job_id)
    with closing(connect(db_path)) as conn, conn:
        conn.execute(f'UPDATE generation_jobs SET {", ".join(sets)} WHERE id=?', values)


def get_job(db_path: Path | str, job_id: str, owner: str | None = None) -> dict[str, Any] | None:
    with closing(connect(db_path)) as conn:
        row = conn.execute('SELECT * FROM generation_jobs WHERE id=?', (job_id,)).fetchone()
    if not row:
        return None
    item = dict(row)
    if owner and item.get('owner') != owner:
        return None
    for key in ('qa_report', 'payload'):
        raw = item.get(key)
        if isinstance(raw, str) and raw:
            try:
                item[key] = json.loads(raw)
            except json.JSONDecodeError:
                pass
    return item


def public_job(item: dict[str, Any]) -> dict[str, Any]:
    report = item.get('qa_report') if isinstance(item.get('qa_report'), dict) else {}
    return {
        'job_id': item['id'],
        'status': item.get('status'),
        'stage': item.get('stage'),
        'shot_index': item.get('shot_index') or 0,
        'qa_retries': item.get('qa_retries') or 0,
        'mp4_path': item.get('mp4_path'),
        'qa_report': report,
        'project_id': item.get('project_id'),
        'error': item.get('error'),
        'kind': item.get('kind'),
        'queued': item.get('status') in ('queued', 'engine_offline'),
    }


def enqueue_offline(db_path: Path | str, *, owner: str, tool: str, payload: dict[str, Any]) -> dict[str, Any]:
    job = create_job(db_path, owner=owner, kind=tool, payload=payload, status='engine_offline')
    with closing(connect(db_path)) as conn, conn:
        conn.execute(
            'INSERT INTO generation_offline_queue(id, job_id, owner, tool, payload, status, created_at) VALUES(?,?,?,?,?,?,?)',
            (uuid.uuid4().hex, job['id'], owner, tool, json.dumps(payload), 'pending', _now()),
        )
    return {'status': 'engine_offline', 'queued': True, 'job_id': job['id'], 'project_id': None}


def pending_offline(db_path: Path | str) -> list[dict[str, Any]]:
    with closing(connect(db_path)) as conn:
        rows = conn.execute(
            "SELECT * FROM generation_offline_queue WHERE status='pending' ORDER BY created_at"
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        try:
            item['payload'] = json.loads(item['payload'])
        except json.JSONDecodeError:
            item['payload'] = {}
        items.append(item)
    return items


def mark_offline_picked(db_path: Path | str, queue_id: str) -> None:
    with closing(connect(db_path)) as conn, conn:
        conn.execute("UPDATE generation_offline_queue SET status='picked' WHERE id=?", (queue_id,))
