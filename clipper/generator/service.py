"""Job orchestration shared by the HTTP API and MCP tools."""
from __future__ import annotations

import json
import os
import threading
import uuid
from pathlib import Path
from typing import Any

from clipper.generator.batch_runner import run_batch, save_manifest
from clipper.generator.jobs import (
    create_job,
    enqueue_offline,
    get_job,
    mark_offline_picked,
    pending_offline,
    public_job,
    update_job,
)
from clipper.generator.pipeline import generate_stickman_short
from clipper.generator.planner import plan_storyboard
from clipper.generator.projects import register_generated_project, words_from_storyboard
from clipper.generator.providers.cloud_revana import RevanaProvider
from clipper.generator.providers.local_comfy import LocalComfyProvider
from clipper.generator.providers.local_rig import LocalRigProvider
from clipper.generator.qa_gate import inspect_keyframe
from clipper.generator.youtube_scheduler import YouTubeScheduleError, schedule_short

_SEM = threading.BoundedSemaphore(2)
_STARTED: set[str] = set()
_STARTED_LOCK = threading.Lock()


def _spawn(fn, *args) -> None:
    def _run() -> None:
        with _SEM:
            fn(*args)
    threading.Thread(target=_run, name='clipex-generator', daemon=True).start()


def engine_offline() -> bool:
    return os.environ.get('CLIPPER_GENERATOR_OFFLINE', '').strip().lower() in ('1', 'true', 'yes')


