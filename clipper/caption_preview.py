"""Explicit, cached captionless source-aligned preview for caption editing."""
from __future__ import annotations

import hashlib
import json
import math
import subprocess
import threading
import uuid
from pathlib import Path

from clipper import media_env, watermark

_PREVIEW_LOCK = threading.Lock()
MAX_PREVIEW_SECONDS = 180.0
WIDTH, HEIGHT = 720, 1280


def _source_path(project_dir: Path) -> Path:
    source = project_dir / 'source.mp4'
    if not source.is_file() or source.is_symlink() or source.resolve().parent != project_dir.resolve():
        raise FileNotFoundError('Project source video unavailable')
    return source


def preview_path(project_dir: Path, clip: dict, index: int) -> Path:
    source = _source_path(project_dir)
    start, end = float(clip['start']), float(clip['end'])
    duration = end - start
    if not math.isfinite(start) or not math.isfinite(end) or start < 0 or duration < 0.5 or duration > MAX_PREVIEW_SECONDS:
        raise ValueError('Caption preview requires a source clip between 0.5 and 180 seconds')
    stat = source.stat()
    key = hashlib.sha256(json.dumps([
        'caption-preview-v1', index, start, end, stat.st_size, stat.st_mtime_ns,
        WIDTH, HEIGHT, watermark.enabled(),
    ], separators=(',', ':')).encode()).hexdigest()[:20]
    path = project_dir / f'caption-preview-{index}-{key}.mp4'
    if path.is_symlink() or path.resolve().parent != project_dir.resolve():
        raise ValueError('Invalid caption preview path')
    return path


def prepare_preview(project_dir: Path, clip: dict, index: int) -> Path:
    path = preview_path(project_dir, clip, index)
    if path.is_file() and path.stat().st_size > 0:
        return path
    if not _PREVIEW_LOCK.acquire(blocking=False):
        raise RuntimeError('Another caption preview is being prepared. Try again shortly.')
    tmp = path.with_name(f'.caption-preview-{uuid.uuid4().hex}.mp4')
    try:
        # A concurrent request may have finished while we acquired the lock.
        if path.is_file() and path.stat().st_size > 0:
            return path
        source = _source_path(project_dir)
        duration = float(clip['end']) - float(clip['start'])
        vf = f'scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase:flags=bicubic,crop={WIDTH}:{HEIGHT},setsar=1'
        if watermark.enabled():
            vf += ',' + watermark.chain(WIDTH, HEIGHT)
        # CPU-only preview, no ASS / source caption or visual overlay. Export
        # applies the user's chosen actual reframe, resolution and caption style.
        subprocess.run(
            [media_env.ffmpeg_bin(), '-v', 'error', '-y', '-ss', f"{float(clip['start']):.6f}",
             '-i', str(source.resolve()), '-t', f'{duration:.6f}', '-map', '0:v:0', '-map', '0:a:0?',
             '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-threads', '2',
             '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '128k',
             '-movflags', '+faststart', str(tmp.resolve())],
            cwd=project_dir, check=True, timeout=90, capture_output=True,
        )
        info = media_env.probe_media(tmp)
        if not info.get('valid') or abs(float(info.get('duration') or 0) - duration) > 0.3:
            raise RuntimeError('Caption preview did not match the source clip duration')
        tmp.replace(path)
        return path
    finally:
        tmp.unlink(missing_ok=True)
        _PREVIEW_LOCK.release()
