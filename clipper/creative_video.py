"""Deterministic, local Photo-to-Video exports. No AI, purchased credits or remote media."""
from __future__ import annotations

import asyncio
import hashlib
import io
import json
import logging
import math
import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
import warnings
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from functools import lru_cache
from pathlib import Path
from typing import BinaryIO

from fastapi import HTTPException
from starlette.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError

from clipper import catalog, media_env, watermark

log = logging.getLogger(__name__)
ASPECTS = {'9:16': (1080, 1920), '1:1': (1080, 1080), '16:9': (1920, 1080)}
MOTIONS = ('none', 'zoom_in', 'zoom_out', 'pan_left', 'pan_right')
TRANSITIONS = ('cut', 'crossfade')
FITS = ('cover', 'contain')
MAX_FILES = 10
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TOTAL_BYTES = 30 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_TOTAL_BYTES + 1024 * 1024
MAX_SIDE = 4096
MAX_PIXELS = 16_000_000
MAX_SECONDS = 60
FPS = 30
CROSSFADE_FRAMES = 9
MAX_ACTIVE_GLOBAL = 3
MAX_ACTIVE_OWNER = 1
MAX_STORED_OWNER = 20
MAX_STORED_GLOBAL = 200
MIN_FREE_BYTES = 1024**3
_ID = re.compile(r'^[a-f0-9]{32}$')
_POOL = ThreadPoolExecutor(max_workers=1, thread_name_prefix='creative-photo-video')
_LOCK = threading.RLock()
_RECOVERED_DBS: set[str] = set()
_FORMATS = ('PNG', 'JPEG', 'WEBP')
_BACKGROUND = (16, 18, 24)
_UPLOAD_SLOTS = threading.BoundedSemaphore(2)


class UploadBodyLimit:
    """Bound even chunked multipart before parsing or gateway HMAC buffering.

    The full request is capped at 31 MiB including multipart overhead. At most two
    simultaneous photo submissions are read, and a slow/aborted body is not held
    indefinitely. Other routes, including existing large video uploads, are untouched.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if (scope.get('type') != 'http' or scope.get('method') != 'POST'
                or scope.get('path') not in ('/api/creative/video/projects', '/api/creative/video/projects/')):
            await self.app(scope, receive, send)
            return

        async def reject(code, detail):
            await JSONResponse({'detail': detail}, status_code=code,
                               headers={'Cache-Control': 'private, no-store'})(scope, receive, send)

        for key, value in scope.get('headers', []):
            if key.lower() == b'content-length':
                try:
                    declared = int(value)
                except ValueError:
                    await reject(400, 'Invalid upload length')
                    return
                if declared < 0 or declared > MAX_REQUEST_BYTES:
                    await reject(413, 'Photo video upload exceeds the request byte limit')
                    return
        if not _UPLOAD_SLOTS.acquire(blocking=False):
            await reject(429, 'Photo upload slots are busy. Try again shortly.')
            return
        try:
            body = bytearray()
            received = 0
            deadline = time.monotonic() + 90
            while True:
                remain = deadline - time.monotonic()
                if remain <= 0:
                    await reject(408, 'Photo upload timed out')
                    return
                try:
                    message = await asyncio.wait_for(receive(), timeout=remain)
                except asyncio.TimeoutError:
                    await reject(408, 'Photo upload timed out')
                    return
                if message['type'] == 'http.disconnect':
                    return
                received += len(message.get('body', b''))
                if received > MAX_REQUEST_BYTES:
                    await reject(413, 'Photo video upload exceeds the request byte limit')
                    return
                body.extend(message.get('body', b''))
                if not message.get('more_body', False):
                    break
            payload = bytes(body)
            body.clear()
            consumed = False

            async def replay():
                nonlocal consumed
                if consumed:
                    return await receive()
                consumed = True
                return {'type': 'http.request', 'body': payload, 'more_body': False}

            await self.app(scope, replay, send)
        finally:
            _UPLOAD_SLOTS.release()


@lru_cache(maxsize=4)
def _engine_capable(ffmpeg: str, ffprobe: str) -> bool:
    try:
        filters = subprocess.run([ffmpeg, '-hide_banner', '-filters'], capture_output=True,
                                 timeout=10, check=True).stdout
        encoders = subprocess.run([ffmpeg, '-hide_banner', '-encoders'], capture_output=True,
                                  timeout=10, check=True).stdout
        probe = subprocess.run([ffprobe, '-version'], capture_output=True, timeout=10, check=True)
        return b'zoompan' in filters and b'xfade' in filters and b'libx264' in encoders and probe.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def engine_available() -> bool:
    ffmpeg = media_env.find_binary('ffmpeg')
    ffprobe = media_env.find_binary('ffprobe')
    return bool(ffmpeg and ffprobe and _engine_capable(ffmpeg, ffprobe)
                and (not watermark.enabled() or watermark.ASSET.is_file()))


def workspace_owner_id(owner: str) -> str:
    """Stable non-secret namespace for the signed-in user's browser-local designs."""
    return hashlib.sha256(('clipex-creative-workspace:v1:' + str(owner)).encode('utf-8')).hexdigest()


