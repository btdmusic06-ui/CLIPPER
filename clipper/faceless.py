"""Generate real faceless script-to-video MP4s with neural TTS, audio-reactive visuals, and synced captions.

Uses edge-tts (with exact WordBoundary timestamps) and falls back cleanly to local espeak-ng
when offline. Visuals are rendered procedurally via numpy + Pillow (no presenter face) and
composited with CLIPPER's branding.branded_captions ASS generator + FFmpeg h264_nvenc
(with libx264 fallback).
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from clipper import branding, media_env

_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix='clipper-faceless')
_DB_LOCK = threading.Lock()

# Strict brand palette: electric blue, fiery orange, iridescent violet (no lime-green or yellow)
HIGHLIGHT_COLORS: dict[str, dict[str, str]] = {
    '#38BDF8': {'id': '#38BDF8', 'label': 'Electric Blue'},
    '#FF6B2B': {'id': '#FF6B2B', 'label': 'Fiery Orange'},
    '#A855F7': {'id': '#A855F7', 'label': 'Iridescent Violet'},
}

THEMES: list[dict[str, Any]] = [
    {
        'id': 'electric_cyber',
        'label': 'Electric Horizon',
        'description': 'Deep obsidian canvas with electric blue plasma waves, kinetic grid, and violet bloom.',
        'bg_top': [6, 10, 26],
        'bg_bot': [10, 6, 28],
        'orb_a': [56, 189, 248],   # electric blue
        'orb_b': [168, 85, 247],   # iridescent violet
        'orb_c': [37, 99, 235],    # royal electric blue
        'accent_hex': '#38BDF8',
        'grid_rgb': [56, 189, 248],
    },
    {
        'id': 'fiery_pulse',
        'label': 'Fiery Pulse',
        'description': 'Midnight ember backdrop with fiery orange light streaks, violet halo, and rising sparks.',
        'bg_top': [18, 8, 16],
        'bg_bot': [10, 6, 20],
        'orb_a': [255, 107, 43],   # fiery orange
        'orb_b': [168, 85, 247],   # iridescent violet
        'orb_c': [234, 88, 12],    # deep orange
        'accent_hex': '#FF6B2B',
        'grid_rgb': [255, 107, 43],
    },
    {
        'id': 'iridescent_nebula',
        'label': 'Iridescent Nebula',
        'description': 'Iridescent violet nebula gradients with electric blue starlight and glowing waveform rings.',
        'bg_top': [14, 7, 28],
        'bg_bot': [6, 12, 26],
        'orb_a': [168, 85, 247],   # iridescent violet
        'orb_b': [56, 189, 248],   # electric blue
        'orb_c': [255, 107, 43],   # subtle fiery orange accent
        'accent_hex': '#A855F7',
        'grid_rgb': [168, 85, 247],
    },
    {
        'id': 'midnight_noir',
        'label': 'Midnight Editorial',
        'description': 'Minimal obsidian slate with crisp blue-orange rim light and clean kinetic telemetry.',
        'bg_top': [8, 9, 14],
        'bg_bot': [12, 10, 18],
        'orb_a': [59, 130, 246],   # electric blue
        'orb_b': [255, 107, 43],   # fiery orange
        'orb_c': [124, 58, 237],   # deep violet
        'accent_hex': '#38BDF8',
        'grid_rgb': [124, 58, 237],
    },
]
_THEME_MAP = {t['id']: t for t in THEMES}

# Verified edge-tts neural voice IDs
VOICES: list[dict[str, str]] = [
    {'id': 'en-US-AndrewNeural', 'label': 'Andrew (US · Warm Narrator)', 'gender': 'Male', 'locale': 'en-US'},
    {'id': 'en-US-AvaNeural', 'label': 'Ava (US · Crisp Modern)', 'gender': 'Female', 'locale': 'en-US'},
    {'id': 'en-US-ChristopherNeural', 'label': 'Christopher (US · Documentary)', 'gender': 'Male', 'locale': 'en-US'},
    {'id': 'en-US-EmmaNeural', 'label': 'Emma (US · Conversational)', 'gender': 'Female', 'locale': 'en-US'},
    {'id': 'en-US-BrianNeural', 'label': 'Brian (US · Confident Tech)', 'gender': 'Male', 'locale': 'en-US'},
    {'id': 'en-GB-OliverNeural', 'label': 'Oliver (UK · Editorial)', 'gender': 'Male', 'locale': 'en-GB'},
    {'id': 'en-GB-HollieNeural', 'label': 'Hollie (UK · Studio)', 'gender': 'Female', 'locale': 'en-GB'},
]
_VOICE_IDS = {v['id'] for v in VOICES}

ASPECT_RATIOS: dict[str, tuple[int, int]] = {
    '9:16': (1080, 1920),
    '16:9': (1920, 1080),
    '1:1': (1080, 1080),
}

CAPTION_STYLES = list(branding.CAPTION_PRESETS)

FPS = 24
MAX_SCRIPT_CHARS = 2400
MAX_HOOK_CHARS = 180


def _connect(db_path: Path | str) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA journal_mode=WAL')
    return conn


def init_db(db_path: Path | str) -> None:
    with _DB_LOCK, closing(_connect(db_path)) as c, c:
        c.execute(
            '''
            CREATE TABLE IF NOT EXISTS faceless_jobs (
                id TEXT PRIMARY KEY,
                owner TEXT NOT NULL,
                status TEXT NOT NULL,
                stage TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0,
                message TEXT NOT NULL DEFAULT '',
                error TEXT,
                hook TEXT NOT NULL DEFAULT '',
                script TEXT NOT NULL,
                theme TEXT NOT NULL,
                voice TEXT NOT NULL,
                caption_style TEXT NOT NULL,
                highlight_color TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL,
                ambient_music INTEGER NOT NULL DEFAULT 1,
                width INTEGER,
                height INTEGER,
                duration_s REAL,
                word_count INTEGER,
                beat_count INTEGER,
                tts_engine TEXT,
                encoder TEXT,
                file_size INTEGER,
                elapsed_s REAL,
                output_rel TEXT,
                poster_rel TEXT,
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL
            )
            '''
        )
        c.execute('CREATE INDEX IF NOT EXISTS idx_faceless_owner ON faceless_jobs(owner, created_at DESC)')


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d['ambient_music'] = bool(d.get('ambient_music'))
    d['has_output'] = bool(d.get('output_rel'))
    d['has_poster'] = bool(d.get('poster_rel'))
    d.pop('output_rel', None)
    d.pop('poster_rel', None)
    return d


def _update_job(db_path: Path | str, job_id: str, **fields: Any) -> None:
    fields['updated_at'] = time.time()
    cols = ', '.join(f'{k}=?' for k in fields)
    vals = list(fields.values()) + [job_id]
    with _DB_LOCK, closing(_connect(db_path)) as c, c:
        c.execute(f'UPDATE faceless_jobs SET {cols} WHERE id=?', vals)


def get_options() -> dict[str, Any]:
    edge_ok = False
    try:
        import edge_tts  # noqa: F401
        edge_ok = True
    except ImportError:
        pass
    espeak_ok = bool(shutil.which('espeak-ng') or shutil.which('espeak'))
    caps = media_env.capabilities()
    return {
        'available': edge_ok or espeak_ok,
        'tts_primary': 'edge-tts' if edge_ok else ('espeak-ng' if espeak_ok else None),
        'tts_fallback': 'espeak-ng' if (edge_ok and espeak_ok) else None,
        'nvenc': bool(caps.get('nvenc', {}).get('available')),
        'themes': [
            {
                'id': t['id'],
                'label': t['label'],
                'description': t['description'],
                'accent_hex': t['accent_hex'],
                'orb_a': t['orb_a'],
                'orb_b': t['orb_b'],
            }
            for t in THEMES
        ],
        'voices': VOICES,
        'caption_styles': CAPTION_STYLES,
        'highlight_colors': list(HIGHLIGHT_COLORS.values()),
        'aspect_ratios': [
            {'id': k, 'width': v[0], 'height': v[1]} for k, v in ASPECT_RATIOS.items()
        ],
    }


def list_jobs(db_path: Path | str, owner: str, limit: int = 20) -> list[dict[str, Any]]:
    init_db(db_path)
    with closing(_connect(db_path)) as c:
        rows = c.execute(
            'SELECT * FROM faceless_jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?',
            (owner, min(max(1, limit), 100)),
        ).fetchall()
    return [_row_to_dict(r) for r in rows]


def get_job(db_path: Path | str, job_id: str, owner: str) -> dict[str, Any] | None:
    init_db(db_path)
    with closing(_connect(db_path)) as c:
        row = c.execute(
            'SELECT * FROM faceless_jobs WHERE id=? AND owner=?',
            (job_id, owner),
        ).fetchone()
    return _row_to_dict(row) if row else None


def delete_job(db_path: Path | str, data_root: Path, job_id: str, owner: str) -> bool:
    init_db(db_path)
    with _DB_LOCK, closing(_connect(db_path)) as c, c:
        row = c.execute('SELECT id FROM faceless_jobs WHERE id=? AND owner=?', (job_id, owner)).fetchone()
        if not row:
            return False
        c.execute('DELETE FROM faceless_jobs WHERE id=? AND owner=?', (job_id, owner))
    job_dir = data_root / 'faceless' / job_id
    shutil.rmtree(job_dir, ignore_errors=True)
    return True


def resolve_job_media(
    db_path: Path | str,
    data_root: Path,
    job_id: str,
    owner: str,
    *,
    kind: str = 'video',
) -> Path | None:
    init_db(db_path)
    with closing(_connect(db_path)) as c:
        row = c.execute(
            'SELECT output_rel, poster_rel FROM faceless_jobs WHERE id=? AND owner=?',
            (job_id, owner),
        ).fetchone()
    if not row:
        return None
    rel = row['poster_rel'] if kind == 'poster' else row['output_rel']
    if not rel:
        return None
    base = (data_root / 'faceless' / job_id).resolve()
    target = (base / rel).resolve()
    if not str(target).startswith(str(base)) or not target.is_file():
        return None
    return target


def _clean_text(text: str) -> str:
    return re.sub(r'\s+', ' ', (text or '').strip())


def _split_beats(script: str, words: list[dict[str, Any]], total_duration: float) -> list[dict[str, Any]]:
    """Split spoken script into visual beats aligned to actual word timestamps."""
    raw_sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+|\n+', script.strip()) if s.strip()]
    if not raw_sentences:
        raw_sentences = [script.strip()]

    if not words:
        per = max(1.0, total_duration / len(raw_sentences))
        return [
            {'index': i + 1, 'text': s[:140], 'start': i * per, 'end': min(total_duration, (i + 1) * per)}
            for i, s in enumerate(raw_sentences)
        ]

    beats: list[dict[str, Any]] = []
    w_idx = 0
    for s_idx, sent in enumerate(raw_sentences):
        target_tokens = len(re.findall(r"[A-Za-z0-9']+", sent))
        start_i = min(w_idx, len(words) - 1)
        end_i = min(len(words) - 1, start_i + max(1, target_tokens) - 1)
        if s_idx == len(raw_sentences) - 1:
            end_i = len(words) - 1
        start_t = float(words[start_i]['start'])
        end_t = float(words[end_i]['end'])
        if s_idx == 0:
            start_t = 0.0
        if s_idx == len(raw_sentences) - 1:
            end_t = max(end_t, total_duration)
        beats.append({
            'index': s_idx + 1,
            'text': sent[:140],
            'start': round(start_t, 3),
            'end': round(max(start_t + 0.4, end_t), 3),
        })
        w_idx = end_i + 1
        if w_idx >= len(words) and s_idx < len(raw_sentences) - 1:
            break
    return beats


def _synthesize_edge_tts(text: str, out_mp3: Path, voice: str) -> tuple[list[dict[str, Any]], float]:
    import edge_tts

    async def _run() -> list[dict[str, Any]]:
        comm = edge_tts.Communicate(text, voice=voice, boundary='WordBoundary')
        word_events: list[dict[str, Any]] = []
        with out_mp3.open('wb') as f:
            async for chunk in comm.stream():
                ctype = chunk.get('type')
                if ctype == 'audio':
                    f.write(chunk['data'])
                elif ctype == 'WordBoundary':
                    offset_s = float(chunk.get('offset', 0)) / 10_000_000.0
                    dur_s = float(chunk.get('duration', 0)) / 10_000_000.0
                    wtxt = str(chunk.get('text', '')).strip()
                    if wtxt:
                        word_events.append({
                            'start': round(max(0.0, offset_s), 3),
                            'end': round(max(offset_s + 0.05, offset_s + dur_s), 3),
                            'text': wtxt,
                        })
        return word_events

    words = asyncio.run(_run())
    if not out_mp3.is_file() or out_mp3.stat().st_size == 0:
        raise RuntimeError('edge-tts returned empty audio')

    probe = media_env.probe_media(out_mp3)
    duration = float(probe.get('duration') or (words[-1]['end'] + 0.25 if words else 0.0))
    if not words and duration > 0:
        tokens = text.split()
        step = duration / max(1, len(tokens))
        words = [
            {'start': round(i * step, 3), 'end': round((i + 1) * step, 3), 'text': t}
            for i, t in enumerate(tokens)
        ]
    return words, max(0.8, duration)


def _synthesize_espeak(text: str, out_wav: Path) -> tuple[list[dict[str, Any]], float]:
    exe = shutil.which('espeak-ng') or shutil.which('espeak')
    if not exe:
        raise RuntimeError('No TTS engine available (install edge-tts or espeak-ng)')
    proc = subprocess.run(
        [exe, '-v', 'en-us', '-s', '165', '-w', str(out_wav), text],
        capture_output=True, text=True, timeout=60,
    )
    if proc.returncode != 0 or not out_wav.is_file() or out_wav.stat().st_size == 0:
        raise RuntimeError(f'espeak-ng failed: {(proc.stderr or "").strip()[:200]}')
    probe = media_env.probe_media(out_wav)
    duration = float(probe.get('duration') or 1.0)
    tokens = [t for t in text.split() if t.strip()]
    step = duration / max(1, len(tokens))
    words = [
        {'start': round(i * step, 3), 'end': round(min(duration, (i + 1) * step), 3), 'text': t}
        for i, t in enumerate(tokens)
    ]
    return words, max(0.8, duration)


def _synthesize_voiceover(text: str, job_dir: Path, voice: str) -> tuple[Path, list[dict[str, Any]], float, str]:
    out_mp3 = job_dir / 'narration.mp3'
    try:
        words, duration = _synthesize_edge_tts(text, out_mp3, voice)
        return out_mp3, words, duration, f'edge-tts:{voice}'
    except Exception:
        out_wav = job_dir / 'narration.wav'
        words, duration = _synthesize_espeak(text, out_wav)
        return out_wav, words, duration, 'espeak-ng:en-us'


def _compute_audio_envelope(audio_path: Path, duration_s: float, fps: int) -> np.ndarray:
    """Decode narration to 8 kHz mono and compute normalized RMS energy per video frame."""
    total_frames = max(1, int(math.ceil(duration_s * fps)))
    ff = media_env.ffmpeg_bin()
    proc = subprocess.run(
        [
            ff, '-hide_banner', '-loglevel', 'error',
            '-i', str(audio_path),
            '-vn', '-ac', '1', '-ar', '8000',
            '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1',
        ],
        capture_output=True, timeout=60,
    )
    if proc.returncode != 0 or not proc.stdout:
        return np.full(total_frames, 0.25, dtype=np.float32)

    samples = np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0
    spf = max(1, int(round(8000.0 / fps)))
    env = np.zeros(total_frames, dtype=np.float32)
    for i in range(total_frames):
        s0 = i * spf
        s1 = min(len(samples), s0 + spf)
        if s1 > s0:
            env[i] = float(np.sqrt(np.mean(samples[s0:s1] ** 2)))
    peak = float(np.percentile(env, 98)) if env.size else 1.0
    if peak > 1e-4:
        env = np.clip(env / peak, 0.0, 1.0)
    # Light exponential smoothing so bars feel fluid
    smoothed = np.zeros_like(env)
    val = 0.0
    for i in range(total_frames):
        alpha = 0.55 if env[i] > val else 0.25
        val = val + alpha * (env[i] - val)
        smoothed[i] = val
    return smoothed


def _generate_ambient_bed(out_wav: Path, duration_s: float, sample_rate: int = 24000) -> None:
    """Create a subtle atmospheric stereo harmonic pad synced to the video length."""
    n = max(sample_rate, int((duration_s + 0.3) * sample_rate))
    t = np.linspace(0.0, n / sample_rate, n, dtype=np.float32)
    # Soft warm minor-add9 drone (A2, E3, B3, C4) — subtle cinema bed
    freqs = (110.0, 164.81, 246.94, 261.63)
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    for idx, f in enumerate(freqs):
        lfo_l = 0.65 + 0.35 * np.sin(2.0 * np.pi * (0.09 + idx * 0.03) * t + idx)
        lfo_r = 0.65 + 0.35 * np.sin(2.0 * np.pi * (0.09 + idx * 0.03) * t + idx + 0.9)
        gain = 0.032 / (1.0 + idx * 0.35)
        left += gain * lfo_l * np.sin(2.0 * np.pi * f * t)
        right += gain * lfo_r * np.sin(2.0 * np.pi * (f * 1.002) * t)

    # Smooth fade-in and fade-out
    fade_in = min(n // 2, int(0.9 * sample_rate))
    fade_out = min(n // 2, int(1.2 * sample_rate))
    env = np.ones(n, dtype=np.float32)
    if fade_in > 0:
        env[:fade_in] = np.linspace(0.0, 1.0, fade_in, dtype=np.float32)
    if fade_out > 0:
        env[-fade_out:] = np.linspace(1.0, 0.0, fade_out, dtype=np.float32)

    stereo = np.stack([left * env, right * env], axis=1)
    pcm = np.clip(stereo * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(str(out_wav), 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r'C:\Windows\Fonts\segoeuib.ttf' if bold else r'C:\Windows\Fonts\segoeui.ttf',
        r'C:\Windows\Fonts\arialbd.ttf' if bold else r'C:\Windows\Fonts\arial.ttf',
        r'C:\Windows\Fonts\bahnschrift.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ]
    for fp in candidates:
        if Path(fp).is_file():
            try:
                return ImageFont.truetype(fp, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def _build_ass_captions(
    words: list[dict[str, Any]],
    duration_s: float,
    width: int,
    height: int,
    caption_style: str,
    highlight_color: str,
) -> str:
    """Reuse CLIPPER's branding.branded_captions and rescale PlayRes for any aspect ratio."""
    style = caption_style if caption_style in branding.CAPTION_PRESETS else 'karaoke'
    accent = highlight_color if highlight_color.upper() in HIGHLIGHT_COLORS else '#38BDF8'
    if width > height:  # 16:9
        font_size = 54
        margin_v = 95
    elif width == height:  # 1:1
        font_size = 58
        margin_v = 120
    else:  # 9:16
        font_size = 72
        margin_v = 260

    brand = branding.Brand(
        style=style,
        accent=accent,
        highlight=accent,
        font_size=font_size,
        weight='bold',
        position='bottom',
    )
    clip_data = {
        'start': 0.0,
        'end': max(0.5, duration_s),
        'words': words,
    }
    ass = branding.branded_captions(clip_data, brand)
    ass = ass.replace('PlayResX: 1080', f'PlayResX: {width}')
    ass = ass.replace('PlayResY: 1920', f'PlayResY: {height}')
    ass = ass.replace(',2,70,70,280,1\n', f',2,80,80,{margin_v},1\n')
    # Ensure no leftover yellow primary colour from base captions() style header
    bgr = accent[5:7] + accent[3:5] + accent[1:3]
    ass = ass.replace('&H0000FFFF,', f'&H00{bgr.upper()},')
    return ass


