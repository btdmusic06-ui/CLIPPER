'''Project-scoped local media uploads for the Studio timeline.'''
from __future__ import annotations

import functools
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import threading
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import BinaryIO

from fastapi import HTTPException

from clipper import media_env

MAX_ASSETS = 20
MAX_VIDEO_BYTES = 200 * 1024 * 1024
MAX_AUDIO_BYTES = 60 * 1024 * 1024
MAX_PROJECT_BYTES = 500 * 1024 * 1024
MAX_PROJECT_STORED_BYTES = 800 * 1024 * 1024
MAX_VIDEO_PREVIEW_BYTES = 160 * 1024 * 1024
MAX_AUDIO_PREVIEW_BYTES = 25 * 1024 * 1024
MAX_ASSET_DURATION = 600.0
VIDEO_EXT = frozenset({'.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v'})
AUDIO_EXT = frozenset({'.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus'})
ASSET_ID = re.compile(r'^[a-f0-9]{32}$')
# Limit new heavy ingest/render operations to one at a time on the local worker.
_MEDIA_LOCK = threading.BoundedSemaphore(1)


def enabled() -> bool:
    return os.environ.get('CLIPPER_TIMELINE_MEDIA', '1').strip().lower() not in ('0','false','no','off')


@functools.lru_cache(maxsize=4)
def _check_pipeline(ff: str, fp: str) -> bool:
    try:
        filters = subprocess.run([ff, '-hide_banner', '-filters'], capture_output=True, text=True, timeout=12, check=True).stdout
        encoders = subprocess.run([ff, '-hide_banner', '-encoders'], capture_output=True, text=True, timeout=12, check=True).stdout
        required = ('atempo','amix','adelay','afade','alimiter','aresample','apad','trim','atrim','setpts','asetpts','fps','scale','pad','concat','ass','tpad','setsar')
        return bool(fp and all(re.search(r'\b' + name + r'\b', filters) for name in required)
                    and re.search(r'\blibx264\b', encoders) and re.search(r'\baac\b', encoders))
    except (OSError, subprocess.SubprocessError):
        return False


def ready() -> bool:
    ff, fp = media_env.find_binary('ffmpeg'), media_env.find_binary('ffprobe')
    return bool(enabled() and ff and fp and _check_pipeline(str(ff), str(fp)))


@contextmanager
def media_slot():
    if not _MEDIA_LOCK.acquire(blocking=False):
        raise HTTPException(409, 'Another Studio media import or export is in progress. Try again shortly.')
    try:
        yield
    finally:
        _MEDIA_LOCK.release()


def _base(project: Path, *, create: bool = False) -> Path:
    project = project.resolve()
    folder = project / 'editor-assets'
    if folder.is_symlink() or folder.resolve().parent != project:
        raise HTTPException(404, 'Media asset folder unavailable')
    if create:
        folder.mkdir(exist_ok=True)
    return folder


def _safe_asset_dir(project: Path, aid: str) -> Path:
    if not isinstance(aid, str) or not ASSET_ID.fullmatch(aid):
        raise HTTPException(404, 'Media asset not found')
    base = _base(project)
    folder = base / aid
    if folder.is_symlink() or folder.resolve().parent != base.resolve() or not folder.is_dir():
        raise HTTPException(404, 'Media asset not found')
    return folder


def _safe_file(folder: Path, name: str) -> Path:
    path = folder / name
    if path.is_symlink() or path.resolve().parent != folder.resolve() or not path.is_file():
        raise HTTPException(404, 'Media asset not found')
    return path


def get_asset(project: Path, aid: str, *, kind: str | None = None) -> dict:
    folder = _safe_asset_dir(project, aid)
    try:
        raw = json.loads(_safe_file(folder, 'asset.json').read_text(encoding='utf-8'))
    except (OSError, ValueError, TypeError):
        raise HTTPException(404, 'Media asset not found') from None
    if not isinstance(raw, dict) or raw.get('id') != aid or raw.get('kind') not in ('video','audio'):
        raise HTTPException(404, 'Media asset not found')
    if kind is not None and raw['kind'] != kind:
        raise HTTPException(422, 'Media asset has the wrong type for this track')
    ext = raw.get('extension')
    if ext not in (VIDEO_EXT if raw['kind']=='video' else AUDIO_EXT):
        raise HTTPException(404, 'Media asset not found')
    try:
        duration = float(raw['duration'])
        if not math.isfinite(duration) or not 0 < duration <= MAX_ASSET_DURATION + .2:
            raise ValueError()
    except (ValueError, KeyError, TypeError):
        raise HTTPException(404, 'Media asset not found') from None
    raw['source_path'] = _safe_file(folder, 'source'+ext)
    raw['preview_path'] = _safe_file(folder, 'preview.mp4' if raw['kind']=='video' else 'preview.m4a')
    return raw


