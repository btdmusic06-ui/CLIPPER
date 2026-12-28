"""Resumable batch runner for a Shorts manifest.

Each concept renders in ``batch_dir/video-<id>-<slug>/`` and the finished file
is copied to ``batch_dir/exports/<id>-<lane>-<slug>.mp4``. Concepts already
marked done, with a readable MP4, are skipped. Status writes go through the
locked manifest helper so a YouTube update cannot be overwritten.
"""
from __future__ import annotations

import re
import shutil
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Callable

from clipper import media_env
from clipper.generator.manifest_io import ManifestError, load_manifest, update_concept, update_manifest
from clipper.generator.planner import LANES

_ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$')
Render = Callable[[dict[str, Any], Path, str], dict[str, Any]]
Register = Callable[[dict[str, Any], Path, Path], dict[str, Any]]
Progress = Callable[[dict[str, Any]], None]


def slugify(value: str) -> str:
    text = re.sub(r'[^a-z0-9]+', '-', str(value or '').lower()).strip('-')
    return (text[:60] or 'short')


def normalize_concept(concept: dict[str, Any], *, style_preset: str) -> dict[str, Any]:
    if not isinstance(concept, dict):
        raise ManifestError('each concept must be an object')
    concept_id = str(concept.get('id') or '').strip()
    if not _ID.fullmatch(concept_id):
        raise ManifestError('concept id must be letters, numbers, "_" or "-"')
    lane = str(concept.get('lane') or '').strip().lower()
    if lane not in LANES:
        raise ManifestError(f'lane must be one of {", ".join(LANES)}')
    title = ' '.join(str(concept.get('title') or '').split())
    hook = ' '.join(str(concept.get('hook') or '').split())
    takeaway = ' '.join(str(concept.get('takeaway') or '').split())
    if not title or not hook or not takeaway:
        raise ManifestError(f'concept {concept_id} needs a title, hook, and takeaway')
    slug = slugify(str(concept.get('slug') or title))
    normalized = dict(concept)
    normalized.update({
        'id': concept_id,
        'lane': lane,
        'slug': slug,
        'title': title,
        'hook': hook,
        'premise': ' '.join(str(concept.get('premise') or '').split()),
        'takeaway': takeaway,
        'style_preset': str(concept.get('style_preset') or style_preset or 'ricks_clips_stickman'),
        'tags': list(concept.get('tags') or []),
        'status': str(concept.get('status') or 'pending'),
    })
    return normalized


def prepare_manifest(manifest: dict[str, Any], *, limit: int | None = None) -> dict[str, Any]:
    if not isinstance(manifest, dict) or not isinstance(manifest.get('concepts'), list):
        raise ManifestError('manifest needs an object with a concepts list')
    concepts = manifest['concepts']
    if not concepts:
        raise ManifestError('manifest has no concepts')
    if len(concepts) > 120:
        raise ManifestError('manifest is limited to 120 concepts')
    style = str(manifest.get('style_preset') or 'ricks_clips_stickman')
    cleaned = [normalize_concept(concept, style_preset=style) for concept in concepts]
    if limit is not None and limit < 1:
        raise ManifestError('limit must be at least 1')
    prepared = dict(manifest)
    prepared['style_preset'] = style
    prepared['concepts'] = cleaned
    return prepared


def workspace_for(batch_dir: Path, concept: dict[str, Any]) -> Path:
    return batch_dir / f"video-{concept['id']}-{concept['slug']}"


def export_for(batch_dir: Path, concept: dict[str, Any]) -> Path:
    return batch_dir / 'exports' / f"{concept['id']}-{concept['lane']}-{concept['slug']}.mp4"


def mp4_is_valid(path: str | Path) -> bool:
    file_path = Path(path)
    if not file_path.is_file() or file_path.stat().st_size < 1024:
        return False
    try:
        info = media_env.probe_media(file_path)
    except Exception:
        return False
    duration = info.get('duration')
    return bool(info.get('valid')) and isinstance(duration, (int, float)) and duration > 0.2


