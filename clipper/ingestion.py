"""Engine 1 — direct video file ingestion and local Faster-Whisper transcription."""
from __future__ import annotations

import atexit
import errno
import http.client
import ipaddress
import json
import logging
import math
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlparse, urljoin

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
    return not net.is_public_address(str(ip_obj))


def validate_public_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate an HTTP/HTTPS URL and block loopback, private, link-local, and metadata IPs."""
    if not isinstance(url, str):
        raise UnsafeURLError('URL must be a string')
    cleaned = url.strip()
    if not cleaned or len(cleaned) > 2048:
        raise UnsafeURLError('URL is empty or exceeds maximum length')
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise UnsafeURLError('URL contains control characters')

    try:
        parsed = urlparse(cleaned)
        port = parsed.port
    except ValueError as exc:
        raise UnsafeURLError('Invalid media URL or port') from exc
    if parsed.scheme.lower() not in ('http', 'https'):
        raise UnsafeURLError('Only http and https URLs are allowed')
    if parsed.username is not None or parsed.password is not None:
        raise UnsafeURLError('URLs with embedded credentials are not allowed')
    host = (parsed.hostname or '').strip().lower().rstrip('.')
    if not host:
        raise UnsafeURLError('URL is missing a hostname')
    if any(c in host for c in ('%', chr(92))):
        raise UnsafeURLError('Invalid media hostname')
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
    'Only direct downloadable MP4, MOV, MKV or WebM video file links are supported. '
    'For a video webpage, upload a video file you own or are authorized to edit.'
)
DIRECT_IMPORT_KIND = 'direct-video-file'
MAX_REDIRECTS = 5
# Leave time for the bounded local probe and project enqueue before MCP's
# 120-second HTTP timeout. For large/slow transfers, upload the original file.
DOWNLOAD_TIMEOUT_S = 75.0
PROCESSING_HEADROOM = 512 * 1024 * 1024
DIRECT_IMPORT_CAPACITY = 1
_DIRECT_IMPORT_LOCK = threading.Lock()
_DIRECT_IMPORT_OWNERS: set[str] = set()


class DirectImportBusy(ValueError):
    """The bounded direct import capacity is occupied."""


class DirectImportSpace(ValueError):
    """The storage volume cannot safely stage and process this video."""


@contextmanager
def direct_import_admission(owner: str):
    # The supported engine runs one process. Do not occupy a worker waiting
    # for another transfer; keep the gate through verification AND enqueue.
    with _DIRECT_IMPORT_LOCK:
        if owner in _DIRECT_IMPORT_OWNERS:
            raise DirectImportBusy('You already have a direct video import running. Wait for it or upload a local file.')
        if len(_DIRECT_IMPORT_OWNERS) >= DIRECT_IMPORT_CAPACITY:
            raise DirectImportBusy('Direct video import is busy. Wait for it or upload a local file.')
        _DIRECT_IMPORT_OWNERS.add(owner)
    try:
        yield
    finally:
        with _DIRECT_IMPORT_LOCK:
            _DIRECT_IMPORT_OWNERS.discard(owner)


def require_direct_space(path: Path, staged: int = 0, incoming: int = 1) -> None:
    """Maintain space for the imminent write, source-sized processing and final reserve."""
    needed = PROCESSING_HEADROOM + incoming + 2 * (staged + incoming)
    try:
        free = shutil.disk_usage(path).free
    except OSError as exc:
        raise DirectImportSpace('Cannot check project data storage. Upload later after checking available space.') from exc
    if free < needed:
        raise DirectImportSpace('Not enough processing disk space. Free some space before importing.')


def _seconds_left(deadline: float) -> float:
    left = deadline - time.monotonic()
    if left <= 0:
        raise MediaPolicyError('Direct download timed out. Upload the original file instead.')
    return left


def _interrupt_socket(sock) -> None:
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


# This guard is scoped to media ingestion, NOT Google/YouTube's authorized
# OAuth, channel metadata or video upload APIs.
_YOUTUBE_DOMAINS = (
    'youtube.com', 'youtu.be', 'youtube-nocookie.com', 'googlevideo.com',
    'ytimg.com', 'yt.be', 'youtubekids.com', 'youtubeeducation.com',
    'youtube.googleapis.com', 'youtubei.googleapis.com',
    'youtubeembeddedplayer.googleapis.com',
)
# Do not call internal stream/playback APIs. The owner can export their own
# recording via the platform's official UI, then upload or use their own storage.
_TWITCH_DOMAINS = ('twitch.tv', 'ttvnw.net', 'jtvnw.net', 'twitchcdn.net')
_KICK_DOMAINS = ('kick.com', 'kickcdn.com', 'kickcdn.net')
_TIKTOK_DOMAINS = (
    'tiktok.com', 'tiktokv.com', 'tiktokv.us', 'tiktokv.eu', 'tiktokcdn.com',
    'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'tiktokcdn.net', 'musical.ly', 'muscdn.com',
)
_OTHER_PLATFORM_DOMAINS = (
    'instagram.com', 'cdninstagram.com', 'facebook.com', 'fb.watch', 'fbcdn.net',
    'vimeo.com', 'vimeocdn.com', 'x.com', 'twitter.com', 'twimg.com',
    'rumble.com', 'dailymotion.com', 'dai.ly', 'dmcdn.net', 'loom.com',
)
_ALLOWED_VIDEO_TYPES = frozenset({
    'video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska',
    'video/x-msvideo', 'video/avi', 'application/mp4',
    'application/octet-stream', 'binary/octet-stream',
})


class MediaPolicyError(UnsafeURLError):
    """A file link or an existing job is no longer permitted to download media."""


def _check_media_host(host: str) -> None:
    try:
        h = host.rstrip('.').encode('idna').decode('ascii').lower()
    except (UnicodeError, AttributeError) as exc:
        raise UnsafeURLError('Invalid media hostname') from exc
    # Match exact hosts and subdomains, including regional YouTube domains.
    if any(h == d or h.endswith('.' + d) for d in _YOUTUBE_DOMAINS) or any(label in {'youtube','youtube-nocookie','googlevideo','ytimg','youtubei','youtubekids'} for label in h.split('.')):
        raise MediaPolicyError(YOUTUBE_MEDIA_DISABLED)
    if any(h == d or h.endswith('.' + d) for d in _TWITCH_DOMAINS):
        raise MediaPolicyError(TWITCH_MEDIA_DISABLED)
    if any(h == d or h.endswith('.' + d) for d in _KICK_DOMAINS):
        raise MediaPolicyError(KICK_MEDIA_DISABLED)
    if any(h == d or h.endswith('.' + d) for d in _TIKTOK_DOMAINS):
        raise MediaPolicyError(TIKTOK_MEDIA_DISABLED)
    if any(h == d or h.endswith('.' + d) for d in _OTHER_PLATFORM_DOMAINS):
        raise MediaPolicyError(DIRECT_MEDIA_ONLY)


def validate_media_url(url: str, *, resolve_dns: bool = False) -> str:
    """Check policy BEFORE making any request, DNS lookup or redirect hop."""
    safe = validate_public_url(url, resolve_dns=False)
    parsed = urlparse(safe)
    _check_media_host(parsed.hostname or '')
    # Ambiguous host encodings and URL credentials must not become a second
    # interpretation of the destination in the HTTP client.
    if any(c in (parsed.hostname or '') for c in ('%', chr(92))):
        raise UnsafeURLError('Invalid media hostname')
    if resolve_dns:
        _resolve_media_target(safe)
    return safe


def _resolve_media_target(safe: str) -> tuple[str, int, str]:
    parsed = urlparse(safe)
    raw_host = parsed.hostname or ''
    host = raw_host.rstrip('.').encode('idna').decode('ascii')
    _check_media_host(host)
    try:
        port = parsed.port or (443 if parsed.scheme == 'https' else 80)
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM, flags=socket.AI_CANONNAME)
    except (OSError, ValueError, UnicodeError) as exc:
        raise UnsafeURLError('Media hostname or port could not be resolved') from exc
    if not infos:
        raise UnsafeURLError('Media hostname resolved to no addresses')
    addresses = []
    for _, _, _, canonical, sockaddr in infos:
        if canonical:
            _check_media_host(canonical)
        address = sockaddr[0]
        if _is_ip_blocked(ipaddress.ip_address(address)):
            raise UnsafeURLError('Media hostname resolved to a blocked IP range')
        addresses.append(address)
    return host, port, addresses[0]


def _pinned_connection(safe: str):
    """Pin the approved public address while retaining original TLS SNI and Host."""
    parsed = urlparse(safe)
    host, port, address = _resolve_media_target(safe)
    if parsed.scheme == 'https':
        conn = http.client.HTTPSConnection(host, port, timeout=15, context=ssl.create_default_context())
    else:
        conn = http.client.HTTPConnection(host, port, timeout=15)
    conn._create_connection = lambda _addr, timeout=None, source_address=None: socket.create_connection(
        (address, port), timeout, source_address,
    )
    return conn


def _open_direct_video(url: str, *, deadline: float, check_space: Any):
    """Return a live HTTP response. Do not fetch a rejected redirect destination."""
    current = validate_media_url(url)
    for _ in range(MAX_REDIRECTS + 1):
        _seconds_left(deadline)
        check_space()
        conn = _pinned_connection(current)
        resp = None
        timer = None
        try:
            # Close the connected socket at the absolute transfer deadline,
            # even if a server dribbles headers/body without going idle.
            if isinstance(conn, http.client.HTTPConnection):
                conn.timeout = min(15.0, _seconds_left(deadline))
                conn.connect()
                timer = threading.Timer(_seconds_left(deadline), _interrupt_socket, args=(conn.sock,))
                timer.daemon = True
                timer.start()
            _seconds_left(deadline)
            parsed = urlparse(current)
            target = parsed.path or '/'
            if parsed.params:
                target += ';' + parsed.params
            if parsed.query:
                target += '?' + parsed.query
            conn.request('GET', target, headers={
                'User-Agent': 'CLIPEX direct video file import',
                'Accept': 'video/*, application/octet-stream',
                'Accept-Encoding': 'identity',
                'Connection': 'close',
            })
            resp = conn.getresponse()
            _seconds_left(deadline)
            check_space()
            if resp.status in (301, 302, 303, 307, 308):
                location = resp.getheader('Location')
                if not location:
                    raise MediaPolicyError(DIRECT_MEDIA_ONLY)
                # Same validation is repeated for all redirects, including relative
                # URLs and destinations obtained from originally non-YouTube hosts.
                current = validate_media_url(urljoin(current, location))
                if timer is not None:
                    timer.cancel()
                resp.close()
                conn.close()
                continue
            if resp.status != 200:
                raise MediaPolicyError(DIRECT_MEDIA_ONLY)
            media_type = str(resp.getheader('Content-Type') or '').split(';', 1)[0].strip().lower()
            encoding = str(resp.getheader('Content-Encoding') or 'identity').strip().lower()
            if media_type not in _ALLOWED_VIDEO_TYPES or encoding != 'identity':
                raise MediaPolicyError(DIRECT_MEDIA_ONLY)
            # Do not trust a successful response declaring YouTube as the actual
            # content location, even when the original URL was a different host.
            content_location = resp.getheader('Content-Location')
            if content_location:
                validate_media_url(urljoin(current, content_location))
            return conn, resp, timer
        except BaseException:
            if timer is not None:
                timer.cancel()
            if resp is not None:
                resp.close()
            conn.close()
            raise
    raise MediaPolicyError('Media link exceeded the redirect limit. ' + DIRECT_MEDIA_ONLY)


def _video_file_extension(header: bytes) -> str:
    if len(header) >= 12 and header[4:8] in (b'ftyp', b'moov', b'mdat', b'wide'):
        return '.mp4'
    if header.startswith(bytes.fromhex('1A45DFA3')):
        return '.mkv'
    if header.startswith(b'RIFF') and header[8:12] == b'AVI ':
        return '.avi'
    raise MediaPolicyError(DIRECT_MEDIA_ONLY)


def download_remote_media(url: str, dest_dir: Path, *, meta: dict[str, Any] | None = None, on_progress: Any = None) -> tuple[Path, dict[str, Any]]:
    """Download only a direct, validated video response; never run a page extractor."""
    safe = validate_media_url(url)
    # Legacy cached metadata is NOT authority to fetch a different destination.
    if isinstance(meta, dict):
        for field in ('url', 'webpage_url', 'original_url', 'resolved_url'):
            if isinstance(meta.get(field), str) and meta[field].strip():
                validate_media_url(meta[field])
        if 'youtube' in str(meta.get('extractor') or '').lower():
            raise MediaPolicyError(YOUTUBE_MEDIA_DISABLED)
    limit = max_upload_bytes()
    dest_dir.mkdir(parents=True, exist_ok=True)
    require_direct_space(dest_dir)
    part = dest_dir / 'direct-video.part'
    final = None
    conn = None
    resp = None
    timer = None
    owns_part = False
    owns_final = False
    deadline = time.monotonic() + DOWNLOAD_TIMEOUT_S
    try:
        conn, resp, timer = _open_direct_video(safe, deadline=deadline, check_space=lambda: require_direct_space(dest_dir))
        length = resp.getheader('Content-Length')
        if length is not None:
            try:
                if int(length) <= 0 or int(length) > limit:
                    raise MediaPolicyError('Downloaded video exceeds the permitted file size or is empty.')
            except (TypeError, ValueError) as exc:
                if isinstance(exc, MediaPolicyError):
                    raise
                raise MediaPolicyError(DIRECT_MEDIA_ONLY) from exc
        if length is not None:
            require_direct_space(dest_dir, incoming=int(length))
        # read1 returns promptly after a socket read; retain the absolute
        # deadline and avoid unbounded buffering for unknown body sizes.
        read = getattr(resp, 'read1', resp.read)
        head = b''
        while len(head) < min(64, limit + 1):
            _seconds_left(deadline)
            chunk = read(min(64, limit + 1) - len(head))
            if not chunk:
                break
            head += chunk
        _seconds_left(deadline)
        ext = _video_file_extension(head)
        final = dest_dir / ('downloaded' + ext)
        if final.exists():
            raise ValueError('Destination already contains media')
        total = len(head)
        if total > limit:
            raise MediaPolicyError('Downloaded video exceeds the permitted file size.')
        require_direct_space(dest_dir, incoming=total)
        with part.open('xb') as f:
            owns_part = True
            f.write(head)
            require_direct_space(dest_dir, staged=total, incoming=0)
            while True:
                _seconds_left(deadline)
                # Recheck at every chunk, including while the size is unknown.
                require_direct_space(dest_dir, staged=total, incoming=0)
                chunk = read(min(1024 * 1024, limit - total + 1))
                _seconds_left(deadline)
                if not chunk:
                    break
                total += len(chunk)
                if total > limit:
                    raise MediaPolicyError('Downloaded video exceeds the permitted file size.')
                require_direct_space(dest_dir, staged=total-len(chunk), incoming=len(chunk))
                f.write(chunk)
                require_direct_space(dest_dir, staged=total, incoming=0)
                if on_progress and length is not None:
                    on_progress(min(1.0, total / int(length)), 'Downloading verified file')
        if length is not None and total != int(length):
            raise MediaPolicyError('The direct download was incomplete. Upload the original file instead.')
        # Stop the network deadline before probing a finished local file.
        _seconds_left(deadline)
        if timer is not None:
            timer.cancel()
            timer = None
        require_direct_space(dest_dir, staged=total, incoming=0)
        part.rename(final)
        owns_part = False
        owns_final = True
        probe = media_env.probe_media(final, local_only=True)
        if not probe.get('available') or not probe.get('valid') or not probe.get('duration'):
            raise MediaPolicyError('Could not verify a downloadable video file. ' + DIRECT_MEDIA_ONLY)
        if probe['duration'] > MAX_DURATION_SECONDS:
            raise MediaPolicyError(f'Media duration exceeds {MAX_DURATION_SECONDS // 3600}-hour limit')
        w, h = probe.get('width') or 0, probe.get('height') or 0
        if w <= 0 or h <= 0 or w > MAX_VIDEO_DIMENSION or h > MAX_VIDEO_DIMENSION:
            raise MediaPolicyError('Video dimensions are missing or exceed the supported limit.')
        return final, {
            'url': safe, 'duration': probe['duration'], 'width': w, 'height': h,
            'probe': probe, 'import_kind': DIRECT_IMPORT_KIND,
        }
    except (OSError, http.client.HTTPException, ssl.SSLError) as exc:
        if owns_final and final and final.is_file():
            final.unlink()
        if isinstance(exc, OSError) and exc.errno == errno.ENOSPC:
            raise DirectImportSpace('Not enough processing disk space. Free some space before importing.') from exc
        if time.monotonic() >= deadline:
            raise MediaPolicyError('Direct download timed out. Upload the original file instead.') from exc
        raise MediaPolicyError('Direct video download failed. ' + DIRECT_MEDIA_ONLY) from exc
    except Exception:
        if owns_final and final and final.is_file():
            final.unlink()
        raise
    finally:
        if timer is not None:
            timer.cancel()
        if resp is not None:
            resp.close()
        if conn is not None:
            conn.close()
        if owns_part:
            part.unlink(missing_ok=True)


def inspect_remote_media(url: str) -> dict[str, Any]:
    """Compatibility helper: inspect a local copy of a verified direct video file."""
    safe = validate_media_url(url)
    root = media_env.default_data_dir()
    with direct_import_admission('metadata-inspection'):
        root.mkdir(parents=True, exist_ok=True)
        require_direct_space(root)
        with tempfile.TemporaryDirectory(prefix='.direct-import-', dir=root) as tmp:
            _, meta = download_remote_media(safe, Path(tmp))
            return meta


def search_videos(query: str, source: str = 'youtube', limit: int = 8) -> list[dict[str, Any]]:
    """Scraped video search is disabled; official social publishing is unaffected."""
    raise MediaPolicyError(YOUTUBE_MEDIA_DISABLED if source == 'youtube' else DIRECT_MEDIA_ONLY)


def validate_saved_source(request_data: dict[str, Any]) -> None:
    """Pause unfinished legacy remote imports rather than processing/deleting them."""
    meta = request_data.get('source_meta')
    meta = meta if isinstance(meta, dict) else {}
    url = request_data.get('source_url') or meta.get('url')
    if not (url or meta.get('extractor') or meta.get('import_kind')):
        return  # ordinary local upload
    if url:
        validate_media_url(url)
    for key in ('url', 'webpage_url', 'original_url', 'resolved_url'):
        if isinstance(meta.get(key), str) and meta[key].strip():
            validate_media_url(meta[key])
    if 'youtube' in str(meta.get('extractor') or '').lower():
        raise MediaPolicyError(YOUTUBE_MEDIA_DISABLED)
    if meta.get('import_kind') != DIRECT_IMPORT_KIND:
        raise MediaPolicyError('This older link-import job needs a new source. ' + DIRECT_MEDIA_ONLY)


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


# Why the graphics card cannot be used in this process, once a CUDA library turns out to be missing.
_MISSING_CUDA_LIBRARY: str | None = None


def _is_missing_library(exc: Exception) -> bool:
    """True for CTranslate2's 'Library cublas64_12.dll is not found or cannot be loaded'."""
    return 'is not found or cannot be loaded' in str(exc)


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
            # A model that hit a missing library never answers again, so do not retry it.
            if _is_missing_library(exc):
                raise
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
    global _MISSING_CUDA_LIBRARY
    cuda_error = _MISSING_CUDA_LIBRARY
    if cuda_error is None:
        try:
            with media_env.GPU_LOCK:
                return _run_whisper(str(video_path), size, 'cuda', 'float16', language)
        except Exception as exc:
            cuda_error = str(exc)
            if _is_missing_library(exc):
                _MISSING_CUDA_LIBRARY = cuda_error
                _WHISPER_CACHE.pop((size, 'cuda', 'float16'), None)
                LOG.warning('Transcribing on the CPU, which is slower: %s', cuda_error)

    words, meta = _run_whisper(str(video_path), size, 'cpu', 'int8', language)
    meta['fallback_from_cuda'] = True
    meta['cuda_error'] = cuda_error[:240] if cuda_error else None
    return words, meta
