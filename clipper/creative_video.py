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
from PIL import Image, ImageDraw, ImageFilter, ImageOps, UnidentifiedImageError

from clipper import catalog, media_env, watermark

log = logging.getLogger(__name__)
ASPECTS = {'9:16': (1080, 1920), '4:5': (1080, 1350), '1:1': (1080, 1080), '16:9': (1920, 1080)}
BASIC_MOTIONS = ('none', 'zoom_in', 'zoom_out', 'pan_left', 'pan_right')
LAYERED_MOTIONS = ('slide_reveal', 'floating_card', 'perspective_reveal')
MOTIONS = (*BASIC_MOTIONS, *LAYERED_MOTIONS)
MOTION_PRESETS = (
    {'id': 'none', 'label': 'Still', 'kind': '2D', 'description': 'Hold the original composition.'},
    {'id': 'zoom_in', 'label': 'Push in', 'kind': '2D', 'description': 'Slow cinematic zoom toward the page.'},
    {'id': 'zoom_out', 'label': 'Pull out', 'kind': '2D', 'description': 'Slow cinematic zoom away from the page.'},
    {'id': 'pan_left', 'label': 'Pan left', 'kind': '2D', 'description': 'Move the framing from right to left.'},
    {'id': 'pan_right', 'label': 'Pan right', 'kind': '2D', 'description': 'Move the framing from left to right.'},
    {'id': 'slide_reveal', 'label': 'Slide reveal', 'kind': '2D',
     'description': 'Ease the full page into view over a softly blurred backdrop.'},
    {'id': 'floating_card', 'label': 'Floating card', 'kind': '2.5D look',
     'description': 'A rounded, shadowed page drifts above a separately moving backdrop.'},
    {'id': 'perspective_reveal', 'label': 'Perspective reveal', 'kind': '2.5D look',
     'description': 'A tilted page smoothly settles flat over a moving backdrop.'},
)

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


@lru_cache(maxsize=4)
def _motion_filter_names(ffmpeg: str) -> frozenset[str]:
    try:
        result = subprocess.run([ffmpeg, '-hide_banner', '-filters'],
                                capture_output=True, timeout=10, check=True).stdout
        return frozenset(
            line.split()[1] for line in result.decode('utf-8', errors='replace').splitlines()
            if len(line.split()) >= 3 and line.split()[0].strip('.TSC') == ''
        )
    except (OSError, subprocess.SubprocessError):
        return frozenset()


def available_motions() -> tuple[str, ...]:
    ffmpeg = media_env.find_binary('ffmpeg')
    if not ffmpeg or not engine_available():
        return ()
    filters = _motion_filter_names(ffmpeg)
    present = list(BASIC_MOTIONS)
    if 'overlay' in filters:
        present.append('slide_reveal')
        if 'rotate' in filters:
            present.append('floating_card')
        if 'perspective' in filters:
            present.append('perspective_reveal')
    return tuple(present)


def workspace_owner_id(owner: str) -> str:
    """Stable non-secret namespace for the signed-in user's browser-local designs."""
    return hashlib.sha256(('clipex-creative-workspace:v1:' + str(owner)).encode('utf-8')).hexdigest()


