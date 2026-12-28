"""Register a finished Short as a native CLIPEX project (source_type ai_generated)."""
from __future__ import annotations

import json
import shutil
import sqlite3
import uuid
from contextlib import closing
from pathlib import Path
from typing import Any

from clipper import catalog


def words_from_storyboard(board: dict[str, Any]) -> list[dict[str, Any]]:
    spoken: list[dict[str, Any]] = []
    for shot in board.get('shots') or []:
        text = str(shot.get('vo_text') or shot.get('voiceover') or '').strip()
        window = shot.get('vo_window') or [shot.get('start', 0), shot.get('end', 0)]
        start = float(window[0])
        end = float(window[1] if len(window) > 1 else start + 1)
        tokens = text.split()
        if not tokens:
            continue
        step = max(0.05, (end - start) / len(tokens))
        for index, token in enumerate(tokens):
            word_start = start + index * step
            spoken.append({'start': round(word_start, 3), 'end': round(min(end, word_start + step), 3), 'text': token})
    return spoken


def _monotonic_words(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    last_start = 0.0
    for item in words or []:
        text = str(item.get('text') or '').strip()
        if not text:
            continue
        start = max(last_start, float(item.get('start') or 0.0))
        end = max(start + 0.04, float(item.get('end') or start + 0.04))
        out.append({'start': round(start, 3), 'end': round(end, 3), 'text': text})
        last_start = start
    return out


def _ensure_jobs(db_path: Path) -> None:
    with closing(sqlite3.connect(db_path)) as conn, conn:
        conn.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
        cols = {row[1] for row in conn.execute('PRAGMA table_info(jobs)')}
        if 'owner' not in cols:
            conn.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
        if 'team_id' not in cols:
            conn.execute('ALTER TABLE jobs ADD COLUMN team_id TEXT')


def register_generated_project(
    *,
    root: Path,
    db_path: Path,
    owner: str,
    mp4_path: Path,
    storyboard: dict[str, Any],
    words: list[dict[str, Any]],
    report: dict[str, Any] | None = None,
) -> str:
    """Copy the Short into the project store so dub, thumbnail, edit, and XML export work."""
    root = Path(root)
    db_path = Path(db_path)
    mp4_path = Path(mp4_path)
    if not mp4_path.is_file():
        raise FileNotFoundError(f'Generated MP4 missing: {mp4_path}')
    project_id = uuid.uuid4().hex
    project_dir = root / project_id
    project_dir.mkdir(parents=True)
    try:
        shutil.copy2(mp4_path, project_dir / 'source.mp4')
        shutil.copy2(mp4_path, project_dir / 'clip-1.mp4')
        spoken = _monotonic_words(words)
        duration = float((report or {}).get('duration_s') or (spoken[-1]['end'] if spoken else 20.13))
        title = str(storyboard.get('title') or 'AI Short')
        clip = {
            'start': 0.0,
            'end': round(duration, 3),
            'score': 90,
            'rank': 1,
            'title': title,
            'description': str(storyboard.get('takeaway') or storyboard.get('hook') or title),
            'words': spoken,
            'recommended_ratio': '9:16',
            'source_type': 'ai_generated',
            'style_preset': storyboard.get('style_preset'),
        }
        (project_dir / 'manifest.json').write_text(json.dumps([clip]), encoding='utf-8')
        (project_dir / 'transcript.json').write_text(
            json.dumps({'words': spoken, 'meta': {'engine': 'generator', 'source_type': 'ai_generated'}}),
            encoding='utf-8',
        )
        (project_dir / 'request.json').write_text(json.dumps({
            'words': spoken,
            'query': title,
            'language': 'en',
            'target_length': 'short',
            'source_meta': {'source_type': 'ai_generated'},
            'auto_edit': False,
            'source_type': 'ai_generated',
            'style_preset': storyboard.get('style_preset'),
            'caption_mode': 'auto',
        }), encoding='utf-8')
        storyboard_copy = project_dir / 'storyboard.json'
        storyboard_copy.write_text(json.dumps(storyboard, indent=2), encoding='utf-8')
        (project_dir / 'meta.json').write_text(json.dumps({
            'title': title,
            'source_type': 'ai_generated',
            'style_preset': storyboard.get('style_preset') or 'ricks_clips_stickman',
            'manifest_id': storyboard.get('id'),
            'storyboard_path': str(storyboard_copy),
            'mp4_path': str(project_dir / 'clip-1.mp4'),
            'source': {
                'title': title,
                'width': 1080,
                'height': 1920,
                'duration': duration,
            },
            'clip_count': 1,
            'lane': storyboard.get('lane'),
            'qa_report': (report or {}).get('post_qa'),
        }), encoding='utf-8')
        _ensure_jobs(db_path)
        with closing(sqlite3.connect(db_path)) as conn, conn:
            conn.execute(
                'INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,NULL)',
                (project_id, 'complete', owner),
            )
        try:
            catalog.index_project(db_path, root, project_id, owner)
        except Exception:
            pass
        return project_id
    except Exception:
        shutil.rmtree(project_dir, ignore_errors=True)
        raise
