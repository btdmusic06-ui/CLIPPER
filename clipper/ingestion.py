"""Engine 1 — SSRF-safe URL ingestion (yt-dlp) and local Faster-Whisper transcription."""
from __future__ import annotations

import atexit
import ipaddress
import json
import logging
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from clipper import media_env

LOG = logging.getLogger(__name__)


def max_upload_bytes() -> int:
    """Return the upload/download cap. Default 4 GiB, override with CLIPPER_MAX_UPLOAD_MB."""
    raw = os.environ.get('CLIPPER_MAX_UPLOAD_MB', '').strip()
    if raw:
        try:
            megabytes = int(raw)
            if megabytes > 0:
                return megabytes * 1024 * 1024
        except ValueError:
            pass
    return 4 * 1024 * 1024 * 1024


MAX_UPLOAD_BYTES = max_upload_bytes()
MAX_DURATION_SECONDS = 4 * 3600       # 4 hours
MAX_VIDEO_DIMENSION = 4096
YTDLP_FORMAT = (
    'bv*[ext=mp4][height<=1080]+ba[ext=m4a]/'
    'b[ext=mp4][height<=1080]/'
    'bv*[height<=1080]+ba/b'
)

_BLOCKED_HOST_SUFFIXES = (
    '.localhost',
    '.local',
    '.internal',
    '.home.arpa',
    '.localdomain',
)
_BLOCKED_EXACT_HOSTS = {
    'localhost',
    'metadata.google.internal',
    'metadata',
    'instance-data',
}

_WHISPER_CACHE: dict[tuple[str, str, str], Any] = {}
atexit.register(_WHISPER_CACHE.clear)


class UnsafeURLError(ValueError):
    """Raised when a URL fails scheme, host, or SSRF IP policy checks."""


