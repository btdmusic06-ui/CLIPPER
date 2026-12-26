"""Drive-F runtime discovery, GPU serialization, NVENC fallback, and capability probes."""
from __future__ import annotations
import logging
_log = logging.getLogger(__name__)


import json
import os
import shutil
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path
from typing import Any, Callable

GPU_LOCK = threading.Lock()
_CAP_LOCK = threading.Lock()
_CAP_CACHE: dict[str, Any] | None = None
_DLL_HANDLES: list[Any] = []
_CUDA_DLLS_CONFIGURED = False
_CUDA_WHISPER_LIBS: tuple[bool, str | None] | None = None


def clipper_home() -> Path:
    env_home = os.environ.get('CLIPPER_HOME')
    if env_home:
        return Path(env_home)
    if os.name == 'nt' and Path('F:/').exists():
        return Path('F:/CLIPPER')
    return Path.cwd()


def default_data_dir() -> Path:
    env_data = os.environ.get('CLIPPER_DATA')
    if env_data:
        return Path(env_data).resolve()
    if os.name == 'nt' and Path('F:/').exists():
        path = clipper_home() / 'data'
        path.mkdir(parents=True, exist_ok=True)
        return path.resolve()
    return Path('data').resolve()


def models_dir() -> Path:
    env_models = os.environ.get('CLIPPER_MODELS')
    if env_models:
        path = Path(env_models)
    elif os.name == 'nt' and Path('F:/').exists():
        path = clipper_home() / 'models'
    else:
        path = default_data_dir() / 'models'
    path.mkdir(parents=True, exist_ok=True)
    return path.resolve()


def bin_search_dirs() -> list[Path]:
    dirs: list[Path] = []
    env_bin = os.environ.get('CLIPPER_BIN')
    if env_bin:
        dirs.append(Path(env_bin))
    if os.name == 'nt':
        f_bin = clipper_home() / 'bin'
        if f_bin.is_dir():
            dirs.append(f_bin)
        venv_scripts = Path(sys.prefix) / 'Scripts'
        if venv_scripts.is_dir():
            dirs.append(venv_scripts)
    else:
        venv_bin = Path(sys.prefix) / 'bin'
        if venv_bin.is_dir():
            dirs.append(venv_bin)
    return dirs


def find_binary(name: str) -> str | None:
    """Locate an executable on Drive F / venv first, then system PATH."""
    candidates = [name + '.exe', name] if os.name == 'nt' and not name.lower().endswith('.exe') else [name]
    for folder in bin_search_dirs():
        for cand in candidates:
            p = folder / cand
            if p.is_file():
                return str(p)
    found = shutil.which(name)
    return found


def ffmpeg_bin() -> str:
    return find_binary('ffmpeg') or 'ffmpeg'


def ffprobe_bin() -> str:
    return find_binary('ffprobe') or 'ffprobe'


def yt_dlp_bin() -> str | None:
    return find_binary('yt-dlp')


def configure_cuda_dlls() -> list[str]:
    """Expose pip-installed NVIDIA CUDA/cuDNN DLL directories in-process on Windows."""
    global _CUDA_DLLS_CONFIGURED
    added: list[str] = []
    if os.name != 'nt':
        return added
    nvidia_root = Path(sys.prefix) / 'Lib' / 'site-packages' / 'nvidia'
    if not nvidia_root.is_dir():
        return added
    path_parts = os.environ.get('PATH', '').split(os.pathsep)
    for sub in sorted(nvidia_root.glob('*/bin')):
        if not sub.is_dir():
            continue
        s = str(sub)
        added.append(s)
        if not _CUDA_DLLS_CONFIGURED and hasattr(os, 'add_dll_directory'):
            try:
                _DLL_HANDLES.append(os.add_dll_directory(s))
            except OSError:
                pass
        if s not in path_parts:
            path_parts.insert(0, s)
    os.environ['PATH'] = os.pathsep.join(path_parts)
    _CUDA_DLLS_CONFIGURED = True
    return added