def options() -> dict:
    supported = available_motions()
    return {
        'available': bool(supported),
        'aspect_ratios': [{'id': key, 'width': w, 'height': h} for key, (w, h) in ASPECTS.items()],
        'motions': list(supported),
        'motion_presets': [{**preset, 'available': preset['id'] in supported}
                           for preset in MOTION_PRESETS],
        'motion_preview': 'rendered_video',
        'transitions': list(TRANSITIONS), 'fits': list(FITS),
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
            factor = 1.0 if config['motion'] == 'none' or config['motion'] in LAYERED_MOTIONS else 0.9 if config['motion'].startswith('zoom') else 0.81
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
    supported = available_motions()
    if not supported:
        raise HTTPException(503, 'Local video engine unavailable')
    if motion not in supported:
        raise HTTPException(503, 'This motion preset is not supported by the installed video engine. Choose another preset.')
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


def _layer_assets(folder: Path, index: int, width: int, height: int,
                  motion: str) -> tuple[str, str]:
    """Build original image-derived backdrop and optional page-card. No AI or stock media.

    The normalized composed page is preserved as the front layer. The blurred scenic
    background is made from the same authorized image; card geometry is deterministic.
    """
    filename = f'photo-{index:02}.png'
    with Image.open(folder / filename) as im:
        photo = im.convert('RGB')
    # Blur a much smaller copy once rather than decoding or blurring a full image
    # every frame. This retains the source palette with a clean, quiet background.
    small = photo.resize((max(64, width // 8), max(64, height // 8)), Image.Resampling.LANCZOS)
    blurred = small.filter(ImageFilter.GaussianBlur(radius=7)).resize(
        (width, height), Image.Resampling.BICUBIC)
    backdrop = Image.blend(blurred, Image.new('RGB', blurred.size, (16, 20, 32)), 0.42)
    background = f'motion-bg-{index:02}.png'
    backdrop.save(folder / background, format='PNG')
    if motion == 'slide_reveal':
        return background, filename

    # Page card keeps its original aspect. A small and softly rounded edge, a light
    # hairline and an alpha shadow establish a legible 2.5D-style layer. No clipped
    # original text except the minimal aesthetic rounding at extreme corners.
    scale = .80 if motion == 'floating_card' else .83
    cw, ch = (max(2, round(width * scale / 2) * 2),
              max(2, round(height * scale / 2) * 2))
    short = min(width, height)
    pad = max(12, round(short * .035))
    radius = max(8, round(min(cw, ch) * .018))
    box = (cw + 2 * pad, ch + 2 * pad)
    shadow_mask = Image.new('L', box, 0)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        (pad, pad + max(3, pad // 5), pad + cw - 1, pad + ch - 1 + max(3, pad // 5)),
        radius=radius, fill=190)
    shadow_mask = shadow_mask.filter(ImageFilter.GaussianBlur(max(5, pad * .36)))
    shadow = Image.new('RGBA', box, (5, 8, 15, 0))
    shadow.putalpha(shadow_mask)
    alpha = Image.new('L', (cw, ch), 0)
    ImageDraw.Draw(alpha).rounded_rectangle((0, 0, cw - 1, ch - 1), radius=radius, fill=255)
    front = photo.resize((cw, ch), Image.Resampling.LANCZOS).convert('RGBA')
    front.putalpha(alpha)
    shadow.alpha_composite(front, (pad, pad))
    outline = Image.new('RGBA', box, (0, 0, 0, 0))
    ImageDraw.Draw(outline).rounded_rectangle(
        (pad, pad, pad + cw - 1, pad + ch - 1), radius=radius,
        outline=(242, 245, 255, 120), width=max(1, round(short * .002)))
    shadow.alpha_composite(outline)
    card = f'motion-card-{index:02}.png'
    shadow.save(folder / card, format='PNG')
    return background, card


def _layered_motion_graph(width: int, height: int, frames: int, motion: str) -> str:
    """Actual 2D or perspective-simulated moving image layers at the output frame rate."""
    duration = frames / FPS
    reveal = min(.86, max(.38, duration * .36))
    # Counter-moving soft background has a slow pan; all foreground effects use
    # their own timebase. Two actual image layers are encoded, not a CSS-only effect.
    bg_motion = _motion_filter(width, height, frames, 'pan_left')
    graph = f'[0:v]{bg_motion},setpts=PTS-STARTPTS[bg];'
    if motion == 'slide_reveal':
        graph += '[1:v]format=rgba,setpts=PTS-STARTPTS[front];'
        # Eased slide across entire canvas and then a steady reading hold.
        x = f"W*pow(max(0,1-t/{reveal:.6f}),3)"
        y = '0'
    elif motion == 'floating_card':
        # Independent horizontal drift, a little vertical movement, slight planar
        # rotation, and shadow form a depth-style composition, not a 3D mesh.
        angle = f'.025*sin(2*PI*t/{duration:.6f}-PI/2)'
        graph += (f"[1:v]format=rgba,rotate=a='{angle}':"
                  "ow='ceil(iw*1.09/2)*2':oh='ceil(ih*1.09/2)*2':c=none,"
                  'setpts=PTS-STARTPTS[front];')
        x = f'(W-w)/2+0.026*W*sin(2*PI*t/{duration:.6f}-PI/2)'
        y = f'(H-h)/2+0.016*H*sin(2*PI*t/{duration:.6f})'
    elif motion == 'perspective_reveal':
        # Projective transform really maps the four card corners. It settles into
        # a flat page after the reveal so text remains legible. This is simulated
        # perspective on a 2D image, not novel-view/true 3D generation.
        settle_frames = max(1, round(reveal * FPS))
        q = f'pow(max(0,1-on/{settle_frames}),2)'
        corners = [
            f"x0='W*0.12*({q})'", f"y0='H*0.035*({q})'",
            f"x1='W*(1-0.06*({q}))'", f"y1='H*0.17*({q})'",
            f"x2='W*0.18*({q})'", f"y2='H*(1-0.025*({q}))'",
            f"x3='W*(1-0.015*({q}))'", f"y3='H*(1-0.15*({q}))'",
        ]
        graph += ('[1:v]format=yuva444p,perspective=sense=destination:eval=frame:'
                  'interpolation=cubic:' + ':'.join(corners) + ',setpts=PTS-STARTPTS[front];')
        x = f'(W-w)/2+0.045*W*pow(max(0,1-t/{reveal:.6f}),2)'
        y = '(H-h)/2'
    else:
        raise ValueError('Unknown layered motion preset')
    graph += (f"[bg][front]overlay=x='{x}':y='{y}':eval=frame:shortest=1:"
              'format=yuv420,format=yuv420p,setsar=1[out]')
    return graph


def _shot_args(folder: Path, index: int, width: int, height: int,
               frames: int, motion: str) -> list[str]:
    if motion not in LAYERED_MOTIONS:
        return [
            '-threads', '1', '-i', f'photo-{index:02}.png',
            '-vf', _motion_filter(width, height, frames, motion),
        ]
    background, foreground = _layer_assets(folder, index, width, height, motion)
    return [
        '-threads', '1', '-i', background,
        '-threads', '1', '-loop', '1', '-framerate', str(FPS), '-i', foreground,
        '-filter_complex', _layered_motion_graph(width, height, frames, motion),
        '-map', '[out]',
    ]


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
                *_shot_args(folder, index, width, height, frames_per_photo, config['motion']),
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
            (folder / f'motion-bg-{index:02}.png').unlink(missing_ok=True)
            (folder / f'motion-card-{index:02}.png').unlink(missing_ok=True)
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
                clip = {'start': 0.0, 'end': round(duration, 3), 'title': 'Photo video',
                        'reasons': ['Photo-to-video export from Creative Studio'],
                        'scoring_mode': 'creative_photo_video', 'score_label': 'Not scored',
                        'score_is_estimate': False, 'words': []}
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