def _presets() -> list[dict[str, Any]]:
    folder = Path(__file__).parent / 'style_presets'
    items = []
    for path in sorted(folder.glob('*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        items.append({'id': data.get('id', path.stem), 'label': data.get('label', path.stem), 'lanes': list((data.get('background') or {}).get('lanes') or [])})
    return items


def presets_payload() -> dict[str, Any]:
    rig = LocalRigProvider().status()
    comfy = LocalComfyProvider().status()
    revana = RevanaProvider().status()
    return {
        'presets': _presets(),
        'providers': {
            'hardware': {'cpu_fallback': 'local_rig'},
            'active': {'image': 'local_comfy' if comfy.available else 'local_rig', 'video': 'local_rig'},
            'providers': {
                'local_rig': {'available': rig.available, 'paid': False, 'detail': rig.reason},
                'local_comfy': {'available': comfy.available, 'paid': False, 'detail': comfy.reason},
                'cloud_revana': {'available': revana.available, 'paid': True, 'detail': revana.reason, 'configured': bool(revana.details.get('configured'))},
            },
            'paid_keys_required': False,
        },
        'default_tier': 'free',
        'default_provider_mode': 'local_rig',
        'default_made_for_kids': False,
        'tiers': [
            {'id': 'free', 'label': '$0 Free / Local', 'provider_mode': 'local_rig', 'cost_usd': 0},
            {'id': 'budget_cloud', 'label': 'Budget Cloud', 'provider_mode': 'budget_cloud'},
            {'id': 'cinematic_cloud', 'label': 'Cinematic Cloud', 'provider_mode': 'cinematic_cloud'},
        ],
        'engine': 'offline' if engine_offline() else 'ready',
        'paid_keys_required': False,
        'gpu': {'ready': bool(rig.available or comfy.available), 'pipeline': comfy.details.get('pipeline')},
    }


def quote_tier(tier: str, prompt: str = 'stickman in a sunny park') -> dict[str, Any]:
    """Pre-render cost preview. The free tier is $0 and does not call Revana."""
    selected = (tier or 'free').strip().lower().replace('-', '_')
    if selected in {'free', 'local', 'cpu', 'local_rig'}:
        return {'tier': 'free', 'available': True, 'cost_usd': 0, 'provider': 'local_rig', 'note': 'Free local tier. No API key required.'}
    if selected not in {'budget_cloud', 'cinematic_cloud'}:
        raise ValueError('tier must be free, budget_cloud, or cinematic_cloud')
    provider = RevanaProvider(tier=selected)
    status = provider.status()
    if not status.available:
        return {'tier': selected, 'available': False, 'cost_usd': None, 'provider': 'cloud_revana', 'reason': status.reason}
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


def _concept_from_payload(payload: dict[str, Any]) -> dict[str, Any]:
    prompt = str(payload.get('prompt') or '').strip()
    title = str(payload.get('title') or prompt[:64] or 'Stickman Short').strip()
    hook = str(payload.get('hook') or prompt or 'A quiet moment is about to go sideways.').strip()
    premise = str(payload.get('premise') or prompt or 'The first plan does not work.').strip()
    takeaway = str(payload.get('takeaway') or 'The smallest twist wins the day.').strip()
    return {
        'title': title,
        'lane': str(payload.get('lane') or 'comedy'),
        'hook': hook,
        'premise': premise,
        'takeaway': takeaway,
        'style_preset': str(payload.get('style_preset') or 'ricks_clips_stickman'),
    }


def create_storyboard(root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    board = plan_storyboard(_concept_from_payload(payload))
    board['id'] = uuid.uuid4().hex
    dest = Path(root) / 'generator' / 'storyboards' / f"{board['id']}.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(board, indent=2), encoding='utf-8')
    return {'storyboard_id': board['id'], 'storyboard_path': str(dest), 'storyboard': board}


def _contained(root: Path, candidate: Path) -> Path:
    root_r = Path(root).resolve()
    path = Path(candidate).resolve()
    if path != root_r and root_r not in path.parents:
        raise PermissionError('Path is outside the CLIPEX data directory')
    return path


def start_short(db_path: Path, root: Path, owner: str, payload: dict[str, Any]) -> dict[str, Any]:
    if engine_offline():
        return enqueue_offline(db_path, owner=owner, tool='generate_short', payload=payload)
    workdir = Path(root) / 'generator' / 'jobs' / 'pending'
    workdir.mkdir(parents=True, exist_ok=True)
    job = create_job(db_path, owner=owner, kind='short', payload=payload, workdir=str(workdir))
    job_id = job['id']
    real_dir = Path(root) / 'generator' / 'jobs' / job_id
    update_job(db_path, job_id, workdir=str(real_dir))
    _spawn(_run_short, db_path, root, owner, job_id, payload, real_dir)
    return {'job_id': job_id, 'project_id': None, 'status': 'queued'}


def _run_short(db_path: Path, root: Path, owner: str, job_id: str, payload: dict[str, Any], workdir: Path) -> None:
    try:
        update_job(db_path, job_id, status='running', stage='planning', shot_index=0)
        concept = payload.get('storyboard') if isinstance(payload.get('storyboard'), dict) else None
        if concept is None and payload.get('storyboard_id'):
            path = Path(root) / 'generator' / 'storyboards' / f"{payload['storyboard_id']}.json"
            if path.is_file():
                concept = json.loads(path.read_text(encoding='utf-8'))
        if concept is None or 'hook' not in concept:
            concept = _concept_from_payload(payload)
        report = generate_stickman_short(
            concept, workdir,
            provider_mode=str(payload.get('provider_mode') or 'local_rig'),
            offline_tts=True,
        )
        board = json.loads((workdir / 'storyboard.json').read_text(encoding='utf-8'))
        words = words_from_storyboard(board)
        duration = float((report.get('probe') or {}).get('duration') or board.get('duration_s') or 20.13)
        report = {**report, 'words': words, 'duration_s': duration}
        project_id = register_generated_project(
            root=root, db_path=db_path, owner=owner, mp4_path=Path(report['mp4_path']),
            storyboard=board, words=words, report=report,
        )
        keys = report.get('qa_report') or []
        retries = sum(int(item.get('retries') or 0) for item in keys if isinstance(item, dict))
        update_job(
            db_path, job_id,
            status='complete', stage='done', project_id=project_id, mp4_path=str(Path(root) / project_id / 'clip-1.mp4'),
            qa_retries=retries,
            qa_report={
                'keyframes': [{'path': item.get('path'), 'qa': {'ok': bool(item.get('passed'))}} for item in keys if isinstance(item, dict)],
                'probe': report.get('probe'),
                'provider': report.get('provider'),
            },
        )
    except Exception as exc:
        update_job(db_path, job_id, status='failed', stage='failed', error=str(exc)[:500])


def start_batch(db_path: Path, root: Path, owner: str, payload: dict[str, Any]) -> dict[str, Any]:
    if engine_offline():
        return enqueue_offline(db_path, owner=owner, tool='generate_batch', payload=payload)
    job = create_job(db_path, owner=owner, kind='batch', payload=payload)
    _spawn(_run_batch, db_path, root, owner, job['id'], payload)
    return {'job_id': job['id'], 'project_id': None, 'status': 'queued'}


def _materialize_manifest(root: Path, job_id: str, payload: dict[str, Any]) -> Path:
    if payload.get('manifest_path'):
        return _contained(root, Path(payload['manifest_path']))
    data = payload.get('manifest')
    if not isinstance(data, dict):
        concepts = payload.get('concepts') or []
        data = {
            'channel': payload.get('channel') or 'CLIPEX',
            'style_preset': payload.get('style_preset') or 'ricks_clips_stickman',
            'concepts': concepts,
        }
    path = Path(root) / 'generator' / 'batches' / job_id / 'manifest.json'
    save_manifest(path, data)
    return path


def _run_batch(db_path: Path, root: Path, owner: str, job_id: str, payload: dict[str, Any]) -> None:
    try:
        update_job(db_path, job_id, status='running', stage='batch', shot_index=0)
        manifest = _materialize_manifest(root, job_id, payload)
        workspace = manifest.parent
        update_job(db_path, job_id, workdir=str(workspace))
        project_ids: list[str] = []

        def _on_video(item: dict[str, Any]) -> None:
            report = item.get('report') or {}
            if item.get('status') == 'done' and not item.get('skipped') and report.get('mp4_path'):
                board_path = Path(report.get('storyboard_path') or '')
                board = json.loads(board_path.read_text(encoding='utf-8')) if board_path.is_file() else {'title': item['id']}
                project_id = register_generated_project(
                    root=root, db_path=db_path, owner=owner,
                    mp4_path=Path(item['mp4_path']), storyboard=board,
                    words=report.get('words') or [], report=report,
                )
                project_ids.append(project_id)
                from clipper.generator.batch_runner import update_concept
                update_concept(manifest, item['id'], project_id=project_id)
            update_job(
                db_path, job_id,
                stage='batch', shot_index=len(project_ids),
                project_id=project_ids[-1] if project_ids else None,
                qa_report={'results_so_far': len(project_ids), 'manifest_path': str(manifest)},
            )

        summary = run_batch(
            manifest,
            workspace=workspace,
            provider_mode=str(payload.get('provider_mode') or 'local_rig'),
            concurrency=int(payload.get('concurrency') or 1),
            on_video=_on_video,
        )
        failed = [item for item in summary['results'] if item.get('status') == 'failed']
        update_job(
            db_path, job_id,
            status='failed' if failed else 'complete',
            stage='failed' if failed else 'done',
            error=(failed[0].get('error') if failed else None),
            project_id=project_ids[-1] if project_ids else None,
            mp4_path=str(manifest),
            qa_report={'summary': {k: summary[k] for k in ('done', 'total', 'manifest_path')}, 'project_ids': project_ids},
        )
    except Exception as exc:
        update_job(db_path, job_id, status='failed', stage='failed', error=str(exc)[:500])


def read_job(db_path: Path, job_id: str, owner: str) -> dict[str, Any] | None:
    item = get_job(db_path, job_id, owner)
    if not item:
        return None
    public = public_job(item)
    report = public.get('qa_report') if isinstance(public.get('qa_report'), dict) else {}
    frames = []
    for index, key in enumerate(report.get('keyframes') or [], start=1):
        path = key.get('path') if isinstance(key, dict) else None
        frames.append({
            'index': index,
            'url': f'/api/generator/keyframe?job_id={job_id}&index={index}',
            'qa_ok': bool((key.get('qa') or {}).get('ok')) if isinstance(key, dict) else False,
            'exists': bool(path and Path(path).is_file()),
        })
    if frames:
        public['keyframes'] = frames
    return public


def keyframe_file(db_path: Path, job_id: str, owner: str, index: int) -> Path | None:
    item = get_job(db_path, job_id, owner)
    if not item:
        return None
    report = item.get('qa_report') if isinstance(item.get('qa_report'), dict) else {}
    keys = report.get('keyframes') or []
    if not 1 <= index <= len(keys):
        workdir = item.get('workdir')
        if workdir:
            candidate = Path(workdir) / f'keyframe_{index - 1}.png'
            return candidate if candidate.is_file() else None
        return None
    path = Path(str((keys[index - 1] or {}).get('path') or ''))
    return path if path.is_file() else None


def regenerate_keyframe(db_path: Path, root: Path, owner: str, job_id: str, shot_index: int) -> dict[str, Any]:
    item = get_job(db_path, job_id, owner)
    if not item:
        raise KeyError(job_id)
    workdir = Path(item.get('workdir') or '')
    board_path = workdir / 'storyboard.json'
    if not board_path.is_file():
        raise FileNotFoundError('Storyboard for this job is not on disk')
    board = json.loads(board_path.read_text(encoding='utf-8'))
    shot = next((s for s in board['shots'] if int(s['index']) == int(shot_index)), None)
    if shot is None:
        shot = next((s for s in board['shots'] if int(s['index']) == int(shot_index) - 1), None)
    if not shot:
        raise KeyError(f'shot {shot_index}')
    dest = workdir / f"keyframe_{int(shot['index'])}.png"
    image = LocalRigProvider()
    image.generate_keyframe(
        shot.get('visual_prompt') or shot.get('vo_text') or '',
        dest,
        metadata={'lane': board.get('lane') or 'comedy', 'beat': shot.get('beat'), 'emotion': shot.get('emotion'), 'characters': board.get('character_sheet')},
    )
    verdict = inspect_keyframe(dest)
    report = item.get('qa_report') if isinstance(item.get('qa_report'), dict) else {}
    keys = list(report.get('keyframes') or [])
    slot = int(shot['index'])
    while len(keys) <= slot:
        keys.append({})
    keys[slot] = {'path': str(dest), 'qa': {'ok': verdict.passed, 'reasons': verdict.reasons}}
    report['keyframes'] = keys
    retries = int(item.get('qa_retries') or 0) + (0 if verdict.passed else 1)
    update_job(db_path, job_id, qa_report=report, qa_retries=retries, stage='keyframe_regenerated', shot_index=slot + 1)
    return {'ok': verdict.passed, 'qa': {'ok': verdict.passed, 'reasons': verdict.reasons}, 'url': f'/api/generator/keyframe?job_id={job_id}&index={slot + 1}', 'qa_retries': retries}


def schedule_youtube(db_path: Path, root: Path, owner: str, payload: dict[str, Any], *, http_client=None) -> dict[str, Any]:
    if engine_offline():
        return enqueue_offline(db_path, owner=owner, tool='schedule_youtube_short', payload=payload)
    project_id = str(payload.get('project_id') or '')
    if project_id:
        video = _contained(root, Path(root) / project_id / 'source.mp4')
    else:
        video = _contained(root, Path(str(payload.get('mp4_path') or '')))
    manifest = Path(payload['manifest_path']) if payload.get('manifest_path') else None
    if manifest:
        manifest = _contained(root, manifest)
    try:
        return schedule_short(
            mp4_path=video,
            title=str(payload.get('title') or 'CLIPEX Short'),
            description=str(payload.get('description') or ''),
            tags=list(payload.get('tags') or []),
            publish_at=str(payload.get('publish_at') or ''),
            made_for_kids=payload.get('made_for_kids') if isinstance(payload.get('made_for_kids'), bool) else False,
            manifest_path=manifest,
            concept_id=str(payload['concept_id']) if payload.get('concept_id') else None,
            http_client=http_client,
        )
    except YouTubeScheduleError as exc:
        return {'ok': False, 'uploaded': False, 'error': str(exc), 'status': 'error'}


def resume_offline_queue(db_path: Path, root: Path) -> int:
    if engine_offline():
        return 0
    resumed = 0
    for item in pending_offline(db_path):
        with _STARTED_LOCK:
            if item['id'] in _STARTED:
                continue
            _STARTED.add(item['id'])
        mark_offline_picked(db_path, item['id'])
        tool = item['tool']
        payload = item['payload']
        owner = item['owner']
        job_id = item['job_id']
        update_job(db_path, job_id, status='queued', stage='resumed', error=None)
        if tool == 'generate_batch':
            _spawn(_run_batch, db_path, root, owner, job_id, payload)
        elif tool == 'generate_short':
            workdir = Path(root) / 'generator' / 'jobs' / job_id
            update_job(db_path, job_id, workdir=str(workdir))
            _spawn(_run_short, db_path, root, owner, job_id, payload, workdir)
        resumed += 1
    return resumed
