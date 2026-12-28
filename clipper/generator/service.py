"""Generation service used by the HTTP API and the MCP tools.

The default provider mode is the free CPU puppet. Cloud modes stay unavailable
until their keys are present, and a missing key never falls through to a paid
render.
"""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

from clipper.generator import batch_runner, planner, youtube_scheduler
from clipper.generator.jobs import JobStore, new_id, public_job
from clipper.generator.manifest_io import atomic_write_text, dump_json
from clipper.generator.pipeline import choose_provider
from clipper.generator.projects import register_generated_project
from clipper.generator.providers.cloud_fal import FalProvider
from clipper.generator.providers.cloud_revana import RevanaProvider
from clipper.generator.providers.local_comfy import LocalComfyProvider
from clipper.generator.providers.local_rig import LocalRigProvider
from clipper.generator.qa_gate import inspect_keyframe


def normalize_provider_mode(mode: str | None) -> str:
    """Map UI and MCP names onto the pipeline. `free` is always the CPU puppet."""
    selected = (mode or 'free').strip().lower().replace('-', '_')
    if selected in {'', 'free', 'local', 'local_free'}:
        return 'cpu'
    return selected


def _inline() -> bool:
    return os.environ.get('CLIPPER_GENERATOR_INLINE', '').strip().lower() in {'1', 'true', 'yes'}


def store_for(root: str | Path) -> JobStore:
    return JobStore(Path(root) / '_generator_jobs')


def list_presets() -> dict[str, Any]:
    preset = planner.load_preset('ricks_clips_stickman')
    rig = LocalRigProvider()
    comfy = LocalComfyProvider()
    fal = FalProvider()
    revana = RevanaProvider()
    comfy_status = comfy.status()
    return {
        'presets': [{
            'id': preset['id'],
            'label': preset.get('label') or preset['id'],
            'duration_s': preset['canvas']['duration_s'],
            'lanes': list(planner.LANES),
        }],
        'providers': [
            rig.status().as_dict(),
            comfy_status.as_dict(),
            fal.status().as_dict(),
            revana.status().as_dict(),
        ],
        'gpu': {
            'pipeline': comfy_status.details.get('pipeline'),
            'gpu_name': comfy_status.details.get('gpu_name'),
            'vram_total_mb': comfy_status.details.get('vram_total_mb'),
            'ready': bool(rig.status().available or comfy_status.available),
        },
        'default_tier': 'free',
        'default_provider_mode': 'free',
        'default_made_for_kids': False,
        'cloud_revana': revana.status().as_dict(),
        'tiers': [
            {'id': 'free', 'label': '$0 Free / Local', 'cost_usd': 0, 'provider_mode': 'free'},
            {'id': 'budget_cloud', 'label': 'Budget Cloud', 'provider_mode': 'budget_cloud'},
            {'id': 'cinematic_cloud', 'label': 'Cinematic Cloud', 'provider_mode': 'cinematic_cloud'},
        ],
    }


def quote_tier(tier: str, prompt: str = 'stickman in a sunny park') -> dict[str, Any]:
    """Pre-render cost preview. The free tier is $0 and does not call Revana."""
    selected = (tier or 'free').strip().lower().replace('-', '_')
    if selected in {'free', 'local', 'cpu', 'local_rig'}:
        return {
            'tier': 'free',
            'available': True,
            'cost_usd': 0,
            'provider': 'local_rig',
            'note': 'Free local tier. No API key required.',
        }
    if selected not in {'budget_cloud', 'cinematic_cloud'}:
        raise ValueError('tier must be free, budget_cloud, or cinematic_cloud')
    provider = RevanaProvider(tier=selected)
    status = provider.status()
    if not status.available:
        return {
            'tier': selected,
            'available': False,
            'cost_usd': None,
            'provider': 'cloud_revana',
            'reason': status.reason,
        }
    image = provider.quote_image(prompt)
    video = provider.quote_video(prompt, 5.04)
    prices = []
    for quote in (image, video):
        for key in ('reserved_usd', 'quoted_usd'):
            if isinstance(quote, dict) and quote.get(key) is not None:
                prices.append(float(quote[key]))
                break
    return {
        'tier': selected,
        'available': True,
        'provider': 'cloud_revana',
        'image': image,
        'video': video,
        'cost_usd': round(sum(prices), 4) if prices else None,
        'shots': 4,
    }


