"""SQLite FTS5 catalog and archive search across all projects owned by an account."""
from __future__ import annotations

import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS catalog_entries (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            project_id TEXT NOT NULL,
            clip_index INTEGER,
            entry_type TEXT NOT NULL,
            title TEXT NOT NULL,
            text TEXT NOT NULL,
            visual_tags TEXT NOT NULL,
            has_face INTEGER NOT NULL DEFAULT 0,
            start_sec REAL NOT NULL DEFAULT 0.0,
            end_sec REAL NOT NULL DEFAULT 0.0,
            updated_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE VIRTUAL TABLE IF NOT EXISTS catalog_index USING fts5(
            entry_id UNINDEXED,
            owner UNINDEXED,
            project_id UNINDEXED,
            title,
            text,
            visual_tags
        )'''
    )
    return c


def _sanitize_fts_query(q: str) -> str:
    tokens = re.findall(r'[A-Za-z0-9_]+', (q or '').strip())
    if not tokens:
        return ''
    return ' OR '.join(f'"{t}"*' for t in tokens[:12])


def index_project(db_path: Path | str, root: Path, project_id: str, owner: str) -> int:
    """Index a project's metadata, clips, transcript, and visual tags into SQLite FTS5."""
    pdir = root / project_id
    if not pdir.is_dir():
        return 0

    now = datetime.now(timezone.utc).isoformat()
    entries: list[dict[str, Any]] = []

    title = project_id
    meta_file = pdir / 'meta.json'
    if meta_file.is_file():
        try:
            meta = json.loads(meta_file.read_text())
            src_meta = meta.get('source') or {}
            title = src_meta.get('title') or meta.get('title') or title
        except Exception:
            pass
    req_file = pdir / 'request.json'
    req_query = ''
    if req_file.is_file():
        try:
            req = json.loads(req_file.read_text())
            req_query = req.get('query') or ''
            if req.get('source_meta') and req['source_meta'].get('title'):
                title = req['source_meta']['title']
        except Exception:
            pass

    visual_windows: list[dict[str, Any]] = []
    vis_file = pdir / 'visual_index.json'
    if vis_file.is_file():
        try:
            visual_windows = json.loads(vis_file.read_text()).get('windows') or []
        except Exception:
            visual_windows = []

    def _visual_for_range(start: float, end: float) -> tuple[list[str], bool]:
        tags: list[str] = []
        face = False
        for w in visual_windows:
            if float(w.get('end', 0)) >= start and float(w.get('start', 0)) <= end:
                for t in w.get('visual_tags') or []:
                    if t not in tags:
                        tags.append(t)
                if float(w.get('face_presence_ratio', 0)) > 0 or int(w.get('max_face_count', 0)) > 0:
                    face = True
        return tags, face

    # Index clips from manifest.json
    manifest_file = pdir / 'manifest.json'
    project_has_face = False
    project_tags: list[str] = []
    if manifest_file.is_file():
        try:
            clips = json.loads(manifest_file.read_text())
        except Exception:
            clips = []
        for idx, clip in enumerate(clips, 1):
            start = float(clip.get('start', 0.0))
            end = float(clip.get('end', 0.0))
            # Prefer custom caption override text if present
            cap_file = pdir / f'captions-{idx}.json'
            if cap_file.is_file():
                try:
                    segs = json.loads(cap_file.read_text()).get('segments') or []
                    text = ' '.join(str(s.get('text', '')).strip() for s in segs).strip()
                except Exception:
                    text = ' '.join(w.get('text', '').strip() for w in (clip.get('words') or [])).strip()
            else:
                text = ' '.join(w.get('text', '').strip() for w in (clip.get('words') or [])).strip()

            tags, vis_face = _visual_for_range(start, end)
            tracking = clip.get('tracking') or {}
            track_face = float(tracking.get('face_presence_ratio', 0) or 0) > 0 or int(tracking.get('faces_detected', 0) or 0) > 0
            has_face = vis_face or track_face
            if has_face and 'face' not in tags:
                tags.append('face')
            if has_face:
                project_has_face = True
            for t in tags:
                if t not in project_tags:
                    project_tags.append(t)

            reasons = ' '.join(str(r) for r in (clip.get('reasons') or []))
            clip_title = f'{title} — Clip {idx}'
            entries.append({
                'id': f'{project_id}:clip:{idx}',
                'owner': owner,
                'project_id': project_id,
                'clip_index': idx,
                'entry_type': 'clip',
                'title': clip_title,
                'text': f'{text} {reasons}'.strip(),
                'visual_tags': ' '.join(tags),
                'has_face': 1 if has_face else 0,
                'start_sec': start,
                'end_sec': end,
            })

    # Index transcript segments if available
    tfile = pdir / 'transcript.json'
    words: list[dict[str, Any]] = []
    if tfile.is_file():
        try:
            words = json.loads(tfile.read_text()).get('words') or []
        except Exception:
            words = []
    if words:
        chunk_size = 20
        for ci in range(0, len(words), chunk_size):
            chunk = words[ci:ci + chunk_size]
            start = float(chunk[0].get('start', 0.0))
            end = float(chunk[-1].get('end', start))
            text = ' '.join(w.get('text', '').strip() for w in chunk).strip()
            tags, vis_face = _visual_for_range(start, end)
            if vis_face:
                project_has_face = True
            entries.append({
                'id': f'{project_id}:transcript:{ci // chunk_size}',
                'owner': owner,
                'project_id': project_id,
                'clip_index': None,
                'entry_type': 'transcript',
                'title': title,
                'text': text,
                'visual_tags': ' '.join(tags),
                'has_face': 1 if vis_face else 0,
                'start_sec': start,
                'end_sec': end,
            })

    # Project-level entry
    entries.append({
        'id': f'{project_id}:project',
        'owner': owner,
        'project_id': project_id,
        'clip_index': None,
        'entry_type': 'project',
        'title': title,
        'text': req_query,
        'visual_tags': ' '.join(project_tags),
        'has_face': 1 if project_has_face else 0,
        'start_sec': 0.0,
        'end_sec': 0.0,
    })

    with closing(connect(db_path)) as c, c:
        # Index ownership is authoritative: a collaborator must never copy the
        # owner's private transcript into a separate account's archive.
        c.execute('BEGIN IMMEDIATE')
        if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
            return 0
        current = c.execute('SELECT owner FROM jobs WHERE id=?', (project_id,)).fetchone()
        if not current or not owner or current['owner'] != owner:
            return 0
        # Rebuild derived rows transactionally, including any old mis-owned rows.
        c.execute('DELETE FROM catalog_entries WHERE project_id=?', (project_id,))
        c.execute('DELETE FROM catalog_index WHERE project_id=?', (project_id,))
        for e in entries:
            c.execute(
                '''INSERT INTO catalog_entries
                   (id, owner, project_id, clip_index, entry_type, title, text, visual_tags, has_face, start_sec, end_sec, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)''',
                (
                    e['id'], e['owner'], e['project_id'], e['clip_index'], e['entry_type'],
                    e['title'], e['text'], e['visual_tags'], e['has_face'],
                    e['start_sec'], e['end_sec'], now,
                ),
            )
            c.execute(
                'INSERT INTO catalog_index (entry_id, owner, project_id, title, text, visual_tags) VALUES (?,?,?,?,?,?)',
                (e['id'], e['owner'], e['project_id'], e['title'], e['text'], e['visual_tags']),
            )
    return len(entries)


def sync_owner_catalog(db_path: Path | str, root: Path, owner: str) -> int:
    """Backfill any owner projects not yet present in catalog_entries."""
    with closing(connect(db_path)) as c:
        tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if 'jobs' not in tables:
            return 0
        job_ids = [r[0] for r in c.execute('SELECT id FROM jobs WHERE owner=?', (owner,))]
        indexed = {r[0] for r in c.execute('SELECT DISTINCT project_id FROM catalog_entries WHERE owner=?', (owner,))}
    count = 0
    for pid in job_ids:
        if pid not in indexed:
            count += index_project(db_path, root, pid, owner)
    return count


def search_catalog(
    db_path: Path | str,
    root: Path,
    owner: str,
    *,
    q: str = '',
    project_id: str | None = None,
    has_face: bool | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """Search across all owner projects using SQLite FTS5, strictly tenant-scoped."""
    sync_owner_catalog(db_path, root, owner)
    limit = max(1, min(100, int(limit)))
    fts_q = _sanitize_fts_query(q)

    with closing(connect(db_path)) as c:
        if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
            return []
        if fts_q:
            sql = '''
                SELECT e.id, e.project_id, e.clip_index, e.entry_type, e.title, e.text,
                       e.visual_tags, e.has_face, e.start_sec, e.end_sec,
                       bm25(catalog_index) AS rank
                FROM catalog_index
                JOIN catalog_entries e ON e.id = catalog_index.entry_id
                JOIN jobs j ON j.id = e.project_id AND j.owner = e.owner
                WHERE catalog_index MATCH ? AND e.owner = ?
            '''
            params: list[Any] = [fts_q, owner]
            if project_id:
                sql += ' AND e.project_id = ?'
                params.append(project_id)
            if has_face is not None:
                sql += ' AND e.has_face = ?'
                params.append(1 if has_face else 0)
            sql += ' ORDER BY rank LIMIT ?'
            params.append(limit)
            rows = c.execute(sql, params).fetchall()
        else:
            sql = '''
                SELECT e.id, e.project_id, e.clip_index, e.entry_type, e.title, e.text,
                       e.visual_tags, e.has_face, e.start_sec, e.end_sec, 0.0 AS rank
                FROM catalog_entries e
                JOIN jobs j ON j.id = e.project_id AND j.owner = e.owner
                WHERE e.owner = ?
            '''
            params = [owner]
            if project_id:
                sql += ' AND e.project_id = ?'
                params.append(project_id)
            if has_face is not None:
                sql += ' AND e.has_face = ?'
                params.append(1 if has_face else 0)
            sql += ' ORDER BY updated_at DESC, start_sec ASC LIMIT ?'
            params.append(limit)
            rows = c.execute(sql, params).fetchall()

    results: list[dict[str, Any]] = []
    for r in rows:
        results.append({
            'id': r['id'],
            'project_id': r['project_id'],
            'clip_index': r['clip_index'],
            'entry_type': r['entry_type'],
            'title': r['title'],
            'snippet': (r['text'] or '')[:240],
            'visual_tags': [t for t in (r['visual_tags'] or '').split() if t],
            'has_face': bool(r['has_face']),
            'start': float(r['start_sec']),
            'end': float(r['end_sec']),
            'rank': round(float(r['rank']), 4),
        })
    return results