def options() -> dict:
    return {
        'available': engine_available(),
        'aspect_ratios': [{'id': key, 'width': w, 'height': h} for key, (w, h) in ASPECTS.items()],
        'motions': list(MOTIONS), 'transitions': list(TRANSITIONS), 'fits': list(FITS),
        'max_files': MAX_FILES, 'max_file_bytes': MAX_FILE_BYTES,
        'max_total_bytes': MAX_TOTAL_BYTES, 'min_seconds_per_photo': 1,
        'max_seconds_per_photo': 6, 'max_duration_s': MAX_SECONDS, 'fps': FPS,
        'supports_audio': False,
        'crossfade_seconds': CROSSFADE_FRAMES / FPS,
    }


def _db(db_path: Path) -> sqlite3.Connection:
    c = sqlite3.connect(db_path, timeout=30)
    c.row_factory = sqlite3.Row
    c.execute("""
        CREATE TABLE IF NOT EXISTS creative_photo_jobs (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, status TEXT NOT NULL,
            progress_pct INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL,
            error TEXT, options_json TEXT NOT NULL, image_count INTEGER NOT NULL,
            actual_duration REAL, editor_project_id TEXT,
            created_at REAL NOT NULL, updated_at REAL NOT NULL
        )
    """)
    c.execute('CREATE INDEX IF NOT EXISTS idx_creative_photo_owner ON creative_photo_jobs(owner, created_at)')
    c.commit()
    return c


def _ensure_db(db_path: Path) -> None:
    key = str(db_path.resolve())
    with _LOCK:
        if key in _RECOVERED_DBS:
            return
        # The CLIPEX API is a single worker process. Never silently rerender interrupted
        # jobs: the user can retain their input and make an explicit new export instead.
        with closing(_db(db_path)) as c, c:
            c.execute("""UPDATE creative_photo_jobs SET status='failed',
                         error='Export interrupted by a server restart. Create a new export.',
                         message='Export interrupted', updated_at=?
                         WHERE status IN ('queued', 'running')""", (time.time(),))
        _RECOVERED_DBS.add(key)


def _path_in(root: Path, identifier: str) -> Path:
    if not _ID.fullmatch(identifier):
        raise HTTPException(404, 'Photo video project not found')
    base = root.resolve()
    target = base / identifier
    resolved = target.resolve()
    if resolved.parent != base or resolved != target:
        raise HTTPException(404, 'Photo video project not found')
    return resolved


def _job_dir(root: Path, job_id: str) -> Path:
    base = root.resolve() / 'creative-video'
    if base.resolve() != base:
        raise HTTPException(404, 'Photo video project not found')
    return _path_in(base, job_id)


def _row(db_path: Path, job_id: str, owner: str) -> dict:
    _ensure_db(db_path)
    if not _ID.fullmatch(job_id):
        raise HTTPException(404, 'Photo video project not found')
    with closing(_db(db_path)) as c:
        row = c.execute(
            'SELECT * FROM creative_photo_jobs WHERE id=? AND owner=?', (job_id, owner)
        ).fetchone()
    if row is None:
        raise HTTPException(404, 'Photo video project not found')
    return dict(row)


