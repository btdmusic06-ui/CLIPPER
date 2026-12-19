import io, json, os, re, sqlite3, shutil, uuid, math, subprocess, tempfile, zipfile
from contextlib import closing
from pathlib import Path
from typing import Literal
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Response, Depends
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from clipper import media_env
from clipper import ingestion
from clipper import vision
from clipper import accounts
from clipper.engine import candidates
from clipper.advanced import rank, render
from clipper.intelligence import ollama_embed, ollama_rerank_clips, score_candidate

ROOT = media_env.default_data_dir()
ROOT.mkdir(parents=True, exist_ok=True)
app = FastAPI(title='CLIPPER local API')
from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        'http://127.0.0.1:8000',
        'http://localhost:8000',
        'http://127.0.0.1:3000',
        'http://localhost:3000',
        'http://127.0.0.1:5273',
        'http://localhost:5273',
        'app://clipper',
    ],
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)
pool = ThreadPoolExecutor(max_workers=1)
COOKIE = 'clipper_session'

TARGET_LENGTH_BOUNDS = {
    'auto': (15, 60),
    'short': (10, 30),
    'medium': (30, 60),
    'long': (60, 90),
}


def db_path():
    return ROOT / 'jobs.db'


def db():
    c = sqlite3.connect(db_path())
    c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
    if 'owner' not in {r[1] for r in c.execute('PRAGMA table_info(jobs)')}:
        c.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
        c.commit()
    return c


def state(id, status, error=None):
    with closing(db()) as c, c:
        c.execute('UPDATE jobs SET status=?,error=? WHERE id=?', (status, error, id))


@app.middleware('http')
async def same_origin(request: Request, call_next):
    if request.method not in ('GET', 'HEAD', 'OPTIONS'):
        origin = request.headers.get('origin')
        if origin:
            host = request.headers.get('host', '')
            allowed = {
                os.environ.get('CLIPPER_ORIGIN', 'http://127.0.0.1:8000'),
                'http://' + host,
                'https://' + host,
                'http://127.0.0.1:8000',
                'http://localhost:8000',
                'http://127.0.0.1:3000',
                'http://localhost:3000',
                'http://127.0.0.1:5273',
                'http://localhost:5273',
                'app://clipper',
            }
            extra = os.environ.get('CLIPPER_CORS_ORIGINS', '')
            for item in extra.split(','):
                item = item.strip()
                if item:
                    allowed.add(item)
            if origin not in allowed:
                return JSONResponse(status_code=403, content={'detail': 'Cross-origin request rejected'})
    return await call_next(request)


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)


class UrlImportRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)
    query: str = Field(default='', max_length=1000)
    language: str | None = Field(default=None, max_length=16)
    target_length: Literal['auto', 'short', 'medium', 'long'] = 'auto'
    auto_edit: bool = False


class BatchZipRequest(BaseModel):
    clips: list[int] = Field(default_factory=list, max_length=50)
    revisions: list[str] = Field(default_factory=list, max_length=50)
    prefer_latest_revision: bool = True


def current_account(request: Request):
    token = request.cookies.get(COOKIE)
    info = accounts.session_account(db_path(), token) if token else None
    if not info:
        raise HTTPException(401, 'Authentication required')
    return info


def public_account(info):
    return {k: info[k] for k in ('email', 'plan', 'used', 'allowance', 'remaining')}


@app.post('/auth/register', status_code=201)
def auth_register(body: Credentials):
    try:
        id = accounts.register(db_path(), body.email, body.password)
    except ValueError as e:
        raise HTTPException(422, str(e))
    except sqlite3.IntegrityError:
        raise HTTPException(409, 'Email already registered')
    return public_account(accounts.account(db_path(), id))


@app.post('/auth/login')
def auth_login(body: Credentials, response: Response):
    id = accounts.verify(db_path(), body.email, body.password)
    if not id:
        raise HTTPException(401, 'Invalid email or password')
    token = accounts.create_session(db_path(), id)
    response.set_cookie(
        COOKIE, token, max_age=accounts.SESSION_TTL, httponly=True,
        samesite='strict', path='/', secure=os.environ.get('CLIPPER_COOKIE_SECURE') == '1',
    )
    return public_account(accounts.account(db_path(), id))