def create_storyboard(root: str | Path, concept: dict[str, Any]) -> dict[str, Any]:
    duration = concept.get('target_duration_s')
    if duration is not None and not 20 <= float(duration) <= 25:
        raise ValueError('target_duration_s must be between 20 and 25')
    storyboard = planner.plan_storyboard(concept)
    storyboard_id = new_id()
    dest = Path(root) / '_generator_storyboards' / f'{storyboard_id}.json'
    dest.parent.mkdir(parents=True, exist_ok=True)
    atomic_write_text(dest, dump_json(storyboard))
    return {
        'storyboard_id': storyboard_id,
        'storyboard_path': str(dest),
        'storyboard': storyboard,
        'duration_s': storyboard['duration_s'],
    }


def render_concept(concept: dict[str, Any], workspace: Path, provider_mode: str) -> dict[str, Any]:
    return batch_runner.default_render(concept, workspace, normalize_provider_mode(provider_mode))


def _frame_files(workspace: Path) -> list[dict[str, Any]]:
    frames = []
    for index in range(4):
        path = workspace / 'keyframes' / f'keyframe_{index}.png'
        if not path.is_file():
            path = workspace / f'keyframe_{index}.png'
        if path.is_file():
            frames.append({'shot_index': index, 'path': str(path)})
    return frames


def _register(root: Path, db_path: Path, owner: str, project_id: str, concept: dict[str, Any], mp4: Path, storyboard: Path) -> dict[str, Any]:
    return register_generated_project(
        root=root,
        db_path=db_path,
        owner=owner,
        mp4_path=mp4,
        storyboard_path=storyboard,
        style_preset=str(concept.get('style_preset') or 'ricks_clips_stickman'),
        manifest_id=str(concept.get('id') or project_id[:8]),
        title=str(concept.get('title') or 'Short'),
        project_id=project_id,
    )


def _run_short(root: Path, db_path: Path, job_id: str, concept: dict[str, Any], provider_mode: str, project_id: str, owner: str) -> None:
    store = store_for(root)
    workspace = Path(root) / '_generator_shorts' / job_id
    workspace.mkdir(parents=True, exist_ok=True)
    store.update(job_id, status='running', stage='rendering', shot_index=0, workspace=str(workspace))
    try:
        result = render_concept(concept, workspace, provider_mode)
        batch_runner.organize_workspace(workspace)
        master = Path(str(result['mp4_path']))
        if not master.is_file():
            master = workspace / 'short.mp4'
        storyboard = Path(str(result.get('storyboard_path') or workspace / 'storyboard.json'))
        store.update(job_id, stage='registering', shot_index=3)
        registered = _register(root, db_path, owner, project_id, concept, master, storyboard)
        retries = sum(int(item.get('retries') or 0) for item in (result.get('qa_report') or []) if isinstance(item, dict))
        store.update(
            job_id,
            status='complete',
            stage='complete',
            shot_index=3,
            qa_retries=retries,
            qa_report=result.get('qa_report'),
            mp4_path=str(master),
            storyboard_path=str(storyboard),
            project_id=registered['project_id'],
            frames=_frame_files(workspace),
            error=None,
        )
    except Exception as exc:
        store.update(job_id, status='failed', stage='failed', error=str(exc)[:400])


