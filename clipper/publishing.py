"""Local publishing planner, background scheduler worker, webhook dispatcher, and export bundler."""
from __future__ import annotations

import io
import json
import re
import sqlite3
import threading
import uuid
import zipfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Literal

from pydantic import BaseModel, Field

from clipper import api_keys, branding


class Plan(BaseModel):
    platform: Literal['tiktok', 'instagram', 'youtube', 'facebook', 'linkedin', 'x']
    caption: str = Field(max_length=2200)
    scheduled_at: datetime


def copy_suggestion(words):
    text = ' '.join(w['text'].strip() for w in words).strip()
    tags = list(dict.fromkeys(x.lower() for x in re.findall(r'\b[A-Za-z]{5,}\b', text)))[:5]
    return {'caption': text[:500], 'hashtags': ['#' + x for x in tags]}


def connect(path):
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        'CREATE TABLE IF NOT EXISTS publishing('
        'id TEXT PRIMARY KEY, project TEXT, clip INTEGER, platform TEXT, '
        'caption TEXT, scheduled_at TEXT, status TEXT, owner TEXT)'
    )
    cols = {r[1] for r in c.execute('PRAGMA table_info(publishing)')}
    if 'owner' not in cols:
        c.execute('ALTER TABLE publishing ADD COLUMN owner TEXT')
    if 'dispatched_at' not in cols:
        c.execute('ALTER TABLE publishing ADD COLUMN dispatched_at TEXT')
    if 'last_error' not in cols:
        c.execute('ALTER TABLE publishing ADD COLUMN last_error TEXT')
    c.commit()
    return c


def create(path, project, index, plan, owner=None):
    if plan.scheduled_at.tzinfo is None or plan.scheduled_at <= datetime.now(timezone.utc):
        raise ValueError('Future timezone-aware date required')
    id = uuid.uuid4().hex
    with closing(connect(path)) as c, c:
        c.execute(
            'INSERT INTO publishing(id,project,clip,platform,caption,scheduled_at,status,owner,dispatched_at,last_error) VALUES(?,?,?,?,?,?,?,?,NULL,NULL)',
            (id, project, index, plan.platform, plan.caption, plan.scheduled_at.astimezone(timezone.utc).isoformat(), 'planned', owner),
        )
    return id


def get_plan(path, plan_id: str, owner: str | None = None) -> dict[str, Any] | None:
    with closing(connect(path)) as c:
        if owner is None:
            r = c.execute('SELECT * FROM publishing WHERE id=?', (plan_id,)).fetchone()
        else:
            r = c.execute('SELECT * FROM publishing WHERE id=? AND owner=?', (plan_id, owner)).fetchone()
    if not r:
        return None
    item = dict(r)
    if item['status'] == 'planned' and datetime.fromisoformat(item['scheduled_at']) <= datetime.now(timezone.utc):
        item['status'] = 'ready_manual'
    return item


def list_plans(path, owner=None):
    with closing(connect(path)) as c:
        if owner is None:
            rows = [dict(r) for r in c.execute('SELECT * FROM publishing ORDER BY scheduled_at')]
        else:
            rows = [dict(r) for r in c.execute('SELECT * FROM publishing WHERE owner=? ORDER BY scheduled_at', (owner,))]
    for r in rows:
        if r['status'] == 'planned' and datetime.fromisoformat(r['scheduled_at']) <= datetime.now(timezone.utc):
            r['status'] = 'ready_manual'
    return rows


def cancel(path, id, owner=None):
    with closing(connect(path)) as c, c:
        if owner is None:
            return c.execute("UPDATE publishing SET status='cancelled' WHERE id=? AND status='planned'", (id,)).rowcount == 1
        return c.execute("UPDATE publishing SET status='cancelled' WHERE id=? AND owner=? AND status='planned'", (id, owner)).rowcount == 1


def _dispatch_webhooks_for_plan(path, plan: dict[str, Any], event_names: tuple[str, ...]) -> list[dict[str, Any]]:
    owner = plan.get('owner')
    if not owner:
        return []
    payload = {
        'plan_id': plan['id'],
        'project_id': plan['project'],
        'clip_index': plan['clip'],
        'platform': plan['platform'],
        'caption': plan['caption'],
        'scheduled_at': plan['scheduled_at'],
        'status': plan['status'],
    }
    deliveries: list[dict[str, Any]] = []
    with closing(api_keys.connect(path)) as c:
        rows = c.execute(
            'SELECT id, owner, url, secret, events, enabled FROM webhooks WHERE owner=? AND enabled=1',
            (owner,),
        ).fetchall()
    for r in rows:
        events = json.loads(r['events'])
        matched = next((ev for ev in event_names if ev in events or '*' in events), None)
        if matched:
            wh = {
                'id': r['id'],
                'owner': r['owner'],
                'url': r['url'],
                'secret': r['secret'],
                'events': events,
                'enabled': True,
            }
            deliveries.append(api_keys.deliver_webhook(path, wh, matched, payload))
    return deliveries