def _is_ip_blocked(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        ip_obj = ip_obj.ipv4_mapped
    return bool(
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    )


def validate_public_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate an HTTP/HTTPS URL and block loopback, private, link-local, and metadata IPs."""
    if not isinstance(url, str):
        raise UnsafeURLError('URL must be a string')
    cleaned = url.strip()
    if not cleaned or len(cleaned) > 2048:
        raise UnsafeURLError('URL is empty or exceeds maximum length')
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise UnsafeURLError('URL contains control characters')

    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ('http', 'https'):
        raise UnsafeURLError('Only http and https URLs are allowed')
    if parsed.username or parsed.password:
        raise UnsafeURLError('URLs with embedded credentials are not allowed')
    host = (parsed.hostname or '').strip().lower().rstrip('.')
    if not host:
        raise UnsafeURLError('URL is missing a hostname')
    if host in _BLOCKED_EXACT_HOSTS or any(host.endswith(suf) for suf in _BLOCKED_HOST_SUFFIXES):
        raise UnsafeURLError(f'Blocked internal or loopback host: {host}')

    # Reject literal IPs in blocked ranges directly
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None:
        if _is_ip_blocked(literal):
            raise UnsafeURLError(f'Blocked IP address: {host}')
        return cleaned

    if resolve_dns:
        port = parsed.port or (443 if parsed.scheme.lower() == 'https' else 80)
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise UnsafeURLError(f'Could not resolve hostname: {host}') from exc
        if not infos:
            raise UnsafeURLError(f'Hostname resolved to no addresses: {host}')
        for info in infos:
            sockaddr = info[4]
            ip_str = sockaddr[0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError as exc:
                raise UnsafeURLError(f'Invalid resolved IP: {ip_str}') from exc
            if _is_ip_blocked(ip_obj):
                raise UnsafeURLError(f'Hostname resolved to blocked IP range: {ip_str}')

    return cleaned


def _yt_dlp_base_cmd() -> list[str]:
    exe = media_env.yt_dlp_bin()
    cmd = [exe] if exe else [sys.executable, '-m', 'yt_dlp']
    # YouTube answers 403 or misses formats unless yt-dlp can run its JavaScript
    # challenge solver. Prefer Deno (default), otherwise use Node with ejs:github.
    if shutil.which('deno'):
        cmd += ['--js-runtimes', 'deno']
    elif shutil.which('node'):
        cmd += ['--js-runtimes', 'node', '--remote-components', 'ejs:github']
    return cmd


def inspect_remote_media(url: str) -> dict[str, Any]:
    """Extract metadata without downloading and re-verify extracted direct media URLs for SSRF."""
    safe_url = validate_public_url(url, resolve_dns=True)
    cmd = _yt_dlp_base_cmd() + [
        '--no-playlist',
        '--skip-download',
        '--dump-single-json',
        '--no-warnings',
        '--socket-timeout', '15',
        '--extractor-retries', '2',
        '-f', YTDLP_FORMAT,  # so the size estimate is for what gets downloaded
        safe_url,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or 'yt-dlp metadata extraction failed').strip()
        raise ValueError(f'Unable to inspect URL: {err[:300]}')
    try:
        info = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise ValueError('Invalid metadata returned by yt-dlp') from exc

    # Re-validate resolved stream/webpage URLs against SSRF before downloading
    urls_to_check = []
    for key in ('webpage_url', 'url'):
        if isinstance(info.get(key), str) and info[key].startswith(('http://', 'https://')):
            urls_to_check.append(info[key])
    for fmt in (info.get('requested_formats') or [])[:4]:
        u = fmt.get('url') if isinstance(fmt, dict) else None
        if isinstance(u, str) and u.startswith(('http://', 'https://')):
            urls_to_check.append(u)
    for u in urls_to_check:
        validate_public_url(u, resolve_dns=True)

    duration = info.get('duration')
    if duration is not None:
        try:
            duration = float(duration)
            if not math.isfinite(duration) or duration <= 0:
                duration = None
        except (TypeError, ValueError):
            duration = None
    if duration is not None and duration > MAX_DURATION_SECONDS:
        raise ValueError(f'Media duration exceeds {MAX_DURATION_SECONDS // 3600}-hour limit')

    filesize = info.get('filesize') or info.get('filesize_approx')
    limit = max_upload_bytes()
    # Long videos are fetched at 720p, so the 1080p estimate does not apply to them.
    if filesize is not None and int(filesize) > limit and (duration or 0) <= 40 * 60:
        raise ValueError(f'Media file size exceeds {limit // (1024 * 1024)} MiB limit')

    return {
        'url': safe_url,
        'title': str(info.get('title') or '')[:200],
        'duration': duration,
        'width': info.get('width'),
        'height': info.get('height'),
        'extractor': info.get('extractor'),
    }


def search_videos(query: str, source: str = 'youtube', limit: int = 8) -> list[dict[str, Any]]:
    """YouTube: search by words. Twitch VODs/Clips: list a channel's videos or top clips."""
    query = ' '.join(str(query or '').split())[:120]
    if source in ('twitch', 'twitch_clips'):
        channel = query.lstrip('@').rstrip('/').rsplit('/', 1)[-1]
        if channel.lower() in ('videos', 'clips'):
            parts = [p for p in query.rstrip('/').split('/') if p]
            channel = parts[-2] if len(parts) >= 2 else ''
        if not re.fullmatch(r'[A-Za-z0-9_]{3,25}', channel):
            raise ValueError('Type a Twitch channel name, for example "shroud"')
        target = (
            f'https://www.twitch.tv/{channel}/clips'
            if source == 'twitch_clips'
            else f'https://www.twitch.tv/{channel}/videos?filter=all&sort=time'
        )
    elif len(query) >= 2:
        target = f'ytsearch{limit}:{query}'
    else:
        raise ValueError('Type something to search for')
    cmd = _yt_dlp_base_cmd() + [
        '--flat-playlist', '--dump-single-json', '--no-warnings',
        '--playlist-end', str(limit), '--socket-timeout', '20', target,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=45,
                          env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
    try:
        entries = json.loads(proc.stdout).get('entries') or []
    except (json.JSONDecodeError, AttributeError) as exc:
        raise ValueError('Search failed. Check the spelling and try again.') from exc

    results = []
    for entry in entries[:limit]:
        url = entry.get('url') or entry.get('webpage_url') or ''
        if not url.startswith('https://'):
            continue
        duration = entry.get('duration')
        thumbnails = entry.get('thumbnails') or []
        thumbnail = entry.get('thumbnail') or (thumbnails[-1].get('url') if thumbnails else '') or ''
        results.append({
            'url': url,
            'title': str(entry.get('title') or 'Untitled')[:200],
            'channel': str(entry.get('channel') or entry.get('uploader') or '')[:100],
            'duration': duration,
            'thumbnail': thumbnail if thumbnail.startswith('https://') else '',
            'too_long': bool(duration and duration > MAX_DURATION_SECONDS),
        })
    return results


def download_remote_media(
    url: str,
    dest_dir: Path,
    *,
    meta: dict[str, Any] | None = None,
) -> tuple[Path, dict[str, Any]]:
    """SSRF-safe download via yt-dlp into dest_dir, enforcing size, duration, and dimension limits.

    When meta is already provided (e.g. from POST /projects/import-url), skip the
    duplicate yt-dlp metadata extraction call and run only a fast SSRF re-validation.
    """
    if isinstance(meta, dict) and meta.get('url') and meta.get('duration'):
        safe_url = validate_public_url(str(meta['url']), resolve_dns=True)
        meta = dict(meta)
        meta['url'] = safe_url
    else:
        meta = inspect_remote_media(url)
    dest_dir.mkdir(parents=True, exist_ok=True)
    out_tpl = str(dest_dir / 'downloaded.%(ext)s')
    ff_dir = str(Path(media_env.ffmpeg_bin()).parent) if media_env.find_binary('ffmpeg') else None

    limit = max_upload_bytes()
    # A long stream at 1080p passes the size cap, so take 720p above 40 minutes.
    long_video = (meta.get('duration') or 0) > 40 * 60
    video_format = YTDLP_FORMAT.replace('height<=1080', 'height<=720') if long_video else YTDLP_FORMAT
    cmd = _yt_dlp_base_cmd() + [
        '--no-playlist',
        '--no-warnings',
        '--no-mtime',
        '--socket-timeout', '15',
        '--concurrent-fragments', '8',
        '--retries', '3',
        '--fragment-retries', '3',
        '--extractor-retries', '2',
        '--max-filesize', f'{limit}',
        '-f', video_format,
        '--merge-output-format', 'mp4',
        '-o', out_tpl,
    ]
    if ff_dir:
        cmd += ['--ffmpeg-location', ff_dir]
    cmd.append(meta['url'])

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or 'Download failed').strip()
        raise ValueError(f'URL download failed: {err[:300]}')

    files = [p for p in dest_dir.glob('downloaded.*') if p.is_file() and not p.name.endswith('.part')]
    if not files:
        raise ValueError('Download completed but produced no media file')
    media_file = max(files, key=lambda p: p.stat().st_size)

    size = media_file.stat().st_size
    if size <= 0:
        raise ValueError('Downloaded file is empty')
    if size > limit:
        media_file.unlink(missing_ok=True)
        raise ValueError(f'Downloaded media exceeds {limit // (1024 * 1024)} MiB limit')

    probe = media_env.probe_media(media_file)
    if probe.get('available') and not probe.get('valid'):
        media_file.unlink(missing_ok=True)
        raise ValueError('Downloaded file does not contain a valid video stream')
    if probe.get('duration') and probe['duration'] > MAX_DURATION_SECONDS:
        media_file.unlink(missing_ok=True)
        raise ValueError(f'Media duration exceeds {MAX_DURATION_SECONDS // 3600}-hour limit')
    w, h = probe.get('width') or 0, probe.get('height') or 0
    if w > MAX_VIDEO_DIMENSION or h > MAX_VIDEO_DIMENSION:
        media_file.unlink(missing_ok=True)
        raise ValueError(f'Media dimensions ({w}x{h}) exceed {MAX_VIDEO_DIMENSION}px limit')

    meta['probe'] = probe
    if probe.get('duration'):
        meta['duration'] = probe['duration']
    return media_file, meta


def sanitize_words(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Ensure finite, non-empty, monotonic word timestamps (start < end)."""
    cleaned: list[dict[str, Any]] = []
    last_start = 0.0
    for w in raw_words:
        text = str(w.get('text', '')).strip()
        if not text:
            continue
        try:
            start = float(w['start'])
            end = float(w['end'])
        except (KeyError, TypeError, ValueError):
            continue
        if not (math.isfinite(start) and math.isfinite(end)):
            continue
        start = max(0.0, start)
        if start < last_start:
            start = last_start
        if end <= start:
            end = round(start + 0.04, 3)
        entry: dict[str, Any] = {
            'start': round(start, 3),
            'end': round(end, 3),
            'text': text[:500],
        }
        if 'prob' in w and isinstance(w['prob'], (int, float)) and math.isfinite(w['prob']):
            entry['prob'] = round(float(w['prob']), 4)
        cleaned.append(entry)
        last_start = entry['start']
    return cleaned


def _get_whisper_model(model_size: str, device: str, compute_type: str):
    key = (model_size, device, compute_type)
    if key in _WHISPER_CACHE:
        return _WHISPER_CACHE[key]
    from faster_whisper import WhisperModel
    mdir = media_env.configure_model_cache_env()
    model = WhisperModel(
        model_size,
        device=device,
        compute_type=compute_type,
        download_root=str(mdir / 'faster-whisper'),
    )
    _WHISPER_CACHE[key] = model
    return model


def _decode_audio_16k_mono(video_path: str):
    """Decode audio to 16kHz mono float32 numpy array via FFmpeg (avoids PyAV version issues)."""
    ff = media_env.find_binary('ffmpeg')
    if not ff:
        return video_path
    import numpy as np
    proc = subprocess.run(
        [
            ff, '-hide_banner', '-loglevel', 'error',
            '-i', str(video_path),
            '-vn', '-ac', '1', '-ar', '16000',
            '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1',
        ],
        capture_output=True, timeout=180,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise ValueError('Unable to decode audio track for transcription')
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


DEFAULT_CUDA_WHISPER_BATCH = 16
DEFAULT_WHISPER_LANGUAGE = 'en'
REPEAT_LOOP_MIN = 6   # a phrase repeated this many times in a row is a decoding loop
REPEAT_LOOP_KEEP = 3  # how many copies of a looped phrase to keep
REPEAT_MAX_PHRASE = 4  # longest phrase, in words, checked for loops


def resolve_whisper_language(requested: str | None) -> str | None:
    """Language code to pass to Whisper, or None to let Whisper detect it.

    Detection on short-form creator audio (accented English, code-switching) often
    picks the wrong language, which garbles the transcript. So an unset language uses
    CLIPPER_WHISPER_LANGUAGE (default English); 'auto' explicitly asks for detection.
    """
    lang = (requested or '').strip().lower()
    if not lang:
        lang = (os.environ.get('CLIPPER_WHISPER_LANGUAGE') or DEFAULT_WHISPER_LANGUAGE).strip().lower()
    return None if lang in ('', 'auto') else lang


def _norm_token(text: str) -> str:
    cleaned = ''.join(ch for ch in str(text).lower() if ch.isalnum())
    return cleaned or str(text).strip()


def collapse_repeats(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Cut Whisper decoding loops: a 1-4 word phrase repeated REPEAT_LOOP_MIN+ times in a
    row (e.g. "Who's that?" x11 over music) keeps only its first REPEAT_LOOP_KEEP copies.
    Ordinary repetition such as "no, no, no, no, no" is left alone."""
    keys = [_norm_token(w.get('text', '')) for w in words]
    out: list[dict[str, Any]] = []
    i = 0
    while i < len(words):
        loop = _loop_at(keys, i)
        if loop:
            n, reps = loop
            out.extend(words[i:i + REPEAT_LOOP_KEEP * n])
            i += reps * n
        else:
            out.append(words[i])
            i += 1
    return out


def _loop_at(keys: list[str], i: int) -> tuple[int, int] | None:
    """(phrase length, repeat count) of a decoding loop starting at keys[i], if any."""
    for n in range(1, REPEAT_MAX_PHRASE + 1):
        phrase = keys[i:i + n]
        if len(phrase) < n:
            return None
        reps = 1
        while keys[i + reps * n:i + (reps + 1) * n] == phrase:
            reps += 1
        if reps >= REPEAT_LOOP_MIN:
            return n, reps
    return None


def _whisper_batch_size(device: str) -> int:
    """Batch size for faster-whisper's batched pipeline; 0 means sequential decoding.

    Batching runs many VAD chunks through the GPU at once and is several times faster
    on CUDA. CPU stays sequential unless CLIPPER_WHISPER_BATCH asks otherwise.
    """
    raw = (os.environ.get('CLIPPER_WHISPER_BATCH') or '').strip()
    if raw:
        try:
            return max(0, int(raw))
        except ValueError:
            pass
    return DEFAULT_CUDA_WHISPER_BATCH if device == 'cuda' else 0


def _collect_words(segments_gen) -> list[dict[str, Any]]:
    raw_words: list[dict[str, Any]] = []
    for seg in segments_gen:
        seg_words = getattr(seg, 'words', None) or []
        if seg_words:
            for w in seg_words:
                raw_words.append({
                    'start': float(w.start),
                    'end': float(w.end),
                    'text': str(w.word),
                    'prob': float(getattr(w, 'probability', 1.0)),
                })
        elif getattr(seg, 'text', '').strip():
            raw_words.append({
                'start': float(seg.start),
                'end': float(seg.end),
                'text': str(seg.text).strip(),
            })
    return raw_words


_MISSING_LIBRARY_MARKERS = (
    'cannot be loaded',
    'could not load library',
    'could not locate',
    'cannot open shared object file',
    'error loading',
)


def _is_missing_library_error(message: str) -> bool:
    """True for errors that mean a GPU library (cuBLAS, cuDNN) is missing or will not load."""
    text = (message or '').lower()
    if any(marker in text for marker in _MISSING_LIBRARY_MARKERS):
        return True
    return ('.dll' in text or '.so' in text) and 'not found' in text


def _run_whisper(video_path: str, model_size: str, device: str, compute_type: str, language: str | None):
    t0 = time.perf_counter()
    model = _get_whisper_model(model_size, device, compute_type)
    audio_input = _decode_audio_16k_mono(video_path)
    kwargs: dict[str, Any] = {'word_timestamps': True, 'vad_filter': True}
    if language and language.lower() != 'auto':
        kwargs['language'] = language.lower()

    batch_size = _whisper_batch_size(device)
    batched_error: str | None = None
    raw_words: list[dict[str, Any]] | None = None
    info = None
    if batch_size > 0:
        try:
            from faster_whisper import BatchedInferencePipeline
            pipeline = BatchedInferencePipeline(model=model)
            segments_gen, info = pipeline.transcribe(audio_input, batch_size=batch_size, **kwargs)
            # Segments are generated lazily, so decoding errors surface while collecting.
            raw_words = _collect_words(segments_gen)
        except Exception as exc:
            batched_error = str(exc)[:240]
            if _is_missing_library_error(batched_error):
                # Retrying on the same device cannot load the library either, and CTranslate2
                # can hang on that second call, so let the caller fall back to the CPU.
                raise RuntimeError(f'Whisper cannot run on {device}: {batched_error}') from exc
            LOG.warning('Batched Whisper failed on %s (%s); retrying sequentially', device, batched_error)
            raw_words = None
            batch_size = 0
    if raw_words is None:
        segments_gen, info = model.transcribe(audio_input, **kwargs)
        raw_words = _collect_words(segments_gen)
    elapsed = round(time.perf_counter() - t0, 3)
    words = sanitize_words(collapse_repeats(raw_words))
    meta = {
        'engine': 'faster-whisper',
        'model': model_size,
        'device': device,
        'compute_type': compute_type,
        'language': getattr(info, 'language', language or 'unknown'),
        'language_probability': round(float(getattr(info, 'language_probability', 0.0)), 4),
        'duration_s': round(float(getattr(info, 'duration', 0.0)), 3),
        'elapsed_s': elapsed,
        'word_count': len(words),
        'batch_size': batch_size,
    }
    if batched_error:
        meta['batched_error'] = batched_error
    return words, meta


def transcribe_video(
    video_path: str | Path,
    *,
    model_size: str | None = None,
    language: str | None = None,
    device: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Transcribe a local video with Faster-Whisper using RTX 5070 CUDA float16 + clean CPU int8 fallback."""
    try:
        import faster_whisper  # noqa: F401
    except ImportError as exc:
        raise RuntimeError(
            'Speech-to-text is not installed (faster-whisper). Re-run the CLIPEX setup, '
            'or run: pip install faster-whisper'
        ) from exc
    media_env.configure_cuda_dlls()
    media_env.configure_model_cache_env()

    size = (model_size or os.environ.get('CLIPPER_WHISPER_MODEL') or 'small').strip()
    language = resolve_whisper_language(language)
    forced_device = (device or os.environ.get('CLIPPER_WHISPER_DEVICE') or 'auto').strip().lower()

    caps = media_env.capabilities()
    can_cuda = bool(caps.get('cuda', {}).get('available'))

    if forced_device == 'cpu' or not can_cuda:
        return _run_whisper(str(video_path), size, 'cpu', 'int8', language)

    # A GPU without cuBLAS fails the first call and can hang the next, so check before touching it.
    libs_ok, cuda_error = media_env.cuda_whisper_libs()
    if libs_ok:
        # Try RTX 5070 CUDA float16 first under GPU_LOCK, falling back cleanly to CPU int8 on any CUDA/cuDNN error
        try:
            with media_env.GPU_LOCK:
                return _run_whisper(str(video_path), size, 'cuda', 'float16', language)
        except Exception as exc:
            cuda_error = str(exc)
    LOG.warning('Transcribing on the CPU instead of the GPU: %s', (cuda_error or '')[:240])

    words, meta = _run_whisper(str(video_path), size, 'cpu', 'int8', language)
    meta['fallback_from_cuda'] = True
    meta['cuda_error'] = cuda_error[:240] if cuda_error else None
    return words, meta
