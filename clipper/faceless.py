"""CLIPPER Faceless Script-to-Video Generator.

End-to-end faceless video creation without needing a source URL:
1. Smart script & prompt parser: separates metadata/headers/editing instructions from
   spoken narration and extracts Style + Visual scene cues.
2. Chunked & retried Microsoft neural voiceover via edge-tts (with neural voice fallback
   before ever degrading to espeak-ng) + word-level timestamps.
3. Real AI scene visuals rendered on CUDA GPU via the isolated ChaserClip-VideoGen worker:
   - ai_scenes (default): local SDXL-Turbo fp16 artwork + smooth Ken Burns pan/zoom + crossfades
   - ai_motion (opt-in): local LTX-Video 2B v0.9.5 animated video clips per scene
4. NVENC/x264 FFmpeg compositing with 0.35s crossfades, subtle bottom readability vignette,
   word-synced ASS captions (all 14 CLIPPER caption presets), and optional ambient bed.
"""
from __future__ import annotations

import asyncio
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
import urllib.request
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps

from clipper import faceless_desk, faceless_kokoro, faceless_captions, faceless_soundtrack, branding, media_env, render_engines, watermark
from clipper.offline_worker_runtime import trusted_python, worker_env, PYTHON_FLAGS
from clipper.faceless_themes import ADDITIONAL_THEMES

logger = logging.getLogger(__name__)

_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix='clipper-faceless')
_DB_LOCK = threading.Lock()

# Strict brand palette: electric blue, fiery orange, iridescent violet
HIGHLIGHT_COLORS: dict[str, dict[str, str]] = {
    '#38BDF8': {'id': '#38BDF8', 'label': 'Electric Blue'},
    '#FF6B2B': {'id': '#FF6B2B', 'label': 'Fiery Orange'},
    '#A855F7': {'id': '#A855F7', 'label': 'Iridescent Violet'},
    '#FACC15': {'id': '#FACC15', 'label': 'Sunshine yellow'},
    '#4ADE80': {'id': '#4ADE80', 'label': 'Fresh green'},
    '#F472B6': {'id': '#F472B6', 'label': 'Rose pink'},
    '#F8FAFC': {'id': '#F8FAFC', 'label': 'Soft white'},
    '#2DD4BF': {'id': '#2DD4BF', 'label': 'Bright teal'},
    '#FB7185': {'id': '#FB7185', 'label': 'Coral red'},
}

THEMES: list[dict[str, Any]] = [
    {
        'id': 'electric_cyber',
        'label': 'Electric Horizon',
        'description': 'Cinematic neo-noir cyberpunk with electric blue & violet atmospheric lighting.',
        'bg_top': [6, 10, 26],
        'bg_bot': [10, 6, 28],
        'orb_a': [56, 189, 248],
        'orb_b': [168, 85, 247],
        'orb_c': [37, 99, 235],
        'accent_hex': '#38BDF8',
        'grid_rgb': [56, 189, 248],
        'visual_style': 'cinematic neo-noir cyberpunk film still, volumetric electric blue and violet rim lighting, moody atmosphere, ultra detailed, 8k',
    },
    {
        'id': 'fiery_pulse',
        'label': 'Fiery Pulse',
        'description': 'High-contrast dramatic cinema with fiery orange light streaks and deep shadows.',
        'bg_top': [18, 8, 16],
        'bg_bot': [10, 6, 20],
        'orb_a': [255, 107, 43],
        'orb_b': [168, 85, 247],
        'orb_c': [234, 88, 12],
        'accent_hex': '#FF6B2B',
        'grid_rgb': [255, 107, 43],
        'visual_style': 'dramatic cinematic action movie still, fiery orange and deep violet volumetric lighting, glowing embers, high contrast, ultra detailed, 8k',
    },
    {
        'id': 'iridescent_nebula',
        'label': 'Iridescent Nebula',
        'description': 'Ethereal dark-fantasy and sci-fi visuals with iridescent violet & blue glow.',
        'bg_top': [14, 7, 28],
        'bg_bot': [6, 12, 26],
        'orb_a': [168, 85, 247],
        'orb_b': [56, 189, 248],
        'orb_c': [255, 107, 43],
        'accent_hex': '#A855F7',
        'grid_rgb': [168, 85, 247],
        'visual_style': 'cinematic dark sci-fi fantasy concept art, iridescent violet and electric blue luminescence, dramatic shadows, ultra detailed, 8k',
    },
    {
        'id': 'midnight_noir',
        'label': 'Midnight Editorial',
        'description': 'Moody midnight documentary & noir cinematography with crisp rim lighting.',
        'bg_top': [8, 9, 14],
        'bg_bot': [12, 10, 18],
        'orb_a': [59, 130, 246],
        'orb_b': [255, 107, 43],
        'orb_c': [124, 58, 237],
        'accent_hex': '#38BDF8',
        'grid_rgb': [124, 58, 237],
        'visual_style': 'moody midnight noir cinematography, deep obsidian shadows, crisp blue and amber rim light, shallow depth of field, 35mm film grain, ultra detailed',
    },
    {
        'id': 'natural_documentary',
        'label': 'Natural Documentary',
        'description': 'Quiet, real-world details, natural light and restrained colors.',
        'bg_top': [38, 42, 44],
        'bg_bot': [19, 22, 23],
        'orb_a': [131, 147, 143],
        'orb_b': [202, 177, 142],
        'orb_c': [81, 93, 88],
        'accent_hex': '#38BDF8',
        'grid_rgb': [131, 147, 143],
        'visual_style': 'documentary photography, believable scale, soft natural light, tactile details, muted color palette, unobtrusive framing, no lettering',
    },
] + ADDITIONAL_THEMES
_THEME_MAP = {t['id']: t for t in THEMES}

VISUAL_MODES: list[dict[str, Any]] = [
    {
        'id': 'ai_scenes',
        'label': 'AI Scenes (Fast)',
        'engine': 'sdxl-turbo',
        'description': 'Local SDXL-Turbo scene artwork with smooth Ken Burns camera motion & crossfades (~30–45s).',
        'speed_badge': '~35s · SDXL-Turbo',
    },
    {
        'id': 'ai_motion',
        'label': 'AI Motion Video (LTX)',
        'engine': 'ltx-video-0.9.5',
        'description': 'Local LTX-Video 2B animated video clips per scene stitched with crossfades (~3–5m).',
        'speed_badge': '~4m · LTX-Video 2B',
    },
]
_VISUAL_MODE_IDS = {m['id'] for m in VISUAL_MODES}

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
_FALLBACK_NEURAL_VOICES = [
    'en-US-AndrewNeural',
    'en-US-ChristopherNeural',
    'en-US-GuyNeural',
    'en-US-AriaNeural',
]

ASPECT_RATIOS: dict[str, tuple[int, int]] = {
    '9:16': (1080, 1920),
    '16:9': (1920, 1080),
    '1:1': (1080, 1080),
}

NO_CAPTIONS_STYLE = 'none'
CAPTION_STYLES = [*branding.CAPTION_PRESETS, "documentary-subtitles", *faceless_captions.PRESETS, NO_CAPTIONS_STYLE]


def normalize_caption_style(caption_style: str | None, captions_enabled: bool = True) -> str:
    if not captions_enabled:
        return NO_CAPTIONS_STYLE
    raw = str(caption_style or '').strip()
    if raw.lower() in ('none', 'off', 'disabled'):
        return NO_CAPTIONS_STYLE
    return raw if raw in CAPTION_STYLES else 'karaoke'

FPS = 24
CROSSFADE_S = 0.35
MAX_SCRIPT_CHARS = 4000
MAX_HOOK_CHARS = 180

DEFAULT_WORKER_PY = Path(r'G:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe')
LEGACY_WORKER_PY = Path(r'E:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe')
DEFAULT_HF_HOME = Path(r'G:\AI\Models\VideoGen\hf')
LEGACY_HF_HOME = Path(r'E:\AI-Models\VideoGen\hf')


def _resolve_worker_python() -> Path | None:
    env_py = os.environ.get('CLIPPER_VIDEOGEN_PYTHON', '').strip()
    if env_py:
        return trusted_python(env_py)
    for cand in (DEFAULT_WORKER_PY, LEGACY_WORKER_PY):
        runtime = trusted_python(str(cand))
        if runtime:
            return runtime
    return None


def _resolve_hf_home() -> Path:
    env_hf = os.environ.get('CLIPPER_VIDEOGEN_HF_HOME', '').strip()
    if env_hf:
        return Path(env_hf)
    for cand in (DEFAULT_HF_HOME, LEGACY_HF_HOME):
        if cand.exists():
            return cand
    return DEFAULT_HF_HOME


def _has_ltx_cache(hf_home: Path) -> bool:
    return bool(faceless_desk.ltx_snapshot(hf_home))