@app.post('/auth/logout')
def auth_logout(request: Request, response: Response, account: dict = Depends(current_account)):
    accounts.revoke_session(db_path(), request.cookies.get(COOKIE))
    response.delete_cookie(COOKIE, path='/', httponly=True, samesite='strict', secure=os.environ.get('CLIPPER_COOKIE_SECURE') == '1')
    return {'status': 'signed out'}


@app.get('/auth/me')
def auth_me(account: dict = Depends(current_account)):
    return public_account(account)


@app.get('/auth/session')
def auth_session(request: Request):
    token = request.cookies.get(COOKIE)
    info = accounts.session_account(db_path(), token) if token else None
    if not info:
        return {'authenticated': False, 'account': None}
    return {'authenticated': True, 'account': public_account(info)}


def job(id, owner):
    if not re.fullmatch('[a-f0-9]{32}', id or ''):
        raise HTTPException(404, 'Project not found')
    with closing(db()) as c:
        row = c.execute('SELECT status,error FROM jobs WHERE id=? AND owner=?', (id, owner)).fetchone()
    if not row:
        raise HTTPException(404, 'Project not found')
    return dict(id=id, status=row[0], error=row[1])


def clip_list(id, owner):
    if job(id, owner)['status'] != 'complete':
        raise HTTPException(409, 'Not complete')
    return json.loads((ROOT / id / 'manifest.json').read_text())


def probe_duration(path):
    info = media_env.probe_media(path)
    value = info.get('duration')
    return value if isinstance(value, (int, float)) and math.isfinite(value) and value > 0 else None


def billable_minutes(duration):
    if not isinstance(duration, (int, float)) or not math.isfinite(duration) or duration <= 0:
        raise HTTPException(422, 'Unable to determine video duration')
    return max(1, math.ceil(duration / 60))


def _validate_transcript(transcript: str):
    try:
        words = json.loads(transcript) if transcript else None
        if words is not None:
            if not isinstance(words, list) or not 0 < len(words) <= 100000:
                raise ValueError()
            last = 0
            for w in words:
                if (
                    not isinstance(w['text'], str)
                    or len(w['text']) > 500
                    or not all(type(w[k]) in (int, float) and math.isfinite(w[k]) for k in ('start', 'end'))
                    or not last <= w['start'] < w['end'] <= 86400
                ):
                    raise ValueError()
                last = w['start']
        return words
    except Exception:
        raise HTTPException(422, 'Invalid transcript')


def _enqueue_project(media_file: Path, *, account: dict, words, query: str, language: str | None = None, target_length: str = 'auto', source_meta: dict | None = None, auto_edit: bool = False):
    probe = media_env.probe_media(media_file)
    w, h = probe.get('width') or 0, probe.get('height') or 0
    if w > ingestion.MAX_VIDEO_DIMENSION or h > ingestion.MAX_VIDEO_DIMENSION:
        raise HTTPException(422, f'Video dimensions ({w}x{h}) exceed {ingestion.MAX_VIDEO_DIMENSION}px limit')
    duration = probe.get('duration')
    if duration is not None and duration > ingestion.MAX_DURATION_SECONDS:
        raise HTTPException(422, f'Video duration exceeds {ingestion.MAX_DURATION_SECONDS // 3600}-hour limit')
    if duration is None and words:
        duration = max(w['end'] for w in words)
    minutes = billable_minutes(duration)
    path = db_path()
    if not accounts.charge(path, account['id'], minutes):
        info = accounts.account(path, account['id']) or account
        raise HTTPException(
            402,
            f"Monthly allowance exceeded: plan '{info['plan']}' allows {info['allowance']} minutes, "
            f"{info['remaining']} remaining, {minutes} required",
        )
    id = uuid.uuid4().hex
    p = ROOT / id
    try:
        p.mkdir()
        shutil.move(str(media_file), str(p / 'source.mp4'))
        req_payload = {
            'words': words,
            'query': query,
            'language': language,
            'target_length': target_length,
            'source_meta': source_meta or {},
            'auto_edit': bool(auto_edit),
        }
        (p / 'request.json').write_text(json.dumps(req_payload))
        with closing(db()) as c, c:
            c.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,NULL,?)', (id, 'queued', account['id']))
    except Exception:
        shutil.rmtree(p, ignore_errors=True)
        try:
            accounts.refund(path, account['id'], minutes)
        except Exception:
            pass
        raise HTTPException(500, 'Could not create project')
    pool.submit(process, id, words, query, language, target_length, auto_edit)
    return {'id': id, 'status': 'queued', 'billed_minutes': minutes}