def start_short(
    root: str | Path,
    db_path: str | Path,
    owner: str,
    concept: dict[str, Any],
    *,
    provider_mode: str = 'free',
    voice: str = '',
    qa_strict: bool = True,
) -> dict[str, Any]:
    if not str(concept.get('title') or '').strip() or not str(concept.get('hook') or '').strip() or not str(concept.get('takeaway') or '').strip():
        raise ValueError('a short needs a title, hook, and takeaway')
    lane = str(concept.get('lane') or '').strip().lower()
    if lane not in planner.LANES:
        raise ValueError('lane must be comedy, lessons, or games')
    root = Path(root)
    job_id = new_id()
    project_id = new_id()
    mode = normalize_provider_mode(provider_mode)
    # Fail fast when a paid mode is requested without a key. The free tier never does this.
    if mode not in {'cpu', 'auto', 'comfy', 'local_comfy'}:
        choose_provider(mode)
    job = {
        'job_id': job_id,
        'project_id': project_id,
        'kind': 'short',
        'status': 'queued',
        'stage': 'queued',
        'shot_index': 0,
        'qa_retries': 0,
        'owner': owner,
        'provider_mode': mode,
        'voice': voice,
        'qa_strict': bool(qa_strict),
        'made_for_kids': False,
        'concept': concept,
        'workspace': str(root / '_generator_shorts' / job_id),
    }
    store_for(root).create(job)

    def run() -> None:
        _run_short(root, Path(db_path), job_id, concept, mode, project_id, owner)

    if _inline():
        run()
    else:
        threading.Thread(target=run, name=f'clipex-short-{job_id[:8]}', daemon=True).start()
    current = store_for(root).get(job_id) or job
    return {'job_id': job_id, 'project_id': project_id, 'status': current.get('status')}


def _manifest_from_request(root: Path, job_id: str, body: dict[str, Any]) -> Path:
    dest = root / '_generator_batches' / job_id / 'manifest.json'
    dest.parent.mkdir(parents=True, exist_ok=True)
    if body.get('manifest') and isinstance(body['manifest'], dict):
        manifest = dict(body['manifest'])
    elif body.get('concepts'):
        manifest = {
            'channel': body.get('channel') or 'CLIPEX',
            'style_preset': body.get('style_preset') or 'ricks_clips_stickman',
            'concepts': list(body['concepts']),
        }
    elif body.get('manifest_path'):
        source = Path(str(body['manifest_path']))
        if not source.is_absolute():
            source = root / source
        resolved = source.resolve()
        if root.resolve() not in resolved.parents and resolved != root.resolve():
            raise ValueError('manifest_path must stay inside the data directory')
        manifest = json.loads(resolved.read_text(encoding='utf-8'))
    else:
        raise ValueError('provide manifest, concepts, or manifest_path')
    if body.get('style_preset'):
        manifest['style_preset'] = body['style_preset']
    prepared = batch_runner.prepare_manifest(manifest)
    atomic_write_text(dest, dump_json(prepared))
    return dest


def _run_batch(root: Path, db_path: Path, job_id: str, manifest_path: Path, owner: str, provider_mode: str, concurrency: int, limit: int | None, auto_schedule: bool, made_for_kids: bool) -> None:
    store = store_for(root)

    def register(concept: dict[str, Any], export: Path, storyboard: Path) -> dict[str, Any]:
        return register_generated_project(
            root=root,
            db_path=db_path,
            owner=owner,
            mp4_path=export,
            storyboard_path=storyboard,
            style_preset=str(concept.get('style_preset') or 'ricks_clips_stickman'),
            manifest_id=str(concept.get('id')),
            title=str(concept.get('title') or 'Short'),
        )

    def progress(event: dict[str, Any]) -> None:
        fields = {
            'stage': event.get('stage') or 'rendering',
            'shot_index': event.get('shot_index') or 0,
            'concept_id': event.get('id'),
        }
        if event.get('qa_retries') is not None:
            fields['qa_retries'] = event['qa_retries']
        if event.get('mp4_path'):
            fields['mp4_path'] = event['mp4_path']
        if event.get('project_id'):
            fields['project_id'] = event['project_id']
        if event.get('qa_report') is not None:
            fields['qa_report'] = event['qa_report']
        if event.get('storyboard_path'):
            fields['storyboard_path'] = event['storyboard_path']
        store.update(job_id, **fields)

    store.update(job_id, status='running', stage='rendering')
    try:
        summary = batch_runner.run_batch(
            manifest_path,
            concurrency=concurrency,
            provider_mode=normalize_provider_mode(provider_mode),
            limit=limit,
            render=render_concept,
            register=register,
            on_progress=progress,
        )
        youtube = None
        if auto_schedule:
            youtube = youtube_scheduler.schedule_pending(
                manifest_path,
                made_for_kids=youtube_scheduler.made_for_kids_value(made_for_kids),
            )
        status = 'failed' if summary['failed'] and not summary['completed'] else 'complete'
        first = next((item for item in summary['concepts'] if item.get('mp4_path')), {})
        store.update(
            job_id,
            status=status,
            stage=status,
            summary={
                'completed': summary['completed'],
                'skipped': summary['skipped'],
                'failed': summary['failed'],
                'manifest_path': summary['manifest_path'],
                'export_dir': summary['export_dir'],
            },
            mp4_path=first.get('mp4_path'),
            project_id=first.get('project_id'),
            storyboard_path=first.get('storyboard_path'),
            youtube=youtube,
            error=None if status == 'complete' else 'one or more videos failed',
        )
    except Exception as exc:
        store.update(job_id, status='failed', stage='failed', error=str(exc)[:400])


