"""FFmpeg compositor for a 4-shot 1080×1920 H.264/AAC Short.

The export is 30 fps, H.264 High, yuv420p, CRF 19, faststart, with burned ASS
captions and an AAC 48 kHz stereo master.
"""
from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

import numpy as np

from clipper import media_env
from clipper.generator import audio_synth, captions_ass, tts_edge
from clipper.generator.timing import (
    BEAT_WINDOWS,
    FPS,
    FRAMES_PER_SHOT,
    HEIGHT,
    MEDIA_DURATION_S,
    SAMPLE_RATE,
    SHOT_COUNT,
    TOTAL_FRAMES,
    WIDTH,
)
from clipper.generator.tts_edge import WordBoundary

CRF = 19
_FONTS_DIR = Path('/usr/share/fonts/truetype/liberation')


def _run(cmd: list[str], *, cwd: Path | None = None, timeout: int = 180) -> None:
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or '')[-1200:]
        raise RuntimeError(f'ffmpeg failed: {tail}')


def write_color_clip(path: str | Path, color: str, *, frames: int = FRAMES_PER_SHOT) -> Path:
    """Solid 1080×1920 test picture, long enough to trim to one shot."""
    path = Path(path)
    duration = frames / FPS + 0.1
    _run([
        media_env.ffmpeg_bin(), '-hide_banner', '-y',
        '-f', 'lavfi', '-i', f'color=c={color}:s={WIDTH}x{HEIGHT}:r={FPS}:d={duration:.3f}',
        '-frames:v', str(frames),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an',
        str(path),
    ])
    return path


def probe_export(path: str | Path) -> dict:
    """ffprobe the mastered file, including profile, pixel format, and channels."""
    exe = media_env.ffprobe_bin()
    proc = subprocess.run(
        [
            exe, '-v', 'error', '-print_format', 'json',
            '-show_format', '-show_streams', str(path),
        ],
        capture_output=True, text=True, timeout=30, check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f'ffprobe failed: {(proc.stderr or "")[-400:]}')
    data = json.loads(proc.stdout or '{}')
    streams = data.get('streams') or []
    fmt = data.get('format') or {}
    video = next((s for s in streams if s.get('codec_type') == 'video'), None)
    audio = next((s for s in streams if s.get('codec_type') == 'audio'), None)
    if video is None or audio is None:
        raise RuntimeError('export is missing a video or audio stream')
    rate = video.get('avg_frame_rate') or video.get('r_frame_rate') or '0/1'
    num, den = rate.split('/')
    fps = float(num) / float(den) if float(den) else 0.0
    duration = float(fmt.get('duration') or video.get('duration') or 0)
    return {
        'duration': duration,
        'width': int(video.get('width') or 0),
        'height': int(video.get('height') or 0),
        'fps': fps,
        'video_codec': video.get('codec_name'),
        'profile': video.get('profile'),
        'pix_fmt': video.get('pix_fmt'),
        'audio_codec': audio.get('codec_name'),
        'sample_rate': int(audio.get('sample_rate') or 0),
        'channels': int(audio.get('channels') or 0),
        'format': fmt.get('format_name'),
    }


def export_command(clips: list[Path], audio: Path, ass_name: str, output: Path) -> list[str]:
    """Build the ffmpeg command. Paths other than the ASS file are absolute."""
    fonts = f':fontsdir={_FONTS_DIR.as_posix()}' if _FONTS_DIR.is_dir() else ''
    filters = []
    for index in range(SHOT_COUNT):
        filters.append(
            f'[{index}:v]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,'
            f'crop={WIDTH}:{HEIGHT},fps={FPS},trim=end_frame={FRAMES_PER_SHOT},'
            f'setpts=PTS-STARTPTS,format=yuv420p[v{index}]'
        )
    concat = ''.join(f'[v{index}]' for index in range(SHOT_COUNT))
    filters.append(f'{concat}concat=n={SHOT_COUNT}:v=1:a=0[vc]')
    filters.append(f'[vc]ass={ass_name}{fonts}[vout]')
    cmd = [media_env.ffmpeg_bin(), '-hide_banner', '-y']
    for clip in clips:
        cmd.extend(['-i', str(clip)])
    cmd.extend(['-i', str(audio)])
    cmd.extend([
        '-filter_complex', ';'.join(filters),
        '-map', '[vout]', '-map', f'{SHOT_COUNT}:a:0',
        '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-crf', str(CRF), '-preset', 'veryfast', '-r', str(FPS),
        '-c:a', 'aac', '-b:a', '192k', '-ar', str(SAMPLE_RATE), '-ac', '2',
        '-movflags', '+faststart',
        '-frames:v', str(TOTAL_FRAMES),
        str(output),
    ])
    return cmd


