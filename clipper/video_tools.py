"""Quick video fixes: stabilize, slow motion, resize and remove the background.

Each fix runs as a background job on this computer. Stabilize, slow motion and resize use FFmpeg.
Background removal reads the frames with FFmpeg and runs the same IS-Net model as the photo cut-out
on each one. Jobs run one at a time, and their files are deleted an hour after they finish.
"""

from __future__ import annotations

import json
import queue
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any, BinaryIO

import numpy as np

from . import cutout, media_env

TOOLS = ('stabilize', 'slow_motion', 'resize', 'remove_background')
TOOL_LABELS = {
    'stabilize': 'Stabilize',
    'slow_motion': 'Slow motion',
    'resize': 'Resize',
    'remove_background': 'Remove background',
}
MAX_UPLOAD_MB = 500
MAX_UPLOAD = MAX_UPLOAD_MB * 1024 * 1024
# The longest video each fix takes, in seconds. Slow motion and background removal are the slow ones.
MAX_SECONDS = {'stabilize': 300, 'slow_motion': 20, 'resize': 600, 'remove_background': 30}
VIDEO_EXTS = ('.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi')
JOB_TTL = 60 * 60
MAX_JOBS_PER_OWNER = 3
MAX_WAITING = 8

STRENGTHS = ('gentle', 'strong')
SLOW_FACTORS = (2, 4)
ASPECTS = {'9:16': (1080, 1920), '1:1': (1080, 1080), '4:5': (1080, 1350), '16:9': (1920, 1080)}
FITS = ('blur', 'crop', 'bars')
BACKGROUNDS = ('transparent', 'green', 'white', 'blur', 'solid')
BACKGROUND_COLOURS = {'green': (0, 177, 64), 'white': (255, 255, 255)}
OUTPUT_FPS = 30
MAX_SIDE = 1920
CUTOUT_MAX_SIDE = 1280
# How much of the previous frame's mask is kept, so the edge of the cut-out does not flicker.
MASK_SMOOTHING = 0.35


class Busy(RuntimeError):
    """Too many videos are already waiting."""


class Cancelled(RuntimeError):
    """The job was cancelled while it ran."""


_jobs: dict[str, dict[str, Any]] = {}
_lock = threading.Lock()
_queue: queue.Queue[str] = queue.Queue()
_worker: threading.Thread | None = None
_ffmpeg_lists: dict[str, set[str]] = {}


# --- Settings ---

def _flag(value: Any, default: bool) -> bool:
    if value is None or value == '':
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ('1', 'true', 'yes', 'on')


def normalize_options(tool: str, raw: Any) -> dict[str, Any]:
    """Check a tool's settings and fill in the defaults. Raises ValueError with a message for people."""
    if tool not in TOOLS:
        raise ValueError('Choose stabilize, slow motion, resize or remove background.')
    if isinstance(raw, (str, bytes)):
        try:
            raw = json.loads(raw or '{}')
        except json.JSONDecodeError as exc:
            raise ValueError('The tool settings could not be read.') from exc
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise ValueError('The tool settings could not be read.')
    if tool == 'stabilize':
        strength = str(raw.get('strength') or 'gentle')
        if strength not in STRENGTHS:
            raise ValueError('Choose gentle or strong stabilization.')
        return {'strength': strength}
    if tool == 'slow_motion':
        try:
            factor = int(raw.get('factor') or 2)
        except (TypeError, ValueError):
            factor = 0
        if factor not in SLOW_FACTORS:
            raise ValueError('Choose 2x or 4x slower.')
        return {'factor': factor, 'smooth': _flag(raw.get('smooth'), True), 'keep_audio': _flag(raw.get('keep_audio'), True)}
    if tool == 'resize':
        aspect = str(raw.get('aspect') or '9:16')
        fit = str(raw.get('fit') or 'blur')
        if aspect not in ASPECTS:
            raise ValueError('Choose 9:16, 1:1, 4:5 or 16:9.')
        if fit not in FITS:
            raise ValueError('Choose a blurred background, crop to fill or black bars.')
        return {'aspect': aspect, 'fit': fit}
    background = str(raw.get('background') or 'transparent')
    if background not in BACKGROUNDS:
        raise ValueError('Choose a transparent, green, white, blurred or solid colour background.')
    if background == 'solid':
        colour = raw.get('colour')
        if not isinstance(colour, str) or not re.fullmatch(r'#[0-9A-Fa-f]{6}', colour):
            raise ValueError('Choose a solid background colour in #RRGGBB format.')
        return {'background': background, 'colour': colour.upper()}
    return {'background': background}