def _connect(db_path: Path | str) -> sqlite3.Connection:
    con = sqlite3.connect(str(db_path), timeout=30.0)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA journal_mode=WAL')
    return con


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
                visual_mode TEXT NOT NULL DEFAULT 'ai_scenes',
                visual_engine TEXT,
                render_engine TEXT NOT NULL DEFAULT 'ffmpeg',
                render_template TEXT NOT NULL DEFAULT '',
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
        cols = {row[1] for row in c.execute('PRAGMA table_info(faceless_jobs)').fetchall()}
        for name, spec in (('soundtrack_imported','INTEGER NOT NULL DEFAULT 0'),
                           ('soundtrack_volume','INTEGER NOT NULL DEFAULT 20'),
                           ('soundtrack_ducking','INTEGER NOT NULL DEFAULT 1'),
                           ('soundtrack_duration','REAL')):
            if name not in cols:
                c.execute(f'ALTER TABLE faceless_jobs ADD COLUMN {name} {spec}')
        if 'visual_mode' not in cols:
            c.execute("ALTER TABLE faceless_jobs ADD COLUMN visual_mode TEXT NOT NULL DEFAULT 'ai_scenes'")
        if 'visual_engine' not in cols:
            c.execute('ALTER TABLE faceless_jobs ADD COLUMN visual_engine TEXT')
        if 'render_engine' not in cols:
            c.execute("ALTER TABLE faceless_jobs ADD COLUMN render_engine TEXT NOT NULL DEFAULT 'ffmpeg'")
        if 'render_template' not in cols:
            c.execute("ALTER TABLE faceless_jobs ADD COLUMN render_template TEXT NOT NULL DEFAULT ''")
        if 'scene_visuals_json' not in cols:
            c.execute("ALTER TABLE faceless_jobs ADD COLUMN scene_visuals_json TEXT NOT NULL DEFAULT ''")
        if 'visual_anchor' not in cols:
            c.execute("ALTER TABLE faceless_jobs ADD COLUMN visual_anchor TEXT NOT NULL DEFAULT ''")
        c.execute(
            'CREATE INDEX IF NOT EXISTS idx_faceless_owner_created ON faceless_jobs (owner, created_at DESC)'
        )


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d['ambient_music'] = bool(d.get('ambient_music', 1))
    d['soundtrack_imported'] = bool(d.get('soundtrack_imported', False))
    d['soundtrack_ducking'] = bool(d.get('soundtrack_ducking', True))
    d['captions_enabled'] = normalize_caption_style(d.get('caption_style')) != NO_CAPTIONS_STYLE
    d['visual_mode'] = d.get('visual_mode') or 'ai_scenes'
    d['render_engine'] = d.get('render_engine') or 'ffmpeg'
    d['render_template'] = d.get('render_template') or ''
    d['visual_anchor'] = d.get('visual_anchor') or ''
    raw_sv = d.pop('scene_visuals_json', '') or ''
    try:
        parsed_sv = json.loads(raw_sv) if raw_sv else []
        d['scene_visuals'] = [str(x).strip() for x in parsed_sv if str(x).strip()] if isinstance(parsed_sv, list) else []
    except Exception:
        d['scene_visuals'] = []
    d['has_output'] = bool(d.get('output_rel'))
    d['has_poster'] = bool(d.get('poster_rel'))
    d.pop('output_rel', None)
    d.pop('poster_rel', None)
    return d


def _update_job(db_path: Path | str, job_id: str, **fields: Any) -> None:
    if not fields:
        return
    fields['updated_at'] = time.time()
    cols = ', '.join(f'{k}=?' for k in fields)
    vals = list(fields.values()) + [job_id]
    with _DB_LOCK, closing(_connect(db_path)) as c, c:
        c.execute(f'UPDATE faceless_jobs SET {cols} WHERE id=?', vals)