def cuda_whisper_libs() -> tuple[bool, str | None]:
    """Whether faster-whisper can use the GPU here: (ok, reason when it cannot).

    On Windows, CTranslate2 needs cuBLAS for CUDA 12 (cublas64_12.dll) on the GPU. Without
    it the first GPU transcription fails, and the next call on the same GPU model hangs, so
    a missing cuBLAS has to send transcription to the CPU before the GPU is touched.
    """
    global _CUDA_WHISPER_LIBS
    if _CUDA_WHISPER_LIBS is not None:
        return _CUDA_WHISPER_LIBS
    if os.name != 'nt':
        _CUDA_WHISPER_LIBS = (True, None)
        return _CUDA_WHISPER_LIBS
    configure_cuda_dlls()
    import ctypes
    last_error: OSError | None = None
    # Default mode searches the folders added with os.add_dll_directory (pip-installed
    # NVIDIA wheels); winmode=0 also searches PATH, as a system-wide CUDA install uses.
    for kwargs in ({}, {'winmode': 0}):
        try:
            ctypes.WinDLL('cublas64_12.dll', **kwargs)
            _CUDA_WHISPER_LIBS = (True, None)
            return _CUDA_WHISPER_LIBS
        except OSError as exc:
            last_error = exc
    _CUDA_WHISPER_LIBS = (
        False,
        f'cublas64_12.dll cannot be loaded ({last_error}); transcription runs on the CPU. '
        'For GPU transcription run: pip install nvidia-cublas-cu12',
    )
    return _CUDA_WHISPER_LIBS


def configure_model_cache_env() -> Path:
    mdir = models_dir()
    os.environ.setdefault('HF_HOME', str(mdir / 'hf'))
    os.environ.setdefault('HUGGINGFACE_HUB_CACHE', str(mdir / 'hf' / 'hub'))
    os.environ.setdefault('CT2_CACHE_DIR', str(mdir / 'ct2'))
    os.environ.setdefault('HF_HUB_DISABLE_SYMLINKS_WARNING', '1')
    return mdir


def probe_media(path: str | Path, *, local_only: bool = False) -> dict[str, Any]:
    """Run ffprobe to extract duration, video/audio stream presence, dimensions, and fps."""
    exe = find_binary('ffprobe')
    if not exe:
        return {'available': False}
    try:
        proc = subprocess.run(
            [
                exe, '-v', 'error', '-print_format', 'json',
                '-show_format', '-show_streams',
                *(['-protocol_whitelist', 'file,pipe'] if local_only else []), str(path),
            ],
            capture_output=True, text=True, timeout=20, check=True,
        )
        data = json.loads(proc.stdout or '{}')
    except Exception:
        return {'available': True, 'valid': False}

    streams = data.get('streams') or []
    fmt = data.get('format') or {}
    vstream = next((s for s in streams if s.get('codec_type') == 'video'), None)
    astream = next((s for s in streams if s.get('codec_type') == 'audio'), None)

    duration = None
    for raw in (fmt.get('duration'), vstream.get('duration') if vstream else None, astream.get('duration') if astream else None):
        if raw is not None:
            try:
                val = float(raw)
                if val > 0 and val == val:
                    duration = val
                    break
            except (TypeError, ValueError):
                pass

    fps = None
    if vstream:
        rate = vstream.get('avg_frame_rate') or vstream.get('r_frame_rate') or ''
        if '/' in rate:
            num, den = rate.split('/', 1)
            try:
                n, d = float(num), float(den)
                if d > 0 and n > 0:
                    fps = round(n / d, 3)
            except ValueError:
                pass

    return {
        'available': True,
        'valid': bool(vstream),
        'duration': duration,
        'width': int(vstream['width']) if vstream and vstream.get('width') else None,
        'height': int(vstream['height']) if vstream and vstream.get('height') else None,
        'fps': fps,
        'video_codec': vstream.get('codec_name') if vstream else None,
        'has_audio': astream is not None,
        'audio_codec': astream.get('codec_name') if astream else None,
        'sample_rate': int(astream['sample_rate']) if astream and astream.get('sample_rate') else None,
    }


def has_audio_stream(path: str | Path) -> bool:
    info = probe_media(path)
    return bool(info.get('has_audio'))


