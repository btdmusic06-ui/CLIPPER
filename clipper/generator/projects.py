"""Register a generated Short as a native CLIPEX project.

The project uses the same on-disk shape as an uploaded video: ``source.mp4``,
``manifest.json`` (the clip list), ``meta.json``, and a completed ``jobs`` row.
``dub_clip``, ``generate_thumbnail``, ``edit_clip``, and ``export_xml`` then
see an ordinary finished project.
"""
from __future__ import annotations

import json
import shutil
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from clipper import media_env


def ensure_jobs(db_path: Path | str) -> None:
    """Match the jobs table the API creates, including owner and team columns."""
    with sqlite3.connect(db_path) as connection:
        connection.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
        columns = {row[1] for row in connection.execute('PRAGMA table_info(jobs)')}
        if 'owner' not in columns:
            connection.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
        if 'team_id' not in columns:
            connection.execute('ALTER TABLE jobs ADD COLUMN team_id TEXT')
        connection.commit()


def words_from_storyboard(storyboard: dict[str, Any], duration: float) -> list[dict[str, Any]]:
    """Build increasing word cues from the locked voice windows."""
    words: list[dict[str, Any]] = []
    for shot in storyboard.get('shots') or []:
        tokens = str(shot.get('vo_text') or '').split()
        window = shot.get('vo_window') or (shot.get('start', 0), shot.get('end', 0))
        try:
            start, end = float(window[0]), float(window[1])
        except (TypeError, ValueError, IndexError):
            continue
        end = min(end, max(start + 0.05, duration - 0.02))
        if not tokens or end <= start:
            continue
        step = (end - start) / len(tokens)
        cursor = start
        for token in tokens:
            nxt = min(end, cursor + step * 0.92)
            if nxt <= cursor:
                nxt = min(end, cursor + 0.04)
            words.append({'start': round(cursor, 3), 'end': round(nxt, 3), 'text': token})
            cursor += step
    if words:
        return words
    end = min(0.8, max(0.3, duration - 0.05))
    return [{'start': 0.1, 'end': round(end, 3), 'text': 'Short'}]


def register_generated_project(
    *,
    root: str | Path,
    db_path: str | Path,
    owner: str,
    mp4_path: str | Path,
    storyboard_path: str | Path,
    style_preset: str,
    manifest_id: str,
    title: str,
    project_id: str | None = None,
) -> dict[str, Any]:
    """Copy the export into a CLIPEX project and mark the job complete."""
    if not owner or '/' in owner or '..' in owner:
        raise ValueError('owner id is required')
    source = Path(mp4_path)
    board_path = Path(storyboard_path)
    if not source.is_file():
        raise ValueError('generated mp4 is missing')
    probe = media_env.probe_media(source)
    duration = float(probe.get('duration') or 0)
    if not probe.get('valid') or duration <= 0.2:
        raise ValueError('generated mp4 has no readable video stream')
    storyboard: dict[str, Any] = {}
    if board_path.is_file():
        loaded = json.loads(board_path.read_text(encoding='utf-8'))
        if isinstance(loaded, dict):
            storyboard = loaded
    project_id = project_id or uuid.uuid4().hex
    if len(project_id) != 32 or any(char not in '0123456789abcdef' for char in project_id):
        raise ValueError('project id must be 32 hex characters')
    project_dir = Path(root) / project_id
    if project_dir.exists():
        raise ValueError(f'project {project_id} already exists')
    project_dir.mkdir(parents=True)
    try:
        shutil.copy2(source, project_dir / 'source.mp4')
        stable_board = project_dir / 'storyboard.json'
        if storyboard:
            stable_board.write_text(json.dumps(storyboard, indent=2), encoding='utf-8')
        elif board_path.is_file():
            shutil.copy2(board_path, stable_board)
        else:
            stable_board.write_text('{}', encoding='utf-8')
        words = words_from_storyboard(storyboard, duration)
        clip_end = round(min(duration, max(word['end'] for word in words) + 0.05), 3)
        if clip_end > duration:
            clip_end = round(duration, 3)
        clip = {
            'start': 0.0,
            'end': clip_end,
            'score': 90,
            'rank': 1,
            'title': title[:120],
            'words': words,
            'source_type': 'ai_generated',
        }
        (project_dir / 'manifest.json').write_text(json.dumps([clip]), encoding='utf-8')
        meta = {
            'title': title[:180],
            'source_type': 'ai_generated',
            'style_preset': style_preset,
            'manifest_id': str(manifest_id),
            'mp4_path': str(source.resolve()),
            'storyboard_path': str(stable_board.resolve()),
            'clip_count': 1,
            'origin': 'ai_generated',
            'source': probe,
        }
        (project_dir / 'meta.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')
        (project_dir / 'request.json').write_text(json.dumps({
            'query': title[:180],
            'target_length': 'short',
            'source_meta': {'title': title[:180], 'source_type': 'ai_generated'},
        }), encoding='utf-8')
        ensure_jobs(db_path)
        with sqlite3.connect(db_path) as connection:
            connection.execute(
                'INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,NULL)',
                (project_id, 'complete', owner),
            )
            connection.commit()
    except Exception:
        shutil.rmtree(project_dir, ignore_errors=True)
        raise
    return {
        'project_id': project_id,
        'status': 'complete',
        'source_type': 'ai_generated',
        'style_preset': style_preset,
        'manifest_id': str(manifest_id),
        'mp4_path': str(source.resolve()),
        'storyboard_path': str((project_dir / 'storyboard.json').resolve()),
        'title': title,
    }