def _owner_of(project_id):
    with closing(db()) as c:
        row = c.execute('SELECT owner FROM jobs WHERE id=?', (project_id,)).fetchone()
    return row[0] if row else None


def _attach_logo(spec, account_id):
    from clipper import brandkit
    brand = spec.get('brand') or {}
    if brand.get('custom_logo'):
        logo = brandkit.asset_file(ROOT, account_id, 'logo')
        if logo is None:
            raise HTTPException(422, 'Brand logo has not been uploaded')
        spec['logo_path'] = str(logo)
    for part in spec.get('parts') or []:
        part_brand = part.get('brand') or {}
        if part_brand.get('custom_logo'):
            logo = brandkit.asset_file(ROOT, account_id, 'logo')
            if logo is None:
                raise HTTPException(422, 'Brand logo has not been uploaded')
            part['logo_path'] = str(logo)
    return spec


def _finish_render(out, spec, account_id):
    from clipper import compose
    try:
        spec['finishing'] = compose.apply_finishing(out, spec, ROOT, account_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(500, 'Finishing failed')


def _auto_edit_first_clip(id, clip):
    from clipper.editor import Edit, prepare, export
    from clipper.vision import ReframeOptions
    from clipper.audio_ops import AudioOptions
    owner = _owner_of(id)
    spec = prepare(
        clip,
        Edit(
            start=clip['start'],
            end=clip['end'],
            reframe=ReframeOptions(mode='auto'),
            audio=AudioOptions(denoise=True, loudnorm=True),
        ),
    )
    if owner:
        _attach_logo(spec, owner)
    rev = uuid.uuid4().hex
    p = ROOT / id
    out = p / f'edit-{rev}.mp4'
    try:
        export(p / 'source.mp4', spec, out)
        if owner:
            _finish_render(out, spec, owner)
    except Exception as exc:
        out.unlink(missing_ok=True)
        meta_file = p / 'meta.json'
        if meta_file.is_file():
            try:
                meta = json.loads(meta_file.read_text())
                meta['auto_edit_error'] = str(exc)[:220]
                meta_file.write_text(json.dumps(meta))
            except Exception:
                pass
        return
    stored = dict(spec, index=1)
    stored.pop('tracking', None)
    stored.pop('logo_path', None)
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))