def _probe_ffmpeg() -> dict[str, Any]:
    exe = find_binary('ffmpeg')
    if not exe:
        return {'available': False, 'libass': False, 'afftdn': False, 'loudnorm': False, 'nvenc_compiled': False, 'nvenc_verified': False}
    version = ''
    try:
        vout = subprocess.run([exe, '-version'], capture_output=True, text=True, timeout=10, check=True).stdout
        version = vout.splitlines()[0].strip() if vout else ''
    except Exception:
        return {'available': False, 'libass': False, 'afftdn': False, 'loudnorm': False, 'nvenc_compiled': False, 'nvenc_verified': False}

    filters = ''
    encoders = ''
    try:
        filters = subprocess.run([exe, '-hide_banner', '-filters'], capture_output=True, text=True, timeout=10).stdout
        encoders = subprocess.run([exe, '-hide_banner', '-encoders'], capture_output=True, text=True, timeout=10).stdout
    except Exception:
        pass

    libass = ' ass ' in filters or '\tass ' in filters or 'Render ASS subtitles' in filters
    afftdn = ' afftdn ' in filters or 'Denoise audio samples using FFT' in filters
    loudnorm = ' loudnorm ' in filters or 'EBU R128' in filters
    nvenc_compiled = 'h264_nvenc' in encoders
    nvenc_verified = False
    if nvenc_compiled and os.environ.get('CLIPPER_DISABLE_NVENC_PROBE') != '1':
        try:
            with GPU_LOCK:
                res = subprocess.run(
                    [
                        exe, '-hide_banner', '-loglevel', 'error',
                        '-f', 'lavfi', '-i', 'color=s=256x256:r=10:d=0.2',
                        '-frames:v', '2', '-c:v', 'h264_nvenc', '-preset', 'p4',
                        '-pix_fmt', 'yuv420p', '-f', 'null', '-',
                    ],
                    capture_output=True, text=True, timeout=15,
                )
            nvenc_verified = res.returncode == 0
        except Exception:
            nvenc_verified = False

    return {
        'available': True,
        'version': version,
        'libass': libass,
        'afftdn': afftdn,
        'loudnorm': loudnorm,
        'nvenc_compiled': nvenc_compiled,
        'nvenc_verified': nvenc_verified,
    }


def _probe_ffprobe() -> dict[str, Any]:
    exe = find_binary('ffprobe')
    if not exe:
        return {'available': False}
    try:
        vout = subprocess.run([exe, '-version'], capture_output=True, text=True, timeout=10, check=True).stdout
        return {'available': True, 'version': vout.splitlines()[0].strip() if vout else ''}
    except Exception:
        return {'available': False}


def _probe_cuda_and_gpu() -> dict[str, Any]:
    configure_cuda_dlls()
    gpu_name = None
    driver = None
    vram_total_mib = None
    smi = shutil.which('nvidia-smi')
    if smi:
        try:
            out = subprocess.run(
                [smi, '--query-gpu=name,driver_version,memory.total', '--format=csv,noheader,nounits'],
                capture_output=True, text=True, timeout=8, check=True,
            ).stdout.strip()
            if out:
                parts = [p.strip() for p in out.splitlines()[0].split(',')]
                if len(parts) >= 3:
                    gpu_name, driver = parts[0], parts[1]
                    try:
                        vram_total_mib = int(float(parts[2]))
                    except ValueError:
                        pass
        except Exception:
            pass

    ct2_cuda_count = 0
    compute_types: list[str] = []
    try:
        import ctranslate2
        ct2_cuda_count = int(ctranslate2.get_cuda_device_count())
        if ct2_cuda_count > 0:
            compute_types = sorted(ctranslate2.get_supported_compute_types('cuda'))
    except Exception:
        pass

    return {
        'available': ct2_cuda_count > 0,
        'device_count': ct2_cuda_count,
        'gpu_name': gpu_name,
        'driver_version': driver,
        'vram_total_mib': vram_total_mib,
        'compute_types': compute_types,
    }