def _render_background_frame(
    bw: int,
    bh: int,
    xx: np.ndarray,
    yy: np.ndarray,
    t: float,
    beat_idx: int,
    theme: dict[str, Any],
    energy: float,
) -> np.ndarray:
    """Vectorized low-res aurora mesh gradient (fast on CPU, silky when upscaled)."""
    bg_top = np.array(theme['bg_top'], dtype=np.float32)
    bg_bot = np.array(theme['bg_bot'], dtype=np.float32)
    orb_a = np.array(theme['orb_a'], dtype=np.float32)
    orb_b = np.array(theme['orb_b'], dtype=np.float32)
    orb_c = np.array(theme['orb_c'], dtype=np.float32)

    img = bg_top[None, None, :] * (1.0 - yy[:, :, None]) + bg_bot[None, None, :] * yy[:, :, None]

    phase = t * 0.65 + beat_idx * 1.15
    cx1, cy1 = 0.50 + 0.24 * math.sin(phase), 0.34 + 0.14 * math.cos(phase * 0.8)
    cx2, cy2 = 0.50 + 0.28 * math.cos(phase * 0.9 + 1.4), 0.66 + 0.14 * math.sin(phase * 0.7)
    cx3, cy3 = 0.50 + 0.18 * math.sin(phase * 0.55 + 2.7), 0.48 + 0.20 * math.cos(phase * 0.65 + 0.6)

    boost = 0.52 + 0.38 * energy
    g1 = np.exp(-((xx - cx1) ** 2 + (yy - cy1) ** 2) / 0.13) * boost
    g2 = np.exp(-((xx - cx2) ** 2 + (yy - cy2) ** 2) / 0.16) * (0.44 + 0.28 * energy)
    g3 = np.exp(-((xx - cx3) ** 2 + (yy - cy3) ** 2) / 0.22) * 0.24

    img += g1[:, :, None] * orb_a[None, None, :]
    img += g2[:, :, None] * orb_b[None, None, :]
    img += g3[:, :, None] * orb_c[None, None, :]

    # Subtle vignette for high caption contrast
    dist2 = (xx - 0.5) ** 2 + (yy - 0.5) ** 2
    vig = np.clip(1.0 - 0.78 * dist2, 0.42, 1.0)
    img *= vig[:, :, None]
    return np.clip(img, 0, 255).astype(np.uint8)


