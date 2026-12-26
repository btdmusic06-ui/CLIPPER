"""Local AI Video Generation & Transformation job manager backed by LTX-Video 2B v0.9.5."""
from __future__ import annotations

import json
import logging
import os
import random
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import uuid
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from PIL import Image, ImageOps

from clipper import catalog, media_env, teams, watermark

_log = logging.getLogger(__name__)

CLEAN_OUTPUT = 'output.clean.mp4'

DEFAULT_MODEL_ID = 'Lightricks/LTX-Video-0.9.5'
DEFAULT_MODEL_NAME = 'LTX-Video 2B v0.9.5'
DEFAULT_MODEL_LICENSE = (
    'LTX Video 2B 0.9.5 Open RAIL-M License '
    '(commercial use permitted with Responsible AI restrictions and AI-generated disclosure)'
)
DEFAULT_WORKER_PY = Path(r'G:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe')
LEGACY_WORKER_PY = Path(r'E:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe')
DEFAULT_HF_HOME = Path(r'G:\AI\Models\VideoGen\hf')
LEGACY_HF_HOME = Path(r'E:\AI-Models\VideoGen\hf')

MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_VIDEO_BYTES = 250 * 1024 * 1024
MAX_VIDEO_DURATION_S = 120.0
MAX_VIDEO_DIM = 4096
ALLOWED_VIDEO_EXTS = {'.mp4', '.mov', '.webm', '.mkv'}
DEFAULT_NEGATIVE_PROMPT = (
    'worst quality, inconsistent motion, blurry, jittery, distorted face, extra limbs, '
    'flickering, watermark, text overlay, low resolution, artifacts'
)

ASPECT_DIMS: dict[str, tuple[int, int]] = {
    '9:16': (480, 832),
    '16:9': (832, 480),
    '1:1': (640, 640),
}

DURATION_FRAMES: dict[int, int] = {
    2: 49,
    3: 73,
    4: 97,
    5: 121,
}

QUALITY_STEPS: dict[str, int] = {
    'fast': 30,
    'balanced': 40,
    'high': 50,
}

SUPPORTED_MODES = (
    'live_transition',
    'image_to_video',
    'video_to_video',
    'text_to_video',
)

STYLE_PRESETS: list[dict[str, str]] = [
    {
        'id': 'anime_ink_wash',
        'label': 'Anime Ink Wash',
        'prompt_suffix': (
            'hand-drawn sumi-e ink wash anime style, bold expressive black brush strokes, '
            'warm peach sunset sky, stark white paper texture, dramatic splashes of ink and '
            'dynamic speed lines, high-energy action animation'
        ),
    },
    {
        'id': 'cinematic_action',
        'label': 'Cinematic Action',
        'prompt_suffix': (
            'cinematic Hollywood action movie sequence, dramatic volumetric lighting, '
            'dynamic tracking camera, motion blur, rich color grading, photorealistic detail'
        ),
    },
    {
        'id': 'cyberpunk_neon',
        'label': 'Cyberpunk Neon',
        'prompt_suffix': (
            'stylized cyberpunk neon metropolis, electric cyan and magenta reflections on rain-slick '
            'streets, glowing holograms, futuristic sci-fi anime atmosphere, dramatic rim lighting'
        ),
    },
    {
        'id': 'comic_book',
        'label': 'Comic Book',
        'prompt_suffix': (
            'bold graphic novel comic book animation, crisp black ink outlines, halftone shading, '
            'vibrant saturated color palette, dynamic action framing'
        ),
    },
    {
        'id': 'stylized_3d',
        'label': '3D Stylized',
        'prompt_suffix': (
            'stylized 3D feature animation, expressive character lighting, crisp sculpted shapes, '
            'cinematic depth of field, vibrant atmospheric glow'
        ),
    },
    {
        'id': 'watercolor_fantasy',
        'label': 'Watercolor Fantasy',
        'prompt_suffix': (
            'painted watercolor fantasy illustration in motion, soft luminous pigment washes, '
            'delicate ink linework, drifting mist and glowing particles, dreamy atmospheric depth'
        ),
    },
    {
        'id': 'custom',
        'label': 'Custom',
        'prompt_suffix': '',
    },
]
STYLE_MAP = {s['id']: s for s in STYLE_PRESETS}

MODEL_LIMITATIONS = [
    'Short generated clips only: 2s to 5s (49–121 frames at 24 fps) on 12 GB VRAM.',
    'Native working resolution is 480×832 (9:16), 832×480 (16:9), or 640×640 (1:1); you can upscale/export higher inside CLIPEX Editor.',
    '2B single-shot generation cannot replicate a full 49-second multi-shot commercial film in one pass — generate short beats and assemble them in CLIPEX Editor.',
    'Character likeness and outfit details may drift across heavy style changes, especially during fast action motion.',
    'Reference image is anchored as a keyframe condition rather than a dedicated face/ID adapter.',
    'Generated clips are silent; pair or layer audio inside CLIPEX Editor.',
    'CPU T5 prompt encoding + GPU model offload reduces VRAM usage to fit 12 GB RTX 5070, but adds ~20–45s setup overhead per job.',
]

_POOL = ThreadPoolExecutor(max_workers=1)
_LOCK = threading.Lock()
_ACTIVE_PROCS: dict[str, subprocess.Popen[str]] = {}
_CANCELLED_IDS: set[str] = set()
_RECOVERED_DBS: set[str] = set()
_PROBE_LOCK = threading.Lock()
_PROBE_CACHE: dict[str, Any] | None = None
_PROBE_CACHE_AT = 0.0
_PROBE_TTL_S = 30.0