def _probe_faster_whisper(cuda_info: dict[str, Any]) -> dict[str, Any]:
    try:
        import faster_whisper
        version = getattr(faster_whisper, '__version__', 'installed')
    except Exception:
        return {'available': False}
    use_cuda = bool(cuda_info.get('available')) and os.environ.get('CLIPPER_WHISPER_DEVICE', '').lower() != 'cpu'
    libs_error = None
    if use_cuda:
        libs_ok, libs_error = cuda_whisper_libs()
        use_cuda = libs_ok
    result = {
        'available': True,
        'version': version,
        'default_device': 'cuda' if use_cuda else 'cpu',
        'default_compute_type': 'float16' if use_cuda else 'int8',
        'default_model': os.environ.get('CLIPPER_WHISPER_MODEL', 'small'),
    }
    if libs_error:
        result['cuda_unavailable_reason'] = libs_error
    return result


def _probe_yt_dlp() -> dict[str, Any]:
    exe = yt_dlp_bin()
    py_ver = None
    try:
        import yt_dlp
        py_ver = getattr(yt_dlp.version, '__version__', 'installed')
    except Exception:
        pass
    if not exe and not py_ver:
        return {'available': False}
    version = py_ver or ''
    if not version and exe:
        try:
            version = subprocess.run([exe, '--version'], capture_output=True, text=True, timeout=8, check=True).stdout.strip()
        except Exception:
            pass
    return {'available': True, 'version': version, 'python_module': py_ver is not None, 'binary': exe is not None}


def _probe_opencv() -> dict[str, Any]:
    try:
        import cv2
        cascade = Path(cv2.data.haarcascades) / 'haarcascade_frontalface_default.xml'
        return {
            'available': True,
            'version': cv2.__version__,
            'haar_frontal': cascade.is_file(),
            'yunet_supported': hasattr(cv2, 'FaceDetectorYN'),
        }
    except Exception:
        return {'available': False}


def _probe_ollama() -> dict[str, Any]:
    url = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    try:
        with urllib.request.urlopen(f'{url}/api/tags', timeout=1.5) as resp:
            payload = json.load(resp)
        models = [m.get('name') for m in payload.get('models', []) if m.get('name')]
        return {'available': True, 'models': models}
    except Exception:
        return {'available': False, 'models': []}


def _probe_pillow() -> dict[str, Any]:
    try:
        import PIL
        return {'available': True, 'version': getattr(PIL, '__version__', None)}
    except Exception:
        return {'available': False, 'version': None}


def _probe_sqlite_fts5() -> dict[str, Any]:
    import sqlite3
    try:
        c = sqlite3.connect(':memory:')
        c.execute('CREATE VIRTUAL TABLE _fts_check USING fts5(x)')
        c.close()
        return {'available': True}
    except Exception:
        return {'available': False}


def _timeline_media_ready() -> bool:
    try:
        from clipper import editor_assets
        return editor_assets.ready()
    except Exception:
        return False