# --- What this computer's FFmpeg can do ---

def _ffmpeg_list(kind: str) -> set[str]:
    """Names from `ffmpeg -filters` or `ffmpeg -encoders`, read once."""
    if kind in _ffmpeg_lists:
        return _ffmpeg_lists[kind]
    names: set[str] = set()
    exe = media_env.find_binary('ffmpeg')
    if exe:
        try:
            out = subprocess.run([exe, '-hide_banner', f'-{kind}'], capture_output=True, text=True, timeout=20).stdout
        except (OSError, subprocess.SubprocessError):
            out = ''
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 2 and re.fullmatch(r'[A-Z.|]{2,8}', parts[0]):
                names.add(parts[1])
    _ffmpeg_lists[kind] = names
    return names


def has_filter(name: str) -> bool:
    return name in _ffmpeg_list('filters')


def has_encoder(name: str) -> bool:
    return name in _ffmpeg_list('encoders')


def status() -> dict[str, Any]:
    _prune()
    return {
        'available': bool(media_env.find_binary('ffmpeg') and media_env.find_binary('ffprobe')),
        'max_upload_mb': MAX_UPLOAD_MB,
        'tools': {tool: {'label': TOOL_LABELS[tool], 'max_seconds': MAX_SECONDS[tool]} for tool in TOOLS},
        'transparent_video': has_encoder('libvpx-vp9'),
        'background_model': cutout.status(),
    }


# --- Jobs ---

def work_root() -> Path:
    return media_env.default_data_dir() / 'video_tools'


def _seconds_label(seconds: float) -> str:
    seconds = int(round(seconds))
    if seconds < 60:
        return f'{seconds} seconds'
    minutes, rest = divmod(seconds, 60)
    if rest == 0:
        return f'{minutes} minute' + ('' if minutes == 1 else 's')
    return f'{minutes}:{rest:02d}'


def _save_stream(stream: BinaryIO, dest: Path, limit: int) -> int:
    written = 0
    with dest.open('wb') as handle:
        while True:
            block = stream.read(1 << 20)
            if not block:
                break
            written += len(block)
            if written > limit:
                raise ValueError(f'Videos must be {MAX_UPLOAD_MB} MB or smaller.')
            handle.write(block)
    if written == 0:
        raise ValueError('Choose a video to fix.')
    return written


def create_job(owner: str, tool: str, raw_options: Any, filename: str, stream: BinaryIO) -> dict[str, Any]:
    """Save the upload, check it, and queue the fix. Returns the job as the app shows it."""
    options = normalize_options(tool, raw_options)
    ext = Path(filename or '').suffix.lower()
    if ext not in VIDEO_EXTS:
        raise ValueError('Use an MP4, MOV, WebM, MKV or AVI video.')
    if not media_env.find_binary('ffmpeg') or not media_env.find_binary('ffprobe'):
        raise RuntimeError('FFmpeg is not installed on this computer, so video tools cannot run.')
    if tool == 'remove_background':
        if not cutout.model_path().is_file():
            raise RuntimeError('Background removal needs its one-time model download first. Set it up in Remove background.')
        if options['background'] == 'transparent' and not has_encoder('libvpx-vp9'):
            raise RuntimeError('This computer cannot save transparent video. Choose a green, white or blurred background instead.')
    _prune()
    job_id = uuid.uuid4().hex
    now = time.time()
    with _lock:
        active = [j for j in _jobs.values() if j['status'] in ('uploading', 'queued', 'working')]
        if len(active) >= MAX_WAITING:
            raise Busy('CLIPEX is busy with other videos. Try again in a few minutes.')
        if sum(1 for j in active if j['owner'] == owner) >= MAX_JOBS_PER_OWNER:
            raise Busy(f'You already have {MAX_JOBS_PER_OWNER} videos in progress. Wait for one to finish.')
        job: dict[str, Any] = {
            'id': job_id,
            'owner': owner,
            'tool': tool,
            'options': options,
            'status': 'uploading',
            'progress': 0.0,
            'message': 'Receiving the video…',
            'error': '',
            'source_name': Path(filename).name[:120],
            'duration': 0.0,
            'created_at': now,
            'finished_at': None,
            'output': None,
            'cancel': False,
            'procs': [],
        }
        _jobs[job_id] = job
    folder = work_root() / job_id
    try:
        folder.mkdir(parents=True, exist_ok=True)
        source = folder / f'input{ext}'
        _save_stream(stream, source, MAX_UPLOAD)
        probe = media_env.probe_media(source)
        if not probe.get('valid'):
            raise ValueError('That file is not a video CLIPEX can read.')
        duration = float(probe.get('duration') or 0.0)
        if duration <= 0:
            raise ValueError('That video has no length CLIPEX can read.')
        limit = MAX_SECONDS[tool]
        if duration > limit + 0.5:
            raise ValueError(f'{TOOL_LABELS[tool]} takes videos up to {_seconds_label(limit)} long. This one is {_seconds_label(duration)}.')
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        with _lock:
            _jobs.pop(job_id, None)
        raise
    with _lock:
        job.update(status='queued', input=str(source), probe=probe, duration=duration, message='Waiting to start…')
    _queue.put(job_id)
    _ensure_worker()
    return get_job(job_id, owner)