def _draw_overlays(
    canvas: Image.Image,
    t: float,
    duration_s: float,
    beat_idx: int,
    beat_count: int,
    energy: float,
    theme: dict[str, Any],
    accent_rgb: tuple[int, int, int],
    particles: list[tuple[float, float, float, float, int]],
    hook_text: str,
    hook_font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    pill_font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
) -> None:
    w, h = canvas.size
    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    orb_a = tuple(theme['orb_a'])
    orb_b = tuple(theme['orb_b'])
    grid_rgb = tuple(theme['grid_rgb'])

    # 1. Subtle kinetic horizon grid (faceless motion-graphics depth)
    grid_alpha = int(22 + 16 * energy)
    horizon_y = int(h * (0.60 if h >= w else 0.64))
    vp_x = w // 2
    for i in range(-8, 9):
        bx = vp_x + int(i * (w * 0.16))
        draw.line([(vp_x + int(i * w * 0.015), horizon_y), (bx, h)], fill=(*grid_rgb, grid_alpha), width=2)
    scroll = (t * 0.45) % 1.0
    for j in range(1, 9):
        p = ((j - 1 + scroll) / 8.0) ** 1.85
        gy = int(horizon_y + (h - horizon_y) * p)
        draw.line([(0, gy), (w, gy)], fill=(*grid_rgb, int(grid_alpha * (0.35 + 0.65 * p))), width=2)

    # 2. Floating bokeh particles
    for px0, py0, speed, radius, col_idx in particles:
        py = ((py0 - t * speed) % 1.08) - 0.04
        px = px0 + 0.025 * math.sin(t * 0.9 + px0 * 14.0)
        x = int(px * w)
        y = int(py * h)
        r = max(2, int(radius * (min(w, h) / 1080.0)))
        col = orb_a if col_idx == 0 else orb_b
        alpha = int(38 + 45 * energy)
        draw.ellipse([x - r * 2, y - r * 2, x + r * 2, y + r * 2], fill=(*col, alpha // 3))
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(*col, alpha))

    # 3. Centerpiece audio-reactive circular rings (abstract, no face)
    cx = w // 2
    cy = int(h * (0.40 if h > w else 0.42))
    base_r = int(min(w, h) * (0.19 if h > w else 0.21))
    pulse_r = int(base_r * (1.0 + 0.14 * energy))

    for ring_i, mult in enumerate((1.36, 1.16, 1.0)):
        rr = int(pulse_r * mult)
        a = int((28 + 38 * energy) * (1.0 - ring_i * 0.18))
        col = orb_b if ring_i == 0 else (orb_a if ring_i == 1 else accent_rgb)
        draw.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=(*col, a), width=3)

    # Rotating arc segments on outer halo
    ang_deg = (t * 36.0) % 360.0
    arc_r = int(pulse_r * 1.24)
    draw.arc([cx - arc_r, cy - arc_r, cx + arc_r, cy + arc_r], start=ang_deg, end=ang_deg + 72, fill=(*accent_rgb, 165), width=5)
    draw.arc([cx - arc_r, cy - arc_r, cx + arc_r, cy + arc_r], start=ang_deg + 180, end=ang_deg + 245, fill=(*orb_b, 145), width=4)

    # 4. Audio-reactive equalizer bars inside the halo
    num_bars = 28
    bar_span = int(pulse_r * 1.45)
    bar_w = max(5, int(bar_span / (num_bars * 1.75)))
    gap = max(3, int((bar_span - num_bars * bar_w) / max(1, num_bars - 1)))
    start_x = cx - ((num_bars * bar_w + (num_bars - 1) * gap) // 2)
    max_bh = int(base_r * 0.88)
    for b in range(num_bars):
        norm = abs((b / (num_bars - 1)) * 2.0 - 1.0)
        shape = max(0.18, 1.0 - norm * norm * 0.72)
        wave_mod = 0.55 + 0.45 * math.sin(t * 7.5 + b * 0.65)
        bh = int(max(12, max_bh * shape * (0.18 + 0.82 * energy) * wave_mod))
        bx = start_x + b * (bar_w + gap)
        ratio = b / max(1, num_bars - 1)
        rc = int(orb_a[0] * (1 - ratio) + orb_b[0] * ratio)
        gc = int(orb_a[1] * (1 - ratio) + orb_b[1] * ratio)
        bc = int(orb_a[2] * (1 - ratio) + orb_b[2] * ratio)
        draw.rounded_rectangle(
            [bx, cy - bh // 2, bx + bar_w, cy + bh // 2],
            radius=bar_w // 2,
            fill=(rc, gc, bc, int(195 + 50 * energy)),
        )

    # 5. Subtle top playback progress bar
    prog = max(0.0, min(1.0, t / max(0.1, duration_s)))
    bar_h = 8 if min(w, h) >= 1080 else 6
    draw.rectangle([0, 0, w, bar_h], fill=(255, 255, 255, 28))
    draw.rectangle([0, 0, int(w * prog), bar_h], fill=(*accent_rgb, 235))

    # 6. Top scene / beat indicator pill
    pill_text = f'SCENE {beat_idx + 1:02d} / {max(1, beat_count):02d}'
    pad_x, pad_y = 26, 12
    bbox = draw.textbbox((0, 0), pill_text, font=pill_font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    px1 = (w - tw) // 2 - pad_x
    py1 = int(h * 0.055)
    px2 = px1 + tw + pad_x * 2
    py2 = py1 + th + pad_y * 2
    draw.rounded_rectangle([px1, py1, px2, py2], radius=(py2 - py1) // 2, fill=(10, 12, 22, 160), outline=(*accent_rgb, 140), width=2)
    draw.text((px1 + pad_x, py1 + pad_y - bbox[1]), pill_text, font=pill_font, fill=(244, 246, 255, 235))

    # 7. Optional hook badge during opening 2.8 seconds
    if hook_text and t <= 2.8:
        alpha_f = 1.0 if t < 2.2 else max(0.0, (2.8 - t) / 0.6)
        ha = int(240 * alpha_f)
        if ha > 12:
            short_hook = hook_text[:72]
            hb = draw.textbbox((0, 0), short_hook, font=hook_font)
            hw, hh = hb[2] - hb[0], hb[3] - hb[1]
            # Wrap to 2 lines if wider than 82% of canvas
            max_tw = int(w * 0.80)
            lines = [short_hook]
            if hw > max_tw and ' ' in short_hook:
                words_h = short_hook.split()
                mid = len(words_h) // 2
                lines = [' '.join(words_h[:mid]), ' '.join(words_h[mid:])]
            line_h = int(hook_font.size * 1.25) if hasattr(hook_font, 'size') else hh + 10
            box_w = min(max_tw + 56, max((draw.textbbox((0, 0), ln, font=hook_font)[2] for ln in lines), default=200) + 56)
            box_h = line_h * len(lines) + 34
            bx1 = (w - box_w) // 2
            by1 = int(h * (0.12 if h > w else 0.14))
            draw.rounded_rectangle(
                [bx1, by1, bx1 + box_w, by1 + box_h],
                radius=22,
                fill=(12, 12, 24, int(205 * alpha_f)),
                outline=(*accent_rgb, int(210 * alpha_f)),
                width=3,
            )
            for li, ln in enumerate(lines):
                lb = draw.textbbox((0, 0), ln, font=hook_font)
                lw = lb[2] - lb[0]
                draw.text(((w - lw) // 2, by1 + 16 + li * line_h - lb[1]), ln, font=hook_font, fill=(255, 255, 255, ha))

    canvas.alpha_composite(overlay)


def _run_ffmpeg_pipe(
    ff: str,
    width: int,
    height: int,
    fps: int,
    total_frames: int,
    narration_path: Path,
    ambient_wav: Path | None,
    ass_path: Path,
    out_mp4: Path,
    job_dir: Path,
    frame_iter,
    use_nvenc: bool,
) -> str:
    cmd = [
        ff, '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'rawvideo', '-vcodec', 'rawvideo',
        '-pix_fmt', 'rgb24', '-s', f'{width}x{height}', '-r', str(fps),
        '-i', 'pipe:0',
        '-i', str(narration_path.resolve()),
    ]
    if ambient_wav and ambient_wav.is_file():
        cmd += ['-i', str(ambient_wav.resolve())]
        cmd += [
            '-filter_complex',
            f"[0:v]ass={ass_path.name}[vout];[1:a]aresample=48000,volume=1.0[va];[2:a]aresample=48000,volume=0.35[vb];[va][vb]amix=inputs=2:duration=first:dropout_transition=2[aout]",
            '-map', '[vout]', '-map', '[aout]',
        ]
    else:
        cmd += [
            '-vf', f'ass={ass_path.name}',
            '-map', '0:v', '-map', '1:a',
        ]

    if use_nvenc:
        cmd += ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '22', '-b:v', '0']
        encoder_used = 'h264_nvenc'
    else:
        cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22']
        encoder_used = 'libx264'

    cmd += [
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        '-shortest',
        '-movflags', '+faststart',
        str(out_mp4.resolve()),
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE, cwd=str(job_dir))
    assert proc.stdin is not None
    try:
        for raw_rgb in frame_iter:
            proc.stdin.write(raw_rgb)
    except BrokenPipeError:
        pass
    finally:
        try:
            proc.stdin.close()
        except Exception:
            pass
    stderr = proc.stderr.read().decode('utf-8', errors='replace') if proc.stderr else ''
    rc = proc.wait(timeout=180)
    if rc != 0:
        raise RuntimeError(f'FFmpeg {encoder_used} failed (rc={rc}): {stderr[:300]}')
    return encoder_used


def _render_job(db_path: Path | str, data_root: Path, job_id: str) -> None:
    t0 = time.perf_counter()
    job_dir = data_root / 'faceless' / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    try:
        with closing(_connect(db_path)) as c:
            row = c.execute('SELECT * FROM faceless_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return
        job = dict(row)
        hook = _clean_text(job['hook'])
        script = _clean_text(job['script'])
        spoken = f'{hook}. {script}' if (hook and not script.lower().startswith(hook.lower()[:24])) else script
        theme = _THEME_MAP.get(job['theme'], THEMES[0])
        voice = job['voice'] if job['voice'] in _VOICE_IDS else VOICES[0]['id']
        caption_style = job['caption_style'] if job['caption_style'] in branding.CAPTION_PRESETS else 'karaoke'
        highlight_color = job['highlight_color'].upper() if str(job['highlight_color']).upper() in HIGHLIGHT_COLORS else theme['accent_hex']
        accent_rgb = tuple(int(highlight_color[i:i + 2], 16) for i in (1, 3, 5))
        width, height = ASPECT_RATIOS.get(job['aspect_ratio'], (1080, 1920))
        ambient_music = bool(job['ambient_music'])

        _update_job(db_path, job_id, status='processing', stage='voiceover', progress=15, message='Synthesizing neural voiceover')
        narration_path, words, duration_s, tts_engine = _synthesize_voiceover(spoken, job_dir, voice)
        duration_s = max(1.0, duration_s + 0.35)
        beats = _split_beats(spoken, words, duration_s)

        _update_job(
            db_path, job_id,
            stage='planning_visuals', progress=32,
            message=f'Building {len(beats)} audio-reactive scene beat(s)',
            word_count=len(words), beat_count=len(beats), tts_engine=tts_engine,
            duration_s=round(duration_s, 3), width=width, height=height,
        )
        envelope = _compute_audio_envelope(narration_path, duration_s, FPS)
        ambient_wav: Path | None = None
        if ambient_music:
            ambient_wav = job_dir / 'ambient.wav'
            _generate_ambient_bed(ambient_wav, duration_s)

        ass_text = _build_ass_captions(words, duration_s, width, height, caption_style, highlight_color)
        ass_path = job_dir / 'captions.ass'
        ass_path.write_text(ass_text, encoding='utf-8')

        # Precompute low-res mesh grid and deterministic particle field
        bw = 180 if width >= height else 120
        bh = max(90, int(round(bw * (height / width))))
        xs = np.linspace(0.0, 1.0, bw, dtype=np.float32)
        ys = np.linspace(0.0, 1.0, bh, dtype=np.float32)
        xx, yy = np.meshgrid(xs, ys)

        rng = np.random.default_rng(int(job_id[:8], 16))
        particles = [
            (
                float(rng.uniform(0.04, 0.96)),
                float(rng.uniform(0.0, 1.0)),
                float(rng.uniform(0.03, 0.11)),
                float(rng.uniform(3.0, 9.0)),
                int(rng.integers(0, 2)),
            )
            for _ in range(30)
        ]

        hook_font = _load_font(42 if width >= height else 46, bold=True)
        pill_font = _load_font(22 if width >= height else 24, bold=True)
        total_frames = max(FPS, int(math.ceil(duration_s * FPS)))

        _update_job(db_path, job_id, stage='rendering', progress=48, message='Rendering faceless visuals & synced captions')
        poster_path = job_dir / 'poster.jpg'
        poster_frame_idx = min(total_frames - 1, max(0, int(FPS * 0.8)))

        def gen_frames():
            for fi in range(total_frames):
                t = fi / FPS
                energy = float(envelope[fi]) if fi < len(envelope) else 0.15
                beat_idx = 0
                for bi, b in enumerate(beats):
                    if b['start'] <= t <= b['end']:
                        beat_idx = bi
                        break
                    if t > b['end']:
                        beat_idx = bi
                bg_small = _render_background_frame(bw, bh, xx, yy, t, beat_idx, theme, energy)
                canvas = Image.fromarray(bg_small, mode='RGB').resize((width, height), Image.Resampling.BILINEAR).convert('RGBA')
                _draw_overlays(
                    canvas, t, duration_s, beat_idx, len(beats), energy,
                    theme, accent_rgb, particles, hook, hook_font, pill_font,
                )
                rgb = canvas.convert('RGB')
                if fi == poster_frame_idx and not poster_path.exists():
                    rgb.save(poster_path, format='JPEG', quality=88)
                if fi > 0 and fi % max(1, total_frames // 6) == 0:
                    pct = min(94, 48 + int(46 * (fi / total_frames)))
                    _update_job(db_path, job_id, progress=pct, message=f'Rendering frame {fi}/{total_frames}')
                yield rgb.tobytes()

        ff = media_env.ffmpeg_bin()
        caps = media_env.capabilities()
        prefer_nvenc = bool(caps.get('nvenc', {}).get('available'))
        out_mp4 = job_dir / 'output.mp4'

        try:
            encoder_used = _run_ffmpeg_pipe(
                ff, width, height, FPS, total_frames, narration_path, ambient_wav,
                ass_path, out_mp4, job_dir, gen_frames(), use_nvenc=prefer_nvenc,
            )
        except Exception:
            if not prefer_nvenc:
                raise
            encoder_used = _run_ffmpeg_pipe(
                ff, width, height, FPS, total_frames, narration_path, ambient_wav,
                ass_path, out_mp4, job_dir, gen_frames(), use_nvenc=False,
            )

        probe = media_env.probe_media(out_mp4)
        final_dur = float(probe.get('duration') or duration_s)
        file_size = out_mp4.stat().st_size
        elapsed = round(time.perf_counter() - t0, 2)

        meta = {
            'id': job_id,
            'theme': theme['id'],
            'voice': voice,
            'tts_engine': tts_engine,
            'caption_style': caption_style,
            'highlight_color': highlight_color,
            'aspect_ratio': job['aspect_ratio'],
            'width': probe.get('width') or width,
            'height': probe.get('height') or height,
            'duration_s': round(final_dur, 3),
            'word_count': len(words),
            'beats': beats,
            'encoder': encoder_used,
            'file_size': file_size,
            'elapsed_s': elapsed,
            'has_audio': bool(probe.get('has_audio', True)),
        }
        (job_dir / 'meta.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')

        _update_job(
            db_path, job_id,
            status='complete', stage='complete', progress=100,
            message=f'Faceless video ready ({meta["width"]}x{meta["height"]}, {final_dur:.1f}s via {encoder_used})',
            width=meta['width'], height=meta['height'], duration_s=meta['duration_s'],
            encoder=encoder_used, file_size=file_size, elapsed_s=elapsed,
            output_rel='output.mp4', poster_rel='poster.jpg' if poster_path.is_file() else None,
            error=None,
        )
    except Exception as exc:
        _update_job(
            db_path, job_id,
            status='failed', stage='failed', progress=100,
            message='Generation failed',
            error=str(exc)[:400],
        )


def create_job(
    db_path: Path | str,
    data_root: Path,
    owner: str,
    *,
    hook: str = '',
    script: str,
    theme: str = 'electric_cyber',
    voice: str = 'en-US-AndrewNeural',
    caption_style: str = 'karaoke',
    highlight_color: str = '',
    aspect_ratio: str = '9:16',
    ambient_music: bool = True,
    run_async: bool = True,
) -> dict[str, Any]:
    init_db(db_path)
    clean_hook = _clean_text(hook)[:MAX_HOOK_CHARS]
    clean_script = _clean_text(script)
    if not clean_script and clean_hook:
        clean_script = clean_hook
    if len(clean_script) < 8:
        raise ValueError('Enter a hook or script of at least 8 characters.')
    if len(clean_script) > MAX_SCRIPT_CHARS:
        raise ValueError(f'Script exceeds {MAX_SCRIPT_CHARS} characters.')

    theme_id = theme if theme in _THEME_MAP else THEMES[0]['id']
    voice_id = voice if voice in _VOICE_IDS else VOICES[0]['id']
    cap_style = caption_style if caption_style in branding.CAPTION_PRESETS else 'karaoke'
    ar = aspect_ratio if aspect_ratio in ASPECT_RATIOS else '9:16'
    hl = highlight_color.upper() if highlight_color and highlight_color.upper() in HIGHLIGHT_COLORS else _THEME_MAP[theme_id]['accent_hex']
    now = time.time()
    job_id = uuid.uuid4().hex

    with _DB_LOCK, closing(_connect(db_path)) as c, c:
        c.execute(
            '''
            INSERT INTO faceless_jobs (
                id, owner, status, stage, progress, message, error,
                hook, script, theme, voice, caption_style, highlight_color,
                aspect_ratio, ambient_music, created_at, updated_at
            ) VALUES (?, ?, 'queued', 'queued', 0, 'Queued for faceless generation', NULL,
                      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''',
            (job_id, owner, clean_hook, clean_script, theme_id, voice_id, cap_style, hl, ar, 1 if ambient_music else 0, now, now),
        )

    if run_async:
        _POOL.submit(_render_job, db_path, data_root, job_id)
    else:
        _render_job(db_path, data_root, job_id)

    return get_job(db_path, job_id, owner) or {'id': job_id, 'status': 'queued'}