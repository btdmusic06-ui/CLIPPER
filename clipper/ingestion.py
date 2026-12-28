"""Engine 1 — SSRF-safe URL ingestion (yt-dlp via TwistClip DownloadGuard) and Faster-Whisper transcription."""
from __future__ import annotations

import atexit
import importlib.util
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

from clipper import media_env, net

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
    'bv*[height<=1080][vcodec^=avc1]+ba/'
    'b[height<=1080]/'
    'bv*[height<=1080]+ba/b'
)
DOWNLOAD_TIMEOUT_S = 3600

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


class MediaPolicyError(UnsafeURLError):
    """Kept for backwards compatibility with callers handling URL policy errors."""


class SourceUnavailable(ValueError):
    """Raised when yt-dlp is missing or a remote link could not be fetched."""

    def __init__(self, message: str, *, code: str = 'download_failed', detail: str = '') -> None:
        super().__init__(message)
        self.code = code
        self.detail = detail


# Kept for backwards compatibility with modules that still import these strings.
YOUTUBE_MEDIA_DISABLED = (
    'YouTube video links and scraped search are disabled. Upload a video file you own or are authorized to edit.'
)
TWITCH_MEDIA_DISABLED = (
    'Twitch watch pages and playback media are not direct file imports. Download your own VOD in Video Producer, then upload it.'
)
KICK_MEDIA_DISABLED = (
    'KICK watch pages and playback media are not direct file imports. Download your own VOD in Creator Dashboard, then upload it.'
)
TIKTOK_MEDIA_DISABLED = (
    'TikTok watch pages and playback media cannot be imported. Save your own rights-cleared original through TikTok, then upload the file.'
)
DIRECT_MEDIA_ONLY = (
    'Could not fetch that video link. Check that it is a public video URL or upload a local file.'
)
DIRECT_IMPORT_KIND = 'direct-video-file'