def _view(job: dict[str, Any]) -> dict[str, Any]:
    output = None
    out = job.get('output')
    if job['status'] == 'done' and out and Path(out).is_file():
        path = Path(out)
        output = {
            'filename': download_name(job),
            'size_bytes': path.stat().st_size,
            'media_type': 'video/webm' if path.suffix == '.webm' else 'video/mp4',
        }
    ahead = 0
    if job['status'] == 'queued':
        waiting = sorted((j for j in _jobs.values() if j['status'] == 'queued'), key=lambda j: j['created_at'])
        working = sum(1 for j in _jobs.values() if j['status'] == 'working')
        ahead = next((i for i, j in enumerate(waiting) if j['id'] == job['id']), 0) + working
    finished = job.get('finished_at')
    return {
        'id': job['id'],
        'tool': job['tool'],
        'label': TOOL_LABELS[job['tool']],
        'options': dict(job['options']),
        'status': job['status'],
        'progress': round(float(job['progress']), 3),
        'message': job['message'],
        'error': job['error'],
        'source_name': job['source_name'],
        'duration': round(float(job.get('duration') or 0.0), 2),
        'jobs_ahead': ahead,
        'created_at': job['created_at'],
        'finished_at': finished,
        'expires_at': finished + JOB_TTL if finished and job['status'] == 'done' else None,
        'output': output,
    }


def _owned(job_id: str, owner: str, is_admin: bool) -> dict[str, Any]:
    job = _jobs.get(job_id)
    if not job or job['status'] == 'cancelled':
        raise KeyError(job_id)
    if job['owner'] != owner and not is_admin:
        raise PermissionError(job_id)
    return job


def get_job(job_id: str, owner: str, *, is_admin: bool = False) -> dict[str, Any]:
    with _lock:
        return _view(_owned(job_id, owner, is_admin))


def list_jobs(owner: str) -> list[dict[str, Any]]:
    _prune()
    with _lock:
        mine = [j for j in _jobs.values() if j['owner'] == owner and j['status'] != 'cancelled']
        mine.sort(key=lambda j: j['created_at'], reverse=True)
        return [_view(j) for j in mine]


def download_name(job: dict[str, Any]) -> str:
    stem = re.sub(r'[^A-Za-z0-9_-]+', '-', Path(job.get('source_name') or 'video').stem).strip('-')[:60] or 'video'
    options = job['options']
    suffix = {
        'stabilize': 'stabilized',
        'slow_motion': f'slow-{options.get("factor", 2)}x',
        'resize': f'{str(options.get("aspect", "9:16")).replace(":", "x")}',
        'remove_background': 'no-background',
    }[job['tool']]
    ext = Path(job.get('output') or 'out.mp4').suffix or '.mp4'
    return f'{stem}-{suffix}{ext}'


