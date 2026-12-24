"""The CLIPEX mark burned into every video CLIPEX makes.

It is drawn inside the encode a video already goes through, so it costs no extra pass.
Set CLIPPER_WATERMARK=0 to turn it off.
"""
from __future__ import annotations

import os
from pathlib import Path

from clipper import media_env

ASSET = Path(__file__).parent / 'web' / 'brand' / 'clipex-watermark.png'
OPACITY = 0.85


def enabled() -> bool:
    return os.environ.get('CLIPPER_WATERMARK', '1').strip().lower() not in ('0', 'false', 'no', 'off')


def broll_follows(spec: dict) -> bool:
    """B-roll covers the whole frame in a later pass, so the mark has to go on after it."""
    return bool(spec.get('broll_ranges') or spec.get('broll_asset'))


def _filter_path(path: Path) -> str:
    # A filter option is unescaped twice: once as an option value, once as part of the graph.
    value = path.resolve().as_posix()
    for ch in "\\':":
        value = value.replace(ch, '\\' + ch)
    return ''.join('\\' + ch if ch in "\\'[],;" else ch for ch in value)


def chain(width: int, height: int, brand=None) -> str:
    """Filters that draw the mark. Append to a filter chain, in -vf or in one -filter_complex branch."""
    short = min(int(width), int(height))
    mark_w = max(96, round(short * 0.24))
    margin = max(12, round(short * 0.035))
    # Top left is clear of captions, app buttons and the default logo spot. Move over if the
    # user has put their own logo there.
    own_logo_here = bool(brand and brand.custom_logo and brand.logo_x < 0.4 and brand.logo_y < 0.2)
    x = f'W-w-{margin}' if own_logo_here else str(margin)
    return (
        f'null[clipex_in];movie=filename={_filter_path(ASSET)},scale={mark_w}:-1:flags=lanczos,'
        f'format=rgba,colorchannelmixer=aa={OPACITY}[clipex_mark];'
        f'[clipex_in][clipex_mark]overlay={x}:{margin}'
    )


def stamp(video: Path, *, keep_clean_as: Path | None = None) -> None:
    """Add the mark to a finished file, for videos whose own encode cannot include it."""
    if not enabled():
        return
    video = Path(video).resolve()
    probe = media_env.probe_media(video)
    width, height = int(probe.get('width') or 0), int(probe.get('height') or 0)
    if not width or not height:
        raise RuntimeError('Could not read the finished video')
    tmp = video.with_name(f'{video.stem}.marked.mp4')

    def build_cmd(use_gpu: bool) -> list[str]:
        return [
            media_env.ffmpeg_bin(), '-v', 'error', '-y', '-i', str(video),
            '-vf', chain(width, height), '-map', '0:v:0', '-map', '0:a?',
            *media_env.video_encoder_args(use_gpu), '-c:a', 'copy', '-movflags', '+faststart', str(tmp),
        ]

    try:
        media_env.run_ffmpeg_encode(build_cmd, cwd=video.parent, timeout=300)
        if keep_clean_as is not None:
            video.replace(keep_clean_as)
        tmp.replace(video)
    finally:
        tmp.unlink(missing_ok=True)