def _is_ip_blocked(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return not net.is_public_address(str(ip_obj))


def validate_public_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate an HTTP/HTTPS URL and block loopback, private, link-local, NAT64, and metadata IPs."""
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
    if any(c in host for c in ('%', '\\')):
        raise UnsafeURLError('Invalid media hostname')
    if host in _BLOCKED_EXACT_HOSTS or any(host.endswith(suf) for suf in _BLOCKED_HOST_SUFFIXES):
        raise UnsafeURLError(f'Blocked internal or loopback host: {host}')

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
            ip_str = info[4][0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError as exc:
                raise UnsafeURLError(f'Invalid resolved IP: {ip_str}') from exc
            if _is_ip_blocked(ip_obj):
                raise UnsafeURLError(f'Hostname resolved to blocked IP range: {ip_str}')

    return cleaned


def validate_media_url(url: str, *, resolve_dns: bool = False) -> str:
    """Validate that a media link is a public http/https URL (YouTube and other sites allowed)."""
    return validate_public_url(url, resolve_dns=resolve_dns)


def validate_saved_source(request_data: dict[str, Any]) -> None:
    """Ensure a queued/retried project's saved source URL is still a public http/https URL."""
    meta = request_data.get('source_meta')
    meta = meta if isinstance(meta, dict) else {}
    url = request_data.get('source_url') or meta.get('url')
    if url:
        validate_public_url(str(url), resolve_dns=False)


# ---------------------------------------------------------------------------
# yt-dlp discovery, env isolation, and streaming runner (ported from TwistClip)
# ---------------------------------------------------------------------------

_CHILD_ENV_DROP = frozenset(
    {
        'PYTHONHOME',
        'PYTHONPATH',
        'PYTHONSTARTUP',
        'PYTHONUSERBASE',
        'PYTHONEXECUTABLE',
        '__PYVENV_LAUNCHER__',
    }
)


def child_env(extra: dict[str, str] | None = None) -> dict[str, str]:
    """Build a clean environment for child tools like yt-dlp.

    Drops PyInstaller ``_PYI_*``/``_MEIPASS`` and virtualenv ``PYTHON*`` keys so
    a frozen ``yt-dlp.exe`` does not fail with ``No module named '_socket'``.
    """
    env = {
        key: value
        for key, value in os.environ.items()
        if key not in _CHILD_ENV_DROP
        and not key.upper().startswith(('_PYI', '_MEIPASS'))
    }
    env.setdefault('PYTHONIOENCODING', 'utf-8')
    if extra:
        env.update(extra)
    return env


def find_ytdlp() -> str | None:
    for var in ('CLIPPER_YTDLP', 'TWISTCLIP_YTDLP'):
        env = os.environ.get(var)
        if env and Path(env).is_file():
            return env
    found = media_env.yt_dlp_bin() or shutil.which('yt-dlp')
    if found:
        return found
    exe = 'yt-dlp.exe' if os.name == 'nt' else 'yt-dlp'
    root = Path(__file__).resolve().parent.parent
    for candidate in (
        root / 'tools' / 'yt-dlp' / exe,
        root / 'tools' / exe,
        root / 'bin' / exe,
    ):
        if candidate.is_file():
            return str(candidate)
    return None


def _has_yt_dlp_module() -> bool:
    if getattr(sys, 'frozen', False):
        return False
    try:
        return importlib.util.find_spec('yt_dlp') is not None
    except (ImportError, ValueError):
        return False


def ytdlp_command() -> list[str] | None:
    """Command prefix for yt-dlp, preferring the pip module when present."""
    if _has_yt_dlp_module():
        return [sys.executable, '-m', 'yt_dlp']
    binary = find_ytdlp()
    return [binary] if binary else None


def ytdlp_available() -> bool:
    return ytdlp_command() is not None


def ytdlp_location() -> str | None:
    command = ytdlp_command()
    if not command:
        return None
    if len(command) == 3 and command[1] == '-m':
        return f'{command[0]} -m {command[2]}'
    return command[0]


def _js_runtime_args() -> list[str]:
    # YouTube answers 403 or misses formats unless yt-dlp can run its JavaScript
    # challenge solver. Prefer Deno (system PATH or venv-installed), otherwise
    # use Node with ejs:github.
    if shutil.which('deno'):
        return ['--js-runtimes', 'deno']
    venv_deno = media_env.find_binary('deno')
    if venv_deno:
        return ['--js-runtimes', f'deno:{venv_deno}']
    if shutil.which('node'):
        return ['--js-runtimes', 'node', '--remote-components', 'ejs:github']
    venv_node = media_env.find_binary('node')
    if venv_node:
        return ['--js-runtimes', f'node:{venv_node}', '--remote-components', 'ejs:github']
    return []


def _yt_dlp_base_cmd() -> list[str]:
    command = ytdlp_command()
    if not command:
        command = [sys.executable, '-m', 'yt_dlp']
    return [*command, *_js_runtime_args()]


_BROKEN_PATTERNS = (
    r'requested format is not available',
    r'only images are available',
    r'unable to extract',
    r'nsig',
    r'signature extraction',
    r'http error 403',
    r'player response',
)


def _is_broken(stderr: str) -> bool:
    return any(re.search(p, stderr, re.I) for p in _BROKEN_PATTERNS)


def _is_bootstrap_failure(text: str) -> bool:
    return bool(
        re.search(r'pyi_rth_|\[PYI-\d+:ERROR\]', text)
        or re.search(r"No module named '_socket'", text)
    )


def _failure_line(tail: list[str], code: int) -> str:
    for line in reversed(tail):
        text = line.strip()
        if text and not text.startswith('[PYI-'):
            return text
    return tail[-1] if tail else f'yt-dlp exited with {code}'


def _raise_if_blocked(guard: net.DownloadGuard) -> None:
    if guard.blocked:
        raise UnsafeURLError('That link leads to a private network, so the download was stopped.')


def _is_standalone_binary(prefix: list[str]) -> bool:
    return len(prefix) == 1


def _try_update_nightly(prefix: list[str], env: dict[str, str]) -> None:
    if not _is_standalone_binary(prefix):
        return
    try:
        subprocess.run(
            [*prefix, '--update-to', 'nightly'],
            capture_output=True,
            timeout=180,
            env=env,
        )
    except (OSError, subprocess.TimeoutExpired):
        pass


def _run_download_stream(
    argv: list[str],
    timeout_s: int,
    on_progress: Any = None,
    env: dict[str, str] | None = None,
) -> tuple[int, list[str]]:
    """Run yt-dlp while streaming output and reporting download progress."""
    tail: list[str] = []
    try:
        proc = subprocess.Popen(
            argv,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding='utf-8',
            errors='replace',
            bufsize=1,
            env=env if env is not None else child_env(),
        )
    except FileNotFoundError as exc:
        return 127, [str(exc)]
    deadline = time.monotonic() + timeout_s
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            line = line.rstrip('\r\n')
            if not line:
                continue
            tail.append(line)
            if len(tail) > 40:
                tail.pop(0)
            match = re.search(r'\[download\]\s+(\d+(?:\.\d+)?)%', line)
            if match and on_progress is not None:
                try:
                    pct = float(match.group(1)) / 100.0
                    on_progress(pct, f'Downloading {match.group(1)}%')
                except Exception:  # noqa: BLE001
                    pass
            if time.monotonic() > deadline:
                proc.kill()
                return -1, tail + ['download timed out']
        proc.wait(timeout=max(1, deadline - time.monotonic()))
    except subprocess.TimeoutExpired:
        proc.kill()
        return -1, tail + ['download timed out']
    return int(proc.returncode or 0), tail


def inspect_remote_media(url: str) -> dict[str, Any]:
    """Fetch metadata for a public video link via yt-dlp through DownloadGuard."""
    safe_url = validate_public_url(url, resolve_dns=True)
    command = ytdlp_command()
    if not command:
        raise SourceUnavailable(
            'URL import needs yt-dlp. Install yt-dlp or set CLIPPER_YTDLP to the binary.',
            code='ytdlp_missing',
        )
    js_args = _js_runtime_args()
    guard = net.DownloadGuard()
    env = child_env()

    def _argv(prefix: list[str]) -> list[str]:
        return [
            *prefix,
            *js_args,
            '--ignore-config',
            '--no-playlist',
            '--dump-single-json',
            '--no-warnings',
            '--socket-timeout', '20',
            *guard.args,
            safe_url,
        ]

    def _run(prefix: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            _argv(prefix),
            capture_output=True,
            text=True,
            encoding='utf-8',
            errors='replace',
            timeout=60,
            env=guard.env(env),
        )

    guard.start()
    try:
        proc = _run(command)
        combined = f'{proc.stderr or ""}\n{proc.stdout or ""}'
        if proc.returncode != 0 and _is_bootstrap_failure(combined):
            module_cmd = [sys.executable, '-m', 'yt_dlp'] if _has_yt_dlp_module() else None
            if module_cmd and command != module_cmd:
                proc = _run(module_cmd)
                combined = f'{proc.stderr or ""}\n{proc.stdout or ""}'
        if proc.returncode != 0 and _is_broken(combined):
            _try_update_nightly(command, env)
            proc = _run(command)
            combined = f'{proc.stderr or ""}\n{proc.stdout or ""}'
        if proc.returncode != 0:
            _raise_if_blocked(guard)
            tail = [line.strip() for line in combined.splitlines() if line.strip()]
            message = _failure_line(tail[-20:], proc.returncode)
            raise SourceUnavailable(f'That link could not be fetched: {message}', code='inspect_failed')
    finally:
        guard.stop()

    try:
        info = json.loads(proc.stdout or '{}')
    except json.JSONDecodeError as exc:
        raise SourceUnavailable('Could not read metadata for that link.', code='inspect_failed') from exc

    urls_to_check: list[str] = []
    for key in ('webpage_url', 'url'):
        val = info.get(key)
        if isinstance(val, str) and val.startswith(('http://', 'https://')):
            urls_to_check.append(val)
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
    if filesize is not None and int(filesize) > limit and (duration or 0) <= 40 * 60:
        raise ValueError(f'Media file size exceeds {limit // (1024 * 1024)} MiB limit')

    return {
        'url': safe_url,
        'title': str(info.get('title') or '')[:200],
        'duration': duration,
        'width': info.get('width'),
        'height': info.get('height'),
        'extractor': info.get('extractor'),
        'is_live': bool(info.get('is_live')),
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

    guard = net.DownloadGuard()
    env = child_env()
    cmd = _yt_dlp_base_cmd() + [
        '--ignore-config', '--flat-playlist', '--dump-single-json', '--no-warnings',
        '--playlist-end', str(limit), '--socket-timeout', '20',
        *guard.args, target,
    ]
    guard.start()
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, encoding='utf-8', errors='replace',
            timeout=45, env=guard.env(env),
        )
    finally:
        guard.stop()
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
    max_height: int = 1080,
    part_ms: tuple[int, int] | None = None,
    on_progress: Any = None,
) -> tuple[Path, dict[str, Any]]:
    """Download a public video link with yt-dlp through DownloadGuard (ported from TwistClip)."""
    if isinstance(meta, dict) and meta.get('url') and meta.get('duration'):
        safe_url = validate_public_url(str(meta['url']), resolve_dns=True)
        meta = dict(meta)
        meta['url'] = safe_url
    else:
        meta = inspect_remote_media(url)

    command = ytdlp_command()
    if not command:
        raise SourceUnavailable(
            'URL import needs yt-dlp. Install yt-dlp or set CLIPPER_YTDLP to the binary.',
            code='ytdlp_missing',
        )

    dest_dir.mkdir(parents=True, exist_ok=True)
    out_tpl = str(dest_dir / 'downloaded.%(ext)s')
    ff_bin = media_env.find_binary('ffmpeg')
    ff_dir = str(Path(ff_bin).parent) if ff_bin else None
    js_args = _js_runtime_args()

    limit = max_upload_bytes()
    long_video = (meta.get('duration') or 0) > 40 * 60
    target_height = min(max_height, 720) if long_video else max_height
    video_format = (
        YTDLP_FORMAT.replace('height<=1080', f'height<={target_height}')
        if target_height != 1080
        else YTDLP_FORMAT
    )

    guard = net.DownloadGuard()
    env = child_env()

    def _argv(prefix: list[str]) -> list[str]:
        args = [
            *prefix,
            *js_args,
            '--ignore-config',
            '--no-playlist',
            '--progress',
            '--newline',
            '--no-warnings',
            '--socket-timeout', '15',
            '--concurrent-fragments', '8',
            '--retries', '3',
            '--fragment-retries', '3',
            '--extractor-retries', '2',
            '--max-filesize', f'{limit}',
            '-f', video_format,
            '--merge-output-format', 'mp4',
            '--recode-video', 'mp4',
            '-o', out_tpl,
        ]
        if ff_dir:
            args += ['--ffmpeg-location', ff_dir]
        if part_ms:
            args += ['--download-sections', f'*{part_ms[0] / 1000:.3f}-{part_ms[1] / 1000:.3f}']
        args += guard.args
        args.append(meta['url'])
        return args

    def _run_once(prefix: list[str] | None = None) -> tuple[int, list[str]]:
        argv = _argv(prefix or command)
        run_env = guard.env(env)
        if on_progress is not None:
            return _run_download_stream(argv, DOWNLOAD_TIMEOUT_S, on_progress, run_env)
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            encoding='utf-8',
            errors='replace',
            timeout=DOWNLOAD_TIMEOUT_S,
            env=run_env,
        )
        combined = f'{proc.stdout or ""}\n{proc.stderr or ""}'
        lines = [line.strip() for line in combined.splitlines() if line.strip()]
        return int(proc.returncode or 0), lines[-40:]

    guard.start()
    try:
        code, tail = _run_once()
        stderr = '\n'.join(tail)
        if code != 0 and _is_bootstrap_failure(stderr):
            module_cmd = [sys.executable, '-m', 'yt_dlp'] if _has_yt_dlp_module() else None
            if module_cmd and command != module_cmd:
                code, tail = _run_once(module_cmd)
                stderr = '\n'.join(tail)
            if code != 0 and _is_bootstrap_failure(stderr):
                raise SourceUnavailable(
                    'yt-dlp could not start on this computer. Install the yt-dlp Python package or update the yt-dlp binary.',
                    code='download_failed',
                    detail='\n'.join(tail[-8:]),
                )
        if code != 0 and _is_broken(stderr):
            _try_update_nightly(command, env)
            code, tail = _run_once()
            stderr = '\n'.join(tail)
        if code != 0:
            _raise_if_blocked(guard)
            message = _failure_line(tail, code)
            raise SourceUnavailable(
                f'That link could not be fetched: {message}',
                code='download_failed',
                detail='\n'.join(tail[-8:]),
            )
    except subprocess.TimeoutExpired as exc:
        raise SourceUnavailable(
            f'The download did not finish within {DOWNLOAD_TIMEOUT_S // 60} minutes.',
            code='download_timeout',
        ) from exc
    except FileNotFoundError as exc:
        raise SourceUnavailable(f'yt-dlp could not be started: {exc}', code='ytdlp_missing') from exc
    finally:
        guard.stop()

    mp4_files = [p for p in dest_dir.glob('downloaded.*.mp4') if p.is_file()]
    files = mp4_files or [
        p for p in dest_dir.glob('downloaded.*')
        if p.is_file() and not p.name.endswith(('.part', '.ytdl'))
    ]
    if not files:
        raise SourceUnavailable('yt-dlp reported success but produced no media file.', code='download_empty')
    media_file = max(files, key=lambda p: p.stat().st_size)

    size = media_file.stat().st_size
    if size <= 0:
        media_file.unlink(missing_ok=True)
        raise SourceUnavailable('Downloaded file is empty.', code='download_empty')
    if size > limit:
        media_file.unlink(missing_ok=True)
        raise ValueError(f'Downloaded media exceeds {limit // (1024 * 1024)} MiB limit')

    probe = media_env.probe_media(media_file, local_only=True)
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

    # Try RTX 5070 CUDA float16 first under GPU_LOCK, falling back cleanly to CPU int8 on any CUDA/cuDNN error
    cuda_error: str | None = None
    try:
        with media_env.GPU_LOCK:
            return _run_whisper(str(video_path), size, 'cuda', 'float16', language)
    except Exception as exc:
        cuda_error = str(exc)

    words, meta = _run_whisper(str(video_path), size, 'cpu', 'int8', language)
    meta['fallback_from_cuda'] = True
    meta['cuda_error'] = cuda_error[:240] if cuda_error else None
    return words, meta