def media(job_id: str, owner: str, *, is_admin: bool = False) -> tuple[Path, str, str]:
    """The finished file, its download name and its type."""
    with _lock:
        job = _owned(job_id, owner, is_admin)
        out = job.get('output')
        if job['status'] != 'done' or not out or not Path(out).is_file():
            raise FileNotFoundError(job_id)
        path = Path(out)
        return path, download_name(job), 'video/webm' if path.suffix == '.webm' else 'video/mp4'


def cancel(job_id: str, owner: str, *, is_admin: bool = False) -> None:
    """Stop a job that is waiting or running, or delete a finished one."""
    with _lock:
        job = _owned(job_id, owner, is_admin)
        job['cancel'] = True
        running = job['status'] == 'working'
        if not running:
            job['status'] = 'cancelled'
            _jobs.pop(job_id, None)
        procs = list(job.get('procs') or [])
    for proc in procs:
        _kill(proc)
    if not running:
        shutil.rmtree(work_root() / job_id, ignore_errors=True)


def _prune() -> None:
    """Delete finished jobs after an hour, and folders left behind by a restart."""
    now = time.time()
    with _lock:
        stale = [
            job_id for job_id, job in _jobs.items()
            if job['status'] in ('done', 'error') and now - float(job.get('finished_at') or now) > JOB_TTL
        ]
        for job_id in stale:
            _jobs.pop(job_id, None)
        known = set(_jobs)
    root = work_root()
    for job_id in stale:
        shutil.rmtree(root / job_id, ignore_errors=True)
    if root.is_dir():
        for folder in root.iterdir():
            try:
                if folder.is_dir() and folder.name not in known and now - folder.stat().st_mtime > JOB_TTL:
                    shutil.rmtree(folder, ignore_errors=True)
            except OSError:
                pass


def _ensure_worker() -> None:
    global _worker
    with _lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_work_loop, name='video-tools', daemon=True)
            _worker.start()


def _set(job: dict[str, Any], *, progress: float | None = None, message: str | None = None) -> None:
    with _lock:
        if progress is not None:
            job['progress'] = max(float(job['progress']), min(1.0, progress))
        if message is not None:
            job['message'] = message


def _kill(proc: subprocess.Popen) -> None:
    try:
        if proc.poll() is None:
            proc.kill()
    except OSError:
        pass


def _friendly(exc: Exception) -> str:
    text = str(exc).strip() or exc.__class__.__name__
    return text[:300]


def run_job(job_id: str) -> None:
    """Run one queued job to the end (the worker thread calls this)."""
    with _lock:
        job = _jobs.get(job_id)
        if not job or job['status'] != 'queued':
            return
        job.update(status='working', progress=0.0, message='Starting…', started_at=time.time())
    folder = work_root() / job_id
    try:
        output = _RUNNERS[job['tool']](job, folder)
        with _lock:
            job.update(status='done', progress=1.0, output=str(output), message='Ready', finished_at=time.time())
    except Cancelled:
        with _lock:
            job.update(status='cancelled', finished_at=time.time())
            _jobs.pop(job_id, None)
        shutil.rmtree(folder, ignore_errors=True)
        return
    except Exception as exc:
        with _lock:
            if job.get('cancel'):
                job['status'] = 'cancelled'
                _jobs.pop(job_id, None)
            else:
                job.update(status='error', error=_friendly(exc), message='Failed', finished_at=time.time())
        if job['status'] == 'cancelled':
            shutil.rmtree(folder, ignore_errors=True)
            return
    finally:
        with _lock:
            job['procs'] = []
    try:
        Path(job['input']).unlink(missing_ok=True)
    except OSError:
        pass


def _work_loop() -> None:
    while True:
        job_id = _queue.get()
        try:
            run_job(job_id)
        except Exception:  # never let one job stop the worker
            pass


# --- FFmpeg helpers ---

def _h264() -> list[str]:
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']


def _aac() -> list[str]:
    return ['-c:a', 'aac', '-b:a', '160k']


def _even(value: float) -> int:
    return max(2, int(round(value / 2.0)) * 2)