def process(id, words, query, language=None, target_length='auto', auto_edit=False):
    p = ROOT / id
    state(id, 'processing')
    try:
        transcription_meta = {'engine': 'provided'}
        if words is None:
            words, transcription_meta = ingestion.transcribe_video(p / 'source.mp4', language=language)
            if not words:
                raise ValueError('No speech detected in video')
            (p / 'transcript.json').write_text(json.dumps({'words': words, 'meta': transcription_meta}))

        from clipper.analysis.diarization import assign_speakers, diarize_speakers
        diarization = diarize_speakers(p / 'source.mp4')
        if diarization.get('available') and diarization.get('turns'):
            words = assign_speakers(words, diarization['turns'])
            transcription_meta = dict(transcription_meta)
            transcription_meta['diarization'] = {
                'engine': diarization['engine'],
                'speakers': diarization.get('speakers') or [],
                'turns': len(diarization.get('turns') or []),
            }
        else:
            transcription_meta = dict(transcription_meta)
            transcription_meta['diarization'] = {
                'engine': diarization.get('engine'),
                'available': False,
                'reason': diarization.get('reason'),
            }
        (p / 'transcript.json').write_text(json.dumps({'words': words, 'meta': transcription_meta}))
        (p / 'diarization.json').write_text(json.dumps(diarization))

        min_d, max_d = TARGET_LENGTH_BOUNDS.get(target_length or 'auto', (15, 60))
        total_span = (words[-1]['end'] - words[0]['start']) if words else 0
        if 0 < total_span < min_d:
            min_d = max(1.0, round(total_span * 0.5, 2))

        semantic = os.environ.get('CLIPPER_SEMANTIC') == '1' and bool(query)
        clips = candidates(
            words,
            query=query,
            embed=ollama_embed if semantic else None,
            min_duration=min_d,
            max_duration=max_d,
        )
        from clipper.analysis.clipsai_backend import find_clip_windows, words_in_window
        clipsai_result = find_clip_windows(p / 'source.mp4', min_duration=min_d, max_duration=max_d)
        if clipsai_result.get('available') and clipsai_result.get('windows'):
            refined = []
            for window in clipsai_result['windows']:
                ws = words_in_window(words, window['start'], window['end'])
                if len(ws) < 2:
                    continue
                scored = score_candidate(ws, query=query)
                refined.append(dict(
                    start=ws[0]['start'],
                    end=ws[-1]['end'],
                    score=scored['score'],
                    subscores=scored['subscores'],
                    reasons=scored['reasons'],
                    hook_window=scored['hook_window'],
                    scoring_mode='clipsai+' + scored['scoring_mode'],
                    words=ws,
                ))
            if refined:
                clips = rank(refined, query)[:5]
        if not semantic:
            clips = rank(clips, query)
        if os.environ.get('CLIPPER_OLLAMA') == '1' and clips:
            clips = ollama_rerank_clips(clips, query=query)
        if not clips:
            raise ValueError('No eligible clips')

        # Engine 3: Real face & active-speaker tracking when OpenCV is available
        caps = media_env.capabilities()
        run_vision = bool(caps['opencv']['available']) and os.environ.get('CLIPPER_FACE_CROP', '1') != '0'
        for i, c in enumerate(clips, 1):
            tracking = None
            if run_vision:
                try:
                    tracking = vision.analyze_video_tracking(
                        p / 'source.mp4', c['start'], c['end'],
                        target_ratio='9:16', hook_window=c.get('hook_window'),
                    )
                    if tracking.get('frames_sampled', 0) > 0:
                        c['tracking'] = tracking
                        # Update visual subscore from real detected face confidence while preserving Ollama metadata
                        qwen_reasons = [r for r in c.get('reasons', []) if r.startswith('Qwen:')]
                        rescored = score_candidate(
                            c['words'], query=query,
                            visual_confidence=tracking.get('tracking_confidence'),
                        )
                        c['subscores'] = rescored['subscores']
                        base_s = rescored['score']
                        c['score'] = round(0.65 * base_s + 0.35 * c['ollama_score'], 2) if 'ollama_score' in c else base_s
                        c['reasons'] = rescored['reasons'] + qwen_reasons
                        c['hook_window'] = rescored['hook_window']
                except Exception:
                    tracking = None

            render(p / 'source.mp4', c, p / f'clip-{i}.mp4', tracking=tracking)

        meta = {
            'transcription': transcription_meta,
            'source': media_env.probe_media(p / 'source.mp4'),
            'clip_count': len(clips),
            'clipsai': {
                'engine': clipsai_result.get('engine'),
                'available': bool(clipsai_result.get('available')),
                'reason': clipsai_result.get('reason'),
            },
            'diarization': transcription_meta.get('diarization'),
        }
        (p / 'meta.json').write_text(json.dumps(meta))
        (p / 'manifest.json').write_text(json.dumps(clips))
        if auto_edit and clips:
            _auto_edit_first_clip(id, clips[0])
        state(id, 'complete')
    except Exception as exc:
        state(id, 'failed', f'Processing failed: {str(exc)[:220]}')


@app.get('/health')
def health():
    caps = media_env.capabilities()
    return {
        'status': 'ok',
        'ffmpeg': caps['ffmpeg']['available'],
        'ffprobe': caps['ffprobe']['available'],
        'nvenc': caps['nvenc']['available'],
        'cuda': caps['cuda']['available'],
    }


@app.get('/api/capabilities')
def api_capabilities(refresh: int = 0):
    return media_env.capabilities(refresh=bool(refresh))