def start_batch(
    root: str | Path,
    db_path: str | Path,
    owner: str,
    body: dict[str, Any],
) -> dict[str, Any]:
    root = Path(root)
    job_id = new_id()
    manifest_path = _manifest_from_request(root, job_id, body)
    concurrency = int(body.get('concurrency') or 2)
    limit = body.get('limit')
    limit_value = int(limit) if limit is not None else None
    mode = normalize_provider_mode(body.get('provider_mode'))
    kids = youtube_scheduler.made_for_kids_value(body.get('made_for_kids'))
    job = {
        'job_id': job_id,
        'project_id': None,
        'kind': 'batch',
        'status': 'queued',
        'stage': 'queued',
        'shot_index': 0,
        'qa_retries': 0,
        'owner': owner,
        'provider_mode': mode,
        'made_for_kids': kids,
        'manifest_path': str(manifest_path),
        'workspace': str(manifest_path.parent),
    }
    store_for(root).create(job)

    def run() -> None:
        _run_batch(
            root, Path(db_path), job_id, manifest_path, owner, mode, concurrency, limit_value,
            bool(body.get('auto_schedule_youtube')), kids,
        )

    if _inline():
        run()
    else:
        threading.Thread(target=run, name=f'clipex-batch-{job_id[:8]}', daemon=True).start()
    current = store_for(root).get(job_id) or job
    return {
        'job_id': job_id,
        'status': current.get('status'),
        'manifest_path': str(manifest_path),
        'made_for_kids': kids,
    }


def get_job(root: str | Path, job_id: str, owner: str) -> dict[str, Any]:
    job = store_for(root).get(job_id)
    if not job or job.get('owner') != owner:
        raise KeyError('job not found')
    return public_job(job)


def frame_path(root: str | Path, job_id: str, owner: str, shot_index: int) -> Path:
    job = store_for(root).get(job_id)
    if not job or job.get('owner') != owner:
        raise KeyError('job not found')
    if shot_index not in range(4):
        raise ValueError('shot index must be 0 to 3')
    workspace = Path(str(job.get('workspace') or ''))
    for candidate in (
        workspace / 'keyframes' / f'keyframe_{shot_index}.png',
        workspace / f'keyframe_{shot_index}.png',
    ):
        if candidate.is_file():
            return candidate
    # Batch jobs keep frames inside the per-video workspace.
    manifest_path = job.get('manifest_path')
    if manifest_path and Path(manifest_path).is_file():
        manifest = json.loads(Path(manifest_path).read_text(encoding='utf-8'))
        concept_id = job.get('concept_id')
        for concept in manifest.get('concepts') or []:
            if concept_id and str(concept.get('id')) != str(concept_id):
                continue
            workspace = batch_runner.workspace_for(Path(manifest_path).parent, batch_runner.normalize_concept(
                concept, style_preset=str(manifest.get('style_preset') or 'ricks_clips_stickman'),
            ))
            for candidate in (
                workspace / 'keyframes' / f'keyframe_{shot_index}.png',
                workspace / f'keyframe_{shot_index}.png',
            ):
                if candidate.is_file():
                    return candidate
            if concept_id:
                break
    raise FileNotFoundError('keyframe is not ready')


