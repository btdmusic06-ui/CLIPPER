"""HTTP routes for the Shorts generator. Mounted by clipper.api."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from clipper.generator import service
from clipper.generator.providers.base import ProviderUnavailable
from clipper.generator.youtube_scheduler import YouTubeError

router = APIRouter()


def require_account(request: Request) -> dict[str, Any]:
    from clipper import api
    return api.current_account(request)


def _root():
    from clipper import api
    return api.ROOT


def _db():
    from clipper import api
    return api.db_path()


class StoryboardRequest(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    lane: str = Field(default='comedy', max_length=16)
    hook: str = Field(min_length=1, max_length=400)
    premise: str = Field(default='', max_length=800)
    takeaway: str = Field(min_length=1, max_length=400)
    style_preset: str = Field(default='ricks_clips_stickman', max_length=64)
    target_duration_s: float | None = Field(default=None, ge=20, le=25)


class ShortRequest(BaseModel):
    title: str = Field(default='', max_length=180)
    lane: str = Field(default='comedy', max_length=16)
    hook: str = Field(default='', max_length=400)
    premise: str = Field(default='', max_length=800)
    takeaway: str = Field(default='', max_length=400)
    style_preset: str = Field(default='ricks_clips_stickman', max_length=64)
    target_duration_s: float | None = Field(default=None, ge=20, le=25)
    storyboard_id: str | None = Field(default=None, max_length=32)
    prompt: str | None = Field(default=None, max_length=800)
    provider_mode: str = Field(default='free', max_length=32)
    voice: str = Field(default='', max_length=64)
    qa_strict: bool = True


class BatchRequest(BaseModel):
    manifest: dict[str, Any] | None = None
    manifest_path: str | None = Field(default=None, max_length=400)
    concepts: list[dict[str, Any]] | None = None
    style_preset: str = Field(default='ricks_clips_stickman', max_length=64)
    concurrency: int = Field(default=2, ge=1, le=4)
    limit: int | None = Field(default=None, ge=1, le=60)
    provider_mode: str = Field(default='free', max_length=32)
    export_dir: str | None = Field(default=None, max_length=400)
    auto_schedule_youtube: bool = False
    made_for_kids: bool = False
    channel: str = Field(default='CLIPEX', max_length=80)


class QuoteRequest(BaseModel):
    tier: str = Field(default='free', max_length=32)
    prompt: str = Field(default='stickman in a sunny park', max_length=400)


class YouTubeRequest(BaseModel):
    project_id: str | None = Field(default=None, max_length=32)
    mp4_path: str | None = Field(default=None, max_length=400)
    manifest_path: str | None = Field(default=None, max_length=400)
    concept_id: str | None = Field(default=None, max_length=32)
    title: str | None = Field(default=None, max_length=100)
    description: str = Field(default='', max_length=5000)
    tags: list[str] = Field(default_factory=list, max_length=15)
    publish_at: str = Field(min_length=10, max_length=40)
    made_for_kids: bool = False


def _concept(body: StoryboardRequest) -> dict[str, Any]:
    return body.model_dump()


@router.get('/api/generator/presets')
def generator_presets(account: dict = Depends(require_account)):
    del account
    return service.list_presets()


@router.post('/api/generator/storyboards')
def generator_storyboard(body: StoryboardRequest, account: dict = Depends(require_account)):
    del account
    try:
        return service.create_storyboard(_root(), _concept(body))
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post('/api/generator/shorts', status_code=202)
def generator_short(body: ShortRequest, account: dict = Depends(require_account)):
    concept = _concept(body)
    if body.storyboard_id:
        board = _root() / '_generator_storyboards' / f'{body.storyboard_id}.json'
        if not board.is_file():
            raise HTTPException(404, 'storyboard not found')
        saved = __import__('json').loads(board.read_text(encoding='utf-8'))
        concept['title'] = saved.get('title') or concept['title']
        concept['lane'] = saved.get('lane') or concept['lane']
        concept['style_preset'] = saved.get('style_preset') or concept['style_preset']
    if body.prompt and not concept.get('hook'):
        concept['hook'] = body.prompt
        concept['title'] = concept.get('title') or body.prompt[:80]
        concept['takeaway'] = concept.get('takeaway') or body.prompt[:80]
    try:
        return service.start_short(
            _root(), _db(), account['id'], concept,
            provider_mode=body.provider_mode, voice=body.voice, qa_strict=body.qa_strict,
        )
    except ProviderUnavailable as exc:
        raise HTTPException(422, str(exc)) from exc
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post('/api/generator/batches', status_code=202)
def generator_batch(body: BatchRequest, account: dict = Depends(require_account)):
    try:
        return service.start_batch(_root(), _db(), account['id'], body.model_dump())
    except ProviderUnavailable as exc:
        raise HTTPException(422, str(exc)) from exc
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get('/api/generator/jobs/{job_id}')
def generator_job(job_id: str, account: dict = Depends(require_account)):
    try:
        return service.get_job(_root(), job_id, account['id'])
    except KeyError as exc:
        raise HTTPException(404, 'job not found') from exc
    except ValueError as exc:
        raise HTTPException(404, 'job not found') from exc


@router.get('/api/generator/jobs/{job_id}/frames/{shot_index}')
def generator_frame(job_id: str, shot_index: int, account: dict = Depends(require_account)):
    try:
        path = service.frame_path(_root(), job_id, account['id'], shot_index)
    except KeyError as exc:
        raise HTTPException(404, 'job not found') from exc
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return FileResponse(path, media_type='image/png')


@router.post('/api/generator/jobs/{job_id}/shots/{shot_index}/regenerate')
def generator_regenerate(job_id: str, shot_index: int, account: dict = Depends(require_account)):
    try:
        return service.regenerate_keyframe(_root(), job_id, account['id'], shot_index)
    except KeyError as exc:
        raise HTTPException(404, 'job not found') from exc
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    except (ValueError, ProviderUnavailable) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post('/api/generator/quote')
def generator_quote(body: QuoteRequest, account: dict = Depends(require_account)):
    del account
    try:
        return service.quote_tier(body.tier, body.prompt)
    except ProviderUnavailable as exc:
        raise HTTPException(422, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post('/api/generator/youtube')
def generator_youtube(body: YouTubeRequest, account: dict = Depends(require_account)):
    if body.project_id:
        from clipper import api
        api.job(body.project_id, account['id'], require_write=True)
    try:
        return service.schedule_short(_root(), account['id'], body.model_dump())
    except YouTubeError as exc:
        raise HTTPException(422, str(exc)) from exc
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(422, str(exc)) from exc