def _fit_within(width: int, height: int, longest: int) -> tuple[int, int]:
    width, height = max(2, int(width or 0)), max(2, int(height or 0))
    scale = min(1.0, longest / float(max(width, height)))
    return _even(width * scale), _even(height * scale)


def _last_error(log: Path) -> str:
    try:
        lines = [line.strip() for line in log.read_text(encoding='utf-8', errors='replace').splitlines() if line.strip()]
    except OSError:
        lines = []
    picked = next((line for line in reversed(lines) if re.search(r'error|invalid|unable|cannot|failed', line, re.I)), lines[-1] if lines else '')
    return ('FFmpeg could not process this video. ' + picked[:200]).strip()


def _run_ffmpeg(job: dict[str, Any], args: list[str], *, folder: Path, seconds: float, span: tuple[float, float], message: str) -> None:
    """Run FFmpeg in the job folder and turn its progress into the job's progress."""
    _set(job, message=message)
    cmd = [media_env.ffmpeg_bin(), '-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', *args]
    log = folder / 'ffmpeg.log'
    low, high = span
    with log.open('ab') as err:
        proc = subprocess.Popen(cmd, cwd=str(folder), stdout=subprocess.PIPE, stderr=err, text=True, encoding='utf-8', errors='replace')
        with _lock:
            job['procs'] = [proc]
            stop = job['cancel']
        if stop:
            _kill(proc)
        assert proc.stdout is not None
        for line in proc.stdout:
            key, _, value = line.strip().partition('=')
            if key in ('out_time_us', 'out_time_ms') and value.isdigit() and seconds > 0:
                done = int(value) / 1_000_000 / seconds
                _set(job, progress=low + (high - low) * max(0.0, min(1.0, done)))
        code = proc.wait()
    with _lock:
        job['procs'] = []
        stop = job['cancel']
    if stop:
        raise Cancelled()
    if code != 0:
        raise RuntimeError(_last_error(log))
    _set(job, progress=high)


# --- The four fixes ---

def _stabilize(job: dict[str, Any], folder: Path) -> Path:
    source = Path(job['input']).name
    seconds = float(job['duration'])
    strong = job['options']['strength'] == 'strong'
    out = folder / 'stabilized.mp4'
    if has_filter('vidstabdetect') and has_filter('vidstabtransform'):
        _run_ffmpeg(
            job,
            ['-i', source, '-vf', f'vidstabdetect=shakiness={8 if strong else 5}:accuracy=15:result=transforms.trf', '-f', 'null', '-'],
            folder=folder, seconds=seconds, span=(0.0, 0.45), message='Measuring the shake…',
        )
        video_filter = (
            f'vidstabtransform=input=transforms.trf:smoothing={30 if strong else 12}:optzoom=1:zoomspeed=0.25:interpol=bicubic,'
            'unsharp=5:5:0.6:3:3:0.3,format=yuv420p'
        )
        span = (0.45, 1.0)
    else:
        video_filter = ('deshake=rx=64:ry=64' if strong else 'deshake') + ',format=yuv420p'
        span = (0.0, 1.0)
    _run_ffmpeg(
        job,
        ['-i', source, '-vf', video_filter, '-map', '0:v:0', '-map', '0:a:0?', *_h264(), *_aac(), out.name],
        folder=folder, seconds=seconds, span=span, message='Smoothing the camera…',
    )
    return out


def _slow_motion(job: dict[str, Any], folder: Path) -> Path:
    source = Path(job['input']).name
    probe = job.get('probe') or {}
    options = job['options']
    factor = int(options['factor'])
    filters = []
    width, height = int(probe.get('width') or 0), int(probe.get('height') or 0)
    if width and height and max(width, height) > MAX_SIDE:
        filters.append('scale={}:{}'.format(*_fit_within(width, height, MAX_SIDE)))
    # minterpolate needs future frames. Without a hold at the end it silently
    # discards the last two source-frame intervals (most noticeable on low-FPS
    # clips). Output is bounded by the validated source duration, not by padding.
    target_seconds = float(job['duration']) * factor
    filters.extend(['tpad=stop_mode=clone:stop=-1', f'setpts={factor}*(PTS-STARTPTS)'])
    if options['smooth']:
        filters.append(f'minterpolate=fps={OUTPUT_FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1')
    else:
        filters.append(f'fps={OUTPUT_FPS}')
    filters.extend([f'trim=duration={target_seconds:.6f}', 'format=yuv420p'])
    args = ['-i', source, '-vf', ','.join(filters), '-map', '0:v:0']
    if options['keep_audio'] and probe.get('has_audio'):
        args += ['-map', '0:a:0', '-af', ','.join(['atempo=0.5'] * (1 if factor == 2 else 2)), *_aac()]
    else:
        args += ['-an']
    out = folder / f'slow-{factor}x.mp4'
    _run_ffmpeg(
        job, [*args, *_h264(), out.name],
        folder=folder, seconds=float(job['duration']) * factor, span=(0.0, 1.0),
        message='Making the in-between frames…' if options['smooth'] else 'Slowing it down…',
    )
    return out