def regenerate_keyframe(root: str | Path, job_id: str, owner: str, shot_index: int) -> dict[str, Any]:
    job = store_for(root).get(job_id)
    if not job or job.get('owner') != owner:
        raise KeyError('job not found')
    if shot_index not in range(4):
        raise ValueError('shot index must be 0 to 3')
    storyboard_path = Path(str(job.get('storyboard_path') or ''))
    if not storyboard_path.is_file():
        raise FileNotFoundError('storyboard is not ready')
    storyboard = json.loads(storyboard_path.read_text(encoding='utf-8'))
    shots = storyboard.get('shots') or []
    if shot_index >= len(shots):
        raise ValueError('storyboard has no such shot')
    shot = shots[shot_index]
    dest = Path(str(job.get('workspace') or storyboard_path.parent)) / 'keyframes' / f'keyframe_{shot_index}.png'
    dest.parent.mkdir(parents=True, exist_ok=True)
    provider = choose_provider(str(job.get('provider_mode') or 'cpu'))
    provider.generate_keyframe(
        shot['visual_prompt'],
        dest,
        negative_prompt=shot.get('negative_prompt') or '',
        seed=2000 + shot_index,
        metadata={
            'lane': storyboard.get('lane'),
            'beat': shot.get('beat'),
            'emotion': shot.get('emotion'),
            'characters': storyboard.get('character_sheet') or [],
        },
    )
    verdict = inspect_keyframe(dest)
    return {
        'job_id': job_id,
        'shot_index': shot_index,
        'passed': verdict.passed,
        'reasons': verdict.reasons,
        'arms': verdict.arms,
        'legs': verdict.legs,
        'path': str(dest),
    }


def schedule_short(
    root: str | Path,
    owner: str,
    body: dict[str, Any],
    *,
    transport=None,
    token: str | None = None,
) -> dict[str, Any]:
    """Schedule one Short. made_for_kids defaults to false."""
    del owner
    manifest_path = body.get('manifest_path')
    concept_id = body.get('concept_id') or body.get('manifest_id')
    publish_at = body.get('publish_at')
    if not publish_at:
        raise ValueError('publish_at is required')
    if not manifest_path or not concept_id:
        # A project id is enough when the project meta points at a manifest.
        project_id = str(body.get('project_id') or '')
        if project_id:
            meta_file = Path(root) / project_id / 'meta.json'
            if meta_file.is_file():
                meta = json.loads(meta_file.read_text(encoding='utf-8'))
                concept_id = concept_id or meta.get('manifest_id')
                mp4 = meta.get('mp4_path')
                if mp4 and not manifest_path:
                    # Schedule against a one-concept manifest beside the project.
                    manifest_path = str(Path(root) / project_id / 'youtube_manifest.json')
                    dest = Path(manifest_path)
                    if not dest.is_file():
                        atomic_write_text(dest, dump_json({
                            'style_preset': meta.get('style_preset') or 'ricks_clips_stickman',
                            'concepts': [{
                                'id': str(concept_id or '01'),
                                'lane': 'comedy',
                                'title': meta.get('title') or 'Short',
                                'hook': meta.get('title') or 'Short',
                                'takeaway': meta.get('title') or 'Short',
                                'status': 'done',
                                'mp4_path': mp4,
                            }],
                        }))
                    concept_id = str(concept_id or '01')
    if not manifest_path or not concept_id:
        raise ValueError('project_id or manifest_path and concept_id are required')
    source = Path(str(manifest_path))
    if not source.is_absolute():
        source = Path(root) / source
    resolved = source.resolve()
    root_resolved = Path(root).resolve()
    if root_resolved not in resolved.parents and resolved != root_resolved:
        raise ValueError('manifest_path must stay inside the data directory')
    return youtube_scheduler.schedule_upload(
        resolved,
        str(concept_id),
        publish_at=str(publish_at),
        title=body.get('title'),
        description=str(body.get('description') or ''),
        tags=body.get('tags'),
        made_for_kids=youtube_scheduler.made_for_kids_value(body.get('made_for_kids')),
        token=token,
        transport=transport,
        mp4_path=body.get('mp4_path'),
    )
