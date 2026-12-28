"""FFmpeg 4-shot concat, ASS burn-in, H.264 High + AAC 48 kHz stereo mastering."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

from clipper import media_env
from clipper.generator.constants import (
    AAC_BITRATE,
    AUDIO_RATE,
    FPS,
    HEIGHT,
    SHOT_COUNT,
    SHOT_DURATION_S,
    TOTAL_DURATION_S,
    VIDEO_CRF,
    WIDTH,
)


def probe_export(path: Path) -> dict[str, Any]:
    exe = media_env.ffprobe_bin()
    proc = subprocess.run(
        [
            exe, '-v', 'error', '-print_format', 'json',
            '-show_format', '-show_streams', str(path),
        ],
        capture_output=True, text=True, timeout=30, check=True,
    )
    data = json.loads(proc.stdout or '{}')
    video = next((s for s in data.get('streams') or [] if s.get('codec_type') == 'video'), {})
    audio = next((s for s in data.get('streams') or [] if s.get('codec_type') == 'audio'), {})
    duration = float((data.get('format') or {}).get('duration') or video.get('duration') or 0)
    fps_raw = str(video.get('avg_frame_rate') or video.get('r_frame_rate') or '0/1')
    try:
        num, den = fps_raw.split('/')
        fps = float(num) / float(den or 1)
    except Exception:
        fps = 0.0
    return {
        'duration': duration,
        'width': int(video.get('width') or 0),
        'height': int(video.get('height') or 0),
        'fps': fps,
        'vcodec': video.get('codec_name'),
        'profile': video.get('profile'),
        'pix_fmt': video.get('pix_fmt'),
        'acodec': audio.get('codec_name'),
        'sample_rate': int(audio.get('sample_rate') or 0),
        'channels': int(audio.get('channels') or 0),
        'raw': data,
    }


def _normalize_shot(src: Path, dest: Path, duration_s: float) -> Path:
    ff = media_env.ffmpeg_bin()
    subprocess.run(
        [
            ff, '-v', 'error', '-y', '-i', str(src),
            '-vf', f'scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},fps={FPS},setsar=1',
            '-an', '-t', f'{duration_s:.4f}',
            '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', str(VIDEO_CRF),
            str(dest),
        ],
        check=True, timeout=180,
    )
    return dest


def compose_short(
    shot_paths: list[Path],
    audio_path: Path,
    ass_path: Path | None,
    dest: Path,
    *,
    duration_s: float = TOTAL_DURATION_S,
    shot_duration_s: float = SHOT_DURATION_S,
) -> dict[str, Any]:
    if len(shot_paths) != SHOT_COUNT:
        raise ValueError(f'Expected {SHOT_COUNT} shots, got {len(shot_paths)}')
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    work = dest.parent / f'_{dest.stem}_shots'
    work.mkdir(parents=True, exist_ok=True)
    normalized: list[Path] = []
    for i, src in enumerate(shot_paths):
        src = Path(src)
        if not src.is_file():
            raise FileNotFoundError(f'Shot clip missing: {src}')
        normalized.append(_normalize_shot(src, work / f'shot_{i:02d}.mp4', shot_duration_s))

    concat_list = work / 'concat.txt'
    concat_list.write_text(''.join(f"file '{p.name}'\n" for p in normalized), encoding='utf-8')
    silent = work / 'concat.mp4'
    ff = media_env.ffmpeg_bin()
    subprocess.run(
        [ff, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(concat_list), '-c', 'copy', str(silent)],
        check=True, timeout=120, cwd=str(work),
    )

    vf = f'scale={WIDTH}:{HEIGHT},fps={FPS},setsar=1'
    if ass_path and Path(ass_path).is_file():
        ass_escaped = str(Path(ass_path).resolve()).replace('\\', '/').replace(':', r'\:').replace("'", r"\'")
        vf = vf + f",ass='{ass_escaped}'"

    tmp_out = dest.with_suffix('.tmp.mp4')
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-i', str(silent), '-i', str(audio_path),
            '-vf', vf,
            '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
            '-crf', str(VIDEO_CRF), '-preset', 'medium',
            '-c:a', 'aac', '-b:a', AAC_BITRATE, '-ar', str(AUDIO_RATE), '-ac', '2',
            '-t', f'{duration_s:.3f}',
            '-movflags', '+faststart',
            str(tmp_out),
        ],
        check=True, timeout=300,
    )
    tmp_out.replace(dest)
    info = probe_export(dest)
    return {'path': str(dest), 'probe': info, 'duration_s': info['duration']}


def make_color_shot(dest: Path, color: str, duration_s: float = SHOT_DURATION_S) -> Path:
    """Deterministic test shot used by Phase 1 compositor checks."""
    ff = media_env.ffmpeg_bin()
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-f', 'lavfi', '-i', f'color=c={color}:s={WIDTH}x{HEIGHT}:r={FPS}:d={duration_s:.4f}',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
            str(dest),
        ],
        check=True, timeout=60,
    )
    return dest