def concept_is_done(concept: dict[str, Any], batch_dir: Path) -> bool:
    if str(concept.get('status') or '') != 'done':
        return False
    recorded = concept.get('mp4_path')
    export = Path(recorded) if recorded else export_for(batch_dir, concept)
    if not export.is_absolute():
        export = batch_dir / export
    return mp4_is_valid(export)


def organize_workspace(workspace: Path) -> None:
    """Move intermediates into keyframes, clips, audio, and qa. Safe to repeat."""
    folders = {
        'keyframes': ('keyframe_*.png',),
        'clips': ('shot_*.mp4',),
        'audio': ('beat_*.wav', 'master.m4a', 'music.wav', 'sfx.wav', 'voice.wav', 'captions.ass'),
    }
    for folder, patterns in folders.items():
        dest = workspace / folder
        for pattern in patterns:
            for source in workspace.glob(pattern):
                if not source.is_file():
                    continue
                dest.mkdir(parents=True, exist_ok=True)
                target = dest / source.name
                if target.exists():
                    continue
                shutil.move(str(source), str(target))
    frames = workspace / 'qa_frames'
    qa = workspace / 'qa'
    if frames.is_dir():
        target = qa / 'frames'
        qa.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            shutil.move(str(frames), str(target))
    report = workspace / 'render_report.json'
    if report.is_file():
        qa.mkdir(parents=True, exist_ok=True)
        target = qa / 'render_report.json'
        if not target.exists():
            shutil.move(str(report), str(target))


def default_render(concept: dict[str, Any], workspace: Path, provider_mode: str) -> dict[str, Any]:
    from clipper.generator.pipeline import generate_stickman_short
    return generate_stickman_short(
        {
            'title': concept['title'],
            'lane': concept['lane'],
            'hook': concept['hook'],
            'premise': concept.get('premise') or '',
            'takeaway': concept['takeaway'],
            'style_preset': concept.get('style_preset') or 'ricks_clips_stickman',
        },
        workspace,
        provider_mode=provider_mode,
        offline_tts=True,
    )


def _fail(manifest_path: Path, concept_id: str, exc: BaseException) -> str:
    message = str(exc).replace('\n', ' ')[:400] or exc.__class__.__name__
    update_concept(manifest_path, concept_id, {'status': 'failed', 'error': message})
    return message


def claim_concept(manifest_path: Path, batch_dir: Path, concept: dict[str, Any]) -> str:
    """Mark one concept running unless a verified export is already done."""
    concept_id = concept['id']
    state = {'outcome': 'claimed'}

    def mutate(manifest: dict[str, Any]) -> dict[str, Any]:
        for item in manifest.get('concepts') or []:
            if not isinstance(item, dict) or str(item.get('id')) != concept_id:
                continue
            if concept_is_done(item, batch_dir):
                state['outcome'] = 'skipped'
                return manifest
            item['status'] = 'running'
            item['error'] = None
            return manifest
        raise ManifestError(f'concept {concept_id} is not in the manifest')

    update_manifest(manifest_path, mutate)
    return state['outcome']


