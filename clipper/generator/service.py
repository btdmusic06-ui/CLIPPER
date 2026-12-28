"""Job orchestration shared by the HTTP API and MCP tools."""
from __future__ import annotations

import json
import os
import threading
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
from clipper.generator.pipeline import generate_short
from clipper.generator.planner import list_presets, plan_storyboard, save_storyboard
from clipper.generator.projects import register_generated_project
from clipper.generator.providers.local_rig import LocalRigImageProvider
from clipper.generator.providers.registry import describe_providers
from clipper.generator.qa_gate import HeuristicQAProvider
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


def presets_payload() -> dict[str, Any]:
    info = describe_providers()
    return {
        'presets': list_presets(),
        'providers': info,
        'engine': 'offline' if engine_offline() else 'ready',
        'paid_keys_required': False,
    }


def create_storyboard(root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    board = plan_storyboard(
        title=str(payload.get('title') or ''),
        lane=str(payload.get('lane') or 'comedy'),
        hook=str(payload.get('hook') or ''),
        premise=str(payload.get('premise') or ''),
        takeaway=str(payload.get('takeaway') or ''),
        prompt=str(payload.get('prompt') or ''),
        style_preset=str(payload.get('style_preset') or 'ricks_clips_stickman'),
        target_duration_s=float(payload.get('target_duration_s') or 20.13),
    )
    dest = Path(root) / 'generator' / 'storyboards' / f"{board['id']}.json"
    save_storyboard(board, dest)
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

        def _progress(event: dict[str, Any]) -> None:
            fields: dict[str, Any] = {}
            if event.get('stage'):
                fields['stage'] = event['stage']
            if event.get('shot_index') is not None:
                fields['shot_index'] = int(event['shot_index'])
            if fields:
                update_job(db_path, job_id, **fields)

        storyboard = payload.get('storyboard')
        if not storyboard and payload.get('storyboard_id'):
            path = Path(root) / 'generator' / 'storyboards' / f"{payload['storyboard_id']}.json"
            if path.is_file():
                storyboard = json.loads(path.read_text(encoding='utf-8'))
        report = generate_short(
            workdir,
            storyboard=storyboard if isinstance(storyboard, dict) else None,
            prompt=str(payload.get('prompt') or ''),
            title=str(payload.get('title') or ''),
            lane=str(payload.get('lane') or 'comedy'),
            hook=str(payload.get('hook') or ''),
            premise=str(payload.get('premise') or ''),
            takeaway=str(payload.get('takeaway') or ''),
            style_preset=str(payload.get('style_preset') or 'ricks_clips_stickman'),
            provider_mode=str(payload.get('provider_mode') or 'local_rig'),
            voice=payload.get('voice') or None,
            qa_strict=bool(payload.get('qa_strict', True)),
            progress=_progress,
        )
        board = json.loads((workdir / 'storyboard.json').read_text(encoding='utf-8'))
        project_id = register_generated_project(
            root=root, db_path=db_path, owner=owner, mp4_path=Path(report['mp4_path']),
            storyboard=board, words=report.get('words') or [], report=report,
        )
        update_job(
            db_path, job_id,
            status='complete', stage='done', project_id=project_id, mp4_path=str(Path(root) / project_id / 'clip-1.mp4'),
            qa_retries=int(report.get('qa_retries') or 0), qa_report=report,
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
            'url': f'/api/generator/jobs/{job_id}/keyframes/{index}',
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
            candidate = Path(workdir) / 'keyframes' / f'shot_{index:02d}.png'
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
    if not shot:
        raise KeyError(f'shot {shot_index}')
    dest = workdir / 'keyframes' / f'shot_{int(shot_index):02d}.png'
    shot = dict(shot, lane=board.get('lane') or 'comedy')
    image = LocalRigImageProvider()
    image.generate_keyframe(shot['visual_prompt'], dest, shot=shot, preset={}, seed=int(shot_index) + 50)
    qa = HeuristicQAProvider().inspect_keyframe(dest, shot=shot, preset={})
    report = item.get('qa_report') if isinstance(item.get('qa_report'), dict) else {}
    keys = list(report.get('keyframes') or [])
    while len(keys) < shot_index:
        keys.append({})
    keys[shot_index - 1] = {'path': str(dest), 'qa': qa}
    report['keyframes'] = keys
    retries = int(item.get('qa_retries') or 0) + (0 if qa.get('ok') else 1)
    update_job(db_path, job_id, qa_report=report, qa_retries=retries, stage='keyframe_regenerated', shot_index=shot_index)
    return {'ok': bool(qa.get('ok')), 'qa': qa, 'url': f'/api/generator/jobs/{job_id}/keyframes/{shot_index}', 'qa_retries': retries}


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
            made_for_kids=payload.get('made_for_kids') if isinstance(payload.get('made_for_kids'), bool) else None,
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