def get_options() -> dict[str, Any]:
    offline_voices = faceless_desk.voices()
    caps = media_env.capabilities()
    worker_py = _resolve_worker_python()
    hf_home = _resolve_hf_home()
    has_cuda_worker = worker_py is not None
    has_ltx = has_cuda_worker and _has_ltx_cache(hf_home)

    visual_modes = [
        {
            **m,
            'available': faceless_desk.picture_status(worker_py, hf_home)['available'] if m['id'] == 'ai_scenes' else has_ltx,
        }
        for m in VISUAL_MODES
    ]

    visual_modes.append({'id': 'owned_stills', 'label': 'My own pictures', 'engine': 'imported',
                         'available': bool(caps.get('ffmpeg', {}).get('libass') and caps.get('ffprobe', {}).get('available')),
                         'description': 'Animate your real photos, one per shot, with a centered crop and a slow camera move.',
                         'speed_badge': 'Local FFmpeg'})
    has_spoken_voice = bool(offline_voices)
    offline_voices.append({'id':'local:captions', 'label':'No voice · timed captions', 'gender':'None', 'locale':''})
    reng_info = render_engines.sanitize_render_engines_for_public(render_engines.probe_render_engines())
    return {
        'available': bool(caps.get('ffmpeg', {}).get('libass') and caps.get('ffprobe', {}).get('available')),
        'tts_primary': 'offline' if has_spoken_voice else None,
        'tts_fallback': None,
        'neural_voice': {k: v for k, v in faceless_kokoro.status().items() if k != 'choices'},
        'nvenc': bool(caps.get('nvenc', {}).get('available')),
        'visual_modes': visual_modes,
        'default_visual_mode': 'ai_scenes',
        'soundtrack_import_available': bool(os.environ.get('CLIPEX_NATIVE_AI_SETTINGS')=='1'
            and caps.get('ffmpeg',{}).get('available') and caps.get('ffprobe',{}).get('available')),
        'render_engines': reng_info,
        'render_templates': render_engines.list_render_templates(),
        'default_render_engine': render_engines.DEFAULT_ENGINE,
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
        'voices': offline_voices,
        'caption_styles': CAPTION_STYLES,
        'caption_style_details': faceless_captions.details(CAPTION_STYLES),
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
            (owner, max(1, min(100, int(limit)))),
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


def delete_job(db_path: Path | str, data_root: Path, job_id: str, owner: str, *, _discard_unstarted: bool = False) -> bool:
    init_db(db_path)
    with faceless_soundtrack.JOB_LOCK, _DB_LOCK, closing(_connect(db_path)) as c, c:
        row=c.execute('SELECT status,soundtrack_imported FROM faceless_jobs WHERE id=? AND owner=?',(job_id,owner)).fetchone()
        if not row:return False
        if row['soundtrack_imported'] and row['status'] in ('queued','processing') and not _discard_unstarted:
            raise faceless_soundtrack.Busy('Wait for your soundtrack video render to finish before deleting it.')
        cur = c.execute('DELETE FROM faceless_jobs WHERE id=? AND owner=?', (job_id, owner))
        deleted = cur.rowcount > 0
    if deleted:
        job_dir = faceless_soundtrack._job_folder(data_root, job_id) if row['soundtrack_imported'] else data_root / 'faceless' / job_id
        if job_dir.is_dir():
            shutil.rmtree(job_dir, ignore_errors=True)
    return deleted


@contextmanager
def soundtrack_account_deletion(db_path: Path | str, root: Path, owner: str):
    """Serialize soundtrack submission with deleting its owner's local account."""
    init_db(db_path)
    with faceless_soundtrack.JOB_LOCK:
        with closing(_connect(db_path)) as c:
            rows=c.execute('SELECT id,status FROM faceless_jobs WHERE owner=? AND soundtrack_imported=1',(owner,)).fetchall()
        if any(row['status'] in ('queued','processing') for row in rows):
            from fastapi import HTTPException
            raise HTTPException(409,'Wait for your soundtrack video render to finish before deleting your account.')
        def purge():
            for row in rows:
                folder=faceless_soundtrack._job_folder(root,row['id'])
                if folder.is_dir():shutil.rmtree(folder)
            with _DB_LOCK,closing(_connect(db_path)) as c,c:
                c.execute('DELETE FROM faceless_jobs WHERE owner=? AND soundtrack_imported=1',(owner,))
        yield purge


def recover_soundtrack_inputs(db_path: Path | str, root: Path):
    # Single local engine startup only; an interrupted render does not retain
    # soundtrack input indefinitely or pretend a replacement track was used.
    init_db(db_path)
    with faceless_soundtrack.JOB_LOCK, _DB_LOCK, closing(_connect(db_path)) as c,c:
        rows=c.execute('SELECT id,status FROM faceless_jobs WHERE soundtrack_imported=1').fetchall()
        for row in rows:
            faceless_soundtrack.remove_source(root,row['id'])
            if row['status'] in ('queued','processing'):
                c.execute("UPDATE faceless_jobs SET status='failed',stage='failed',progress=100,message='Render interrupted',error='Reimport your soundtrack and render again.',updated_at=? WHERE id=?",(time.time(),row['id']))
    faceless_soundtrack.cleanup_stale_uploads(root)

def resolve_job_media(
    db_path: Path | str,
    data_root: Path,
    job_id: str,
    owner: str,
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
    job_dir = (data_root / 'faceless' / job_id).resolve()
    target = (job_dir / rel).resolve()
    if not str(target).startswith(str(job_dir)) or not target.is_file():
        return None
    return target


# =============================================================================
# Smart Script & Prompt Parser
# =============================================================================

_META_KEY_RE = re.compile(
    r'^(?:format|duration|style|aspect\s*ratio|tone|voice|sound|music|sfx|audio|'
    r'mood|pacing|target\s*audience|platform|title|theme|resolution|fps|length|'
    r'genre|narrator\s*voice|voice\s*style|sound\s*design|background\s*music)\s*:\s*(.+)$',
    re.IGNORECASE,
)

_SPOKEN_HEADER_RE = re.compile(
    r'^(?:voiceover\s*script|voice\s*over\s*script|spoken\s*script|narration\s*script|'
    r'audio\s*script|voiceover|voice\s*over|narration|script|dialogue)\s*:?\s*(.*)$',
    re.IGNORECASE,
)

_VISUAL_HEADER_RE = re.compile(
    r'^(?:video\s*editing\s*instructions|editing\s*instructions|visual\s*instructions|'
    r'visual\s*cues|visual\s*prompts|visual\s*plan|visual\s*breakdown|scene\s*breakdown|'
    r'scene\s*list|storyboard|shot\s*list|b-?roll(?:\s*notes)?|production\s*notes|'
    r'audio\s*notes|sound\s*design|music\s*(?:&|and)\s*sfx|visuals)\s*:?\s*(.*)$',
    re.IGNORECASE,
)

_INLINE_BREAK_RE = re.compile(
    r'(?<!\n)\s+(?=(?:'
    r'(?:Format|Duration|Style|Aspect\s*ratio|Tone|Voice|Sound|Music|SFX|Audio|Mood|'
    r'Pacing|Target\s*audience|Platform|Title|Theme|Resolution|FPS|Length|Genre)\s*:'
    r'|(?:Voiceover\s*script|Voice\s*over\s*script|Spoken\s*script|Narration\s*script|'
    r'Video\s*editing\s*instructions|Editing\s*instructions|Visual\s*instructions|'
    r'Visual\s*cues|Scene\s*breakdown|Shot\s*list|Production\s*notes)\b'
    r'))',
    re.IGNORECASE,
)

_TIMED_CUE_RE = re.compile(
    r'(?:^|(?<=\s)|(?<=\|))(\d{1,3})\s*[–—-]\s*(\d{1,3})\s*s\b\s*[:|–—-]?\s*'
    r'(.+?)(?=(?:\s+\d{1,3}\s*[–—-]\s*\d{1,3}\s*s\b)|\s*\|\s*$|$)',
    re.IGNORECASE,
)

_SCENE_CUE_RE = re.compile(
    r'^(?:scene|shot|clip|visual)\s*\d+\s*[:–—-]\s*(.+)$',
    re.IGNORECASE,
)

_SPEAKER_PREFIX_RE = re.compile(r'^(?:narrator|voiceover|vo|host|speaker\s*\d*)\s*:\s*', re.IGNORECASE)
_STAGE_DIR_RE = re.compile(
    r'\[[^\]]{1,80}\]|\((?:pause|beat|sfx[^)]*|music[^)]*|whisper(?:ing)?|silence|thunder|fade[^)]*|cut[^)]*)\)',
    re.IGNORECASE,
)


def _clean_text(text: str) -> str:
    return re.sub(r'\s+', ' ', (text or '').strip())


def _normalize_raw_script(text: str) -> str:
    """Preserve newlines while trimming outer whitespace and normalizing CRLF."""
    t = (text or '').replace('\r\n', '\n').replace('\r', '\n').strip()
    t = re.sub(r'[ \t]+\n', '\n', t)
    t = re.sub(r'\n{3,}', '\n\n', t)
    return t


def _strip_md(line: str) -> str:
    s = line.strip()
    s = re.sub(r'^#{1,6}\s*', '', s)
    s = re.sub(r'^[-*•]\s+', '', s)
    s = re.sub(r'\*\*([^*]+)\*\*', r'\1', s)
    s = re.sub(r'__([^_]+)__', r'\1', s)
    s = re.sub(r'\x60([^\x60]+)\x60', r'\1', s)
    return s.strip()


def _parse_visual_cues_from_lines(lines: list[str]) -> list[dict[str, Any]]:
    cues: list[dict[str, Any]] = []
    for raw in lines:
        line = _strip_md(raw)
        if not line:
            continue
        if re.match(r'^[\s|:-]+$', line):
            continue
        if re.match(r'^(?:time|timestamp|seconds?)\s*[\s|]+\s*(?:visuals?|scene|description|prompt|action)$', line, re.IGNORECASE):
            continue
        clean_line = re.sub(r'^\|\s*|\s*\|$', '', line).strip()
        clean_line = re.sub(r'\s*\|\s*', ' ', clean_line)
        clean_line = re.sub(r'\s+(?:Voice|Sound|Music|SFX|Audio)\s*:.*$', '', clean_line, flags=re.IGNORECASE).strip()
        if not clean_line:
            continue

        timed = list(_TIMED_CUE_RE.finditer(clean_line))
        if timed:
            for m in timed:
                st = float(m.group(1))
                en = float(m.group(2))
                desc = re.sub(r'^[\s|–—:-]+|[\s|]+$', '', m.group(3)).strip()
                if desc and len(desc) >= 4:
                    cues.append({'start_s': st, 'end_s': max(st + 1.0, en), 'visual': desc})
            continue

        sm = _SCENE_CUE_RE.match(clean_line)
        if sm:
            desc = sm.group(1).strip()
            if desc and len(desc) >= 4:
                cues.append({'start_s': None, 'end_s': None, 'visual': desc})
            continue

        if _META_KEY_RE.match(clean_line):
            continue
    return cues


def parse_faceless_input(
    raw_script: str,
    hook: str = '',
    theme_id: str = 'electric_cyber',
) -> dict[str, Any]:
    """Separate structured prompt metadata/editing instructions from spoken narration."""
    theme = _THEME_MAP.get(theme_id, THEMES[0])
    default_style = str(theme.get('visual_style') or 'cinematic atmospheric film still, dramatic lighting, ultra detailed')

    text = _normalize_raw_script(raw_script)
    expanded = _INLINE_BREAK_RE.sub('\n', text)
    raw_lines = expanded.split('\n')

    metadata: dict[str, str] = {}
    spoken_lines: list[str] = []
    preamble_lines: list[str] = []
    visual_lines: list[str] = []

    section = 'preamble'
    saw_spoken_header = False
    saw_meta_or_visual = False

    for raw_line in raw_lines:
        stripped = _strip_md(raw_line)
        if not stripped:
            continue

        mm = _META_KEY_RE.match(stripped)
        if mm:
            key = stripped.split(':', 1)[0].strip().lower()
            val = mm.group(1).strip()
            metadata[key] = val
            saw_meta_or_visual = True
            continue

        vm = _VISUAL_HEADER_RE.match(stripped)
        if vm:
            section = 'visuals'
            saw_meta_or_visual = True
            rest = vm.group(1).strip()
            if rest:
                visual_lines.append(rest)
            continue

        sm = _SPOKEN_HEADER_RE.match(stripped)
        if sm:
            section = 'spoken'
            saw_spoken_header = True
            saw_meta_or_visual = True
            rest = sm.group(1).strip()
            if rest:
                spoken_lines.append(rest)
            continue

        if section == 'visuals':
            visual_lines.append(stripped)
        elif section == 'spoken':
            if re.match(r'^(?:time|timestamp)\s+visuals?\b', stripped, re.IGNORECASE):
                section = 'visuals'
                saw_meta_or_visual = True
                visual_lines.append(stripped)
            else:
                spoken_lines.append(stripped)
        else:
            if _TIMED_CUE_RE.match(stripped):
                section = 'visuals'
                saw_meta_or_visual = True
                visual_lines.append(stripped)
            else:
                preamble_lines.append(stripped)

    chosen_lines = spoken_lines if saw_spoken_header and spoken_lines else (spoken_lines or preamble_lines)

    cleaned_spoken_parts: list[str] = []
    for line in chosen_lines:
        s = _SPEAKER_PREFIX_RE.sub('', line)
        s = _STAGE_DIR_RE.sub('', s)
        s = re.sub(r'\s+', ' ', s).strip()
        if s:
            cleaned_spoken_parts.append(s)

    spoken_script = ' '.join(cleaned_spoken_parts).strip()
    if not spoken_script:
        spoken_script = _clean_text(_STAGE_DIR_RE.sub('', text))

    clean_hook = _clean_text(hook)
    if clean_hook and not spoken_script.lower().startswith(clean_hook.lower()[:24]):
        sep = ' ' if clean_hook[-1] in '.!?' else '. '
        spoken_script = f'{clean_hook}{sep}{spoken_script}'

    style_from_meta = metadata.get('style', '').strip()
    # The explicitly chosen Look remains the primary art direction. A script's
    # optional Style note refines it rather than silently replacing (or forcing
    # cinematic photography on) an illustration preset. Bound the note so the
    # scene subject is still visible to short-context image text encoders.
    style_prompt = f'{default_style}, no text, no watermark'
    if style_from_meta:
        style_prompt += f', {style_from_meta[:140]}'

    visual_cues = _parse_visual_cues_from_lines(visual_lines)

    return {
        'spoken_script': spoken_script,
        'style_prompt': style_prompt,
        'visual_cues': visual_cues,
        'metadata': metadata,
        'stripped_metadata': bool(saw_meta_or_visual),
    }


def _split_sentences(text: str) -> list[str]:
    parts = [s.strip() for s in re.split(r'(?<=[.!?…])\s+|\n+', text.strip()) if s.strip()]
    return parts or [text.strip()]


def _split_beats(script: str, words: list[dict[str, Any]], total_duration: float) -> list[dict[str, Any]]:
    """Split spoken script into sentence beats aligned to actual word timestamps."""
    raw_sentences = _split_sentences(script)
    if not words:
        per = max(1.0, total_duration / len(raw_sentences))
        return [
            {'index': i + 1, 'text': s[:180], 'start': round(i * per, 3), 'end': round(min(total_duration, (i + 1) * per), 3)}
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
            'text': sent[:180],
            'start': round(start_t, 3),
            'end': round(max(start_t + 0.4, end_t), 3),
        })
        w_idx = end_i + 1
        if w_idx >= len(words) and s_idx < len(raw_sentences) - 1:
            break
    return beats


def _parse_prompt_list(raw: str) -> tuple[str, list[str]] | None:
    text = str(raw or '').strip()
    if text.startswith('```'):
        text = re.sub(r'^```[a-zA-Z]*\s*', '', text)
        text = re.sub(r'\s*```$', '', text)
    try:
        parsed = json.loads(text)
    except Exception:
        m = re.search(r'\{.*\}|\[.*\]', text, re.S)
        if not m:
            return None
        try:
            parsed = json.loads(m.group(0))
        except Exception:
            return None
    anchor = ''
    items: Any = parsed
    if isinstance(parsed, dict):
        anchor = _clean_text(str(parsed.get('visual_anchor') or ''))[:180]
        for key in ('scenes', 'visuals', 'prompts'):
            if isinstance(parsed.get(key), list):
                items = parsed[key]
                break
        else:
            for v in parsed.values():
                if isinstance(v, list):
                    items = v
                    break
    if isinstance(items, list) and all(isinstance(x, str) and x.strip() for x in items):
        return anchor, [x.strip()[:260] for x in items]
    return None


def _ollama_enrich_scene_prompts(
    scene_texts: list[str],
    style_prompt: str,
    full_script: str = '',
) -> list[str] | None:
    """Turn narration beats into cohesive, consistent visual prompts via Ollama or zero-key Pollinations."""
    if not scene_texts or os.environ.get('CLIPPER_FACELESS_NO_OLLAMA') == '1':
        return None
    numbered = '\n'.join(f'{i + 1}. {t[:220]}' for i, t in enumerate(scene_texts))
    context = _clean_text(full_script)[:900]
    prompt = (
        'You are a storyboard director planning visuals for ONE cohesive faceless short video.\n'
        f'Full script context: {context}\n'
        f'Visual style: {style_prompt[:140]}.\n'
        'First choose ONE consistent "visual_anchor" (8-16 words: recurring setting, era, subject, lighting) '
        'so every scene belongs to the same film. Then convert each numbered narration line below into one '
        'concrete, vivid cinematic shot description (12-22 words: visible objects, action, camera framing, lighting; '
        'NO text, letters, logos, or captions in image).\n'
        f'Return ONLY strict JSON with exact length {len(scene_texts)} in "scenes": '
        '{"visual_anchor":"...","scenes":["shot 1","shot 2"]}\n'
        f'Lines:\n{numbered}'
    )

    def _apply_anchor(anchor: str, shots: list[str]) -> list[str]:
        if len(shots) != len(scene_texts):
            return []
        if not anchor:
            return shots
        low_anchor = anchor.lower()[:20]
        return [s if low_anchor in s.lower() else f'{s}, {anchor}' for s in shots]

    try:
        answer = faceless_desk.local_writer(prompt, 20)
        parsed = _parse_prompt_list(answer[0]) if answer else None
        if parsed:
            return _apply_anchor(parsed[0], parsed[1]) or None
    except Exception:
        pass

    return None


def plan_visual_scenes(
    spoken_script: str,
    beats: list[dict[str, Any]],
    duration_s: float,
    style_prompt: str,
    visual_cues: list[dict[str, Any]],
    visual_mode: str = 'ai_scenes',
    seed_base: int = 42,
) -> list[dict[str, Any]]:
    """Build cohesive visual scenes (6-12 for ai_scenes, 1-6 for ai_motion) covering 0..duration_s."""
    max_scenes = 6 if visual_mode == 'ai_motion' else 12
    scenes: list[dict[str, Any]] = []

    if visual_cues:
        cues = visual_cues[:max_scenes]
        has_times = all(c.get('start_s') is not None and c.get('end_s') is not None for c in cues)
        if has_times:
            cue_max = max(float(c['end_s']) for c in cues)
            scale = duration_s / max(1.0, cue_max)
            prev_end = 0.0
            for idx, c in enumerate(cues):
                st = prev_end
                en = duration_s if idx == len(cues) - 1 else min(duration_s, max(st + 1.5, float(c['end_s']) * scale))
                prev_end = en
                visual = str(c['visual']).strip()
                scenes.append({
                    'index': idx,
                    'start': round(st, 3),
                    'end': round(en, 3),
                    'duration_s': round(max(1.2, en - st), 3),
                    'visual_desc': visual,
                    'prompt': f'{style_prompt}, {visual}',
                    'seed': seed_base + idx * 97,
                })
        else:
            per = duration_s / len(cues)
            for idx, c in enumerate(cues):
                st = idx * per
                en = duration_s if idx == len(cues) - 1 else (idx + 1) * per
                visual = str(c['visual']).strip()
                scenes.append({
                    'index': idx,
                    'start': round(st, 3),
                    'end': round(en, 3),
                    'duration_s': round(max(1.2, en - st), 3),
                    'visual_desc': visual,
                    'prompt': f'{style_prompt}, {visual}',
                    'seed': seed_base + idx * 97,
                })
        return scenes

    target_scene_s = 8.0 if visual_mode == 'ai_motion' else 6.5
    desired_n = max(1, min(max_scenes, int(round(duration_s / target_scene_s))))
    if not beats:
        beats = [{'index': 1, 'text': spoken_script[:180], 'start': 0.0, 'end': duration_s}]

    desired_n = min(desired_n, len(beats))
    groups: list[list[dict[str, Any]]] = []
    for i in range(desired_n):
        lo = int(round(i * len(beats) / desired_n))
        hi = int(round((i + 1) * len(beats) / desired_n))
        if hi <= lo:
            hi = min(len(beats), lo + 1)
        grp = beats[lo:hi]
        if grp:
            groups.append(grp)

    raw_texts = [' '.join(b['text'] for b in g) for g in groups]
    enriched = _ollama_enrich_scene_prompts(raw_texts, style_prompt, full_script=spoken_script)

    for idx, grp in enumerate(groups):
        st = 0.0 if idx == 0 else float(grp[0]['start'])
        en = duration_s if idx == len(groups) - 1 else float(grp[-1]['end'])
        if idx > 0 and scenes:
            st = scenes[-1]['end']
        en = max(st + 1.2, en)
        if idx == len(groups) - 1:
            en = max(en, duration_s)
        visual = enriched[idx] if enriched else raw_texts[idx][:180]
        scenes.append({
            'index': idx,
            'start': round(st, 3),
            'end': round(en, 3),
            'duration_s': round(max(1.2, en - st), 3),
            'visual_desc': visual,
            'prompt': f'{style_prompt}, {visual}',
            'seed': seed_base + idx * 97,
        })
    return scenes


# =============================================================================
# Neural TTS (Chunked + Retried edge-tts with Neural Voice Fallback)
# =============================================================================

def _chunk_tts_text(text: str, max_chars: int = 420) -> list[str]:
    sentences = _split_sentences(text)
    chunks: list[str] = []
    buf = ''
    for sent in sentences:
        if len(sent) > max_chars:
            if buf:
                chunks.append(buf.strip())
                buf = ''
            sub = re.split(r'(?<=[,;:])\s+', sent)
            sub_buf = ''
            for part in sub:
                if len(sub_buf) + len(part) + 1 <= max_chars:
                    sub_buf = f'{sub_buf} {part}'.strip()
                else:
                    if sub_buf:
                        chunks.append(sub_buf)
                    sub_buf = part[:max_chars]
            if sub_buf:
                chunks.append(sub_buf)
            continue
        if len(buf) + len(sent) + 1 <= max_chars:
            buf = f'{buf} {sent}'.strip()
        else:
            if buf:
                chunks.append(buf.strip())
            buf = sent
    if buf:
        chunks.append(buf.strip())
    return chunks or [text[:max_chars]]


def _synthesize_edge_chunk(text: str, out_mp3: Path, voice: str) -> tuple[list[dict[str, Any]], float]:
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
    duration = float(probe.get('duration') or (words[-1]['end'] + 0.2 if words else 0.0))
    if not words and duration > 0:
        tokens = text.split()
        step = duration / max(1, len(tokens))
        words = [
            {'start': round(i * step, 3), 'end': round((i + 1) * step, 3), 'text': t}
            for i, t in enumerate(tokens)
        ]
    return words, max(0.3, duration)


def _synthesize_edge_tts(text: str, out_mp3: Path, voice: str) -> tuple[list[dict[str, Any]], float, str]:
    """Synthesize neural speech via edge-tts with sentence chunking, retries, and neural voice fallback."""
    chunks = _chunk_tts_text(text, max_chars=420)
    candidate_voices = [voice] + [v for v in _FALLBACK_NEURAL_VOICES if v != voice]
    last_err: Exception | None = None

    for active_voice in candidate_voices:
        chunk_paths: list[Path] = []
        all_words: list[dict[str, Any]] = []
        offset_s = 0.0
        voice_failed = False

        for ci, chunk_text in enumerate(chunks):
            cpath = out_mp3.parent / f'_tts_chunk_{ci:03d}.mp3'
            chunk_ok = False
            for attempt in range(3):
                try:
                    cwords, cdur = _synthesize_edge_chunk(chunk_text, cpath, active_voice)
                    for w in cwords:
                        all_words.append({
                            'start': round(w['start'] + offset_s, 3),
                            'end': round(w['end'] + offset_s, 3),
                            'text': w['text'],
                        })
                    offset_s += cdur
                    chunk_paths.append(cpath)
                    chunk_ok = True
                    break
                except Exception as exc:
                    last_err = exc
                    logger.warning(
                        'edge-tts chunk %d/%d failed (voice=%s, attempt=%d/3): %s',
                        ci + 1, len(chunks), active_voice, attempt + 1, exc,
                    )
                    time.sleep(0.6 * (2 ** attempt))
            if not chunk_ok:
                voice_failed = True
                break

        if not voice_failed and chunk_paths:
            if len(chunk_paths) == 1:
                shutil.move(str(chunk_paths[0]), str(out_mp3))
            else:
                concat_list = out_mp3.parent / '_tts_concat.txt'
                concat_list.write_text(
                    '\n'.join(f"file '{p.name}'" for p in chunk_paths) + '\n',
                    encoding='utf-8',
                )
                ff = media_env.ffmpeg_bin()
                subprocess.run(
                    [ff, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(concat_list), '-c', 'copy', str(out_mp3)],
                    check=True,
                    timeout=60,
                    cwd=str(out_mp3.parent),
                )
                for p in chunk_paths:
                    p.unlink(missing_ok=True)
                concat_list.unlink(missing_ok=True)

            probe = media_env.probe_media(out_mp3)
            total_dur = float(probe.get('duration') or offset_s)
            return all_words, max(0.8, total_dur), f'edge-tts:{active_voice}'

        for p in chunk_paths:
            p.unlink(missing_ok=True)

    raise RuntimeError(f'edge-tts failed across neural voices: {last_err}')


def _synthesize_espeak(text: str, out_wav: Path) -> tuple[list[dict[str, Any]], float]:
    exe = shutil.which('espeak-ng') or shutil.which('espeak')
    if not exe:
        raise RuntimeError('Neither edge-tts nor espeak-ng is available for TTS.')
    # The script text comes from the user: passing it as an argument would let "-f<path>" make
    # espeak read a server file aloud. Hand it over in a file instead.
    out_wav = Path(out_wav)
    text_file = out_wav.with_name(out_wav.stem + '.tts.txt')
    text_file.write_text(text, encoding='utf-8')
    try:
        subprocess.run([exe, '-v', 'en-us', '-s', '158', '-b', '1', '-w', str(out_wav), '-f', str(text_file)], check=True, timeout=60)
    finally:
        text_file.unlink(missing_ok=True)
    probe = media_env.probe_media(out_wav)
    duration = float(probe.get('duration') or 0.0)
    if duration <= 0:
        with wave.open(str(out_wav), 'rb') as wf:
            duration = wf.getnframes() / float(wf.getframerate() or 22050)
    tokens = text.split()
    step = duration / max(1, len(tokens))
    words = [
        {'start': round(i * step, 3), 'end': round((i + 1) * step, 3), 'text': t}
        for i, t in enumerate(tokens)
    ]
    return words, max(0.8, duration)


def _synthesize_voiceover(text: str, job_dir: Path, voice: str) -> tuple[Path, list[dict[str, Any]], float, str]:
    path = job_dir / 'narration.wav'
    if voice == 'local:captions':
        words, duration = faceless_desk.caption_clock(text, path)
        return path, words, duration, 'captions only'
    if voice.startswith('local:kokoro:'):
        words, duration, engine = faceless_kokoro.synthesize(text, path, voice)
        return path, words, duration, engine
    if voice.startswith('windows:'):
        words, duration = faceless_desk.windows_narration(text, path, voice)
        return path, words, duration, voice
    if voice != 'local:espeak':
        raise RuntimeError('No matching offline narration voice is installed. Select a local voice.')
    words, duration = _synthesize_espeak(text, path)
    return path, words, duration, 'espeak-ng:en-us'


# =============================================================================
# Ambient Bed & Captions
# =============================================================================

def _generate_ambient_bed(out_wav: Path, duration_s: float, sample_rate: int = 24000) -> None:
    """Synthesize a warm, non-intrusive cinematic synth pad bed using pure numpy."""
    n = max(sample_rate, int((duration_s + 0.5) * sample_rate))
    t = np.linspace(0.0, n / sample_rate, n, endpoint=False, dtype=np.float32)

    chords = [
        (110.0, 164.81, 220.0, 261.63),
        (87.31, 130.81, 174.61, 220.0),
        (130.81, 196.0, 261.63, 329.63),
        (98.0, 146.83, 196.0, 246.94),
    ]
    seg_s = 4.0
    sig = np.zeros(n, dtype=np.float32)
    for idx, freqs in enumerate(chords):
        phase_pos = ((t / seg_s) - idx) % len(chords)
        dist = np.minimum(phase_pos, len(chords) - phase_pos)
        weight = np.clip(1.0 - dist / 1.15, 0.0, 1.0).astype(np.float32)
        if not np.any(weight > 0.001):
            continue
        chord_wave = np.zeros(n, dtype=np.float32)
        for fi, freq in enumerate(freqs):
            detune = 1.0 + (0.002 if fi % 2 == 0 else -0.002)
            chord_wave += np.sin(2.0 * math.pi * freq * t) * (0.28 / (fi + 1))
            chord_wave += np.sin(2.0 * math.pi * freq * detune * t + 0.6) * (0.14 / (fi + 1))
        sig += chord_wave * weight

    lfo = 0.72 + 0.28 * np.sin(2.0 * math.pi * 0.14 * t)
    sig *= lfo.astype(np.float32)
    fade_in = np.minimum(1.0, t / 0.8)
    fade_out = np.minimum(1.0, np.maximum(0.0, (n / sample_rate) - t) / 1.0)
    sig *= (fade_in * fade_out * 0.22).astype(np.float32)

    pcm = np.clip(sig * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(str(out_wav), 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _build_ass_captions(
    words: list[dict[str, Any]],
    duration_s: float,
    width: int,
    height: int,
    caption_style: str,
    highlight_color: str,
) -> str:
    """Use the faceless style renderer or legacy branded captions, scaled for the export aspect ratio."""
    if caption_style in faceless_captions.PRESETS:
        accent = highlight_color.upper() if highlight_color.upper() in HIGHLIGHT_COLORS else '#38BDF8'
        return faceless_captions.ass(words, duration_s, width, height, caption_style, accent)
    if caption_style == 'documentary-subtitles':
        return faceless_desk.documentary_captions(words, duration_s, width, height)
    style = caption_style if caption_style in branding.CAPTION_PRESETS else 'karaoke'
    accent = highlight_color if highlight_color.upper() in HIGHLIGHT_COLORS else '#38BDF8'
    if width > height:
        font_size = 54
        margin_v = 95
    elif width == height:
        font_size = 58
        margin_v = 120
    else:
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
    bgr = accent[5:7] + accent[3:5] + accent[1:3]
    ass = ass.replace('&H0000FFFF,', f'&H00{bgr.upper()},')
    return ass


# =============================================================================
# CUDA Visual Generation & FFmpeg Compositing
# =============================================================================

def _run_visual_worker(
    db_path: Path | str,
    job_id: str,
    job_dir: Path,
    visual_mode: str,
    aspect_ratio: str,
    scenes: list[dict[str, Any]],
) -> dict[str, Any]:
    worker_py = _resolve_worker_python()
    if worker_py is None:
        raise RuntimeError(
            'The optional CUDA image runtime is not configured. Select an installed runtime or import pictures.'
        )
    hf_home = _resolve_hf_home()
    model_dir = (faceless_desk.sdxl_snapshot(hf_home) if visual_mode == 'ai_scenes'
                 else faceless_desk.ltx_snapshot(hf_home))
    if not model_dir:
        raise RuntimeError('The selected local visual model is not cached or compatible. Configure it or choose imported pictures.')
    worker_script = Path(__file__).resolve().with_name('faceless_visual_worker.py')
    scenes_dir = job_dir / 'scenes'
    stage_messages = {
        'encoding_prompts': 'Preparing local scene prompts.',
        'loading_visual_model': 'Loading the local visual model.',
        'generating_visuals': 'Rendering local AI visuals.',
    }
    try:
        scenes_dir.mkdir(parents=True, exist_ok=True)
        cfg = {
            'mode': visual_mode, 'aspect_ratio': aspect_ratio, 'scenes': scenes,
            'out_dir': str(scenes_dir.resolve()), 'ffmpeg_bin': media_env.ffmpeg_bin(),
            'fps': FPS, 'model_id': str(model_dir), 'local_files_only': True,
        }
        cfg_path = job_dir / 'visual_config.json'
        cfg_path.write_text(json.dumps(cfg, indent=2), encoding='utf-8')
        env = worker_env(scratch=job_dir)
        runtime = trusted_python(str(worker_py))
        if not runtime:
            raise RuntimeError('The local visual runtime is unavailable.')
        # Explicit -I ignores inherited Python paths/user site configuration.
        # Only structured progress from our worker is surfaced, not raw stderr.
        with subprocess.Popen(
            [str(runtime), *PYTHON_FLAGS, '-u', str(worker_script), '--config', str(cfg_path.resolve())],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8',
            errors='replace', env=env, cwd=job_dir,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        ) as proc:
            done_payload = None
            if proc.stdout is None:
                raise RuntimeError('The local visual worker could not start.')
            for raw_line in proc.stdout:
                try:
                    event = json.loads(raw_line)
                except (ValueError, TypeError):
                    continue
                if not isinstance(event, dict):
                    continue
                if event.get('type') == 'progress':
                    stage = event.get('stage')
                    if stage in stage_messages:
                        try:
                            progress = min(82, max(35, int(event.get('progress', 45))))
                        except (TypeError, ValueError):
                            progress = 45
                        _update_job(db_path, job_id, stage=stage, progress=progress, message=stage_messages[stage])
                elif event.get('type') == 'done':
                    done_payload = event
            rc = proc.wait(timeout=60)
        if rc != 0 or not isinstance(done_payload, dict):
            raise RuntimeError('The local visual model could not render. Check CUDA, model compatibility and free memory.')
        # Only consume the files we expected inside this job, and construct
        # public engine metadata ourselves rather than trusting child strings.
        files = done_payload.get('files')
        ext = '.png' if visual_mode == 'ai_scenes' else '.mp4'
        if not isinstance(files, list) or len(files) != len(scenes):
            raise RuntimeError('The local visual worker returned an unexpected result.')
        expected_files = []
        root = scenes_dir.resolve()
        for index, file in enumerate(files):
            expected = (root / f'scene_{index:03d}{ext}').resolve(strict=True)
            actual = Path(file).resolve(strict=True)
            if actual != expected or actual.parent != root or not actual.is_file():
                raise RuntimeError('The local visual worker returned an unexpected result.')
            expected_files.append(str(actual))
        return {'files': expected_files, 'engine': 'sdxl-turbo' if visual_mode == 'ai_scenes' else 'ltx-video-0.9.5'}
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        # Windows launch errors, model output and local paths never enter the
        # client-facing job.error field.
        raise RuntimeError('The local visual worker failed. Check the trusted runtime, model and scratch storage.') from None


def _build_readability_gradient(out_png: Path, width: int, height: int) -> Path:
    """Create a subtle bottom dark vignette PNG so burned-in captions stay crisp over any artwork."""
    arr = np.zeros((height, width, 4), dtype=np.uint8)
    start_y = int(height * 0.64)
    span = max(1, height - start_y)
    ys = np.linspace(0.0, 1.0, span, dtype=np.float32)
    alpha = np.clip((ys ** 1.45) * 175.0, 0, 175).astype(np.uint8)
    arr[start_y:, :, 3] = alpha[:, None]
    Image.fromarray(arr, mode='RGBA').save(out_png, format='PNG')
    return out_png


def _render_ken_burns_clip(
    ff: str,
    src_png: Path,
    out_mp4: Path,
    duration_s: float,
    width: int,
    height: int,
    motion_idx: int,
    use_nvenc: bool,
) -> None:
    """Render a smooth Ken Burns pan/zoom MP4 clip from a single scene PNG."""
    n_frames = max(FPS, int(math.ceil(duration_s * FPS)))
    sw = int(round(width * 1.18))
    sh = int(round(height * 1.18))
    sw += sw % 2
    sh += sh % 2
    m = motion_idx % 4
    if m == 0:
        z_expr = f"1.0+0.12*on/{n_frames}"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"
    elif m == 1:
        z_expr = f"1.12-0.12*on/{n_frames}"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"
    elif m == 2:
        z_expr = "1.10"
        x_expr = f"(iw-iw/zoom)*on/{n_frames}"
        y_expr = "ih/2-(ih/zoom/2)"
    else:
        z_expr = "1.10"
        x_expr = f"(iw-iw/zoom)*(1-on/{n_frames})"
        y_expr = "ih/2-(ih/zoom/2)"

    vf = (
        f"scale={sw}:{sh}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={sw}:{sh},"
        f"zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={n_frames}:s={width}x{height}:fps={FPS},"
        f"setsar=1,format=yuv420p"
    )
    cmd = [ff, '-v', 'error', '-y', '-i', str(src_png), '-vf', vf, '-t', f'{duration_s:.3f}', '-an']
    if use_nvenc:
        cmd += ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '20', '-b:v', '0']
    else:
        cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20']
    cmd += ['-pix_fmt', 'yuv420p', str(out_mp4)]
    subprocess.run(cmd, check=True, timeout=120)


def _normalize_motion_clip(
    ff: str,
    src_mp4: Path,
    out_mp4: Path,
    target_duration_s: float,
    width: int,
    height: int,
    use_nvenc: bool,
) -> None:
    """Scale/crop an LTX-Video clip to target dimensions and smoothly fit target_duration_s."""
    probe = media_env.probe_media(src_mp4)
    src_dur = max(0.5, float(probe.get('duration') or 3.0))
    loops = max(0, int(math.ceil(target_duration_s / src_dur)) - 1)
    vf = (
        f'scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,'
        f'crop={width}:{height},fps={FPS},setsar=1,format=yuv420p'
    )
    cmd = [ff, '-v', 'error', '-y']
    if loops > 0:
        cmd += ['-stream_loop', str(loops)]
    cmd += ['-i', str(src_mp4), '-t', f'{target_duration_s:.3f}', '-an', '-vf', vf]
    if use_nvenc:
        cmd += ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '20', '-b:v', '0']
    else:
        cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20']
    cmd += ['-pix_fmt', 'yuv420p', str(out_mp4)]
    subprocess.run(cmd, check=True, timeout=120)


def _compose_faceless_video(
    ff: str,
    scene_clips: list[tuple[Path, float]],
    width: int,
    height: int,
    narration_path: Path,
    ambient_wav: Path | None,
    ass_path: Path | None,
    grad_png: Path,
    out_mp4: Path,
    job_dir: Path,
    use_nvenc: bool,
    *,
    soundtrack_volume: int = 20,
    soundtrack_ducking: bool = False,
) -> str:
    """Stitch scene clips with 0.35s crossfades, readability gradient, ASS captions, and audio mix."""
    cmd = [ff, '-v', 'error', '-y']
    for clip_path, _ in scene_clips:
        cmd += ['-i', str(clip_path.resolve())]

    grad_idx = len(scene_clips)
    cmd += ['-i', str(grad_png.resolve())]
    narr_idx = grad_idx + 1
    cmd += ['-i', str(narration_path.resolve())]
    amb_idx: int | None = None
    if ambient_wav is not None:
        if not ambient_wav.is_file():raise RuntimeError('The selected soundtrack is missing. Reimport it.')
        amb_idx = narr_idx + 1
        cmd += ['-i', str(ambient_wav.resolve())]

    fc_parts: list[str] = []
    if len(scene_clips) == 1:
        v_chain = '[0:v]'
    else:
        cur_label = '[0:v]'
        cum_dur = scene_clips[0][1]
        for i in range(1, len(scene_clips)):
            next_label = f'[{i}:v]'
            out_label = f'[xf{i}]'
            xf_dur = min(CROSSFADE_S, max(0.15, scene_clips[i - 1][1] * 0.25), max(0.15, scene_clips[i][1] * 0.25))
            offset = max(0.0, cum_dur - xf_dur)
            fc_parts.append(
                f'{cur_label}{next_label}xfade=transition=fade:duration={xf_dur:.3f}:offset={offset:.3f}{out_label}'
            )
            cur_label = out_label
            cum_dur = offset + scene_clips[i][1]
        v_chain = cur_label

    if ass_path is not None:
        fc_parts.append(f'{v_chain}[{grad_idx}:v]overlay=0:0[vg]')
        mark = f',{watermark.chain(width, height)}' if watermark.enabled() else ''
        fc_parts.append(f'[vg]ass={ass_path.name}{mark}[vout]')
    elif watermark.enabled():
        fc_parts.append(f'{v_chain}{watermark.chain(width, height)}[vout]')
    else:
        fc_parts.append(f'{v_chain}null[vout]')

    if amb_idx is not None:
        if type(soundtrack_volume) is not int or not 0 <= soundtrack_volume <= 100:
            raise ValueError('Choose a soundtrack volume from 0 to 100 percent.')
        # Narration remains the timing master. Do not loop or silently replace
        # music: longer audio is trimmed at export, shorter audio pads silence.
        audio_format='aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=N/SR/TB'
        fc_parts.append(f'[{narr_idx}:a]{audio_format}[voice]')
        fc_parts.append(f'[{amb_idx}:a]{audio_format},volume={soundtrack_volume/100:.3f},apad[bed]')
        if soundtrack_ducking:
            fc_parts += ['[voice]asplit=2[main][key]',
                         '[bed][key]sidechaincompress=threshold=0.025:ratio=8:attack=15:release=250[ducked]',
                         '[main][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0:latency=1[aout]']
        else:
            fc_parts.append('[voice][bed]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0:latency=1[aout]')
        audio_map = '[aout]'
    else:
        audio_map = f'{narr_idx}:a'

    cmd += [
        '-filter_complex', ';'.join(fc_parts),
        '-map', '[vout]',
        '-map', audio_map,
    ]

    if use_nvenc:
        cmd += ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '21', '-b:v', '0']
        encoder_used = 'h264_nvenc'
    else:
        cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21']
        encoder_used = 'libx264'

    cmd += [
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        '-shortest',
        '-movflags', '+faststart',
        str(out_mp4.resolve()),
    ]
    proc = subprocess.run(cmd, cwd=str(job_dir), capture_output=True, text=True, timeout=240)
    if proc.returncode != 0:
        raise RuntimeError(f'FFmpeg {encoder_used} compose failed (rc={proc.returncode}): {proc.stderr[-400:]}')
    return encoder_used