def _frame_count(count: int, config: dict) -> int:
    frames = round(config['seconds_per_photo'] * FPS)
    fades = (count - 1) * CROSSFADE_FRAMES if config['transition'] == 'crossfade' else 0
    return count * frames - fades


def _view(row: dict) -> dict:
    config = json.loads(row['options_json'])
    width, height = ASPECTS[config['aspect_ratio']]
    complete = row['status'] == 'complete'
    base = f"/api/creative/video/projects/{row['id']}"
    return {
        'id': row['id'], 'status': row['status'], 'progress_pct': row['progress_pct'],
        'message': row['message'], 'error': row['error'], 'image_count': row['image_count'],
        **config, 'width': width, 'height': height, 'fps': FPS,
        'duration_s': row['actual_duration'] if complete else _frame_count(row['image_count'], config) / FPS,
        'output_url': f'{base}/media?variant=output' if complete else None,
        'poster_url': f'{base}/media?variant=poster' if complete else None,
        'editor_project_id': row['editor_project_id'],
        'created_at': row['created_at'], 'updated_at': row['updated_at'],
    }


def get_project(db_path: Path, job_id: str, owner: str) -> dict:
    return _view(_row(db_path, job_id, owner))


def list_projects(db_path: Path, owner: str) -> list[dict]:
    _ensure_db(db_path)
    with closing(_db(db_path)) as c:
        rows = c.execute(
            'SELECT * FROM creative_photo_jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?',
            (owner, MAX_STORED_OWNER),
        ).fetchall()
    return [_view(dict(row)) for row in rows]


def _update(db_path: Path, job_id: str, *, status: str, progress: int,
            message: str, error: str | None = None, duration: float | None = None) -> None:
    with closing(_db(db_path)) as c, c:
        c.execute("""UPDATE creative_photo_jobs SET status=?, progress_pct=?, message=?, error=?,
                     actual_duration=COALESCE(?,actual_duration), updated_at=? WHERE id=?""",
                  (status, progress, message, error, duration, time.time(), job_id))


def _normalize_options(*, aspect_ratio: str, motion: str, transition: str, fit: str,
                       seconds_per_photo: float, count: int) -> dict:
    if aspect_ratio not in ASPECTS or motion not in MOTIONS or transition not in TRANSITIONS or fit not in FITS:
        raise HTTPException(422, 'Invalid aspect, motion, transition, or fit')
    if not 1 <= count <= MAX_FILES:
        raise HTTPException(422, f'Add 1–{MAX_FILES} photos')
    if not math.isfinite(seconds_per_photo) or not 1 <= seconds_per_photo <= 6:
        raise HTTPException(422, 'Choose between 1 and 6 seconds per photo')
    seconds = round(float(seconds_per_photo), 1)
    if seconds * count > MAX_SECONDS:
        raise HTTPException(422, 'Photo video is too long')
    return {'aspect_ratio': aspect_ratio, 'motion': motion, 'transition': transition,
            'fit': fit, 'seconds_per_photo': seconds}