@app.post('/projects', status_code=202)
def create(
    video: UploadFile | None = File(None),
    url: str = Form(''),
    transcript: str = Form(''),
    query: str = Form(''),
    language: str = Form(''),
    target_length: str = Form('auto'),
    auto_edit: str = Form(''),
    account: dict = Depends(current_account),
):
    words = _validate_transcript(transcript)
    if len(query) > 1000:
        raise HTTPException(422, 'Query too long')
    if target_length not in TARGET_LENGTH_BOUNDS:
        raise HTTPException(422, 'Invalid target_length')
    clean_lang = language.strip()[:16] or None
    run_auto_edit = str(auto_edit).strip().lower() in ('1', 'true', 'yes', 'on')

    if url and url.strip():
        try:
            ingestion.validate_public_url(url.strip(), resolve_dns=True)
        except ingestion.UnsafeURLError as exc:
            raise HTTPException(422, str(exc))
        with tempfile.TemporaryDirectory() as tmp:
            try:
                downloaded, meta = ingestion.download_remote_media(url.strip(), Path(tmp))
            except ingestion.UnsafeURLError as exc:
                raise HTTPException(422, str(exc))
            except ValueError as exc:
                raise HTTPException(422, str(exc))
            return _enqueue_project(
                downloaded, account=account, words=words, query=query,
                language=clean_lang, target_length=target_length, source_meta=meta, auto_edit=run_auto_edit,
            )

    if video is None:
        raise HTTPException(422, 'Either video file or URL is required')

    with tempfile.TemporaryDirectory() as tmp:
        upload = Path(tmp) / 'upload'
        try:
            with upload.open('wb') as f:
                size = 0
                while chunk := video.file.read(1024 * 1024):
                    size += len(chunk)
                    if size > ingestion.max_upload_bytes():
                        raise HTTPException(413, f'Upload exceeds {ingestion.max_upload_bytes() // (1024 * 1024)} MiB')
                    f.write(chunk)
            if not size:
                raise HTTPException(422, 'Empty upload')
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(400, 'Invalid upload')
        return _enqueue_project(
            upload, account=account, words=words, query=query,
            language=clean_lang, target_length=target_length, auto_edit=run_auto_edit,
        )


@app.post('/projects/import-url', status_code=202)
def import_url(body: UrlImportRequest, account: dict = Depends(current_account)):
    try:
        ingestion.validate_public_url(body.url, resolve_dns=True)
    except ingestion.UnsafeURLError as exc:
        raise HTTPException(422, str(exc))
    with tempfile.TemporaryDirectory() as tmp:
        try:
            downloaded, meta = ingestion.download_remote_media(body.url, Path(tmp))
        except ingestion.UnsafeURLError as exc:
            raise HTTPException(422, str(exc))
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        return _enqueue_project(
            downloaded, account=account, words=None, query=body.query,
            language=body.language, target_length=body.target_length, source_meta=meta, auto_edit=body.auto_edit,
        )


@app.get('/projects/{id}')
def status(id: str, account: dict = Depends(current_account)):
    info = job(id, account['id'])
    meta_file = ROOT / id / 'meta.json'
    if meta_file.is_file():
        try:
            info['meta'] = json.loads(meta_file.read_text())
        except Exception:
            pass
    return info


@app.get('/projects/{id}/clips')
def clips(id: str, account: dict = Depends(current_account)):
    return clip_list(id, account['id'])