def capabilities(refresh: bool = False) -> dict[str, Any]:
    """Return real probed hardware/software capabilities (cached unless refresh=True)."""
    global _CAP_CACHE
    with _CAP_LOCK:
        if _CAP_CACHE is not None and not refresh:
            return _CAP_CACHE
        ff = _probe_ffmpeg()
        fp = _probe_ffprobe()
        cuda = _probe_cuda_and_gpu()
        fw = _probe_faster_whisper(cuda)
        yt = _probe_yt_dlp()
        cv = _probe_opencv()
        ol = _probe_ollama()
        pil = _probe_pillow()
        fts5 = _probe_sqlite_fts5()
        from clipper.dubbing import detect_tts_engine
        tts = detect_tts_engine()
        from clipper.analysis.detect import probe_optional_engines
        optional = probe_optional_engines()
        insight_active = bool(optional['insightface']['active'])
        pyannote_active = bool(optional['pyannote']['active'])
        diarization_active = bool(optional['diarization']['active'])
        try:
            from clipper import video_gen as _video_gen
            vgen = _video_gen.probe_video_gen(refresh=refresh)
        except Exception as _vg_exc:
            vgen = {'available': False, 'ready': False, 'reason': str(_vg_exc)[:200]}
        try:
            from clipper import render_engines as _render_engines
            reng = _render_engines.probe_render_engines(refresh=refresh)
        except Exception as _re_exc:
            reng = {'default': 'ffmpeg', 'engines': {}, 'reason': str(_re_exc)[:200]}

        result = {
            'ffmpeg': ff,
            'ffprobe': fp,
            'nvenc': {
                'available': bool(ff.get('nvenc_verified')),
                'compiled': bool(ff.get('nvenc_compiled')),
                'encoder': 'h264_nvenc' if ff.get('nvenc_verified') else 'libx264',
                'fallback_encoder': 'libx264',
            },
            'cuda': cuda,
            'faster_whisper': fw,
            'yt_dlp': yt,
            'opencv': cv,
            'ollama': ol,
            'pillow': pil,
            'sqlite_fts5': fts5,
            'tts': tts,
            'pyannote': optional['pyannote'],
            'diarization': optional['diarization'],
            'insightface': optional['insightface'],
            'onnxruntime': optional['onnxruntime'],
            'av': optional['av'],
            'video_gen': vgen,
            'render_engines': reng,
            'engines': {
                'whisper': {
                    'installed': bool(fw.get('available')),
                    'active': bool(fw.get('available')),
                    'fallback': None if fw.get('available') else 'manual transcript JSON',
                },
                'pyannote': optional['pyannote'],
                'diarization': optional['diarization'],
                'insightface': optional['insightface'],
                'ffmpeg': {
                    'installed': bool(ff.get('available')),
                    'active': bool(ff.get('available')),
                    'libass': bool(ff.get('libass')),
                },
                'opencv': {
                    'installed': bool(cv.get('available')),
                    'active': bool(cv.get('available')),
                    'fallback': None if cv.get('available') else 'center crop',
                },
            },
            'features': {
                'url_import': bool(fp.get('available')),
                'youtube_media_import_disabled': True,
                'direct_media_url_only': True,
                'scraped_video_search_disabled': True,
                'auto_transcription': bool(fw.get('available') and ff.get('available')),
                'semantic_scoring': True,
                'ollama_scoring': bool(ol.get('available') and ol.get('models')),
                'speaker_diarization': bool(pyannote_active or diarization_active),
                'face_reframe': bool((cv.get('available') or insight_active) and ff.get('available')),
                'active_speaker_reframe': bool((insight_active or cv.get('available')) and ff.get('available')),
                'reframe_modes': ['auto', 'manual', 'split'] if (cv.get('available') or insight_active) else ['manual', 'split'],
                'audio_cleanup': bool(ff.get('available') and ff.get('afftdn') and ff.get('loudnorm')),
                'gpu_rendering': bool(ff.get('nvenc_verified')),
                'libass_captions': bool(ff.get('libass')),
                'source_caption_policy': True,
                'source_audio_regions': bool(ff.get('available') and fp.get('available') and ff.get('libass')),
                'timeline_media': bool(ff.get('available') and fp.get('available') and ff.get('libass') and _timeline_media_ready()),
                'batch_zip_export': True,
                'aspect_ratios': ['9:16', '1:1', '4:5', '16:9'],
                'resolutions': ['720p', '1080p', '1440p', '4k'],
                'fps_options': [24, 30, 60],
                'caption_presets': [
                    'karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight',
                    'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
                    'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
                ],
                'api_keys': True,
                'webhooks': True,
                'thumbnail_generator': bool(ff.get('available') and cv.get('available') and pil.get('available')),
                'broll_library': bool(ff.get('available') and fp.get('available')),
                'animated_captions': bool(ff.get('available') and ff.get('libass')),
                'manual_caption_cues': bool(ff.get('available') and ff.get('libass')),
                'enhance_speech': bool(ff.get('available') and ff.get('afftdn') and ff.get('loudnorm')),
                'clipanything_search': bool(cv.get('available')),
                'catalog_search': bool(fts5.get('available')),
                'ai_video_gen': bool(vgen.get('ready')),
                'voice_studio': True,
                'background_removal': True,
                'caption_translation': True,
                'video_tools': bool(ff.get('available') and fp.get('available')),
                'trend_research': False,
                'script_writer': bool(ol.get('available') and ol.get('models')),
            },
            'wave_a': {
                'api': 'ready',
                'thumbnail_generator': 'ready' if (ff.get('available') and cv.get('available') and pil.get('available')) else 'unavailable',
                'ai_broll': 'ready' if (ff.get('available') and fp.get('available')) else 'unavailable',
                'animated_captions': 'ready' if (ff.get('available') and ff.get('libass')) else 'unavailable',
                'enhance_speech': 'ready' if (ff.get('available') and ff.get('afftdn') and ff.get('loudnorm')) else 'unavailable',
                'clipanything': 'ready' if cv.get('available') else 'unavailable',
                'catalog_search': 'ready' if fts5.get('available') else 'unavailable',
            },
            'wave_b': {
                'ai_producer': 'ready' if (ff.get('available') and cv.get('available')) else 'unavailable',
                'team_workspace': 'ready',
                'ai_video_dubbing': 'ready' if (ff.get('available') and tts.get('available')) else 'unavailable',
                'mcp': 'ready',
                'inspiration_gallery': 'ready',
                'social_scheduler': 'ready',
                'ai_video_gen': 'ready' if vgen.get('ready') else 'unavailable',
                'optional_enhancements': {
                    'ollama_llm': bool(ol.get('available') and ol.get('models')),
                    'social_platform_oauth': False,
                },
            },
        }
        _CAP_CACHE = result
        return result