def worker_script_path() -> Path:
    return Path(__file__).resolve().parent / 'video_gen_worker.py'


def model_id() -> str:
    return os.environ.get('CLIPPER_VIDEOGEN_MODEL', DEFAULT_MODEL_ID).strip() or DEFAULT_MODEL_ID


def worker_python() -> Path | None:
    from clipper import platform_runtime
    if platform_runtime.is_macos():
        return None
    env_py = os.environ.get('CLIPPER_VIDEOGEN_PYTHON', '').strip()
    if env_py:
        p = Path(env_py)
        return p if p.is_file() else None
    if DEFAULT_WORKER_PY.is_file():
        return DEFAULT_WORKER_PY
    if LEGACY_WORKER_PY.is_file():
        return LEGACY_WORKER_PY
    return None


def hf_cache_dir() -> Path:
    env_hf = os.environ.get('CLIPPER_VIDEOGEN_HF_HOME', '').strip()
    if env_hf:
        return Path(env_hf)
    if os.name == 'nt' and Path('G:/').exists():
        return DEFAULT_HF_HOME
    if os.name == 'nt' and Path('E:/').exists():
        return LEGACY_HF_HOME
    return media_env.models_dir() / 'videogen_hf'


def _repo_cache_dir(cache_dir: Path, mid: str) -> Path:
    return cache_dir / 'hub' / f"models--{mid.replace('/', '--')}"


def is_model_cached(cache_dir: Path, mid: str | None = None) -> bool:
    mid = mid or model_id()
    snaps = _repo_cache_dir(cache_dir, mid) / 'snapshots'
    if not snaps.is_dir():
        return False
    for snap in snaps.iterdir():
        if not snap.is_dir():
            continue
        if not (snap / 'model_index.json').is_file():
            continue
        tf = snap / 'transformer'
        vae = snap / 'vae'
        te = snap / 'text_encoder'
        has_tf = tf.is_dir() and any(tf.glob('*.safetensors'))
        has_vae = vae.is_dir() and any(vae.glob('*.safetensors'))
        has_te = te.is_dir() and len(list(te.glob('*.safetensors'))) >= 1
        if has_tf and has_vae and has_te:
            return True
    return False


def _query_nvidia_smi() -> dict[str, Any]:
    from clipper import platform_runtime
    if platform_runtime.is_macos():
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
    exe = shutil.which('nvidia-smi')
    if not exe:
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
    try:
        res = subprocess.run(
            [
                exe,
                '--query-gpu=name,memory.total,memory.free',
                '--format=csv,noheader,nounits',
            ],
            capture_output=True,
            text=True,
            timeout=6,
        )
        if res.returncode != 0 or not res.stdout.strip():
            return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
        parts = [p.strip() for p in res.stdout.strip().splitlines()[0].split(',')]
        return {
            'gpu_name': parts[0] if len(parts) >= 1 else None,
            'vram_total_mb': int(float(parts[1])) if len(parts) >= 2 else None,
            'vram_free_mb': int(float(parts[2])) if len(parts) >= 3 else None,
        }
    except Exception:
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}


def _probe_worker_env(py: Path) -> dict[str, Any]:
    code = (
        'import json\n'
        'out = {"ok": False}\n'
        'try:\n'
        '    import torch, diffusers\n'
        '    from diffusers import LTXConditionPipeline\n'
        '    from diffusers.pipelines.ltx.pipeline_ltx_condition import LTXVideoCondition\n'
        '    out = {\n'
        '        "ok": bool(torch.cuda.is_available()),\n'
        '        "torch": torch.__version__,\n'
        '        "cuda": bool(torch.cuda.is_available()),\n'
        '        "cuda_version": torch.version.cuda,\n'
        '        "gpu_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,\n'
        '        "diffusers": diffusers.__version__,\n'
        '    }\n'
        'except Exception as exc:\n'
        '    out = {"ok": False, "error": str(exc)[:240]}\n'
        'print(json.dumps(out))\n'
    )
    try:
        res = subprocess.run(
            [str(py), '-c', code],
            capture_output=True,
            text=True,
            timeout=45,
        )
        if res.returncode == 0 and res.stdout.strip():
            return json.loads(res.stdout.strip().splitlines()[-1])
        return {'ok': False, 'error': (res.stderr or res.stdout or 'Worker probe failed').strip()[:240]}
    except Exception as exc:
        return {'ok': False, 'error': str(exc)[:240]}