def public_asset(project_id: str, asset: dict) -> dict:
    return {
        'id': asset['id'], 'kind': asset['kind'], 'name': asset['name'],
        'duration': asset['duration'], 'width': asset.get('width'), 'height': asset.get('height'),
        'has_audio': asset.get('has_audio', False), 'bytes': asset['bytes'],
        'preview_url': f'/projects/{project_id}/editor-assets/{asset["id"]}/media',
    }


def list_assets(project: Path, project_id: str) -> list[dict]:
    base = _base(project)
    if not base.is_dir():
        return []
    result = []
    for folder in sorted(base.iterdir(), key=lambda p: p.name):
        if not ASSET_ID.fullmatch(folder.name):
            continue
        try:
            asset = get_asset(project, folder.name)
        except HTTPException:
            continue
        result.append(public_asset(project_id, asset))
        if len(result) >= MAX_ASSETS:
            break
    return result


def _header_ok(path: Path, ext: str) -> bool:
    # Do not let a user-controlled playlist, HTML, or executable reach the probing
    # tools under a misleading extension. Restrict FFmpeg to local protocols too.
    with path.open('rb') as f:
        h = f.read(64)
    if ext in ('.mp4','.mov','.m4v','.m4a'):
        return len(h) >= 12 and h[4:8] in (b'ftyp', b'moov', b'mdat', b'wide', b'free')
    if ext in ('.mkv','.webm'):
        return h.startswith(b'\x1a\x45\xdf\xa3')
    if ext in ('.wav','.avi'):
        return h[:4] in (b'RIFF', b'RF64') and h[8:12] == (b'WAVE' if ext=='.wav' else b'AVI ')
    if ext == '.flac':
        return h.startswith(b'fLaC')
    if ext in ('.ogg','.opus'):
        return h.startswith(b'OggS')
    if ext in ('.mp3','.aac'):
        return h.startswith(b'ID3') or (len(h)>1 and h[0]==255 and h[1]&224==224)
    return False


def _probe(path: Path) -> dict:
    try:
        info = media_env.probe_media(path, local_only=True)
        duration = float(info.get('duration') or 0)
    except (ValueError, TypeError, OSError):
        raise HTTPException(422, 'Could not read the selected media') from None
    if not math.isfinite(duration) or not 0.1 <= duration <= MAX_ASSET_DURATION + .2:
        raise HTTPException(422, 'Media must be playable and no longer than 10 minutes')
    return info


def _run(args: list[str], cwd: Path, timeout: int = 300):
    ff = media_env.ffmpeg_bin()
    p = subprocess.run([ff, '-v', 'error', '-nostdin', '-y', '-filter_threads', '2',
                        '-filter_complex_threads', '2', *args], cwd=cwd,
                       capture_output=True, timeout=timeout)
    if p.returncode:
        # Never disclose paths, local files or subprocess stderr to another user.
        raise RuntimeError('Media processing failed')