def resize_graph(aspect: str, fit: str) -> str:
    """The FFmpeg filter graph that puts a video into the chosen shape."""
    width, height = ASPECTS[aspect]
    if fit == 'crop':
        return f'[0:v]scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},setsar=1,format=yuv420p[v]'
    if fit == 'bars':
        return (
            f'[0:v]scale={width}:{height}:force_original_aspect_ratio=decrease:force_divisible_by=2,'
            f'pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p[v]'
        )
    small_w, small_h = _even(width / 6), _even(height / 6)
    return (
        f'[0:v]split=2[a][b];'
        f'[a]scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},'
        f'scale={small_w}:{small_h},gblur=sigma=6,scale={width}:{height},eq=brightness=-0.06[bg];'
        f'[b]scale={width}:{height}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];'
        f'[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]'
    )


def _resize(job: dict[str, Any], folder: Path) -> Path:
    source = Path(job['input']).name
    options = job['options']
    out = folder / f'resized-{options["aspect"].replace(":", "x")}.mp4'
    _run_ffmpeg(
        job,
        ['-i', source, '-filter_complex', resize_graph(options['aspect'], options['fit']), '-map', '[v]', '-map', '0:a:0?', *_h264(), *_aac(), out.name],
        folder=folder, seconds=float(job['duration']), span=(0.0, 1.0), message='Changing the shape…',
    )
    return out


def frame_mask(session: Any, input_name: str, rgb: np.ndarray) -> np.ndarray:
    """The model's mask for one frame, as floats from 0 to 1 the size of the frame."""
    from PIL import Image

    height, width = rgb.shape[:2]
    outputs = session.run(None, {input_name: cutout._prepare_input(Image.fromarray(rgb))})
    mask = cutout.mask_from_prediction(outputs[0][:, 0, :, :], (width, height))
    return np.asarray(mask, dtype=np.float32) / 255.0


def stabilize_mask(current: np.ndarray, previous: np.ndarray | None) -> np.ndarray:
    """Dampen small edge fluctuations, never retain a silhouette that moved or disappeared.

    Values are mask confidences in [0, 1]. Keep history on nearly static edges but
    reduce its weight quadratically; confident foreground/background flips use the
    current frame alone. This is intentionally local so a moving hand need not reset
    unrelated stationary edges.
    """
    if previous is None:
        return current
    delta = previous - current
    weight = MASK_SMOOTHING * np.square(np.maximum(0.0, 1.0 - np.abs(delta) / 0.25))
    return current + weight * delta