@app.get('/projects/{id}/transcript')
def project_transcript(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    tfile = ROOT / id / 'transcript.json'
    if tfile.is_file():
        return json.loads(tfile.read_text())
    rfile = ROOT / id / 'request.json'
    if rfile.is_file():
        req = json.loads(rfile.read_text())
        if req.get('words'):
            return {'words': req['words'], 'meta': {'engine': 'provided'}}
    raise HTTPException(404, 'Transcript not available')


@app.get('/projects/{id}/clips/{index}/tracking')
def clip_tracking(id: str, index: int, ratio: str = '9:16', account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    clip = items[index - 1]
    if clip.get('tracking') and ratio == '9:16':
        return clip['tracking']
    src = ROOT / id / 'source.mp4'
    if not src.is_file() or not media_env.capabilities()['opencv']['available']:
        raise HTTPException(404, 'Tracking metadata unavailable')
    tracking = vision.analyze_video_tracking(
        src, clip['start'], clip['end'],
        target_ratio=ratio if ratio in vision.SAFE_ZONES else '9:16',
        hook_window=clip.get('hook_window'),
    )
    return tracking


@app.get('/projects/{id}/clips/{index}/download')
def download(id: str, index: int, account: dict = Depends(current_account)):
    if job(id, account['id'])['status'] != 'complete':
        raise HTTPException(409, 'Not complete')
    p = ROOT / id / f'clip-{index}.mp4'
    if not p.is_file():
        raise HTTPException(404, 'Clip not found')
    return FileResponse(p, media_type='video/mp4', filename=p.name)


@app.post('/projects/{id}/export-zip')
def export_zip(id: str, body: BatchZipRequest, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    p = ROOT / id

    # Index latest revision per clip index
    latest_rev_by_clip: dict[int, tuple[str, Path]] = {}
    for rev_json in sorted(p.glob('edit-*.json'), key=lambda f: f.stat().st_mtime, reverse=True):
        rev_id = rev_json.stem[5:]
        mp4 = rev_json.with_suffix('.mp4')
        if not mp4.is_file():
            continue
        try:
            spec = json.loads(rev_json.read_text())
            c_idx = int(spec.get('index', 0))
        except Exception:
            continue
        if c_idx and c_idx not in latest_rev_by_clip:
            latest_rev_by_clip[c_idx] = (rev_id, mp4)

    entries: list[tuple[str, Path]] = []
    seen_paths: set[Path] = set()

    # Explicit revision IDs
    for rev in body.revisions:
        if not re.fullmatch('[a-f0-9]{32}', rev or ''):
            raise HTTPException(404, f'Revision not found: {rev}')
        mp4 = p / f'edit-{rev}.mp4'
        if not mp4.is_file():
            raise HTTPException(404, f'Revision not found: {rev}')
        if mp4 not in seen_paths:
            entries.append((f'revision-{rev[:8]}.mp4', mp4))
            seen_paths.add(mp4)

    # Selected clip indices (or all clips if neither clips nor revisions specified)
    selected_indices = body.clips if (body.clips or body.revisions) else list(range(1, len(items) + 1))
    for idx in selected_indices:
        if not 1 <= idx <= len(items):
            raise HTTPException(404, f'Clip not found: {idx}')
        if body.prefer_latest_revision and idx in latest_rev_by_clip:
            rev_id, mp4 = latest_rev_by_clip[idx]
            arcname = f'clip-{idx:02d}-rev-{rev_id[:8]}.mp4'
        else:
            mp4 = p / f'clip-{idx}.mp4'
            arcname = f'clip-{idx:02d}.mp4'
        if not mp4.is_file():
            raise HTTPException(404, f'Clip media missing: {idx}')
        if mp4 not in seen_paths:
            entries.append((arcname, mp4))
            seen_paths.add(mp4)

    if not entries:
        raise HTTPException(422, 'No clips or revisions selected for export')

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode='w', compression=zipfile.ZIP_STORED) as zf:
        summary = {'project_id': id, 'files': []}
        for arcname, fpath in entries:
            zf.write(fpath, arcname=arcname)
            summary['files'].append({'name': arcname, 'bytes': fpath.stat().st_size})
        zf.writestr('manifest.json', json.dumps(summary, indent=2))
    buf.seek(0)
    headers = {'Content-Disposition': f'attachment; filename="clipper-{id[:8]}.zip"'}
    return StreamingResponse(buf, media_type='application/zip', headers=headers)


@app.get('/projects')
def list_projects(account: dict = Depends(current_account)):
    with closing(db()) as c:
        rows = [
            dict(id=r[0], status=r[1], error=r[2])
            for r in c.execute('SELECT id,status,error FROM jobs WHERE owner=? ORDER BY rowid DESC', (account['id'],))
        ]
    for info in rows:
        meta_file = ROOT / info['id'] / 'meta.json'
        if meta_file.is_file():
            try:
                info['meta'] = json.loads(meta_file.read_text())
            except Exception:
                pass
        req_file = ROOT / info['id'] / 'request.json'
        if req_file.is_file():
            try:
                req = json.loads(req_file.read_text())
                info['query'] = req.get('query') or ''
                info['target_length'] = req.get('target_length') or 'auto'
                source = (req.get('source_meta') or {})
                if source.get('title'):
                    info['title'] = source['title']
            except Exception:
                pass
    return rows


from fastapi.staticfiles import StaticFiles


@app.get('/')
def landing():
    return FileResponse(Path(__file__).parent / 'web' / 'index.html')


@app.get('/studio')
def studio():
    return FileResponse(Path(__file__).parent / 'web' / 'studio.html')


@app.get('/favicon.ico')
def favicon():
    return FileResponse(Path(__file__).parent / 'web' / 'brand' / 'favicon.ico', media_type='image/x-icon')


app.mount('/assets', StaticFiles(directory=Path(__file__).parent / 'web'), name='assets')

from clipper.editor import Edit, prepare, export


@app.post('/projects/{id}/clips/{index}/edits')
def edit_clip(id: str, index: int, edit: Edit, account: dict = Depends(current_account)):
    original = clip_list(id, account['id'])
    if not 1 <= index <= len(original):
        raise HTTPException(404, 'Clip not found')
    spec = prepare(original[index - 1], edit)
    _attach_logo(spec, account['id'])
    rev = uuid.uuid4().hex
    p = ROOT / id
    out = p / f'edit-{rev}.mp4'
    try:
        export(p / 'source.mp4', spec, out)
        _finish_render(out, spec, account['id'])
    except HTTPException:
        out.unlink(missing_ok=True)
        raise
    except Exception:
        out.unlink(missing_ok=True)
        raise HTTPException(500, 'Render failed')
    stored = dict(spec, index=index)
    stored.pop('tracking', None)
    stored.pop('logo_path', None)
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))
    resp = {'revision': rev, 'download': f'/projects/{id}/edits/{rev}/download'}
    if spec.get('encoder'):
        resp['encoder'] = spec['encoder']
    if spec.get('audio_stats'):
        resp['audio_stats'] = spec['audio_stats']
    return resp