def dispatch_now(path, plan_id: str, owner: str) -> dict[str, Any] | None:
    """Mark a planned/ready post dispatched and deliver signed webhook payloads to subscribed account webhooks."""
    now = datetime.now(timezone.utc).isoformat()
    with closing(connect(path)) as c, c:
        r = c.execute('SELECT * FROM publishing WHERE id=? AND owner=?', (plan_id, owner)).fetchone()
        if not r:
            return None
        if r['status'] == 'cancelled':
            raise ValueError('Cannot dispatch a cancelled post')
        c.execute(
            "UPDATE publishing SET status='dispatched', dispatched_at=?, last_error=NULL WHERE id=? AND owner=?",
            (now, plan_id, owner),
        )
        updated = dict(c.execute('SELECT * FROM publishing WHERE id=?', (plan_id,)).fetchone())
    deliveries = _dispatch_webhooks_for_plan(path, updated, ('publishing.dispatched', 'publishing.ready'))
    return {
        'plan': updated,
        'webhook_deliveries': deliveries,
        'dispatched_count': len(deliveries),
    }


def sweep_due_plans(path) -> list[dict[str, Any]]:
    """Idempotently transition due planned posts to ready_manual and dispatch publishing.ready webhooks."""
    now = datetime.now(timezone.utc)
    due: list[dict[str, Any]] = []
    with closing(connect(path)) as c, c:
        rows = c.execute("SELECT * FROM publishing WHERE status='planned'").fetchall()
        for r in rows:
            if datetime.fromisoformat(r['scheduled_at']) <= now:
                c.execute(
                    "UPDATE publishing SET status='ready_manual', dispatched_at=? WHERE id=? AND status='planned'",
                    (now.isoformat(), r['id']),
                )
                item = dict(r)
                item['status'] = 'ready_manual'
                item['dispatched_at'] = now.isoformat()
                due.append(item)
    results = []
    for item in due:
        deliveries = _dispatch_webhooks_for_plan(path, item, ('publishing.ready', 'publishing.dispatched'))
        results.append({'plan_id': item['id'], 'deliveries': deliveries})
    return results


_WORKER_LOCK = threading.Lock()
_WORKER_STOP: threading.Event | None = None
_WORKER_THREAD: threading.Thread | None = None


def start_scheduler_worker(db_path_fn: Callable[[], Path | str], *, poll_interval: float = 5.0) -> None:
    global _WORKER_STOP, _WORKER_THREAD
    with _WORKER_LOCK:
        if _WORKER_THREAD is not None and _WORKER_THREAD.is_alive():
            return
        stop = threading.Event()
        _WORKER_STOP = stop

        def _loop() -> None:
            while not stop.wait(max(0.05, float(poll_interval))):
                try:
                    p = Path(db_path_fn())
                    if p.is_file():
                        sweep_due_plans(p)
                except Exception:
                    pass

        th = threading.Thread(target=_loop, name='clipper-publishing-scheduler', daemon=True)
        _WORKER_THREAD = th
        th.start()


def stop_scheduler_worker(timeout: float = 2.0) -> None:
    global _WORKER_STOP, _WORKER_THREAD
    with _WORKER_LOCK:
        stop = _WORKER_STOP
        th = _WORKER_THREAD
        _WORKER_STOP = None
        _WORKER_THREAD = None
    if stop is not None:
        stop.set()
    if th is not None and th.is_alive():
        th.join(timeout=timeout)


def build_publishing_bundle(root: Path, plan: dict[str, Any], clip: dict[str, Any], segments: list[dict[str, Any]]) -> bytes:
    """Build a real downloadable .zip bundle with manifest.json, social_copy.json, captions.srt, and rendered clip MP4."""
    project_dir = root / plan['project']
    clip_idx = int(plan['clip'])

    # Prefer latest rendered edit revision for this clip, else default clip-{index}.mp4
    mp4_path: Path | None = None
    for rev_json in sorted(project_dir.glob('edit-*.json'), key=lambda f: f.stat().st_mtime, reverse=True):
        cand = rev_json.with_suffix('.mp4')
        if not cand.is_file():
            continue
        try:
            spec = json.loads(rev_json.read_text())
            if int(spec.get('index', 0)) == clip_idx:
                mp4_path = cand
                break
        except Exception:
            continue
    if mp4_path is None:
        base_mp4 = project_dir / f'clip-{clip_idx}.mp4'
        if base_mp4.is_file():
            mp4_path = base_mp4
    if mp4_path is None:
        raise FileNotFoundError(f'Rendered clip MP4 not found for clip {clip_idx}')

    copy_data = copy_suggestion(clip.get('words') or [])
    social_copy = {
        'platform': plan['platform'],
        'caption': plan['caption'],
        'suggested_caption': copy_data['caption'],
        'hashtags': copy_data['hashtags'],
        'scheduled_at': plan['scheduled_at'],
    }
    srt_text = branding.format_srt(segments)
    manifest = {
        'plan_id': plan['id'],
        'project_id': plan['project'],
        'clip_index': clip_idx,
        'platform': plan['platform'],
        'status': plan['status'],
        'scheduled_at': plan['scheduled_at'],
        'files': ['manifest.json', 'social_copy.json', 'captions.srt', f'clip-{clip_idx}.mp4'],
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('manifest.json', json.dumps(manifest, indent=2))
        zf.writestr('social_copy.json', json.dumps(social_copy, indent=2))
        zf.writestr('captions.srt', srt_text)
        zf.write(mp4_path, arcname=f'clip-{clip_idx}.mp4')
    return buf.getvalue()