def probe_video_gen(refresh: bool = False) -> dict[str, Any]:
    global _PROBE_CACHE, _PROBE_CACHE_AT
    now = time.monotonic()
    with _PROBE_LOCK:
        if not refresh and _PROBE_CACHE is not None and (now - _PROBE_CACHE_AT) < _PROBE_TTL_S:
            return dict(_PROBE_CACHE)

    mid = model_id()
    py = worker_python()
    cache = hf_cache_dir()
    smi = _query_nvidia_smi()
    from clipper import platform_runtime
    macos = platform_runtime.is_macos()
    cached = False if macos else is_model_cached(cache, mid)
    worker_info: dict[str, Any] = {'ok': False}
    reason: str | None = None

    if macos:
        reason = 'This CUDA-only AI video generator is not supported by the native macOS local engine. Use Creative Studio motion tools or open CLIPEX online.'
    elif py is None:
        reason = (
            'Isolated CUDA video-gen environment not found. '
            r'Expected G:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe (or CLIPPER_VIDEOGEN_PYTHON).'
        )
    else:
        worker_info = _probe_worker_env(py)
        if not worker_info.get('ok'):
            reason = f"Video-gen runtime not CUDA-ready: {worker_info.get('error') or 'CUDA unavailable'}"
        elif not cached:
            reason = f'Model weights for {mid} are not yet downloaded in {cache}.'

    available = bool(py is not None and worker_info.get('ok'))
    ready = bool(available and cached and worker_script_path().is_file())
    if available and cached and not worker_script_path().is_file():
        reason = 'clipper/video_gen_worker.py is missing.'

    status = {
        'available': available,
        'ready': ready,
        'model_id': mid,
        'model_name': DEFAULT_MODEL_NAME if mid == DEFAULT_MODEL_ID else mid,
        'license': DEFAULT_MODEL_LICENSE,
        'worker_python': str(py) if py else None,
        'torch_version': worker_info.get('torch'),
        'cuda_version': worker_info.get('cuda_version'),
        'diffusers_version': worker_info.get('diffusers'),
        'hf_cache': str(cache),
        'model_cached': cached,
        'gpu_name': worker_info.get('gpu_name') or smi.get('gpu_name'),
        'vram_total_mb': smi.get('vram_total_mb'),
        'vram_free_mb': smi.get('vram_free_mb'),
        'supported_modes': list(SUPPORTED_MODES),
        'aspect_ratios': [
            {'id': k, 'width': v[0], 'height': v[1]} for k, v in ASPECT_DIMS.items()
        ],
        'durations': [
            {'seconds': k, 'frames': v, 'fps': 24} for k, v in DURATION_FRAMES.items()
        ],
        'qualities': [
            {'id': k, 'steps': v, 'label': k.title()} for k, v in QUALITY_STEPS.items()
        ],
        'styles': STYLE_PRESETS,
        'supports_reference_image': True,
        'max_image_mb': MAX_IMAGE_BYTES // (1024 * 1024),
        'max_video_mb': MAX_VIDEO_BYTES // (1024 * 1024),
        'max_video_duration_s': int(MAX_VIDEO_DURATION_S),
        'limitations': list(MODEL_LIMITATIONS),
        'reason': reason,
    }
    with _PROBE_LOCK:
        _PROBE_CACHE = status
        _PROBE_CACHE_AT = now
    return dict(status)


def _db(path: Path) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        """
        CREATE TABLE IF NOT EXISTS video_gen_jobs (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            status TEXT NOT NULL,
            stage TEXT NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            step INTEGER NOT NULL DEFAULT 0,
            total_steps INTEGER NOT NULL DEFAULT 0,
            message TEXT NOT NULL DEFAULT '',
            error TEXT,
            mode TEXT NOT NULL,
            prompt TEXT NOT NULL,
            negative_prompt TEXT NOT NULL DEFAULT '',
            style TEXT NOT NULL,
            aspect_ratio TEXT NOT NULL,
            duration_s INTEGER NOT NULL,
            quality TEXT NOT NULL,
            strength REAL NOT NULL,
            seed INTEGER NOT NULL,
            model_id TEXT NOT NULL,
            has_input_video INTEGER NOT NULL DEFAULT 0,
            has_input_image INTEGER NOT NULL DEFAULT 0,
            has_reference_image INTEGER NOT NULL DEFAULT 0,
            output_rel TEXT,
            ai_segment_rel TEXT,
            poster_rel TEXT,
            width INTEGER,
            height INTEGER,
            actual_duration REAL,
            peak_vram_mb REAL,
            elapsed_s REAL NOT NULL DEFAULT 0.0,
            editor_project_id TEXT,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL
        )
        """
    )
    c.commit()
    return c


def ensure_db(path: Path) -> None:
    key = str(Path(path).resolve())
    with closing(_db(path)) as c, c:
        if key not in _RECOVERED_DBS:
            now = time.time()
            c.execute(
                """
                UPDATE video_gen_jobs
                SET status='failed',
                    stage='failed',
                    error='Server restarted before generation completed',
                    message='Server restarted before generation completed',
                    updated_at=?
                WHERE status IN ('queued', 'running')
                """,
                (now,),
            )
            _RECOVERED_DBS.add(key)