def _render_one(
    manifest_path: Path,
    batch_dir: Path,
    concept: dict[str, Any],
    *,
    provider_mode: str,
    render: Render,
    register: Register | None,
    on_progress: Progress | None,
    index: int,
) -> str:
    concept_id = concept['id']
    if claim_concept(manifest_path, batch_dir, concept) == 'skipped':
        return 'skipped'
    if on_progress:
        on_progress({'stage': 'rendering', 'shot_index': 0, 'id': concept_id, 'index': index})
    workspace = workspace_for(batch_dir, concept)
    workspace.mkdir(parents=True, exist_ok=True)
    try:
        result = render(concept, workspace, provider_mode)
        master = Path(str(result.get('mp4_path') or workspace / 'short.mp4'))
        if not mp4_is_valid(master):
            raise RuntimeError('renderer did not write a readable mp4')
        organize_workspace(workspace)
        export = export_for(batch_dir, concept)
        export.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(master, export)
        storyboard = Path(str(result.get('storyboard_path') or workspace / 'storyboard.json'))
        project = None
        if register is not None:
            if on_progress:
                on_progress({'stage': 'registering', 'shot_index': 3, 'id': concept_id, 'index': index})
            project = register(concept, export, storyboard)
        retries = 0
        for report in result.get('qa_report') or []:
            if isinstance(report, dict):
                retries += int(report.get('retries') or 0)
        patch = {
            'status': 'done',
            'error': None,
            'mp4_path': str(export.resolve()),
            'storyboard_path': str(storyboard.resolve()) if storyboard.is_file() else str(storyboard),
            'provider': result.get('provider') or provider_mode,
            'qa_retries': retries,
        }
        if project and project.get('project_id'):
            patch['project_id'] = project['project_id']
        update_concept(manifest_path, concept_id, patch)
        if on_progress:
            on_progress({
                'stage': 'rendered',
                'shot_index': 3,
                'id': concept_id,
                'index': index,
                'qa_retries': retries,
                'qa_report': result.get('qa_report'),
                'mp4_path': str(export.resolve()),
                'project_id': patch.get('project_id'),
                'storyboard_path': patch['storyboard_path'],
            })
        return 'done'
    except Exception as exc:
        _fail(manifest_path, concept_id, exc)
        if on_progress:
            on_progress({'stage': 'failed', 'id': concept_id, 'index': index, 'error': str(exc)[:400]})
        return 'failed'


def run_batch(
    manifest_path: str | Path,
    *,
    concurrency: int = 2,
    provider_mode: str = 'cpu',
    limit: int | None = None,
    render: Render | None = None,
    register: Register | None = None,
    on_progress: Progress | None = None,
) -> dict[str, Any]:
    """Render every pending concept. Safe to call again after a crash."""
    manifest_path = Path(manifest_path)
    if not manifest_path.is_file():
        raise ManifestError(f'manifest not found: {manifest_path}')
    prepared = prepare_manifest(load_manifest(manifest_path), limit=limit)
    # Persist normalization once, preserving any youtube fields already on disk.
    for concept in prepared['concepts']:
        current = load_manifest(manifest_path)
        existing = next((item for item in current['concepts'] if str(item.get('id')) == concept['id']), None)
        if existing is None:
            raise ManifestError(f"concept {concept['id']} disappeared while the batch was starting")
        fill = {
            key: concept[key]
            for key in ('lane', 'slug', 'title', 'hook', 'premise', 'takeaway', 'style_preset')
            if not existing.get(key)
        }
        if fill:
            update_concept(manifest_path, concept['id'], fill)
    batch_dir = manifest_path.parent
    selected: list[tuple[int, dict[str, Any]]] = []
    snapshot = load_manifest(manifest_path)
    for index, concept in enumerate(prepared['concepts']):
        current = next(item for item in snapshot['concepts'] if str(item.get('id')) == concept['id'])
        merged = dict(concept)
        merged.update({key: current[key] for key in current})
        merged['slug'] = slugify(str(merged.get('slug') or merged['title']))
        if concept_is_done(merged, batch_dir):
            continue
        selected.append((index, merged))
        if limit is not None and len(selected) >= limit:
            break
    renderer = render or default_render
    workers = max(1, min(int(concurrency or 1), 4))
    completed = 0
    failed = 0
    raced = 0
    if selected:
        with ThreadPoolExecutor(max_workers=workers, thread_name_prefix='clipex-gen') as pool:
            futures = [
                pool.submit(
                    _render_one,
                    manifest_path,
                    batch_dir,
                    concept,
                    provider_mode=provider_mode,
                    render=renderer,
                    register=register,
                    on_progress=on_progress,
                    index=index,
                )
                for index, concept in selected
            ]
            for future in as_completed(futures):
                outcome = future.result()
                if outcome == 'done':
                    completed += 1
                elif outcome == 'failed':
                    failed += 1
                else:
                    raced += 1
    final = load_manifest(manifest_path)
    return {
        'manifest_path': str(manifest_path.resolve()),
        'export_dir': str((batch_dir / 'exports').resolve()),
        'completed': completed,
        'skipped': len(prepared['concepts']) - len(selected) + raced,
        'failed': failed,
        'concepts': final['concepts'],
    }