def health_status() -> dict[str, bool]:
    """Cheap liveness flags. Never waits for the full capability probe."""
    cached = _CAP_CACHE
    if cached is None:
        return {
            'ffmpeg': bool(find_binary('ffmpeg')),
            'ffprobe': bool(find_binary('ffprobe')),
            'nvenc': False,
            'cuda': False,
        }
    return {
        'ffmpeg': bool(cached.get('ffmpeg', {}).get('available')),
        'ffprobe': bool(cached.get('ffprobe', {}).get('available')),
        'nvenc': bool(cached.get('nvenc', {}).get('available')),
        'cuda': bool(cached.get('cuda', {}).get('available')),
    }


def nvenc_available() -> bool:
    env = os.environ.get('CLIPPER_NVENC', '').strip().lower()
    if env in ('0', 'false', 'no', 'off'):
        return False
    caps = capabilities()
    return bool(caps['nvenc']['available'])


def should_use_gpu(prefer_gpu: bool | None = None) -> bool:
    env = os.environ.get('CLIPPER_NVENC', '').strip().lower()
    if env in ('0', 'false', 'no', 'off'):
        return False
    if prefer_gpu is False:
        return False
    if prefer_gpu is True:
        return bool(capabilities()['nvenc']['available'])
    return nvenc_available()


def video_encoder_args(use_gpu: bool) -> list[str]:
    if use_gpu:
        return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '22', '-b:v', '0', '-pix_fmt', 'yuv420p']
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-threads', '2']


def run_ffmpeg_encode(
    build_cmd: Callable[[bool], list[str]],
    *,
    cwd: str | Path,
    timeout: int = 300,
    prefer_gpu: bool | None = None,
) -> str:
    """Execute FFmpeg render using NVENC when available, automatically falling back to libx264."""
    try_gpu = should_use_gpu(prefer_gpu)
    if try_gpu:
        cmd = build_cmd(True)
        with GPU_LOCK:
            res = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        if res.returncode == 0:
            return 'h264_nvenc'
        _log.warning('FFmpeg NVENC encode failed (rc=%s), falling back to libx264: %s', res.returncode, (res.stderr or '')[:500])
    cmd_cpu = build_cmd(False)
    res_cpu = subprocess.run(cmd_cpu, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    if res_cpu.returncode != 0:
        _log.error('FFmpeg CPU encode failed (rc=%s): %s', res_cpu.returncode, (res_cpu.stderr or '')[:1000])
        raise subprocess.CalledProcessError(res_cpu.returncode, cmd_cpu, output=res_cpu.stdout, stderr=res_cpu.stderr)
    return 'libx264'