def import_asset(project: Path, project_id: str, file: BinaryIO, filename: str, kind: str) -> dict:
    if not ready():
        raise HTTPException(503, 'Studio media import is not available on this engine')
    if kind not in ('video','audio'):
        raise HTTPException(422, 'Select an audio or video file')
    name = str(filename or 'media').replace('\\','/').rsplit('/',1)[-1]
    name = ''.join(ch for ch in name if ch.isprintable())[:180] or 'media'
    ext = Path(name).suffix.lower()
    if ext not in (VIDEO_EXT if kind=='video' else AUDIO_EXT):
        raise HTTPException(422, 'Unsupported file format for this media type')
    max_bytes = MAX_VIDEO_BYTES if kind=='video' else MAX_AUDIO_BYTES
    with media_slot():
        base = _base(project, create=True)
        existing = list_assets(project, project_id)
        if len(existing) >= MAX_ASSETS:
            raise HTTPException(422, 'Project media bin is full (20 assets)')
        existing_bytes = sum(int(a['bytes']) for a in existing)
        stored_bytes = sum(sum(f.stat().st_size for f in (get_asset(project, a['id'])['source_path'],
                            get_asset(project, a['id'])['preview_path'])) for a in existing)
        limit = min(max_bytes, MAX_PROJECT_BYTES - existing_bytes, MAX_PROJECT_STORED_BYTES - stored_bytes)
        if limit <= 0 or shutil.disk_usage(base).free < max_bytes * 2 + 64 * 1024 * 1024:
            raise HTTPException(507, 'Not enough available project media storage')
        aid = uuid.uuid4().hex
        with tempfile.TemporaryDirectory(prefix='.upload-', dir=base) as tmp:
            folder = Path(tmp)
            source = folder / ('source'+ext)
            count = 0
            with source.open('wb') as out:
                while True:
                    data = file.read(1024 * 1024)
                    if not data:
                        break
                    count += len(data)
                    if count > limit:
                        raise HTTPException(413, 'Media exceeds the file or project storage limit')
                    out.write(data)
            if not count or not _header_ok(source, ext):
                raise HTTPException(422, 'Not a supported local media file')
            info = _probe(source)
            duration = float(info['duration'])
            preview_limit = min(MAX_PROJECT_STORED_BYTES - stored_bytes - count,
                                MAX_VIDEO_PREVIEW_BYTES if kind=='video' else MAX_AUDIO_PREVIEW_BYTES)
            if preview_limit < 1024:
                raise HTTPException(507, 'Not enough available project media storage')
            if duration > MAX_ASSET_DURATION:
                raise HTTPException(422, 'Media is longer than 10 minutes')
            if kind=='video':
                if not info.get('valid') or not info.get('width') or not info.get('height'):
                    raise HTTPException(422, 'The selected file has no video stream')
                if max(int(info['width']), int(info['height'])) > 4096:
                    raise HTTPException(422, 'Video exceeds the 4096-pixel dimension limit')
                preview = folder / 'preview.mp4'
                args = ['-threads','2','-protocol_whitelist','file,pipe','-i',source.name,
                        '-map','0:v:0','-map','0:a:0?','-sn','-dn',
                        '-vf','scale=1280:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30',
                        '-c:v','libx264','-preset','veryfast','-crf','25','-maxrate','2M','-bufsize','4M','-pix_fmt','yuv420p','-threads','2',
                        '-c:a','aac','-b:a','128k','-ac','2','-ar','48000','-movflags','+faststart',
                        '-t',str(duration),'-fs',str(preview_limit),preview.name]
            else:
                if not info.get('has_audio'):
                    raise HTTPException(422, 'The selected file has no audio stream')
                preview = folder / 'preview.m4a'
                args = ['-threads','2','-protocol_whitelist','file,pipe','-i',source.name,
                        '-map','0:a:0','-vn','-sn','-dn','-c:a','aac','-b:a','192k','-ac','2','-ar','48000',
                        '-movflags','+faststart','-t',str(duration),'-fs',str(preview_limit),preview.name]
            try:
                _run(args, folder)
                if preview.stat().st_size > preview_limit:
                    raise RuntimeError()
                preview_info = _probe(preview)
                if (kind=='video' and not preview_info.get('valid')) or (kind=='audio' and not preview_info.get('has_audio')):
                    raise RuntimeError()
                # Preview and source must share one timebase, not an unexplained cut or stretched proxy.
                if abs(float(preview_info['duration'])-duration) > .16:
                    raise RuntimeError()
            except (OSError, RuntimeError, subprocess.SubprocessError, HTTPException):
                raise HTTPException(422, 'Could not create a synchronized playback preview for this media') from None
            raw = {'id': aid, 'kind': kind, 'name': name, 'duration': duration,
                   'width': info.get('width') if kind=='video' else None,
                   'height': info.get('height') if kind=='video' else None,
                   'has_audio': bool(info.get('has_audio')), 'bytes': count, 'extension': ext}
            (folder/'asset.json').write_text(json.dumps(raw), encoding='utf-8')
            final = base / aid
            # A complete immutable asset becomes visible by one rename; no partial media.
            folder.rename(final)
            return public_asset(project_id, raw)
