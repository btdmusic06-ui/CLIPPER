"""Original manual webcam/gameplay layout; no face detection or network media.

Two independently selected regions from the same authorized source frame are
fitted without stretching into stacked portrait panels. The same FFmpeg graph
is used for a one-frame layout preview and the actual saved edit.
"""
from __future__ import annotations

import math
import subprocess
import threading
import time
from collections import deque
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from pydantic import BaseModel, ConfigDict, Field, model_validator

from clipper import media_env


class Region(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    x: float = Field(ge=0, le=.97, strict=True)
    y: float = Field(ge=0, le=.97, strict=True)
    w: float = Field(ge=.03, le=1, strict=True)
    h: float = Field(ge=.03, le=1, strict=True)

    @model_validator(mode='after')
    def in_frame(self):
        if self.x + self.w > 1.00000001 or self.y + self.h > 1.00000001:
            raise ValueError('Select a region entirely inside the original frame.')
        return self


class GamingSplit(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    facecam: Region
    gameplay: Region
    facecam_share: float = Field(default=.35, ge=.20, le=.65, strict=True)

    @model_validator(mode='after')
    def separate_regions(self):
        a, b = self.facecam, self.gameplay
        overlap_w = min(a.x + a.w, b.x + b.w) - max(a.x, b.x)
        overlap_h = min(a.y + a.h, b.y + b.h) - max(a.y, b.y)
        if overlap_w > 1e-8 and overlap_h > 1e-8:
            raise ValueError('Select separate, non-overlapping facecam and gameplay regions.')
        return self


def filter_graph(layout: GamingSplit, out_w: int, out_h: int) -> str:
    """Expect [in_v], output [reframed]. Crop only from the two chosen regions."""
    if out_w < 2 or out_h < 10 or out_w % 2 or out_h % 2:
        raise ValueError('Gaming split requires even portrait export dimensions.')
    top_h = max(2, int(out_h * layout.facecam_share / 2) * 2)
    bottom_h = out_h - top_h

    def panel(region: Region, panel_h: int) -> str:
        # Even source-pixel sizes/offsets avoid chroma rounding surprises.
        # All interpolated values are validated finite numbers: no expressions
        # or paths supplied by a caller can reach the FFmpeg filter language.
        x = f'trunc(iw*{region.x:.8f}/2)*2'
        y = f'trunc(ih*{region.y:.8f}/2)*2'
        w = f'max(2,trunc(iw*{region.w:.8f}/2)*2)'
        h = f'max(2,trunc(ih*{region.h:.8f}/2)*2)'
        return (
            f"crop=w='{w}':h='{h}':x='{x}':y='{y}',"
            f'scale={out_w}:{panel_h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,'
            f'pad={out_w}:{panel_h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1'
        )

    return (
        '[in_v]setsar=1,split=2[gs_face][gs_game];'
        f'[gs_face]{panel(layout.facecam, top_h)}[gs_top];'
        f'[gs_game]{panel(layout.gameplay, bottom_h)}[gs_bottom];'
        '[gs_top][gs_bottom]vstack=inputs=2[reframed]'
    )


MAX_PREVIEW_BYTES = 3 * 1024 * 1024
FRAME_TIMEOUT = 20
_FRAME_LIMIT = 12
_FRAME_WINDOW = 60.0
_FRAME_HITS: dict[str, deque[float]] = {}
_FRAME_LOCK = threading.Lock()
_FRAME_SLOT = threading.BoundedSemaphore(1)


class PreviewBusy(RuntimeError):
    def __init__(self, retry: int = 2):
        super().__init__('Too many layout preview requests. Try again shortly.')
        self.retry_after = retry


@contextmanager
def preview_slot(owner: str) -> Iterator[None]:
    """One local decoder at a time; per-account bounded sliding window."""
    if not _FRAME_SLOT.acquire(blocking=False):
        raise PreviewBusy()
    try:
        now = time.monotonic()
        with _FRAME_LOCK:
            for key, hits in list(_FRAME_HITS.items()):
                while hits and hits[0] <= now - _FRAME_WINDOW:
                    hits.popleft()
                if not hits:
                    del _FRAME_HITS[key]
            if owner not in _FRAME_HITS and len(_FRAME_HITS) >= 128:
                raise PreviewBusy(60)
            hits = _FRAME_HITS.setdefault(owner, deque())
            if len(hits) >= _FRAME_LIMIT:
                raise PreviewBusy(max(1, math.ceil(_FRAME_WINDOW - (now - hits[0]))))
            hits.append(now)
        yield
    finally:
        _FRAME_SLOT.release()


def render_frame(source: Path, clip_start: float, clip_end: float, offset: float,
                 layout: GamingSplit | None = None) -> bytes:
    """Decode only one frame inside a clip; never return source files or paths."""
    if not all(math.isfinite(v) for v in (clip_start, clip_end, offset)):
        raise ValueError('Select a valid clip time.')
    if clip_start < 0 or clip_end <= clip_start or not 0 <= offset < clip_end - clip_start:
        raise ValueError('Select a time inside this clip.')
    source = source.resolve(strict=True)
    ff = media_env.find_binary('ffmpeg')
    if not ff:
        raise RuntimeError('Local FFmpeg is unavailable.')
    # The upload/import path has already verified the local media. Limit input
    # protocols again here. Preserve source PTS during accurate seek and apply
    # an explicit end-exclusive trim: -ss/-t alone can rebase the very next
    # decoded frame to zero even when it lies beyond the requested clip end.
    timestamp = clip_start + offset
    remaining = clip_end - timestamp
    cmd = [
        ff, '-hide_banner', '-nostdin', '-v', 'error', '-threads', '1',
        '-protocol_whitelist', 'file,pipe', '-ss', f'{timestamp:.8f}',
        '-copyts', '-start_at_zero', '-i', str(source), '-t', f'{remaining:.8f}',
        '-an', '-sn', '-dn', '-filter_threads', '1', '-filter_complex_threads', '1',
    ]
    bounded = f'trim=start={timestamp:.8f}:end={clip_end:.8f},setpts=PTS-STARTPTS'
    if layout is None:
        cmd += ['-map', '0:v:0', '-vf', bounded + ',scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1']
    else:
        # Compose at the same exact dimensions as Save, then downsample the
        # finished geometry. This is a genuine FFmpeg preview, not CSS mimicry.
        graph = f'[0:v:0]{bounded}[authorized_frame];' + filter_graph(layout, 1080, 1920).replace('[in_v]', '[authorized_frame]')
        cmd += ['-filter_complex', graph + ';[reframed]scale=360:640:flags=lanczos[view]', '-map', '[view]']
    cmd += ['-frames:v', '1', '-threads', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1']
    result = subprocess.run(cmd, capture_output=True, timeout=FRAME_TIMEOUT, check=False,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    data = result.stdout
    if (result.returncode or not isinstance(data, bytes) or len(data) > MAX_PREVIEW_BYTES
            or not data.startswith(b'\x89PNG\r\n\x1a\n')):
        raise RuntimeError('Could not decode a frame inside the selected clip.')
    return data