def compose_frame(rgb: np.ndarray, alpha: np.ndarray, background: str, colour: str | None = None) -> np.ndarray:
    """Put the cut-out subject on the chosen background. Transparent frames come back as RGBA."""
    if background == 'transparent':
        return np.dstack([rgb, np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)])
    if background == 'blur':
        from PIL import Image, ImageFilter

        height, width = rgb.shape[:2]
        small = Image.fromarray(rgb).resize((max(2, width // 8), max(2, height // 8)), Image.BILINEAR)
        behind = np.asarray(small.filter(ImageFilter.GaussianBlur(4)).resize((width, height), Image.BILINEAR), dtype=np.float32)
    else:
        behind = np.empty(rgb.shape, dtype=np.float32)
        if background == 'solid':
            # Only normalize_options' six hexadecimal digits reach this branch.
            behind[...] = tuple(bytes.fromhex((colour or '').removeprefix('#')))
        else:
            behind[...] = BACKGROUND_COLOURS[background]
    weight = alpha[..., None]
    mixed = rgb.astype(np.float32) * weight + behind * (1.0 - weight)
    return np.clip(mixed + 0.5, 0, 255).astype(np.uint8)


def _read_exact(stream: BinaryIO, size: int) -> bytes | None:
    chunks = []
    remaining = size
    while remaining:
        block = stream.read(remaining)
        if not block:
            return None
        chunks.append(block)
        remaining -= len(block)
    return b''.join(chunks)


def _remove_background(job: dict[str, Any], folder: Path) -> Path:
    source = Path(job['input']).name
    probe = job.get('probe') or {}
    background = job['options']['background']
    fps = min(float(probe.get('fps') or OUTPUT_FPS), float(OUTPUT_FPS))
    fps_text = f'{fps:.3f}'.rstrip('0').rstrip('.')
    width, height = _fit_within(int(probe.get('width') or 1280), int(probe.get('height') or 720), CUTOUT_MAX_SIDE)
    expected = max(1, int(float(job['duration']) * fps))
    _set(job, message='Loading the background removal model…')
    session = cutout._get_session()
    input_name = session.get_inputs()[0].name
    transparent = background == 'transparent'
    out = folder / ('no-background.webm' if transparent else 'no-background.mp4')
    exe = media_env.ffmpeg_bin()
    decode = [
        exe, '-hide_banner', '-nostdin', '-loglevel', 'error', '-i', source,
        '-vf', f'fps={fps_text},scale={width}:{height}:flags=bicubic', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
    ]
    if transparent:
        video_out = ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-deadline', 'good',
                     '-cpu-used', '4', '-row-mt', '1', '-auto-alt-ref', '0', '-c:a', 'libopus', '-b:a', '128k']
    else:
        video_out = [*_h264(), *_aac()]
    encode = [
        exe, '-hide_banner', '-nostdin', '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba' if transparent else 'rgb24', '-s', f'{width}x{height}', '-r', fps_text, '-i', 'pipe:0',
        '-i', source, '-map', '0:v:0', '-map', '1:a:0?', *video_out, '-shortest', out.name,
    ]
    log = folder / 'ffmpeg.log'
    frame_size = width * height * 3
    done = 0
    previous: np.ndarray | None = None
    with log.open('ab') as err:
        reader = subprocess.Popen(decode, cwd=str(folder), stdout=subprocess.PIPE, stderr=err)
        writer = subprocess.Popen(encode, cwd=str(folder), stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=err)
        with _lock:
            job['procs'] = [reader, writer]
        assert reader.stdout is not None and writer.stdin is not None
        try:
            while True:
                if job['cancel']:
                    raise Cancelled()
                raw = _read_exact(reader.stdout, frame_size)
                if raw is None:
                    break
                rgb = np.frombuffer(raw, dtype=np.uint8).reshape(height, width, 3)
                alpha = stabilize_mask(frame_mask(session, input_name, rgb), previous)
                previous = alpha
                writer.stdin.write(compose_frame(rgb, alpha, background, job['options'].get('colour')).tobytes())
                done += 1
                _set(job, progress=min(0.98, done / expected), message=f'Removing the background… frame {done} of about {expected}')
            writer.stdin.close()
            read_code = reader.wait()
            code = writer.wait()
        except (BrokenPipeError, OSError) as exc:
            if job['cancel']:
                raise Cancelled() from exc
            _kill(writer)
            raise RuntimeError(_last_error(log)) from exc
        finally:
            _kill(reader)
            _kill(writer)
            with _lock:
                job['procs'] = []
    if job['cancel']:
        raise Cancelled()
    if done == 0:
        raise RuntimeError('CLIPEX could not read any frames from this video.')
    if read_code != 0 or code != 0 or not out.is_file():
        raise RuntimeError(_last_error(log))
    return out


_RUNNERS = {
    'stabilize': _stabilize,
    'slow_motion': _slow_motion,
    'resize': _resize,
    'remove_background': _remove_background,
}


def _reset_for_tests() -> None:
    with _lock:
        _jobs.clear()
    _ffmpeg_lists.clear()
