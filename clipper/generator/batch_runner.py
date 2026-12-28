"""Resumable batch runner with atomic manifest checkpoints and isolated workspaces."""
from __future__ import annotations

import json
import os
import re
import shutil
import threading
from pathlib import Path
from typing import Any, Callable

from clipper import media_env
from clipper.generator.pipeline import generate_stickman_short
from clipper.generator.projects import words_from_storyboard

_LOCKS: dict[str, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def _lock(path: Path) -> threading.Lock:
    key = str(Path(path).resolve())
    with _LOCKS_GUARD:
        lock = _LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _LOCKS[key] = lock
        return lock


def _slug(value: str, fallback: str) -> str:
    slug = re.sub(r'[^a-z0-9]+', '-', (value or '').lower()).strip('-')
    return slug[:64] or fallback


def load_manifest(path: Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save_manifest(path: Path, data: dict[str, Any]) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(data, indent=2), encoding='utf-8')
    os.replace(tmp, path)


def update_concept(path: Path, concept_id: str, **fields: Any) -> dict[str, Any]:
    """Re-read the manifest under a lock so a YouTube write cannot clobber a render status."""
    path = Path(path)
    with _lock(path):
        data = load_manifest(path)
        found = False
        for concept in data.get('concepts') or []:
            if str(concept.get('id')) == str(concept_id):
                concept.update(fields)
                found = True
                break
        if not found:
            raise KeyError(f'Concept {concept_id} is not in {path}')
        save_manifest(path, data)
        return data


def _verified_mp4(path: str | None) -> bool:
    if not path:
        return False
    file = Path(path)
    if not file.is_file() or file.stat().st_size < 1000:
        return False
    probe = media_env.probe_media(file)
    return bool(probe.get('valid', True)) and float(probe.get('duration') or 0) > 1.0


def run_batch(
    manifest_path: Path,
    *,
    workspace: Path | None = None,
    provider_mode: str = 'local_rig',
    concurrency: int = 1,
    on_video: Callable[[dict[str, Any]], None] | None = None,
    progress: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    manifest_path = Path(manifest_path)
    workspace = Path(workspace or manifest_path.parent)
    exports = workspace / 'exports'
    exports.mkdir(parents=True, exist_ok=True)
    data = load_manifest(manifest_path)
    style = data.get('style_preset') or 'ricks_clips_stickman'
    results = []
    concepts = list(data.get('concepts') or [])
    workers = max(1, int(concurrency or 1))

    def _one(concept: dict[str, Any]) -> dict[str, Any]:
        concept_id = str(concept.get('id'))
        slug = _slug(str(concept.get('slug') or concept.get('title') or concept_id), concept_id)
        lane = str(concept.get('lane') or 'comedy')
        export_path = exports / f'{concept_id}-{lane}-{slug}.mp4'
        current = load_manifest(manifest_path)
        live = next((c for c in current.get('concepts') or [] if str(c.get('id')) == concept_id), concept)
        if live.get('status') == 'done' and _verified_mp4(live.get('mp4_path')):
            return {'id': concept_id, 'status': 'done', 'skipped': True, 'mp4_path': live.get('mp4_path')}
        video_dir = workspace / f'video-{concept_id}-{slug}'
        if progress:
            progress({'stage': 'batch', 'concept_id': concept_id, 'message': f'Rendering {concept_id}'})
        update_concept(manifest_path, concept_id, status='running', mp4_path=live.get('mp4_path'))
        try:
            report = generate_stickman_short(
                {
                    'title': str(concept.get('title') or slug),
                    'lane': lane,
                    'hook': str(concept.get('hook') or concept.get('title') or slug),
                    'premise': str(concept.get('premise') or concept.get('hook') or 'The first plan misses.'),
                    'takeaway': str(concept.get('takeaway') or 'The smallest twist wins the day.'),
                    'style_preset': str(concept.get('style_preset') or style),
                },
                video_dir,
                provider_mode=provider_mode or 'local_rig',
                offline_tts=True,
            )
            board_path = Path(report.get('storyboard_path') or video_dir / 'storyboard.json')
            board = json.loads(board_path.read_text(encoding='utf-8')) if board_path.is_file() else {}
            report['words'] = words_from_storyboard(board)
            report['duration_s'] = float((report.get('probe') or {}).get('duration') or board.get('duration_s') or 20.13)
            produced = Path(report['mp4_path'])
            if produced.resolve() != export_path.resolve():
                if export_path.exists():
                    export_path.unlink()
                shutil.move(str(produced), str(export_path))
            update_concept(
                manifest_path, concept_id,
                status='done', mp4_path=str(export_path), storyboard_path=report.get('storyboard_path'),
                error=None,
            )
            item = {'id': concept_id, 'status': 'done', 'skipped': False, 'mp4_path': str(export_path), 'report': report, 'concept': concept}
        except Exception as exc:
            update_concept(manifest_path, concept_id, status='failed', error=str(exc)[:500])
            item = {'id': concept_id, 'status': 'failed', 'error': str(exc), 'concept': concept}
        if on_video:
            on_video(item)
        return item

    if workers == 1 or len(concepts) <= 1:
        for concept in concepts:
            results.append(_one(concept))
    else:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=workers) as pool:
            results.extend(pool.map(_one, concepts))
    final = load_manifest(manifest_path)
    done = [c for c in final.get('concepts') or [] if c.get('status') == 'done']
    return {'manifest_path': str(manifest_path), 'results': results, 'done': len(done), 'total': len(final.get('concepts') or [])}