def _save_poster_from_scene(first_file: Path, poster_path: Path, width: int, height: int, ff: str) -> None:
    if first_file.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp'}:
        im = ImageOps.fit(Image.open(first_file).convert('RGB'), (width, height), method=Image.Resampling.LANCZOS)
        im.save(poster_path, format='JPEG', quality=88)
    else:
        tmp_png = poster_path.with_suffix('.tmp.png')
        subprocess.run(
            [ff, '-v', 'error', '-y', '-i', str(first_file), '-frames:v', '1', str(tmp_png)],
            check=True,
            timeout=30,
        )
        if tmp_png.is_file():
            im = ImageOps.fit(Image.open(tmp_png).convert('RGB'), (width, height), method=Image.Resampling.LANCZOS)
            im.save(poster_path, format='JPEG', quality=88)
            tmp_png.unlink(missing_ok=True)


# =============================================================================
# Main Render Pipeline
# =============================================================================

def _render_job(db_path: Path | str, data_root: Path, job_id: str) -> None:
    t0 = time.perf_counter()
    job_dir = data_root / 'faceless' / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    soundtrack_expected=False
    try:
        with closing(_connect(db_path)) as c:
            row = c.execute('SELECT * FROM faceless_jobs WHERE id=?', (job_id,)).fetchone()
        if not row:
            return
        job = dict(row)
        raw_hook = _clean_text(job['hook'])
        raw_script = _normalize_raw_script(job['script'])
        theme = _THEME_MAP.get(job['theme'], THEMES[0])
        voice = str(job['voice'])
        caption_style = normalize_caption_style(job.get('caption_style'))
        captions_enabled = caption_style != NO_CAPTIONS_STYLE
        highlight_color = job['highlight_color'].upper() if str(job['highlight_color']).upper() in HIGHLIGHT_COLORS else theme['accent_hex']
        aspect_ratio = job['aspect_ratio'] if job['aspect_ratio'] in ASPECT_RATIOS else '9:16'
        width, height = ASPECT_RATIOS[aspect_ratio]
        soundtrack_expected=bool(job.get('soundtrack_imported',False))
        soundtrack_volume=int(job.get('soundtrack_volume',20))
        soundtrack_ducking=bool(job.get('soundtrack_ducking',True)) and voice != 'local:captions'
        # Fail before any voice or AI work if the selected local source was lost.
        imported_track=faceless_soundtrack.source_path(data_root,job_id) if soundtrack_expected else None
        visual_mode = job.get('visual_mode') if job.get('visual_mode') in (_VISUAL_MODE_IDS | {'owned_stills'}) else 'ai_scenes'
        render_engine = render_engines.validate_engine(job.get('render_engine') or 'ffmpeg')
        render_template = str(job.get('render_template') or '').strip()

        _update_job(db_path, job_id, status='processing', stage='parsing_script', progress=8, message='Parsing narration & visual scene cues…')
        parsed = parse_faceless_input(raw_script, hook=raw_hook, theme_id=theme['id'])
        spoken = parsed['spoken_script']
        visual_anchor = _clean_text(str(job.get('visual_anchor') or ''))[:220]
        extra_cues: list[dict[str, Any]] = []
        raw_sv_json = str(job.get('scene_visuals_json') or '').strip()
        if raw_sv_json:
            try:
                sv_list = json.loads(raw_sv_json)
                if isinstance(sv_list, list):
                    for item in sv_list:
                        desc = _clean_text(str(item or ''))[:280]
                        if desc:
                            if visual_anchor and visual_anchor.lower()[:20] not in desc.lower():
                                desc = f'{desc}, {visual_anchor}'
                            extra_cues.append({'start_s': None, 'end_s': None, 'visual': desc})
            except Exception:
                extra_cues = []
        effective_cues = extra_cues or parsed['visual_cues']

        _update_job(db_path, job_id, stage='voiceover', progress=16, message='Generating neural voiceover…')
        narration_path, words, duration_s, tts_engine = _synthesize_voiceover(spoken, job_dir, voice)
        duration_s = max(1.5, duration_s + 0.35)
        beats = _split_beats(spoken, words, duration_s)

        _update_job(
            db_path, job_id,
            stage='planning_visuals', progress=30,
            message='Planning AI visual scenes…',
            word_count=len(words), tts_engine=tts_engine,
            duration_s=round(duration_s, 3), width=width, height=height,
        )
        seed_base = int(job_id[:8], 16) % 100000
        scenes = plan_visual_scenes(
            spoken_script=spoken,
            beats=beats,
            duration_s=duration_s,
            style_prompt=parsed['style_prompt'],
            visual_cues=effective_cues,
            visual_mode=visual_mode,
            seed_base=seed_base,
        )
        _update_job(
            db_path, job_id,
            beat_count=len(scenes),
            message=f'Generating {len(scenes)} AI visual scene(s) ({visual_mode})…',
        )

        ff = media_env.ffmpeg_bin()
        caps = media_env.capabilities()
        prefer_nvenc = bool(caps.get('nvenc', {}).get('available'))

        ambient_wav: Path | None = imported_track
        mix_options={'soundtrack_volume':soundtrack_volume,'soundtrack_ducking':soundtrack_ducking} if soundtrack_expected else {}

        ass_path: Path | None = None
        if captions_enabled:
            ass_text = _build_ass_captions(words, duration_s, width, height, caption_style, highlight_color)
            ass_path = job_dir / 'captions.ass'
            ass_path.write_text(ass_text, encoding='utf-8')

        grad_png = _build_readability_gradient(job_dir / 'readability_grad.png', width, height)
        poster_path = job_dir / 'poster.jpg'

        clips_dir = job_dir / 'clips'
        clips_dir.mkdir(parents=True, exist_ok=True)
        scene_clips: list[tuple[Path, float]] = []

        if render_engine in ('remotion', 'hyperframes'):
            eff_tpl = render_template or render_engines.default_template_for_engine(render_engine, context='faceless')
            visual_engine = f'{render_engine}:{eff_tpl}'
            n_scenes = max(1, len(scenes))
            for idx, sc in enumerate(scenes):
                clip_dur = float(sc.get('duration_s') or max(2.0, duration_s / n_scenes)) + (CROSSFADE_S if idx < n_scenes - 1 else 0.25)
                clip_mp4 = clips_dir / f'clip_{idx:03d}.mp4'
                scene_text = str(sc.get('text') or raw_hook or spoken[:90])
                props = {
                    'headline': raw_hook if (idx == 0 and raw_hook) else scene_text[:72],
                    'title': raw_hook if (idx == 0 and raw_hook) else scene_text[:72],
                    'body': scene_text,
                    'subtitle': scene_text[:110],
                    'badge': f'SCENE {idx + 1}/{n_scenes}',
                    'accent': highlight_color,
                    'secondaryAccent': theme.get('accent_hex') or '#38BDF8',
                    'sceneIndex': idx + 1,
                    'totalScenes': n_scenes,
                }
                base_pct = 35 + int((idx / n_scenes) * 48)
                span_pct = max(5, int(48 / n_scenes))
                render_engines.render_with_engine(
                    render_engine,
                    eff_tpl,
                    props,
                    clip_mp4,
                    width=width,
                    height=height,
                    fps=30,
                    duration_s=clip_dur,
                    quality='looks',
                    on_progress=lambda pct, st, msg, bp=base_pct, sp=span_pct: _update_job(
                        db_path,
                        job_id,
                        stage=f'{render_engine}_{st}',
                        progress=min(86, bp + int((pct / 100.0) * sp)),
                        message=msg or f'Rendering scene {idx + 1}/{n_scenes} via {render_engine}…',
                        visual_engine=visual_engine,
                    ),
                )
                scene_clips.append((clip_mp4, clip_dur))
            _save_poster_from_scene(scene_clips[0][0], poster_path, width, height, ff)
            _update_job(db_path, job_id, stage='compositing', progress=88, message='Muxing voiceover & captions via FFmpeg…', visual_engine=visual_engine)
        else:
            if visual_mode == 'owned_stills':
                sources = sorted((job_dir / 'imported-stills').glob('shot-*.jpg'))
                if len(sources) != len(scenes):
                    raise ValueError('Each storyboard shot needs one imported picture.')
                visual_res = {'files': [str(path) for path in sources], 'engine': 'imported pictures'}
            else:
                visual_res = _run_visual_worker(db_path, job_id, job_dir, visual_mode, aspect_ratio, scenes)
            visual_files = [Path(p) for p in (visual_res.get('files') or [])]
            visual_engine = str(visual_res.get('engine') or visual_mode)
            if not visual_files:
                raise RuntimeError('Visual worker returned no scene files.')

            _update_job(db_path, job_id, stage='compositing', progress=84, message='Animating scenes & compositing captions…', visual_engine=visual_engine)
            _save_poster_from_scene(visual_files[0], poster_path, width, height, ff)

            n_scenes = len(visual_files)
            for idx, vf_path in enumerate(visual_files):
                sc = scenes[idx] if idx < len(scenes) else {'duration_s': max(2.0, duration_s / n_scenes)}
                clip_dur = float(sc['duration_s']) + (CROSSFADE_S if idx < n_scenes - 1 else 0.25)
                clip_mp4 = clips_dir / f'clip_{idx:03d}.mp4'
                if visual_mode == 'ai_motion':
                    try:
                        _normalize_motion_clip(ff, vf_path, clip_mp4, clip_dur, width, height, use_nvenc=prefer_nvenc)
                    except Exception:
                        _normalize_motion_clip(ff, vf_path, clip_mp4, clip_dur, width, height, use_nvenc=False)
                else:
                    try:
                        _render_ken_burns_clip(ff, vf_path, clip_mp4, clip_dur, width, height, idx, use_nvenc=prefer_nvenc)
                    except Exception:
                        _render_ken_burns_clip(ff, vf_path, clip_mp4, clip_dur, width, height, idx, use_nvenc=False)
                scene_clips.append((clip_mp4, clip_dur))

        _update_job(db_path, job_id, stage='encoding', progress=92, message='Encoding final faceless MP4…')
        out_mp4 = job_dir / 'output.mp4'
        try:
            encoder_used = _compose_faceless_video(
                ff, scene_clips, width, height, narration_path, ambient_wav,
                ass_path, grad_png, out_mp4, job_dir, use_nvenc=prefer_nvenc, **mix_options,
            )
        except Exception:
            if not prefer_nvenc:
                raise
            encoder_used = _compose_faceless_video(
                ff, scene_clips, width, height, narration_path, ambient_wav,
                ass_path, grad_png, out_mp4, job_dir, use_nvenc=False, **mix_options,
            )

        shutil.rmtree(clips_dir, ignore_errors=True)

        probe = media_env.probe_media(out_mp4)
        final_dur = float(probe.get('duration') or duration_s)
        file_size = out_mp4.stat().st_size
        elapsed = round(time.perf_counter() - t0, 2)

        meta = {
            'id': job_id,
            'theme': theme['id'],
            'visual_mode': visual_mode,
            'visual_engine': visual_engine,
            'voice': voice,
            'tts_engine': tts_engine,
            'caption_style': caption_style,
            'captions_enabled': captions_enabled,
            'highlight_color': highlight_color,
            'aspect_ratio': aspect_ratio,
            'width': probe.get('width') or width,
            'height': probe.get('height') or height,
            'duration_s': round(final_dur, 3),
            'word_count': len(words),
            'spoken_script': spoken,
            'stripped_metadata': parsed['stripped_metadata'],
            'style_prompt': parsed['style_prompt'],
            'scenes': scenes,
            'encoder': encoder_used,
            'file_size': file_size,
            'elapsed_s': elapsed,
            'has_audio': bool(probe.get('has_audio', True)),
            'soundtrack_imported':soundtrack_expected,
            'soundtrack_volume':soundtrack_volume if soundtrack_expected else None,
            'soundtrack_ducking':soundtrack_ducking if soundtrack_expected else False,
        }
        (job_dir / 'meta.json').write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding='utf-8')

        if soundtrack_expected:
            faceless_soundtrack.remove_source(data_root,job_id)
        _update_job(
            db_path, job_id,
            status='complete', stage='complete', progress=100,
            message=f'Faceless video ready ({meta["width"]}x{meta["height"]}, {final_dur:.1f}s via {visual_engine} + {encoder_used})',
            width=meta['width'], height=meta['height'], duration_s=meta['duration_s'],
            encoder=encoder_used, visual_engine=visual_engine, file_size=file_size, elapsed_s=elapsed,
            output_rel='output.mp4', poster_rel='poster.jpg' if poster_path.is_file() else None,
            error=None,
        )
    except Exception as exc:
        if soundtrack_expected:
            try:faceless_soundtrack.remove_source(data_root,job_id)
            except Exception:logger.warning('Could not clean failed soundtrack input, retry at startup')
        logger.exception('Faceless job %s failed', job_id)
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
    voice: str = 'local:captions',
    caption_style: str = 'karaoke',
    captions_enabled: bool = True,
    highlight_color: str = '',
    aspect_ratio: str = '9:16',
    ambient_music: bool = False,
    visual_mode: str = 'ai_scenes',
    engine: str = 'ffmpeg',
    template: str = '',
    scene_visuals: list[str] | None = None,
    visual_anchor: str = '',
    run_async: bool = True,
    imported_images: list[bytes] | None = None,
    soundtrack: faceless_soundtrack.Imported | None = None,
    soundtrack_volume: int = 20,
    soundtrack_ducking: bool = True,
) -> dict[str, Any]:
    # New renders are import-only; never generate or substitute soundtrack music.
    ambient_music = False
    if (type(soundtrack_volume) is not int or not 0<=soundtrack_volume<=100 or type(soundtrack_ducking) is not bool
            or (soundtrack is not None and not isinstance(soundtrack,faceless_soundtrack.Imported))):
        raise ValueError('Invalid soundtrack settings.')
    init_db(db_path)
    clean_hook = _clean_text(hook)[:MAX_HOOK_CHARS]
    clean_script = _normalize_raw_script(script)
    clean_anchor = _clean_text(visual_anchor)[:220]
    clean_scene_visuals = [_clean_text(str(v or ''))[:280] for v in (scene_visuals or []) if _clean_text(str(v or ''))][:16]
    sv_json = json.dumps(clean_scene_visuals, ensure_ascii=False) if clean_scene_visuals else ''
    if not clean_script and clean_hook:
        clean_script = clean_hook
    if len(clean_script) < 8:
        raise ValueError('Enter a hook or script of at least 8 characters.')
    if len(clean_script) > MAX_SCRIPT_CHARS:
        raise ValueError(f'Script exceeds {MAX_SCRIPT_CHARS} characters.')

    theme_id = theme if theme in _THEME_MAP else THEMES[0]['id']
    local_ids = [v['id'] for v in faceless_desk.voices()] + ['local:captions']
    if voice not in local_ids:
        raise ValueError('Choose an available offline voice or explicitly choose timed captions with no voice.')
    voice_id = voice
    cap_style = normalize_caption_style(caption_style, captions_enabled=captions_enabled)
    ar = aspect_ratio if aspect_ratio in ASPECT_RATIOS else '9:16'
    hl = highlight_color.upper() if highlight_color and highlight_color.upper() in HIGHLIGHT_COLORS else _THEME_MAP[theme_id]['accent_hex']
    vmode = visual_mode if visual_mode in (_VISUAL_MODE_IDS | {'owned_stills'}) else 'ai_scenes'
    if vmode == 'owned_stills' and (not imported_images or len(imported_images) != len(clean_scene_visuals) or not 1 <= len(imported_images) <= 6 or engine != 'ffmpeg'):
        raise ValueError('Choose one picture per storyboard shot (one to six) and use FFmpeg for imported photos.')
    eff_engine = render_engines.validate_engine(engine)
    eff_template = (template or '').strip()[:64]
    if eff_engine != 'ffmpeg':
        eng_info = (render_engines.probe_render_engines().get('engines') or {}).get(eff_engine) or {}
        if not eng_info.get('available'):
            raise ValueError(f'Render engine {eff_engine!r} is not available: {eng_info.get("reason") or "unavailable"}')
    now = time.time()
    job_id = uuid.uuid4().hex

    with faceless_soundtrack.JOB_LOCK:
        with _DB_LOCK, closing(_connect(db_path)) as c, c:
            if soundtrack is not None:
                active=c.execute("SELECT COUNT(*) FROM faceless_jobs WHERE soundtrack_imported=1 AND status IN ('queued','processing')").fetchone()[0]
                own=c.execute("SELECT COUNT(*) FROM faceless_jobs WHERE owner=? AND soundtrack_imported=1 AND status IN ('queued','processing')",(owner,)).fetchone()[0]
                if own or active>=2:
                    raise faceless_soundtrack.Busy('Wait for the current soundtrack render to finish.')
            c.execute(
                """
                INSERT INTO faceless_jobs (
                    id, owner, status, stage, progress, message, error,
                    hook, script, theme, voice, caption_style, highlight_color,
                    aspect_ratio, ambient_music, visual_mode, render_engine, render_template,
                    scene_visuals_json, visual_anchor, created_at, updated_at,
                    soundtrack_imported,soundtrack_volume,soundtrack_ducking,soundtrack_duration
                ) VALUES (?, ?, 'queued', 'queued', 0, 'Queued for faceless generation', NULL,
                          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (job_id, owner, clean_hook, clean_script, theme_id, voice_id, cap_style, hl, ar, 0, vmode, eff_engine, eff_template, sv_json, clean_anchor, now, now,
                 int(soundtrack is not None),soundtrack_volume,int(soundtrack_ducking),soundtrack.duration if soundtrack is not None else None),
            )
        try:
            if soundtrack is not None:
                faceless_soundtrack.copy_into(data_root,job_id,soundtrack)
            if vmode == 'owned_stills':
                dest = data_root / 'faceless' / job_id / 'imported-stills'
                dest.mkdir(parents=True, exist_ok=False)
                for i, image in enumerate(imported_images or []):
                    (dest / f'shot-{i:02d}.jpg').write_bytes(image)
            if run_async:
                _POOL.submit(_render_job, db_path, data_root, job_id)
        except Exception:
            delete_job(db_path, data_root, job_id, owner, _discard_unstarted=True)
            raise
    if not run_async:
        _render_job(db_path, data_root, job_id)

    return get_job(db_path, job_id, owner) or {'id': job_id, 'status': 'queued'}