def compose(clips: list[str | Path], audio: str | Path, ass_path: str | Path, output: str | Path) -> Path:
    """Concat four shots, burn captions, and mux the mastered AAC."""
    if len(clips) != SHOT_COUNT:
        raise ValueError(f'expected {SHOT_COUNT} shots, got {len(clips)}')
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    ass_path = Path(ass_path)
    # libass resolves the subtitle path from the process working directory.
    local_ass = output.parent / 'captions.ass'
    if ass_path.resolve() != local_ass.resolve():
        local_ass.write_text(ass_path.read_text(encoding='utf-8'), encoding='utf-8')
    cmd = export_command([Path(c) for c in clips], Path(audio), local_ass.name, output)
    _run(cmd, cwd=output.parent, timeout=240)
    if not output.is_file() or output.stat().st_size < 1024:
        raise RuntimeError('compositor wrote an empty file')
    return output


def _load_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), 'rb') as handle:
        channels = handle.getnchannels()
        sr = handle.getframerate()
        frames = handle.readframes(handle.getnframes())
    audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32767.0
    if channels > 1:
        audio = audio.reshape(-1, channels).mean(axis=1)
    if sr != SAMPLE_RATE and audio.size:
        # Offline speech is always 48 kHz. Resample by linear index if a future
        # engine writes another rate.
        dst = int(round(audio.size * SAMPLE_RATE / sr))
        src_x = np.linspace(0, audio.size - 1, dst)
        audio = np.interp(src_x, np.arange(audio.size), audio).astype(np.float32)
    return audio


def _script_lines(script: dict) -> list[str]:
    beats = script.get('beats') or script.get('lines')
    if not isinstance(beats, list) or len(beats) != SHOT_COUNT:
        raise ValueError('script needs exactly 4 beats')
    lines = []
    for beat in beats:
        if isinstance(beat, str):
            lines.append(beat)
        elif isinstance(beat, dict) and beat.get('text'):
            lines.append(str(beat['text']))
        else:
            raise ValueError('each beat needs text')
    return lines


def render_foundation(
    script: dict,
    output_dir: str | Path,
    clips: list[str | Path] | None = None,
    *,
    offline_tts: bool = True,
) -> Path:
    """Turn 4 clips and a 4-beat script into the 20.13-second master."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    lane = str(script.get('lane') or 'comedy')
    lines = _script_lines(script)
    words: list[WordBoundary] = []
    segments: list[np.ndarray] = []
    starts = [window[0] for window in BEAT_WINDOWS]
    for index, line in enumerate(lines):
        spoken = tts_edge.synthesize_beat(
            line, str(output_dir / f'beat_{index}.wav'), offline=offline_tts,
        )
        segments.append(_load_wav(Path(spoken.path)))
        window_start, window_end = BEAT_WINDOWS[index]
        # Keep this beat's captions inside its spoken window so a long take
        # cannot push the payoff line past the frame-audit samples.
        span = max(0.4, window_end - window_start - 0.08)
        beat_words = list(spoken.words)
        end = beat_words[-1].end if beat_words else 0.0
        scale = min(1.0, span / end) if end else 1.0
        for word in beat_words:
            words.append(WordBoundary(
                word.text,
                round(window_start + word.start * scale, 4),
                round(window_start + min(span, word.end * scale), 4),
            ))
    if clips is None:
        colors = ('0xF4A261', '0x2A9D8F', '0xE76F51', '0x264653')
        clips = [
            write_color_clip(output_dir / f'shot_{index}.mp4', color)
            for index, color in enumerate(colors)
        ]
    punch = tuple(window[1] - 0.12 for window in BEAT_WINDOWS)
    audio = audio_synth.build_master(
        segments, starts, lane, output_dir / 'master.m4a',
        punch_times=punch, duration_s=MEDIA_DURATION_S, work_dir=output_dir,
    )
    ass_text, chunks = captions_ass.compile_ass(words)
    ass_path = output_dir / 'captions.ass'
    ass_path.write_text(ass_text, encoding='utf-8')
    errors = captions_ass.validate_chunks(chunks, words)
    if errors:
        raise ValueError('; '.join(errors))
    output = output_dir / 'short.mp4'
    return compose(list(clips), audio, ass_path, output)