def _normalize_image(stream: BinaryIO, dest: Path, config: dict, byte_budget: int) -> int:
    cap = min(MAX_FILE_BYTES, byte_budget)
    data = stream.read(cap + 1)
    if len(data) > cap:
        raise HTTPException(413, 'Photo or total upload exceeds the byte limit')
    if not data:
        raise HTTPException(422, 'Empty image')
    width, height = ASPECTS[config['aspect_ratio']]
    try:
        # Content sniffing instead of trusting filename, extension or client Content-Type.
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=list(_FORMATS)) as check:
                if max(check.size) > MAX_SIDE or check.width * check.height > MAX_PIXELS:
                    raise HTTPException(422, 'Image exceeds 4096 pixels per side or 16 megapixels')
                if getattr(check, 'n_frames', 1) != 1:
                    raise HTTPException(422, 'Only still photos are supported')
                check.verify()
            with Image.open(io.BytesIO(data), formats=list(_FORMATS)) as src:
                image = ImageOps.exif_transpose(src).convert('RGBA')
                image.load()
        # Transparent pixels are composited onto a predictable background, not black artifacts.
        image_rgb = Image.new('RGB', image.size, _BACKGROUND)
        image_rgb.paste(image, mask=image.getchannel('A'))
        if config['fit'] == 'cover':
            frame = ImageOps.fit(image_rgb, (width, height), Image.Resampling.LANCZOS)
        else:
            # Motion in contain mode leaves a safe perimeter so no original visual/text
            # is clipped by a small zoom or pan.
            factor = 1.0 if config['motion'] == 'none' else 0.9 if config['motion'].startswith('zoom') else 0.81
            fitted = ImageOps.contain(image_rgb, (round(width * factor), round(height * factor)), Image.Resampling.LANCZOS)
            frame = Image.new('RGB', (width, height), _BACKGROUND)
            frame.paste(fitted, ((width - fitted.width) // 2, (height - fitted.height) // 2))
        frame.save(dest, format='PNG', optimize=False)
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise HTTPException(422, 'Invalid or unsupported image. Use still PNG, JPEG or WebP.') from exc
    return len(data)


def create_project(db_path: Path, root: Path, owner: str, streams: list[BinaryIO], *,
                   aspect_ratio: str = '9:16', motion: str = 'zoom_in',
                   transition: str = 'crossfade', fit: str = 'cover',
                   seconds_per_photo: float = 3.0) -> dict:
    config = _normalize_options(aspect_ratio=aspect_ratio, motion=motion, transition=transition,
                                fit=fit, seconds_per_photo=seconds_per_photo, count=len(streams))
    if not options()['available']:
        raise HTTPException(503, 'Local video engine unavailable')
    _ensure_db(db_path)
    with _LOCK, closing(_db(db_path)) as c:
        c.execute('BEGIN IMMEDIATE')
        # A concurrent account deletion can invalidate an otherwise valid earlier request.
        if not c.execute('SELECT 1 FROM accounts WHERE id=?', (owner,)).fetchone():
            raise HTTPException(401, 'Authentication required')
        active = "status IN ('queued','running')"
        if c.execute(f'SELECT COUNT(*) FROM creative_photo_jobs WHERE {active}').fetchone()[0] >= MAX_ACTIVE_GLOBAL:
            raise HTTPException(429, 'Photo video queue is full. Try again when exports finish.')
        if c.execute(f'SELECT COUNT(*) FROM creative_photo_jobs WHERE {active} AND owner=?', (owner,)).fetchone()[0] >= MAX_ACTIVE_OWNER:
            raise HTTPException(429, 'Finish your current photo video export first.')
        if c.execute('SELECT COUNT(*) FROM creative_photo_jobs WHERE owner=?', (owner,)).fetchone()[0] >= MAX_STORED_OWNER:
            raise HTTPException(409, 'Project limit reached. Delete an old photo video project first.')
        if c.execute('SELECT COUNT(*) FROM creative_photo_jobs').fetchone()[0] >= MAX_STORED_GLOBAL:
            raise HTTPException(503, 'Photo video storage is full.')
        if shutil.disk_usage(root).free < MIN_FREE_BYTES:
            raise HTTPException(503, 'Not enough free disk space for video export')
        job_id = uuid.uuid4().hex
        folder = _job_dir(root, job_id)
        folder.mkdir(parents=True, exist_ok=False)
        try:
            budget = MAX_TOTAL_BYTES
            for index, stream in enumerate(streams):
                size = _normalize_image(stream, folder / f'photo-{index:02}.png', config, budget)
                budget -= size
            now = time.time()
            c.execute('''INSERT INTO creative_photo_jobs(id, owner, status, message, options_json,
                         image_count, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?, ?, ?, ?)''',
                      (job_id, owner, 'Waiting for local video engine', json.dumps(config), len(streams), now, now))
            c.commit()
        except BaseException:
            c.rollback()
            # This exact newly allocated ID belongs only to this failed submission.
            shutil.rmtree(folder, ignore_errors=True)
            raise
    try:
        _POOL.submit(_render_project, db_path, root, job_id, owner)
    except RuntimeError:
        _update(db_path, job_id, status='failed', progress=0, message='Export unavailable',
                error='Video renderer is shutting down. Try a new export.')
    return get_project(db_path, job_id, owner)


def _motion_filter(width: int, height: int, frames: int, motion: str) -> str:
    progress = f'on/{max(1, frames-1)}'
    zoom = '1'
    x, y = 'iw/2-iw/zoom/2', 'ih/2-ih/zoom/2'
    if motion == 'zoom_in':
        zoom = f'1+0.10*({progress})'
    elif motion == 'zoom_out':
        zoom = f'1.10-0.10*({progress})'
    elif motion in ('pan_left', 'pan_right'):
        zoom = '1.10'
        factor = f'(1-{progress})' if motion == 'pan_left' else f'({progress})'
        x = f'(iw-iw/zoom)*{factor}'
    return (f'scale={width*2}:{height*2}:flags=lanczos,'
            f"zoompan=z='{zoom}':x='{x}':y='{y}':d={frames}:s={width}x{height}:fps={FPS},"
            'format=yuv420p,setsar=1')


def _ffmpeg(folder: Path, args: list[str], *, timeout: int = 150) -> None:
    kwargs = {'creationflags': subprocess.BELOW_NORMAL_PRIORITY_CLASS} if os.name == 'nt' else {}
    p = subprocess.run(
        [media_env.ffmpeg_bin(), '-hide_banner', '-nostdin', '-v', 'error', '-y',
         '-filter_threads', '2', '-filter_complex_threads', '2', *args],
        cwd=folder, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=timeout, **kwargs,
    )
    if p.returncode:
        # Keep detailed diagnostic to service logs; public error never reveals local paths or input.
        log.warning('Creative video FFmpeg failed (%s): %s', p.returncode,
                    p.stderr.decode('utf-8', errors='replace')[-1000:])
        raise RuntimeError('Local video encoder failed')


def _encoding() -> list[str]:
    return ['-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-maxrate', '10M',
            '-bufsize', '20M', '-threads', '2', '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart']


def _render_project(db_path: Path, root: Path, job_id: str, owner: str) -> None:
    folder = _job_dir(root, job_id)
    row = _row(db_path, job_id, owner)
    config = json.loads(row['options_json'])
    count = row['image_count']
    width, height = ASPECTS[config['aspect_ratio']]
    frames_per_photo = round(config['seconds_per_photo'] * FPS)
    frames = _frame_count(count, config)
    duration = frames / FPS
    try:
        _update(db_path, job_id, status='running', progress=3, message='Rendering photos')
        for index in range(count):
            if shutil.disk_usage(folder).free < MIN_FREE_BYTES:
                raise RuntimeError('Insufficient render storage')
            _ffmpeg(folder, [
                '-threads', '1', '-i', f'photo-{index:02}.png',
                '-vf', _motion_filter(width, height, frames_per_photo, config['motion']),
                '-frames:v', str(frames_per_photo), *_encoding(), f'shot-{index:02}.mp4',
            ])
            _update(db_path, job_id, status='running', progress=5 + round(57 * (index+1) / count),
                    message=f'Rendered photo {index+1} of {count}')
        _update(db_path, job_id, status='running', progress=65, message='Joining scenes')
        if config['transition'] == 'cut' or count == 1:
            concat = folder / 'join.txt'
            concat.write_text(''.join(f"file 'shot-{i:02}.mp4'\n" for i in range(count)), encoding='ascii')
            _ffmpeg(folder, ['-f', 'concat', '-safe', '1', '-i', 'join.txt', '-map', '0:v:0',
                              '-c:v', 'copy', '-an', '-movflags', '+faststart', 'clean.mp4'])
        else:
            inputs = []
            for index in range(count):
                inputs += ['-threads', '1', '-i', f'shot-{index:02}.mp4']
            graph = [f'[{i}:v]settb=1/{FPS},setpts=PTS-STARTPTS,format=yuv444p[v{i}]' for i in range(count)]
            previous = 'v0'
            fade = CROSSFADE_FRAMES / FPS
            for index in range(1, count):
                offset = index * (frames_per_photo - CROSSFADE_FRAMES) / FPS
                graph.append(f'[{previous}][v{index}]xfade=transition=fade:duration={fade:.6f}:offset={offset:.6f}[x{index}]')
                previous = f'x{index}'
            graph.append(f'[{previous}]format=yuv420p[out]')
            _ffmpeg(folder, [*inputs, '-filter_complex', ';'.join(graph), '-map', '[out]',
                              '-frames:v', str(frames), *_encoding(), 'clean.mp4'], timeout=300)
        clean_path = folder / 'clean.mp4'
        _update(db_path, job_id, status='running', progress=84, message='Finalizing preview')
        if watermark.enabled():
            # Keep clean source for the ordinary editor to avoid two brand marks.
            _ffmpeg(folder, ['-threads', '1', '-i', 'clean.mp4', '-vf', watermark.chain(width, height),
                              *_encoding(), 'output.mp4'], timeout=300)
        else:
            shutil.copy2(clean_path, folder / 'output.mp4')
        probe = media_env.probe_media(folder / 'output.mp4')
        if (not probe.get('valid') or (probe.get('width'), probe.get('height')) != (width, height)
                or probe.get('video_codec') != 'h264' or probe.get('has_audio')
                or abs(float(probe.get('duration') or 0) - duration) > 2 / FPS):
            raise RuntimeError('Generated video failed verification')
        _ffmpeg(folder, ['-threads', '1', '-i', 'output.mp4', '-frames:v', '1',
                          '-vf', 'scale=640:640:force_original_aspect_ratio=decrease',
                          '-q:v', '3', 'poster.jpg'])
        # Unneeded encode intermediates, not source pages or final exports.
        for index in range(count):
            (folder / f'shot-{index:02}.mp4').unlink(missing_ok=True)
        (folder / 'join.txt').unlink(missing_ok=True)
        _update(db_path, job_id, status='complete', progress=100, message='Video ready',
                duration=round(float(probe['duration']), 3))
    except Exception:
        log.exception('Photo-to-video export %s failed', job_id)
        _update(db_path, job_id, status='failed', progress=0, message='Video export failed',
                error='Could not finish the local video. Check disk space and try a new export.')


def resolve_media(db_path: Path, root: Path, job_id: str, owner: str, variant: str) -> Path:
    row = _row(db_path, job_id, owner)
    if row['status'] != 'complete':
        raise HTTPException(409, 'Video export is not ready yet')
    if variant not in ('output', 'poster'):
        raise HTTPException(404, 'Unknown media variant')
    folder = _job_dir(root, job_id)
    path = folder / ('output.mp4' if variant == 'output' else 'poster.jpg')
    if not path.is_file() or path.resolve() != path:
        raise HTTPException(404, 'Video file is missing')
    return path


def promote_to_editor(db_path: Path, root: Path, job_id: str, owner: str) -> dict:
    with _LOCK:
        row = _row(db_path, job_id, owner)
        if row['status'] != 'complete':
            raise HTTPException(409, 'Only completed exports can be opened in the Editor')
        folder = _job_dir(root, job_id)
        clean = folder / 'clean.mp4'
        output = resolve_media(db_path, root, job_id, owner, 'output')
        if not clean.is_file() or clean.resolve() != clean:
            raise HTTPException(404, 'Editable source video is missing')
        with closing(_db(db_path)) as c:
            c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
            cols = {r[1] for r in c.execute('PRAGMA table_info(jobs)')}
            if 'owner' not in cols:
                c.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
            if 'team_id' not in cols:
                c.execute('ALTER TABLE jobs ADD COLUMN team_id TEXT')
            c.commit()
            prior_id = row['editor_project_id']
            if prior_id and _ID.fullmatch(prior_id):
                prior = c.execute('SELECT id FROM jobs WHERE id=? AND owner=? AND status=?',
                                  (prior_id, owner, 'complete')).fetchone()
                if prior and (_path_in(root, prior_id) / 'source.mp4').is_file():
                    return {'project_id': prior_id, 'clip_index': 1, 'reused': True}
            project_id = uuid.uuid4().hex
            pdir = _path_in(root, project_id)
            pdir.mkdir(exist_ok=False)
            try:
                shutil.copy2(clean, pdir / 'source.mp4')
                shutil.copy2(output, pdir / 'clip-1.mp4')
                probe = media_env.probe_media(clean)
                duration = float(probe.get('duration') or row['actual_duration'] or 0)
                if duration <= 0 or not probe.get('valid'):
                    raise RuntimeError('Photo video source is invalid')
                clip = {'start': 0.0, 'end': round(duration, 3), 'score': 95, 'rank': 1,
                        'subscores': {'hook': 95, 'flow': 95, 'value': 95, 'trend': 95},
                        'reasons': ['Photo-to-video export from Creative Studio'],
                        'hook_window': [0.0, min(3.0, duration)], 'scoring_mode': 'creative_photo_video',
                        'words': []}
                meta = {'source': probe, 'title': 'Photo video', 'clip_count': 1,
                        'origin': 'creative_photo_video', 'creative_job_id': job_id,
                        'transcription': {'engine': 'none'}}
                for name, value in (
                    ('manifest.json', [clip]), ('meta.json', meta),
                    ('transcript.json', {'words': [], 'meta': {'engine': 'none'}}),
                    ('request.json', {'words': [], 'query': '', 'origin': 'creative_photo_video'}),
                ):
                    (pdir / name).write_text(json.dumps(value), encoding='utf-8')
                with c:
                    c.execute('INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,NULL)',
                              (project_id, 'complete', owner))
                    c.execute('UPDATE creative_photo_jobs SET editor_project_id=?,updated_at=? WHERE id=? AND owner=?',
                              (project_id, time.time(), job_id, owner))
            except Exception:
                c.rollback()
                shutil.rmtree(pdir, ignore_errors=True)
                raise
        try:
            catalog.index_project(db_path, root, project_id, owner)
        except Exception:
            log.warning('Could not index creative photo video project')
        return {'project_id': project_id, 'clip_index': 1, 'reused': False}


def delete_project(db_path: Path, root: Path, job_id: str, owner: str) -> dict:
    with _LOCK:
        row = _row(db_path, job_id, owner)
        if row['status'] in ('queued', 'running'):
            raise HTTPException(409, 'Wait for the export to finish before deleting it')
        folder = _job_dir(root, job_id)
        if folder.is_dir():
            shutil.rmtree(folder)
        with closing(_db(db_path)) as c, c:
            c.execute('DELETE FROM creative_photo_jobs WHERE id=? AND owner=?', (job_id, owner))
        # Deliberately keep any separate Editor project already created from this export.
        return {'deleted': True, 'id': job_id}




@contextmanager
def account_deletion(db_path: Path, root: Path, owner: str):
    # Hold the same lock as submission/promotion across the caller's account deletion,
    # so a freshly authenticated concurrent submit cannot race an owner purge.
    _ensure_db(db_path)
    with _LOCK, closing(_db(db_path)) as c:
        active = c.execute(
            "SELECT 1 FROM creative_photo_jobs WHERE owner=? AND status IN ('queued','running')", (owner,)
        ).fetchone()
        if active:
            raise HTTPException(409, 'Wait for your photo video export to finish before deleting your account.')
        rows = c.execute('SELECT id FROM creative_photo_jobs WHERE owner=?', (owner,)).fetchall()
        for row in rows:
            folder = _job_dir(root, row['id'])
            if folder.is_dir():
                shutil.rmtree(folder)
        with c:
            c.execute('DELETE FROM creative_photo_jobs WHERE owner=?', (owner,))
        yield


def cleanup_expired(db_path: Path, root: Path, *, default_days: int = 90) -> int:
    # Called by the existing startup retention sweep; never remove a running export.
    _ensure_db(db_path)
    with _LOCK, closing(_db(db_path)) as c:
        rows = c.execute('''SELECT j.id, j.updated_at, a.id AS account_exists, a.retention_days
                            FROM creative_photo_jobs j LEFT JOIN accounts a ON a.id=j.owner
                            WHERE j.status IN ('complete','failed')''').fetchall()
        now = time.time()
        removed = 0
        for row in rows:
            days = max(1, int(row['retention_days'] or default_days))
            if row['account_exists'] is not None and row['updated_at'] >= now - days * 86400:
                continue
            folder = _job_dir(root, row['id'])
            if folder.is_dir():
                shutil.rmtree(folder)
            with c:
                c.execute('DELETE FROM creative_photo_jobs WHERE id=?', (row['id'],))
            removed += 1
        return removed