def _serialize_job(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    d = dict(row)
    jid = d['id']
    ready_out = d.get('status') == 'complete' and bool(d.get('output_rel'))
    return {
        'id': jid,
        'status': d['status'],
        'stage': d['stage'],
        'progress': int(d['progress'] or 0),
        'step': int(d['step'] or 0),
        'total_steps': int(d['total_steps'] or 0),
        'message': d['message'] or '',
        'error': d.get('error'),
        'mode': d['mode'],
        'prompt': d['prompt'],
        'negative_prompt': d['negative_prompt'] or '',
        'style': d['style'],
        'aspect_ratio': d['aspect_ratio'],
        'duration_s': int(d['duration_s']),
        'quality': d['quality'],
        'strength': float(d['strength']),
        'seed': int(d['seed']),
        'model_id': d['model_id'],
        'has_input_video': bool(d['has_input_video']),
        'has_input_image': bool(d['has_input_image']),
        'has_reference_image': bool(d['has_reference_image']),
        'width': d.get('width'),
        'height': d.get('height'),
        'actual_duration': d.get('actual_duration'),
        'peak_vram_mb': d.get('peak_vram_mb'),
        'elapsed_s': round(float(d.get('elapsed_s') or 0.0), 1),
        'editor_project_id': d.get('editor_project_id'),
        'output_url': f'/api/video-gen/jobs/{jid}/media' if ready_out else None,
        'ai_segment_url': (
            f'/api/video-gen/jobs/{jid}/media?variant=ai_segment'
            if ready_out and d.get('ai_segment_rel')
            else None
        ),
        'poster_url': (
            f'/api/video-gen/jobs/{jid}/media?variant=poster'
            if ready_out and d.get('poster_rel')
            else None
        ),
        'created_at': d['created_at'],
        'updated_at': d['updated_at'],
    }


def _job_dir(root: Path, job_id: str) -> Path:
    return Path(root) / 'video-gen' / job_id


def _update_job(path: Path, job_id: str, **fields: Any) -> None:
    if not fields:
        return
    fields['updated_at'] = time.time()
    cols = ', '.join(f'{k}=?' for k in fields.keys())
    vals = list(fields.values()) + [job_id]
    with closing(_db(path)) as c, c:
        c.execute(f'UPDATE video_gen_jobs SET {cols} WHERE id=?', vals)


def get_job(path: Path, job_id: str, owner: str) -> dict[str, Any]:
    ensure_db(path)
    with closing(_db(path)) as c:
        row = c.execute(
            'SELECT * FROM video_gen_jobs WHERE id=? AND owner=?',
            (job_id, owner),
        ).fetchone()
    if row is None:
        raise HTTPException(404, 'Video generation job not found')
    return _serialize_job(row)


def list_jobs(path: Path, owner: str, limit: int = 30) -> list[dict[str, Any]]:
    ensure_db(path)
    safe_limit = max(1, min(100, int(limit)))
    with closing(_db(path)) as c:
        rows = c.execute(
            'SELECT * FROM video_gen_jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?',
            (owner, safe_limit),
        ).fetchall()
    return [_serialize_job(r) for r in rows]


def _save_validated_image(src: Path, dest_png: Path) -> None:
    try:
        with Image.open(src) as im:
            im.verify()
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert('RGB')
            im.save(dest_png, format='PNG')
    except Exception:
        raise HTTPException(422, 'Uploaded image is invalid or corrupted.')


def _is_image_file(path: Path, filename: str) -> bool:
    ext = Path(filename or '').suffix.lower()
    if ext in {'.png', '.jpg', '.jpeg', '.webp', '.bmp'}:
        return True
    try:
        with Image.open(path) as im:
            im.verify()
        return True
    except Exception:
        return False


def _save_validated_video(src: Path, filename: str, dest_dir: Path) -> Path:
    ext = Path(filename or '').suffix.lower()
    if ext and ext not in ALLOWED_VIDEO_EXTS:
        raise HTTPException(
            422,
            f'Unsupported video format "{ext}". Allowed: {", ".join(sorted(ALLOWED_VIDEO_EXTS))}',
        )
    probe = media_env.probe_media(src)
    if not probe.get('valid'):
        raise HTTPException(422, 'Uploaded file does not contain a readable video stream.')
    dur = probe.get('duration') or 0.0
    if dur > MAX_VIDEO_DURATION_S:
        raise HTTPException(422, f'Source video exceeds {int(MAX_VIDEO_DURATION_S)}s limit.')
    w = probe.get('width') or 0
    h = probe.get('height') or 0
    if w > MAX_VIDEO_DIM or h > MAX_VIDEO_DIM:
        raise HTTPException(422, f'Source video dimensions ({w}x{h}) exceed {MAX_VIDEO_DIM}px limit.')
    safe_ext = ext if ext in ALLOWED_VIDEO_EXTS else '.mp4'
    dest = dest_dir / f'input_video{safe_ext}'
    shutil.copy2(src, dest)
    return dest


def _translate_worker_error(raw: str) -> str:
    low = raw.lower()
    if 'out of memory' in low or 'cuda error: out of memory' in low:
        return (
            'GPU ran out of VRAM during generation. Close other GPU-heavy apps, '
            'pick a shorter duration (2s–3s), or retry with Fast quality.'
        )
    if 'localentrynotfounderror' in low or 'no such file or directory' in low and 'model' in low:
        return f'Model weights for {model_id()} were not found in local cache {hf_cache_dir()}.'
    if 'no kernel image' in low or 'sm_120' in low:
        return 'Installed PyTorch build does not support this GPU architecture. Reinstall cu128 PyTorch on G:\\AI\\ChaserClip-VideoGen.'
    clean = ' '.join(raw.split())
    return clean[:320] if clean else 'Video generation failed unexpectedly.'


# How many times a job is run again after the worker crashes natively (torch on Windows
# occasionally dies with an access violation while loading weights; a second run succeeds).
CRASH_RETRIES = 1

# tqdm progress bars ("Loading pipeline components...: 0%| | 0/3 [00:00<?, ?it/s]") are not errors.
_PROGRESS_BAR = re.compile(r'\d+%\|.*\|\s*\d+/\d+')


def _is_native_crash(rc: int) -> bool:
    """A Windows NTSTATUS crash code (0xC0000005 access violation, 0xC0000409, …) or a POSIX signal."""
    return rc < 0 or (rc & 0xFFFFFFFF) >= 0xC0000000


def _last_real_stderr(lines: deque[str] | list[str]) -> str | None:
    for line in reversed(lines):
        if line and not _PROGRESS_BAR.search(line):
            return line
    return None


def _crash_message(rc: int, last_message: str) -> str:
    step = last_message.rstrip('…. ') or 'starting up'
    step = step[0].lower() + step[1:]
    return (
        f'The local GPU worker crashed (Windows error 0x{rc & 0xFFFFFFFF:08X}) while {step}. '
        'It was retried once and crashed again. Close other GPU or memory-heavy apps and generate again.'
    )


def _mark_outputs(root: Path, job_id: str, done_payload: dict[str, Any]) -> None:
    out_path = Path(str(done_payload.get('output') or ''))
    seg_path = Path(str(done_payload.get('ai_segment') or ''))
    if out_path.is_file():
        watermark.stamp(out_path, keep_clean_as=_job_dir(root, job_id) / CLEAN_OUTPUT)
    if seg_path.is_file() and seg_path != out_path:
        watermark.stamp(seg_path)


def _run_job(db_path: Path, root: Path, job_id: str, config_path: Path) -> None:
    started = time.monotonic()
    with _LOCK:
        if job_id in _CANCELLED_IDS:
            _CANCELLED_IDS.discard(job_id)
            return

    py = worker_python()
    if py is None:
        _update_job(
            db_path,
            job_id,
            status='failed',
            stage='failed',
            error='Video-gen Python runtime is not available on this server.',
            message='Runtime unavailable',
        )
        return

    cache = hf_cache_dir()
    env = os.environ.copy()
    env['HF_HOME'] = str(cache)
    env['HUGGINGFACE_HUB_CACHE'] = str(cache / 'hub')
    env['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'
    env['PYTHONUNBUFFERED'] = '1'

    _update_job(
        db_path,
        job_id,
        status='running',
        stage='starting',
        progress=2,
        message='Starting local GPU worker…',
        elapsed_s=0.0,
    )

    cmd = [str(py), '-u', str(worker_script_path()), '--config', str(config_path)]
    stderr_tail: deque[str] = deque(maxlen=40)
    done_payload: dict[str, Any] | None = None
    error_payload: dict[str, Any] | None = None
    last_message = ''
    rc = 0
    was_cancelled = False

    def _attempt() -> bool:
        """Run the worker once. Returns False when the job must stop now (worker failed to start, or cancelled)."""
        nonlocal done_payload, error_payload, last_message, rc, was_cancelled
        try:
            proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding='utf-8',
                errors='replace',
                bufsize=1,
                env=env,
            )
        except Exception as exc:
            _update_job(
                db_path,
                job_id,
                status='failed',
                stage='failed',
                error=_translate_worker_error(str(exc)),
                message='Failed to start worker',
                elapsed_s=round(time.monotonic() - started, 1),
            )
            return False

        with _LOCK:
            if job_id in _CANCELLED_IDS:
                try:
                    proc.terminate()
                    proc.wait(timeout=2)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                _CANCELLED_IDS.discard(job_id)
                return False
            _ACTIVE_PROCS[job_id] = proc

        def _drain_stderr() -> None:
            assert proc.stderr is not None
            for line in proc.stderr:
                txt = line.strip()
                if txt:
                    stderr_tail.append(txt)

        err_thread = threading.Thread(target=_drain_stderr, daemon=True)
        err_thread.start()

        try:
            assert proc.stdout is not None
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line or not line.startswith('{'):
                    continue
                try:
                    evt = json.loads(line)
                except Exception:
                    continue
                etype = evt.get('type')
                if etype == 'progress':
                    with _LOCK:
                        if job_id in _CANCELLED_IDS:
                            continue
                    last_message = str(evt.get('message') or '')
                    _update_job(
                        db_path,
                        job_id,
                        status='running',
                        stage=str(evt.get('stage') or 'running'),
                        progress=max(0, min(99, int(evt.get('progress') or 0))),
                        step=int(evt.get('step') or 0),
                        total_steps=int(evt.get('total_steps') or 0),
                        message=last_message,
                        elapsed_s=round(time.monotonic() - started, 1),
                    )
                elif etype == 'done':
                    done_payload = evt
                elif etype == 'error':
                    error_payload = evt

            rc = proc.wait(timeout=15)
            err_thread.join(timeout=3)
        except Exception as exc:
            try:
                proc.kill()
            except Exception:
                pass
            rc = -1
            stderr_tail.append(str(exc))
        finally:
            with _LOCK:
                _ACTIVE_PROCS.pop(job_id, None)
                was_cancelled = job_id in _CANCELLED_IDS
                _CANCELLED_IDS.discard(job_id)
        return True

    for attempt in range(CRASH_RETRIES + 1):
        done_payload = error_payload = None
        stderr_tail.clear()
        if not _attempt():
            return
        crashed = rc != 0 and error_payload is None and done_payload is None and _is_native_crash(rc)
        if was_cancelled or not crashed or attempt == CRASH_RETRIES:
            break
        _update_job(
            db_path,
            job_id,
            status='running',
            stage='starting',
            progress=2,
            message='The GPU worker crashed while loading. Retrying…',
            elapsed_s=round(time.monotonic() - started, 1),
        )

    elapsed = round(time.monotonic() - started, 1)
    if was_cancelled:
        _update_job(
            db_path,
            job_id,
            status='cancelled',
            stage='cancelled',
            message='Cancelled by user',
            error=None,
            elapsed_s=elapsed,
        )
        return

    if rc == 0 and done_payload:
        try:
            _mark_outputs(root, job_id, done_payload)
        except Exception as exc:
            _log.exception('Could not add the CLIPEX mark to video job %s', job_id)
            done_payload = None
            error_payload = {'message': f'Could not finish the video: {type(exc).__name__}'}

    if rc == 0 and done_payload:
        jdir = _job_dir(root, job_id)
        out_path = Path(str(done_payload.get('output') or ''))
        if out_path.is_file():
            seg_path = Path(str(done_payload.get('ai_segment') or ''))
            poster_path = Path(str(done_payload.get('poster') or ''))
            _update_job(
                db_path,
                job_id,
                status='complete',
                stage='complete',
                progress=100,
                message='Generation complete',
                error=None,
                output_rel=out_path.name if out_path.parent == jdir else str(out_path),
                ai_segment_rel=seg_path.name if seg_path.is_file() and seg_path.parent == jdir else None,
                poster_rel=poster_path.name if poster_path.is_file() and poster_path.parent == jdir else None,
                width=done_payload.get('width'),
                height=done_payload.get('height'),
                actual_duration=done_payload.get('duration'),
                peak_vram_mb=done_payload.get('peak_vram_mb'),
                seed=int(done_payload.get('seed') or 0),
                elapsed_s=elapsed,
            )
            return

    if error_payload and error_payload.get('code') == 'cancelled':
        _update_job(
            db_path,
            job_id,
            status='cancelled',
            stage='cancelled',
            message='Cancelled by user',
            error=None,
            elapsed_s=elapsed,
        )
        return

    if error_payload and error_payload.get('message'):
        error = _translate_worker_error(str(error_payload.get('message')))
    elif _is_native_crash(rc):
        error = _crash_message(rc, last_message)
    else:
        real = _last_real_stderr(stderr_tail)
        error = _translate_worker_error(real) if real else f'The GPU worker stopped unexpectedly (exit code {rc}).'
    with closing(_db(db_path)) as c, c:
        c.execute(
            """
            UPDATE video_gen_jobs
            SET status='failed', stage='failed', error=?, message='Generation failed',
                elapsed_s=?, updated_at=?
            WHERE id=? AND status != 'cancelled'
            """,
            (error, elapsed, time.time(), job_id),
        )


def create_job(
    db_path: Path,
    root: Path,
    owner: str,
    *,
    mode: str,
    prompt: str,
    negative_prompt: str = '',
    style: str = 'anime_ink_wash',
    aspect_ratio: str = '9:16',
    duration_s: int = 3,
    quality: str = 'balanced',
    strength: float = 1.0,
    seed: int | None = None,
    media_temp: Path | None = None,
    media_filename: str = '',
    reference_temp: Path | None = None,
    reference_filename: str = '',
    require_ready: bool = True,
) -> dict[str, Any]:
    from clipper import platform_runtime
    if platform_runtime.is_macos():
        raise HTTPException(503, 'CUDA-only AI video generation is unavailable in the native macOS local engine. Use Creative Studio motion or open CLIPEX online.')
    ensure_db(db_path)

    clean_mode = (mode or '').strip()
    if clean_mode not in SUPPORTED_MODES:
        raise HTTPException(422, f'Invalid mode. Choose one of: {", ".join(SUPPORTED_MODES)}')
    clean_prompt = (prompt or '').strip()
    if not clean_prompt:
        raise HTTPException(422, 'Scene prompt is required.')
    if len(clean_prompt) > 1500:
        raise HTTPException(422, 'Scene prompt must be 1500 characters or fewer.')
    clean_neg = (negative_prompt or '').strip()[:800] or DEFAULT_NEGATIVE_PROMPT
    clean_style = (style or 'custom').strip()
    if clean_style not in STYLE_MAP:
        raise HTTPException(422, f'Invalid style preset: {clean_style}')
    clean_aspect = (aspect_ratio or '9:16').strip()
    if clean_aspect not in ASPECT_DIMS:
        raise HTTPException(422, f'Invalid aspect ratio. Allowed: {", ".join(ASPECT_DIMS.keys())}')
    try:
        clean_dur = int(duration_s)
    except (TypeError, ValueError):
        raise HTTPException(422, 'Invalid duration.')
    if clean_dur not in DURATION_FRAMES:
        raise HTTPException(422, f'Invalid duration. Allowed seconds: {list(DURATION_FRAMES.keys())}')
    clean_quality = (quality or 'fast').strip()
    if clean_quality not in QUALITY_STEPS:
        raise HTTPException(422, f'Invalid quality. Allowed: {", ".join(QUALITY_STEPS.keys())}')
    try:
        clean_strength = round(float(strength), 2)
    except (TypeError, ValueError):
        raise HTTPException(422, 'Invalid strength value.')
    if not (0.2 <= clean_strength <= 1.0):
        raise HTTPException(422, 'Strength must be between 0.2 and 1.0.')
    if seed is None:
        clean_seed = random.randint(1, 2_147_483_000)
    else:
        clean_seed = max(0, min(2_147_483_647, int(seed)))

    if require_ready:
        status = probe_video_gen(refresh=False)
        if not status.get('ready'):
            raise HTTPException(503, status.get('reason') or 'Local video generation model is not ready.')

    job_id = uuid.uuid4().hex
    jdir = _job_dir(root, job_id)
    jdir.mkdir(parents=True, exist_ok=True)
    input_video_path: Path | None = None
    input_image_path: Path | None = None
    ref_image_path: Path | None = None

    try:
        if media_temp is not None and media_temp.is_file():
            if clean_mode in ('live_transition', 'video_to_video'):
                input_video_path = _save_validated_video(media_temp, media_filename, jdir)
            elif clean_mode == 'image_to_video':
                if _is_image_file(media_temp, media_filename):
                    dest = jdir / 'input_image.png'
                    _save_validated_image(media_temp, dest)
                    input_image_path = dest
                else:
                    input_video_path = _save_validated_video(media_temp, media_filename, jdir)
            else:
                if _is_image_file(media_temp, media_filename):
                    dest = jdir / 'input_image.png'
                    _save_validated_image(media_temp, dest)
                    input_image_path = dest
                else:
                    input_video_path = _save_validated_video(media_temp, media_filename, jdir)

        if clean_mode in ('live_transition', 'video_to_video') and input_video_path is None:
            raise HTTPException(422, f'Mode "{clean_mode}" requires uploading a source video.')
        if clean_mode == 'image_to_video' and input_image_path is None and input_video_path is None:
            raise HTTPException(422, 'Image-to-Video requires uploading a source image or video.')

        if reference_temp is not None and reference_temp.is_file():
            dest_ref = jdir / 'reference_image.png'
            _save_validated_image(reference_temp, dest_ref)
            ref_image_path = dest_ref

        style_suffix = STYLE_MAP[clean_style]['prompt_suffix']
        full_prompt = f'{style_suffix}. {clean_prompt}' if style_suffix else clean_prompt
        width, height = ASPECT_DIMS[clean_aspect]
        num_frames = DURATION_FRAMES[clean_dur]
        steps = QUALITY_STEPS[clean_quality]

        cfg = {
            'job_id': job_id,
            'job_dir': str(jdir),
            'model_id': model_id(),
            'hf_cache': str(hf_cache_dir()),
            'local_files_only': True,
            'mode': clean_mode,
            'prompt': full_prompt,
            'raw_prompt': clean_prompt,
            'negative_prompt': clean_neg,
            'style': clean_style,
            'aspect_ratio': clean_aspect,
            'width': width,
            'height': height,
            'duration_s': clean_dur,
            'num_frames': num_frames,
            'fps': 24,
            'steps': steps,
            'guidance_scale': 4.0,
            'image_cond_noise_scale': 0.025,
            'strength': clean_strength,
            'ref_strength': min(0.85, round(clean_strength * 0.9, 2)),
            'seed': clean_seed,
            'input_video': str(input_video_path) if input_video_path else None,
            'input_image': str(input_image_path) if input_image_path else None,
            'reference_image': str(ref_image_path) if ref_image_path else None,
            'ffmpeg_bin': media_env.ffmpeg_bin(),
            'ffprobe_bin': media_env.ffprobe_bin(),
            'cancel_flag': str(jdir / 'cancel.flag'),
            'output_path': str(jdir / 'output.mp4'),
            'ai_segment_path': str(jdir / 'ai_segment.mp4'),
            'poster_path': str(jdir / 'poster.jpg'),
        }
        cfg_path = jdir / 'job_config.json'
        cfg_path.write_text(json.dumps(cfg, indent=2), encoding='utf-8')

        now = time.time()
        with closing(_db(db_path)) as c, c:
            c.execute(
                """
                INSERT INTO video_gen_jobs (
                    id, owner, status, stage, progress, step, total_steps, message,
                    mode, prompt, negative_prompt, style, aspect_ratio, duration_s, quality,
                    strength, seed, model_id, has_input_video, has_input_image, has_reference_image,
                    width, height, created_at, updated_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    job_id,
                    owner,
                    'queued',
                    'queued',
                    0,
                    0,
                    steps,
                    'Queued for local GPU generation…',
                    clean_mode,
                    clean_prompt,
                    clean_neg,
                    clean_style,
                    clean_aspect,
                    clean_dur,
                    clean_quality,
                    clean_strength,
                    clean_seed,
                    model_id(),
                    1 if input_video_path else 0,
                    1 if input_image_path else 0,
                    1 if ref_image_path else 0,
                    width,
                    height,
                    now,
                    now,
                ),
            )
    except Exception:
        shutil.rmtree(jdir, ignore_errors=True)
        raise

    _POOL.submit(_run_job, db_path, root, job_id, cfg_path)
    return get_job(db_path, job_id, owner)


def cancel_job(db_path: Path, root: Path, job_id: str, owner: str) -> dict[str, Any]:
    job = get_job(db_path, job_id, owner)
    if job['status'] in ('complete', 'failed', 'cancelled'):
        return job

    jdir = _job_dir(root, job_id)
    try:
        (jdir / 'cancel.flag').write_text('1', encoding='utf-8')
    except Exception:
        pass

    with _LOCK:
        _CANCELLED_IDS.add(job_id)
        proc = _ACTIVE_PROCS.get(job_id)

    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=2.0)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass
        with _LOCK:
            _ACTIVE_PROCS.pop(job_id, None)
            # Wait briefly? No, keep job_id in _CANCELLED_IDS until _run_job reads it!
        _update_job(
            db_path,
            job_id,
            status='cancelled',
            stage='cancelled',
            message='Cancelled by user',
            error=None,
        )
    elif job['status'] == 'queued':
        _update_job(
            db_path,
            job_id,
            status='cancelled',
            stage='cancelled',
            message='Cancelled before start',
            error=None,
        )
    else:
        _update_job(
            db_path,
            job_id,
            status='cancelled',
            stage='cancelled',
            message='Cancelled by user',
            error=None,
        )
    return get_job(db_path, job_id, owner)


def resolve_job_media(db_path: Path, root: Path, job_id: str, owner: str, variant: str = 'output') -> Path:
    ensure_db(db_path)
    with closing(_db(db_path)) as c:
        row = c.execute(
            'SELECT status, output_rel, ai_segment_rel, poster_rel FROM video_gen_jobs WHERE id=? AND owner=?',
            (job_id, owner),
        ).fetchone()
    if row is None:
        raise HTTPException(404, 'Video generation job not found')
    if row['status'] != 'complete':
        raise HTTPException(409, 'Generation is not complete yet.')

    rel = (
        row['poster_rel']
        if variant == 'poster'
        else row['ai_segment_rel']
        if variant == 'ai_segment'
        else row['output_rel']
    )
    if not rel:
        raise HTTPException(404, f'Media variant "{variant}" not available.')
    jdir = _job_dir(root, job_id).resolve()
    target = (jdir / rel).resolve()
    if not str(target).startswith(str(jdir)) or not target.is_file():
        raise HTTPException(404, 'Generated file missing on disk.')
    return target


def promote_to_editor_project(db_path: Path, root: Path, job_id: str, owner: str) -> dict[str, Any]:
    job = get_job(db_path, job_id, owner)
    if job['status'] != 'complete':
        raise HTTPException(409, 'Only completed generations can be opened in the Editor.')

    existing_pid = job.get('editor_project_id')
    if existing_pid and (Path(root) / existing_pid / 'source.mp4').is_file():
        return {'project_id': existing_pid, 'clip_index': 1, 'reused': True}

    out_file = resolve_job_media(db_path, root, job_id, owner, variant='output')
    probe = media_env.probe_media(out_file)
    dur = float(probe.get('duration') or job.get('actual_duration') or job['duration_s'] or 2.0)

    project_id = uuid.uuid4().hex
    pdir = Path(root) / project_id
    pdir.mkdir(parents=True, exist_ok=True)
    try:
        # Edits start from the unmarked copy, so an export carries one CLIPEX mark, not two.
        clean = out_file.with_name(CLEAN_OUTPUT)
        shutil.copy2(clean if clean.is_file() else out_file, pdir / 'source.mp4')
        shutil.copy2(out_file, pdir / 'clip-1.mp4')
        clip_entry = {
            'start': 0.0,
            'end': round(dur, 3),
            'score': 95,
            'rank': 1,
            'subscores': {'hook': 95, 'flow': 95, 'value': 95, 'trend': 95},
            'reasons': [f"AI-generated ({job['model_id']}) · {job['style']}"],
            'hook_window': [0.0, round(min(3.0, dur), 2)],
            'scoring_mode': 'video_gen',
            'words': [],
        }
        (pdir / 'manifest.json').write_text(json.dumps([clip_entry]), encoding='utf-8')
        (pdir / 'transcript.json').write_text(
            json.dumps({'words': [], 'meta': {'engine': 'video_gen'}}),
            encoding='utf-8',
        )
        (pdir / 'request.json').write_text(
            json.dumps({'words': [], 'query': job['prompt'], 'origin': 'video_gen'}),
            encoding='utf-8',
        )
        meta = {
            'source': probe,
            'clip_count': 1,
            'origin': 'video_gen',
            'video_gen_job_id': job_id,
            'model_id': job['model_id'],
            'mode': job['mode'],
            'style': job['style'],
            'prompt': job['prompt'],
            'transcription': {'engine': 'video_gen'},
        }
        (pdir / 'meta.json').write_text(json.dumps(meta), encoding='utf-8')

        with closing(sqlite3.connect(db_path)) as c, c:
            c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
            cols = {r[1] for r in c.execute('PRAGMA table_info(jobs)')}
            if 'owner' not in cols:
                c.execute('ALTER TABLE jobs ADD COLUMN owner TEXT')
            if 'team_id' not in cols:
                c.execute('ALTER TABLE jobs ADD COLUMN team_id TEXT')
            c.execute(
                'INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,NULL,?,NULL)',
                (project_id, 'complete', owner),
            )
        _update_job(db_path, job_id, editor_project_id=project_id)
    except Exception:
        shutil.rmtree(pdir, ignore_errors=True)
        raise

    try:
        catalog.index_project(db_path, root, project_id, owner)
    except Exception:
        pass
    try:
        teams.log_audit(
            db_path,
            owner,
            'video_gen.opened_in_editor',
            'project',
            project_id,
            {'video_gen_job_id': job_id, 'model_id': job['model_id']},
        )
    except Exception:
        pass

    return {'project_id': project_id, 'clip_index': 1, 'reused': False}


def delete_job(db_path: Path, root: Path, job_id: str, owner: str) -> dict[str, Any]:
    job = get_job(db_path, job_id, owner)
    if job['status'] in ('queued', 'running'):
        raise HTTPException(409, 'Cancel the active generation job before deleting it.')
    with closing(_db(db_path)) as c, c:
        c.execute('DELETE FROM video_gen_jobs WHERE id=? AND owner=?', (job_id, owner))
    shutil.rmtree(_job_dir(root, job_id), ignore_errors=True)
    return {'deleted': True, 'id': job_id}