@app.get('/projects/{id}/edits/{rev}/download')
def edit_download(id: str, rev: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    if not re.fullmatch('[a-f0-9]{32}', rev):
        raise HTTPException(404, 'Revision not found')
    p = ROOT / id / f'edit-{rev}.mp4'
    if not p.is_file():
        raise HTTPException(404, 'Revision not found')
    return FileResponse(p, media_type='video/mp4', filename=p.name)


@app.on_event('startup')
def recover_interrupted():
    with closing(db()) as c:
        ids = [r[0] for r in c.execute("SELECT id FROM jobs WHERE status IN ('queued','processing')")]
    for id in ids:
        try:
            req = json.loads((ROOT / id / 'request.json').read_text())
            pool.submit(
                process, id, req.get('words'), req.get('query', ''),
                req.get('language'), req.get('target_length', 'auto'),
                bool(req.get('auto_edit')),
            )
        except Exception:
            state(id, 'failed', 'Recovery metadata unavailable')


from clipper.editor import Timeline, timeline_spec, export_timeline


@app.post('/projects/{id}/clips/{index}/timeline')
def timeline_edit(id: str, index: int, timeline: Timeline, account: dict = Depends(current_account)):
    originals = clip_list(id, account['id'])
    if not 1 <= index <= len(originals):
        raise HTTPException(404, 'Clip not found')
    spec = timeline_spec(originals[index - 1], timeline)
    _attach_logo(spec, account['id'])
    rev = uuid.uuid4().hex
    p = ROOT / id
    out = p / f'edit-{rev}.mp4'
    try:
        export_timeline(p / 'source.mp4', spec, out)
        _finish_render(out, spec, account['id'])
    except HTTPException:
        out.unlink(missing_ok=True)
        raise
    except Exception:
        out.unlink(missing_ok=True)
        raise HTTPException(500, 'Render failed')
    stored = dict(spec, index=index)
    stored.pop('logo_path', None)
    encoders = [part.get('encoder') for part in stored.get('parts', []) if part.get('encoder')]
    if encoders:
        stored['encoder'] = encoders[0]
    for part in stored.get('parts', []):
        part.pop('tracking', None)
    (p / f'edit-{rev}.json').write_text(json.dumps(stored))
    resp = {'revision': rev, 'download': f'/projects/{id}/edits/{rev}/download'}
    if stored.get('encoder'):
        resp['encoder'] = stored['encoder']
    return resp


@app.get('/projects/{id}/revisions')
def revisions(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    result = []
    for p in sorted((ROOT / id).glob('edit-*.json'), key=lambda p: p.stat().st_mtime, reverse=True):
        rev = p.stem[5:]
        if p.with_suffix('.mp4').is_file():
            result.append({'revision': rev, 'spec': json.loads(p.read_text()), 'download': f'/projects/{id}/edits/{rev}/download'})
    return result


from clipper.publishing import Plan, copy_suggestion, create as plan_create, list_plans, cancel


@app.get('/projects/{id}/clips/{index}/social-copy')
def social_copy(id: str, index: int, account: dict = Depends(current_account)):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    return copy_suggestion(items[index - 1]['words'])


@app.post('/projects/{id}/clips/{index}/publishing', status_code=201)
def plan_post(id: str, index: int, plan: Plan, account: dict = Depends(current_account)):
    if not 1 <= index <= len(clip_list(id, account['id'])):
        raise HTTPException(404, 'Clip not found')
    try:
        return {'id': plan_create(db_path(), id, index, plan, owner=account['id']), 'status': 'planned'}
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.get('/publishing')
def publishing_list(account: dict = Depends(current_account)):
    return list_plans(db_path(), owner=account['id'])


@app.delete('/publishing/{id}')
def publishing_cancel(id: str, account: dict = Depends(current_account)):
    if not cancel(db_path(), id, owner=account['id']):
        raise HTTPException(404, 'No cancellable plan')
    return {'status': 'cancelled'}


from clipper import brandkit
from clipper.fcpxml import build_fcpxml
from clipper.editor import Segment


class XmlExportRequest(BaseModel):
    segments: list[Segment] = Field(default_factory=list, max_length=20)
    ratio: str = '9:16'
    fps: int = Field(default=30, ge=24, le=60)


def _xml_response(id: str, index: int, account: dict, segments=None, ratio: str = '9:16', fps: int = 30):
    items = clip_list(id, account['id'])
    if not 1 <= index <= len(items):
        raise HTTPException(404, 'Clip not found')
    clip = items[index - 1]
    source = ROOT / id / 'source.mp4'
    if not source.is_file():
        raise HTTPException(404, 'Source media missing')
    from clipper.editor import resolve_dimensions
    width, height = resolve_dimensions(ratio if ratio in ('9:16', '1:1', '16:9', '4:5') else '9:16')
    parts = None
    if segments:
        parts = [(s.start, s.end) for s in segments]
    xml = build_fcpxml(
        source=source,
        name=f'CLIPPER {id[:8]} clip {index}',
        start=float(clip['start']),
        end=float(clip['end']),
        width=width,
        height=height,
        fps=fps,
        segments=parts,
    )
    filename = f'clipper-{id[:8]}-clip-{index}.xml'
    return Response(content=xml, media_type='application/xml', headers={'Content-Disposition': f'attachment; filename="{filename}"'})


@app.get('/projects/{id}/clips/{index}/export-xml')
def export_xml(id: str, index: int, ratio: str = '9:16', account: dict = Depends(current_account)):
    return _xml_response(id, index, account, ratio=ratio)


@app.post('/projects/{id}/clips/{index}/export-xml')
def export_xml_timeline(id: str, index: int, body: XmlExportRequest, account: dict = Depends(current_account)):
    return _xml_response(id, index, account, segments=body.segments, ratio=body.ratio, fps=body.fps)


@app.get('/projects/{id}/poster')
def project_poster(id: str, account: dict = Depends(current_account)):
    job(id, account['id'])
    src = ROOT / id / 'source.mp4'
    if not src.is_file():
        raise HTTPException(404, 'Source media missing')
    dest = ROOT / id / 'poster.jpg'
    if not dest.is_file():
        ff = media_env.ffmpeg_bin()
        try:
            subprocess.run(
                [ff, '-v', 'error', '-y', '-ss', '0.4', '-i', str(src), '-frames:v', '1', '-q:v', '3', str(dest)],
                check=True, timeout=30,
            )
        except Exception:
            raise HTTPException(500, 'Poster frame could not be extracted')
    if not dest.is_file():
        raise HTTPException(404, 'Poster unavailable')
    return FileResponse(dest, media_type='image/jpeg', filename='poster.jpg')


@app.get('/api/brand-kit')
def brand_kit_get(account: dict = Depends(current_account)):
    return brandkit.load_kit(ROOT, account['id'])


@app.put('/api/brand-kit')
def brand_kit_put(payload: dict, account: dict = Depends(current_account)):
    try:
        return brandkit.save_kit(ROOT, account['id'], payload)
    except Exception as exc:
        raise HTTPException(422, str(exc))


@app.post('/api/brand-kit/assets/{kind}')
async def brand_kit_upload(kind: str, file: UploadFile = File(...), account: dict = Depends(current_account)):
    data = await file.read()
    try:
        return brandkit.store_asset(ROOT, account['id'], kind, file.filename or f'{kind}.bin', data)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.get('/api/brand-kit/assets/{kind}')
def brand_kit_asset(kind: str, account: dict = Depends(current_account)):
    try:
        path = brandkit.asset_file(ROOT, account['id'], kind)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if path is None:
        raise HTTPException(404, f'No {kind} asset uploaded')
    media = {
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.mov': 'video/quicktime',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.aac': 'audio/aac',
    }.get(path.suffix.lower(), 'application/octet-stream')
    return FileResponse(path, media_type=media, filename=path.name)


@app.delete('/api/brand-kit/assets/{kind}')
def brand_kit_delete_asset(kind: str, account: dict = Depends(current_account)):
    try:
        return brandkit.delete_asset(ROOT, account['id'], kind)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
