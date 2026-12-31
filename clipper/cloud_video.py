"""Opt-in desktop-only Premium Video provider (Higgsfield API BYOK).

Keys are per local CLIPEX account, encrypted with Windows current-user DPAPI
using an isolated video-vault entropy domain. Never falls back to owner keys,
environment credentials, or automatic paid requests.

Official API reference: https://docs.higgsfield.ai
Base URL: https://api.higgsfield.ai
Auth header: Authorization: Key <HF_API_KEY_ID>:<HF_API_KEY_SECRET>
"""
from __future__ import annotations

import hashlib
import http.client
import ipaddress
import json
import re
import shutil
import socket
import sqlite3
import ssl
import threading
import time
import urllib.parse
import uuid
from contextlib import closing
from pathlib import Path
from typing import Any

from clipper import cloud_script

PROVIDER_ID = 'higgsfield'
PROVIDER_LABEL = 'Higgsfield API (Premium Video)'
HIGGSFIELD_HOST = 'api.higgsfield.ai'
HIGGSFIELD_DOCS_URL = 'https://docs.higgsfield.ai'
HIGGSFIELD_PRICING_URL = 'https://higgsfield.ai/api-pricing'
DPAPI_DOMAIN = 'CLIPEX cloud video key v1'
MASKED_KEY = '••••••••••••'

MAX_PROMPT_CHARS = 1500
MAX_COST_CAP_USD = 25.0
MAX_REPLY_BYTES = 2 * 1024 * 1024
MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024
MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024
REQUEST_TIMEOUT = 30
DOWNLOAD_TIMEOUT = 120

# A paid request is written down before it is sent. SUBMIT_TIMEOUT is longer than all of its
# network steps together, so an older 'submitting' row was cut off by a crash.
SUBMIT_TIMEOUT = 300
DUPLICATE_WINDOW = 15
POLL_RETRY_AFTER = 10
POLL_GIVE_UP = 24 * 3600
UNCERTAIN = ('Higgsfield did not confirm this request, so it may have been billed. Check your Higgsfield usage '
             'first. To send the same request again, delete this entry.')
_polling: dict[str, str] = {}  # job ID -> owner
_polling_lock = threading.Condition()

_REQUEST_ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$')
_JOB_ID = re.compile(r'^[a-f0-9]{32}$')

# Strict allowlist of HTTPS CDN host suffixes used for Higgsfield presigned
# uploads and rendered video downloads. Never accept arbitrary hosts or IPs.
_ALLOWED_ASSET_HOST_SUFFIXES = (
    'higgsfield.ai',
    'higgsfield.cloud',
    'cloudfront.net',
    'r2.cloudflarestorage.com',
    's3.amazonaws.com',
    'storage.googleapis.com',
)

# Official documented Higgsfield API video endpoints and published regular
# per-second USD rates (estimates only; actual billing is metered by Higgsfield
# against the customer's prepaid API balance).
HIGGSFIELD_MODELS: dict[str, dict[str, Any]] = {
    'alibaba/happy-wan/text-to-video': {
        'id': 'alibaba/happy-wan/text-to-video',
        'label': 'Happy Wan (Text to Video)',
        'family': 'Wan',
        'mode': 'text_to_video',
        'requires_media_upload': False,
        'resolutions': ['480p', '720p', '1080p'],
        'default_resolution': '720p',
        'aspect_ratios': ['9:16', '16:9', '1:1'],
        'default_aspect_ratio': '9:16',
        'durations': [3, 5, 8, 10, 15],
        'default_duration': 5,
        'rates_per_sec_usd': {'480p': 0.05, '720p': 0.10, '1080p': 0.20},
        'pricing_source': 'Published regular Higgsfield API rate ($0.05/s at 480p, $0.10/s at 720p, $0.20/s at 1080p)',
    },
    'alibaba/wan-3.0-prime/text-to-video': {
        'id': 'alibaba/wan-3.0-prime/text-to-video',
        'label': 'Wan 3.0 Prime (Text to Video)',
        'family': 'Wan',
        'mode': 'text_to_video',
        'requires_media_upload': False,
        'resolutions': ['480p', '720p', '1080p'],
        'default_resolution': '720p',
        'aspect_ratios': ['9:16', '16:9', '1:1'],
        'default_aspect_ratio': '9:16',
        'durations': [3, 5, 8, 10, 15],
        'default_duration': 5,
        'rates_per_sec_usd': {'480p': 0.051, '720p': 0.105, '1080p': 0.210},
        'pricing_source': 'Published regular Higgsfield API rate ($0.051/s at 480p, $0.105/s at 720p, $0.210/s at 1080p)',
    },
    'kling-video/v4.0/text-to-video': {
        'id': 'kling-video/v4.0/text-to-video',
        'label': 'Kling 4.0 (Text to Video)',
        'family': 'Kling',
        'mode': 'text_to_video',
        'requires_media_upload': False,
        'resolutions': ['720p', '1080p'],
        'default_resolution': '720p',
        'aspect_ratios': ['9:16', '16:9', '1:1'],
        'default_aspect_ratio': '9:16',
        'durations': [3, 5, 10],
        'default_duration': 5,
        'rates_per_sec_usd': {'720p': 0.1257, '1080p': 0.1879},
        'pricing_source': 'Published regular Higgsfield API rate ($0.1257/s at 720p, $0.1879/s at 1080p)',
    },
    'bytedance/seedance-2.5/text-to-video': {
        'id': 'bytedance/seedance-2.5/text-to-video',
        'label': 'Seedance 2.5 (Text to Video)',
        'family': 'Seedance',
        'mode': 'text_to_video',
        'requires_media_upload': False,
        'resolutions': ['720p', '1080p'],
        'default_resolution': '720p',
        'aspect_ratios': ['9:16', '16:9', '1:1'],
        'default_aspect_ratio': '9:16',
        'durations': [4, 5, 8, 10],
        'default_duration': 5,
        'rates_per_sec_usd': {'720p': 0.2647, '1080p': 0.6518},
        'pricing_source': 'Published regular Higgsfield API rate ($0.2647/s at 720p, $0.6518/s at 1080p)',
    },
    'kling-video/v4.0/image-to-video': {
        'id': 'kling-video/v4.0/image-to-video',
        'label': 'Kling 4.0 (Image to Video)',
        'family': 'Kling',
        'mode': 'image_to_video',
        'requires_media_upload': True,
        'resolutions': ['720p', '1080p'],
        'default_resolution': '720p',
        'aspect_ratios': ['9:16', '16:9', '1:1'],
        'default_aspect_ratio': '9:16',
        'durations': [3, 5, 10],
        'default_duration': 5,
        'rates_per_sec_usd': {'720p': 0.1257, '1080p': 0.1879},
        'pricing_source': 'Published regular Higgsfield API rate ($0.1257/s at 720p, $0.1879/s at 1080p)',
    },
}


class VideoCloudError(cloud_script.CloudError):
    """Curated safe error for Premium Video provider operations.

    ``rejected``: the provider refused, so nothing was started or billed.
    ``transient``: asking again later may succeed.
    """

    def __init__(self, message: str, *, rejected: bool = False, transient: bool = False) -> None:
        super().__init__(message)
        self.rejected = rejected
        self.transient = transient


class DuplicateSubmission(VideoCloudError):
    """The same paid request is already on its way, or may already have been billed."""


def available() -> bool:
    return cloud_script.available()


def validate_higgsfield_key(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError('Enter your Higgsfield API key in KEY_ID:KEY_SECRET format.')
    key = value.strip()
    if not 16 <= len(key) <= 512 or any(not 33 <= ord(c) <= 126 for c in key):
        raise ValueError('Enter a single Higgsfield API key (KEY_ID:KEY_SECRET) without spaces or line breaks.')
    lower = key.lower()
    if (key.startswith(('eyJ', 'Bearer', 'Basic', 'Key', 'http:', 'https:', 'AIza', 'sk-', 'xai-', 'gsk_',
                        'ya29.', 'sess-', 'chatgpt-', 'codex-'))
            or 'sessionkey' in lower
            or 'oauth' in lower
            or re.fullmatch(r'[^.]+\.[^.]+\.[^.]+', key)):
        raise ValueError('Use a Higgsfield Console API key (KEY_ID:KEY_SECRET), not a subscription login token, OAuth token, text-provider key, or URL.')
    if key.count(':') != 1:
        raise ValueError('Higgsfield API keys must be formatted as KEY_ID:KEY_SECRET from the Higgsfield Console.')
    key_id, key_secret = key.split(':', 1)
    if len(key_id) < 6 or len(key_secret) < 8:
        raise ValueError('Both KEY_ID and KEY_SECRET are required from your Higgsfield Console.')
    return key


def model_spec(model_id: Any) -> dict[str, Any]:
    if not isinstance(model_id, str) or model_id not in HIGGSFIELD_MODELS:
        raise ValueError('Choose an official documented Higgsfield video model.')
    return HIGGSFIELD_MODELS[model_id]


def estimate_cost(model_id: Any, duration_s: Any, resolution: Any, aspect_ratio: Any = '9:16') -> dict[str, Any]:
    spec = model_spec(model_id)
    try:
        duration = int(duration_s)
    except (TypeError, ValueError):
        raise ValueError('Choose a supported video duration.') from None
    if duration not in spec['durations']:
        raise ValueError(f"Supported durations for {spec['label']}: {', '.join(str(d) + 's' for d in spec['durations'])}.")
    if not isinstance(resolution, str) or resolution not in spec['resolutions']:
        raise ValueError(f"Supported resolutions for {spec['label']}: {', '.join(spec['resolutions'])}.")
    if not isinstance(aspect_ratio, str) or aspect_ratio not in spec['aspect_ratios']:
        raise ValueError(f"Supported aspect ratios for {spec['label']}: {', '.join(spec['aspect_ratios'])}.")
    rate = float(spec['rates_per_sec_usd'][resolution])
    estimated = round(rate * duration, 4)
    return {
        'provider': PROVIDER_ID,
        'host': HIGGSFIELD_HOST,
        'model_id': spec['id'],
        'label': spec['label'],
        'mode': spec['mode'],
        'requires_media_upload': bool(spec['requires_media_upload']),
        'duration_s': duration,
        'resolution': resolution,
        'aspect_ratio': aspect_ratio,
        'rate_per_sec_usd': rate,
        'estimated_cost_usd': estimated,
        'pricing_source': spec['pricing_source'],
        'billing_notice': 'Estimate only based on published regular Higgsfield API rates. Actual charge is billed to your own Higgsfield prepaid API balance.',
    }


def _detect_image_content_type(data: bytes) -> str:
    if not data or len(data) > MAX_IMAGE_UPLOAD_BYTES:
        raise ValueError(f'Reference image must be between 1 byte and {MAX_IMAGE_UPLOAD_BYTES // (1024 * 1024)} MB.')
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if len(data) >= 12 and data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'image/webp'
    raise ValueError('Reference image must be a valid PNG, JPEG, or WebP file.')


def _connect(db_path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(db_path, timeout=10)
    c.execute('''CREATE TABLE IF NOT EXISTS native_cloud_video_keys (
        owner TEXT NOT NULL,
        provider TEXT NOT NULL,
        encrypted BLOB NOT NULL,
        revision TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(owner, provider)
    )''')
    c.execute('''CREATE TABLE IF NOT EXISTS native_cloud_video_jobs (
        id TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        provider TEXT NOT NULL,
        model_id TEXT NOT NULL,
        model_label TEXT NOT NULL,
        mode TEXT NOT NULL,
        prompt TEXT NOT NULL,
        duration_s INTEGER NOT NULL,
        resolution TEXT NOT NULL,
        aspect_ratio TEXT NOT NULL,
        estimated_cost_usd REAL NOT NULL,
        cost_cap_usd REAL NOT NULL,
        key_revision TEXT NOT NULL,
        request_id TEXT,
        status TEXT NOT NULL,
        error TEXT,
        local_video_path TEXT,
        editor_project_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    )''')
    if 'request_fingerprint' not in {row[1] for row in c.execute('PRAGMA table_info(native_cloud_video_jobs)')}:
        try:
            c.execute("ALTER TABLE native_cloud_video_jobs ADD COLUMN request_fingerprint TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError as exc:  # another connection added it first
            if 'duplicate column' not in str(exc).lower():
                raise
    return c


def catalog_models() -> list[dict[str, Any]]:
    out = []
    for spec in HIGGSFIELD_MODELS.values():
        default_rate = float(spec['rates_per_sec_usd'][spec['default_resolution']])
        out.append({
            'id': spec['id'],
            'label': spec['label'],
            'family': spec['family'],
            'mode': spec['mode'],
            'requires_media_upload': bool(spec['requires_media_upload']),
            'resolutions': list(spec['resolutions']),
            'default_resolution': spec['default_resolution'],
            'aspect_ratios': list(spec['aspect_ratios']),
            'default_aspect_ratio': spec['default_aspect_ratio'],
            'durations': list(spec['durations']),
            'default_duration': spec['default_duration'],
            'rates_per_sec_usd': dict(spec['rates_per_sec_usd']),
            'default_estimated_cost_usd': round(default_rate * spec['default_duration'], 4),
            'pricing_source': spec['pricing_source'],
        })
    return out


def status(db_path: Path | str, owner: str) -> dict[str, Any]:
    # Never decrypt, contact Higgsfield, or return raw key bytes/suffixes in status.
    with closing(_connect(db_path)) as c:
        row = c.execute(
            'SELECT updated_at FROM native_cloud_video_keys WHERE owner=? AND provider=?',
            (owner, PROVIDER_ID),
        ).fetchone()
    configured = row is not None
    return {
        'available': available(),
        'owner_scope': cloud_script.owner_scope(owner),
        'provider': PROVIDER_ID,
        'label': PROVIDER_LABEL,
        'host': HIGGSFIELD_HOST,
        'docs_url': HIGGSFIELD_DOCS_URL,
        'pricing_url': HIGGSFIELD_PRICING_URL,
        'configured': configured,
        'masked_key': MASKED_KEY if configured else '',
        'updated_at': int(row[0]) if row else None,
        'max_cost_cap_usd': MAX_COST_CAP_USD,
        'models': catalog_models(),
    }


def save_key(db_path: Path | str, owner: str, key: Any) -> dict[str, Any]:
    clean = validate_higgsfield_key(key)
    ciphertext = cloud_script.dpapi_protect(clean.encode('utf-8'), DPAPI_DOMAIN, owner, PROVIDER_ID)
    now = int(time.time())
    with closing(_connect(db_path)) as c, c:
        c.execute(
            'INSERT INTO native_cloud_video_keys(owner, provider, encrypted, revision, updated_at) VALUES(?,?,?,?,?) '
            'ON CONFLICT(owner, provider) DO UPDATE SET encrypted=excluded.encrypted, revision=excluded.revision, updated_at=excluded.updated_at',
            (owner, PROVIDER_ID, ciphertext, uuid.uuid4().hex, now),
        )
    return status(db_path, owner)


def remove_key(db_path: Path | str, owner: str) -> dict[str, Any]:
    with closing(_connect(db_path)) as c, c:
        c.execute('DELETE FROM native_cloud_video_keys WHERE owner=? AND provider=?', (owner, PROVIDER_ID))
    return status(db_path, owner)


def _revision_for(db_path: Path | str, owner: str) -> str:
    if not available():
        raise cloud_script.SecretStoreError('Windows protected storage is unavailable.')
    with closing(_connect(db_path)) as c:
        row = c.execute(
            'SELECT revision FROM native_cloud_video_keys WHERE owner=? AND provider=?',
            (owner, PROVIDER_ID),
        ).fetchone()
    if not row:
        raise VideoCloudError('Add your Higgsfield API key in AI Connections before generating Premium Video.')
    return str(row[0])


def _credential(db_path: Path | str, owner: str, revision: str) -> str:
    with closing(_connect(db_path)) as c:
        row = c.execute(
            'SELECT encrypted FROM native_cloud_video_keys WHERE owner=? AND provider=? AND revision=?',
            (owner, PROVIDER_ID, revision),
        ).fetchone()
    if not row:
        raise VideoCloudError('Your saved Higgsfield key was rotated or removed. Confirm a new request with the current key.')
    try:
        raw = cloud_script.dpapi_unprotect(bytes(row[0]), DPAPI_DOMAIN, owner, PROVIDER_ID).decode('utf-8')
        return validate_higgsfield_key(raw)
    except (ValueError, UnicodeError):
        raise cloud_script.SecretStoreError('The saved Higgsfield key is not usable. Replace it in AI Connections.') from None


def _is_valid_api_path(method: str, path: str) -> bool:
    if method == 'POST' and path == '/files/generate-upload-url':
        return True
    if method == 'POST' and path.startswith('/') and path[1:] in HIGGSFIELD_MODELS:
        return True
    m_status = re.fullmatch(r'/requests/([A-Za-z0-9][A-Za-z0-9_-]{7,127})/status', path)
    if method == 'GET' and m_status:
        return True
    m_cancel = re.fullmatch(r'/requests/([A-Za-z0-9][A-Za-z0-9_-]{7,127})/cancel', path)
    if method == 'POST' and m_cancel:
        return True
    return False


def _request_json(method: str, path: str, headers: dict[str, str], payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """One direct HTTPS request to api.higgsfield.ai; no redirects, no proxies, no arbitrary hosts."""
    if not _is_valid_api_path(method, path):
        raise VideoCloudError('Unsupported Higgsfield API request.')
    body: bytes | None = None
    req_headers = {'Accept': 'application/json', **headers}
    if payload is not None:
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        req_headers['Content-Type'] = 'application/json'
    deadline = time.monotonic() + REQUEST_TIMEOUT
    conn = http.client.HTTPSConnection(HIGGSFIELD_HOST, 443, timeout=15, context=ssl.create_default_context())
    conn.set_debuglevel(0)
    try:
        conn.request(method, path, body=body, headers=req_headers)
        response = conn.getresponse()
        code = response.status
        if code not in (200, 201, 202):
            if code in (401, 403):
                raise VideoCloudError('Higgsfield rejected the API key or permissions. Check your key in AI Connections.', rejected=True)
            if code == 402:
                raise VideoCloudError('Insufficient Higgsfield API balance. Top up your Higgsfield developer account.', rejected=True)
            if code == 429:
                raise VideoCloudError('Higgsfield rate or concurrency limit reached. No automatic retry was sent.', rejected=True, transient=True)
            if code in (400, 404, 422):
                raise VideoCloudError('Higgsfield rejected this video model or request parameters.', rejected=True)
            raise VideoCloudError('Higgsfield could not complete the request. Check provider status and balance; no retry was sent.', transient=True)
        chunks: list[bytes] = []
        size = 0
        while time.monotonic() < deadline:
            chunk = response.read1(min(65536, MAX_REPLY_BYTES + 1 - size))
            if not chunk:
                break
            chunks.append(chunk)
            size += len(chunk)
            if size > MAX_REPLY_BYTES:
                raise VideoCloudError('Higgsfield returned an oversized response.')
        else:
            raise VideoCloudError('Higgsfield request timed out. Check your account usage; no retry was sent.', transient=True)
        if not chunks:
            return {}
        parsed = json.loads(b''.join(chunks))
        if not isinstance(parsed, dict):
            raise VideoCloudError('Higgsfield returned an unsupported response payload.')
        return parsed
    except VideoCloudError:
        raise
    except (OSError, ValueError, http.client.HTTPException):
        raise VideoCloudError('Could not reach Higgsfield API. Check connection and account usage; no retry was sent.', transient=True) from None
    finally:
        conn.close()


def _resolve_public_ips(hostname: str) -> list[str]:
    try:
        infos = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
    except OSError:
        raise VideoCloudError('Could not resolve remote media host.', transient=True) from None
    ips: list[str] = []
    for info in infos:
        addr = info[4][0]
        ip_obj = ipaddress.ip_address(addr)
        if not ip_obj.is_global:
            raise VideoCloudError('Refused non-public network address for remote media transfer.')
        ips.append(addr)
    if not ips:
        raise VideoCloudError('Could not resolve remote media host.')
    return ips


def _validate_https_asset_url(url: Any) -> tuple[str, str]:
    """Validate an HTTPS CDN/presigned URL against SSRF, private IPs, and disallowed hosts."""
    if not isinstance(url, str) or len(url) > 4096:
        raise VideoCloudError('Provider returned an invalid media URL.')
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
        raise VideoCloudError('Provider media URL must be direct HTTPS without embedded credentials.')
    if parsed.port not in (None, 443):
        raise VideoCloudError('Provider media URL must use standard HTTPS port 443.')
    host = parsed.hostname.lower().rstrip('.')
    try:
        ipaddress.ip_address(host)
        raise VideoCloudError('Direct IP media URLs are not permitted.')
    except ValueError:
        pass
    if not any(host == suffix or host.endswith('.' + suffix) for suffix in _ALLOWED_ASSET_HOST_SUFFIXES):
        raise VideoCloudError('Provider media URL host is not on the allowed Higgsfield CDN list.')
    _resolve_public_ips(host)
    target_path = parsed.path or '/'
    if parsed.query:
        target_path = f'{target_path}?{parsed.query}'
    return host, target_path


def _upload_headers(raw: Any, content_type: str, size: int) -> dict[str, str]:
    headers = {'Content-Type': content_type, 'Content-Length': str(size)}
    invalid = 'Unsupported or invalid Higgsfield upload headers.'
    if not isinstance(raw, dict):
        raise VideoCloudError(invalid)
    seen = set()
    for name, value in raw.items():
        if not isinstance(name, str) or not isinstance(value, str) or not re.fullmatch(r'[!-~][ -~]{0,8191}', value):
            raise VideoCloudError(invalid)
        field = name.lower()
        if field in seen:
            raise VideoCloudError(invalid)
        seen.add(field)
        if field == 'x-amz-tagging':
            headers[field] = value
        elif field not in ('content-type', 'content-length') or headers[field.title()] != value:
            raise VideoCloudError(invalid)
    return headers


def _upload_asset(url: str, content_type: str, data: bytes, upload_headers: Any) -> None:
    """Upload customer reference image to a validated presigned HTTPS URL without API auth headers."""
    host, target_path = _validate_https_asset_url(url)
    headers = _upload_headers(upload_headers, content_type, len(data))
    conn = http.client.HTTPSConnection(host, 443, timeout=30, context=ssl.create_default_context())
    conn.set_debuglevel(0)
    try:
        conn.request('PUT', target_path, body=data, headers=headers)
        response = conn.getresponse()
        if response.status not in (200, 201, 204):
            raise VideoCloudError('Could not upload the reference image to Higgsfield storage.')
    except VideoCloudError:
        raise
    except (OSError, http.client.HTTPException):
        raise VideoCloudError('Could not upload the reference image to Higgsfield storage.') from None
    finally:
        conn.close()


def _download_asset(url: str, dest: Path) -> int:
    """Download completed video from a validated HTTPS CDN URL without API auth headers or redirects."""
    host, target_path = _validate_https_asset_url(url)
    deadline = time.monotonic() + DOWNLOAD_TIMEOUT
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix('.part')
    conn = http.client.HTTPSConnection(host, 443, timeout=20, context=ssl.create_default_context())
    conn.set_debuglevel(0)
    size = 0
    try:
        conn.request('GET', target_path, headers={'Accept': 'video/mp4,application/octet-stream,*/*'})
        response = conn.getresponse()
        if response.status != 200:
            raise VideoCloudError('Could not download the finished video from Higgsfield storage.', transient=True)
        with tmp.open('wb') as fh:
            while time.monotonic() < deadline:
                chunk = response.read1(min(65536, MAX_DOWNLOAD_BYTES + 1 - size))
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    raise VideoCloudError('The finished video exceeded the local download size limit.')
                fh.write(chunk)
            else:
                raise VideoCloudError('Downloading the finished video timed out.', transient=True)
        if size < 16:
            raise VideoCloudError('Higgsfield returned an empty video file.')
        tmp.replace(dest)
        return size
    except VideoCloudError:
        tmp.unlink(missing_ok=True)
        raise
    except (OSError, http.client.HTTPException):
        tmp.unlink(missing_ok=True)
        raise VideoCloudError('Could not download the finished video from Higgsfield storage.', transient=True) from None
    finally:
        conn.close()


def _job_dir(root: Path | str, job_id: str) -> Path:
    if not _JOB_ID.fullmatch(job_id):
        raise KeyError('Invalid job id')
    return Path(root) / '_cloud_video_jobs' / job_id


# Internal states of a request without a provider answer, and how the UI sees them.
_PUBLIC_STATUS = {'submitting': 'queued', 'uncertain': 'failed'}


def _serialize_job(row: sqlite3.Row) -> dict[str, Any]:
    return {
        'id': row['id'],
        'provider': row['provider'],
        'model_id': row['model_id'],
        'model_label': row['model_label'],
        'mode': row['mode'],
        'prompt': row['prompt'],
        'duration_s': row['duration_s'],
        'resolution': row['resolution'],
        'aspect_ratio': row['aspect_ratio'],
        'estimated_cost_usd': row['estimated_cost_usd'],
        'cost_cap_usd': row['cost_cap_usd'],
        'request_id': row['request_id'] or '',
        'status': _PUBLIC_STATUS.get(row['status'], row['status']),
        'error': row['error'] or '',
        'has_media': bool(row['local_video_path'] and Path(row['local_video_path']).is_file()),
        'editor_project_id': row['editor_project_id'] or '',
        'created_at': row['created_at'],
        'updated_at': row['updated_at'],
    }


def _get_row(db_path: Path | str, job_id: str, owner: str) -> sqlite3.Row:
    if not _JOB_ID.fullmatch(job_id):
        raise KeyError('Job not found')
    with closing(_connect(db_path)) as c:
        c.row_factory = sqlite3.Row
        row = c.execute('SELECT * FROM native_cloud_video_jobs WHERE id=? AND owner=?', (job_id, owner)).fetchone()
    if not row:
        raise KeyError('Job not found')
    return row


def list_jobs(db_path: Path | str, owner: str, limit: int = 25) -> list[dict[str, Any]]:
    bounded = max(1, min(int(limit), 100))
    with closing(_connect(db_path)) as c:
        c.row_factory = sqlite3.Row
        rows = c.execute(
            'SELECT * FROM native_cloud_video_jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?',
            (owner, bounded),
        ).fetchall()
    return [_serialize_job(r) for r in rows]


def _contains_secret(obj: Any, key: str) -> bool:
    if not key:
        return False
    key_id, _, key_secret = key.partition(':')
    blob = json.dumps(obj, ensure_ascii=False)
    if key in blob or (key_secret and len(key_secret) >= 8 and key_secret in blob):
        return True
    return False


def _reserve_job(
    db_path: Path | str, owner: str, est: dict[str, Any], prompt: str, cap: float, revision: str, image: bytes | None,
) -> str:
    """Record a paid request before it is sent. Raises DuplicateSubmission instead of billing twice."""
    fingerprint = hashlib.sha256(json.dumps([
        est['model_id'], prompt, est['duration_s'], est['resolution'], est['aspect_ratio'],
        hashlib.sha256(image).hexdigest() if image else '',
    ]).encode('utf-8')).hexdigest()
    job_id = uuid.uuid4().hex
    now = int(time.time())
    with closing(_connect(db_path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        rows = c.execute(
            "SELECT status, created_at FROM native_cloud_video_jobs WHERE owner=? AND request_fingerprint=? "
            "AND status IN ('submitting', 'uncertain', 'queued', 'in_progress')",
            (owner, fingerprint),
        ).fetchall()
        for state, created_at in rows:
            if state == 'uncertain' or (state == 'submitting' and now - created_at > SUBMIT_TIMEOUT):
                raise DuplicateSubmission('An earlier identical request may have been billed. Check your Higgsfield usage, '
                                          'then delete that entry to send it again. Nothing was sent now.')
            if state == 'submitting' or now - created_at < DUPLICATE_WINDOW:
                raise DuplicateSubmission('This request was just sent. Nothing was sent twice.')
        c.execute(
            '''INSERT INTO native_cloud_video_jobs(
                id, owner, provider, model_id, model_label, mode, prompt,
                duration_s, resolution, aspect_ratio, estimated_cost_usd, cost_cap_usd,
                key_revision, request_id, status, error, local_video_path, editor_project_id,
                created_at, updated_at, request_fingerprint
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (
                job_id, owner, PROVIDER_ID, est['model_id'], est['label'], est['mode'], prompt,
                est['duration_s'], est['resolution'], est['aspect_ratio'], est['estimated_cost_usd'], round(cap, 4),
                revision, '', 'submitting', '', '', '', now, now, fingerprint,
            ),
        )
    return job_id


def _forget_reservation(db_path: Path | str, job_id: str, owner: str) -> None:
    with closing(_connect(db_path)) as c, c:
        c.execute("DELETE FROM native_cloud_video_jobs WHERE id=? AND owner=? AND status='submitting'", (job_id, owner))


def create_job(
    db_path: Path | str,
    root: Path | str,
    owner: str,
    *,
    model_id: Any,
    prompt: Any,
    duration_s: Any,
    resolution: Any,
    aspect_ratio: Any,
    consent: Any,
    max_estimated_cost_usd: Any,
    media_upload_consent: Any = False,
    reference_image: bytes | None = None,
) -> dict[str, Any]:
    if consent is not True:
        raise ValueError('Explicit per-generation confirmation is required before sending a paid video request.')
    if not isinstance(prompt, str) or not 4 <= len(prompt.strip()) <= MAX_PROMPT_CHARS:
        raise ValueError(f'Enter a video prompt between 4 and {MAX_PROMPT_CHARS} characters.')
    clean_prompt = prompt.strip()

    est = estimate_cost(model_id, duration_s, resolution, aspect_ratio)
    try:
        cap = float(max_estimated_cost_usd)
    except (TypeError, ValueError):
        raise ValueError('Set a valid per-generation USD cost cap before generating.') from None
    if not (0.0 < cap <= MAX_COST_CAP_USD):
        raise ValueError(f'Cost cap must be greater than $0 and at most ${MAX_COST_CAP_USD:.2f}.')
    if est['estimated_cost_usd'] > cap + 1e-9:
        raise ValueError(
            f"Estimated provider cost (${est['estimated_cost_usd']:.2f}) exceeds your cost cap (${cap:.2f})."
        )

    spec = HIGGSFIELD_MODELS[est['model_id']]
    if spec['requires_media_upload']:
        if media_upload_consent is not True:
            raise ValueError('Explicit consent is required before uploading your reference image to Higgsfield.')
        if not reference_image:
            raise ValueError('Attach a PNG, JPEG, or WebP reference image for Image to Video.')
        content_type = _detect_image_content_type(reference_image)
    else:
        content_type = ''

    revision = _revision_for(db_path, owner)
    key = _credential(db_path, owner, revision)
    auth_header = {'Authorization': f'Key {key}'}

    payload: dict[str, Any] = {
        'prompt': clean_prompt,
        'duration': est['duration_s'],
        'resolution': est['resolution'],
        'aspect_ratio': est['aspect_ratio'],
    }

    job_id = _reserve_job(db_path, owner, est, clean_prompt, cap, revision,
                          reference_image if spec['requires_media_upload'] else None)
    try:
        if spec['requires_media_upload'] and reference_image is not None:
            up_reply = _request_json('POST', '/files/generate-upload-url', auth_header, {'content_type': content_type})
            if _contains_secret(up_reply, key):
                raise VideoCloudError('Provider response could not be safely processed.')
            upload_url = up_reply.get('upload_url')
            public_url = up_reply.get('public_url')
            if not isinstance(upload_url, str) or not isinstance(public_url, str):
                raise VideoCloudError('Higgsfield did not return a valid image upload destination.')
            _validate_https_asset_url(public_url)
            _upload_asset(upload_url, content_type, reference_image, up_reply.get('upload_headers', {}))
            payload['image_url'] = public_url
    except Exception:
        _forget_reservation(db_path, job_id, owner)  # the paid request was never sent
        raise

    # From here on the provider may bill, so every outcome except a clear refusal stays on record.
    try:
        reply = _request_json('POST', '/' + est['model_id'], auth_header, payload)
        if _contains_secret(reply, key):
            raise VideoCloudError('Provider response could not be safely processed.')
        request_id = reply.get('request_id')
        if not isinstance(request_id, str) or not _REQUEST_ID.fullmatch(request_id):
            raise VideoCloudError('Higgsfield did not return a valid request ID.')
    except Exception as exc:
        if getattr(exc, 'rejected', False):
            _forget_reservation(db_path, job_id, owner)
        else:
            _update_job(db_path, job_id, owner, status='uncertain', error=UNCERTAIN)
        raise
    remote_status = str(reply.get('status') or 'queued').lower()
    if remote_status not in ('queued', 'in_progress'):
        remote_status = 'queued'
    return _update_job(db_path, job_id, owner, status=remote_status, request_id=request_id)


def _update_job(db_path: Path | str, job_id: str, owner: str, **fields: Any) -> dict[str, Any]:
    allowed = {'status', 'error', 'request_id', 'local_video_path', 'editor_project_id'}
    updates = {k: v for k, v in fields.items() if k in allowed}
    updates['updated_at'] = int(time.time())
    cols = ', '.join(f'{k}=?' for k in updates)
    vals = [*updates.values(), job_id, owner]
    with closing(_connect(db_path)) as c, c:
        c.execute(f'UPDATE native_cloud_video_jobs SET {cols} WHERE id=? AND owner=?', vals)
    return _serialize_job(_get_row(db_path, job_id, owner))


def _extract_video_url(reply: dict[str, Any]) -> str:
    video = reply.get('video')
    if isinstance(video, dict) and isinstance(video.get('url'), str):
        return video['url']
    videos = reply.get('videos')
    if isinstance(videos, list) and videos and isinstance(videos[0], dict) and isinstance(videos[0].get('url'), str):
        return videos[0]['url']
    raise VideoCloudError('Higgsfield marked the job completed but did not return a video URL.')


def poll_job(db_path: Path | str, root: Path | str, job_id: str, owner: str) -> dict[str, Any]:
    row = _get_row(db_path, job_id, owner)
    with _polling_lock:
        if job_id in _polling:  # an earlier poll is still downloading this video
            return _serialize_job(row)
        _polling[job_id] = owner
    try:
        return _poll_job(db_path, root, job_id, owner)
    finally:
        with _polling_lock:
            del _polling[job_id]
            _polling_lock.notify_all()


def _poll_job(db_path: Path | str, root: Path | str, job_id: str, owner: str) -> dict[str, Any]:
    row = _get_row(db_path, job_id, owner)
    current_status = row['status']
    now = time.time()
    if current_status in ('completed', 'failed', 'nsfw', 'canceled', 'uncertain'):
        return _serialize_job(row)
    if current_status == 'submitting':
        if now - row['created_at'] <= SUBMIT_TIMEOUT:
            return _serialize_job(row)
        return _update_job(db_path, job_id, owner, status='uncertain', error=UNCERTAIN)
    if row['error'] and now - row['updated_at'] < POLL_RETRY_AFTER:
        return _serialize_job(row)
    request_id = row['request_id'] or ''
    if not _REQUEST_ID.fullmatch(request_id):
        return _update_job(db_path, job_id, owner, status='failed', error='Missing provider request ID.')
    try:
        key = _credential(db_path, owner, row['key_revision'])
        # Always construct the status path against fixed api.higgsfield.ai from validated request_id.
        reply = _request_json('GET', f'/requests/{request_id}/status', {'Authorization': f'Key {key}'})
        if _contains_secret(reply, key):
            raise VideoCloudError('Provider response could not be safely processed.')
        state = str(reply.get('status') or '').lower()
        if state in ('queued', 'in_progress'):
            return _update_job(db_path, job_id, owner, status=state, error='')
        if state == 'completed':
            video_url = _extract_video_url(reply)
            out_file = _job_dir(root, job_id) / 'output.mp4'
            _download_asset(video_url, out_file)
            return _update_job(db_path, job_id, owner, status='completed', error='', local_video_path=str(out_file))
        if state == 'canceled':
            return _update_job(db_path, job_id, owner, status='canceled', error='Canceled at Higgsfield.')
        if state == 'nsfw':
            return _update_job(db_path, job_id, owner, status='nsfw', error='Higgsfield content moderation rejected this request (not billed).')
        if state == 'failed':
            return _update_job(db_path, job_id, owner, status='failed', error='Higgsfield reported a generation failure (not billed).')
        raise VideoCloudError('Higgsfield returned an unrecognized job status.')
    except VideoCloudError as exc:
        if exc.transient and now - row['created_at'] < POLL_GIVE_UP:
            # The video is paid for and may well be finished; keep asking.
            return _update_job(db_path, job_id, owner, error='Could not check Higgsfield. Trying again shortly.')
        return _update_job(db_path, job_id, owner, status='failed', error=str(exc))


def _refuse_while_submitting(row: sqlite3.Row) -> None:
    if row['status'] == 'submitting' and time.time() - row['created_at'] <= SUBMIT_TIMEOUT:
        raise VideoCloudError('This request is still being sent to Higgsfield. Try again in a moment.')


def cancel_job(db_path: Path | str, job_id: str, owner: str) -> dict[str, Any]:
    row = _get_row(db_path, job_id, owner)
    if row['status'] in ('completed', 'failed', 'nsfw', 'canceled', 'uncertain'):
        return _serialize_job(row)
    _refuse_while_submitting(row)
    request_id = row['request_id'] or ''
    if not _REQUEST_ID.fullmatch(request_id):
        return _update_job(db_path, job_id, owner, status='canceled', error='Canceled locally.')
    key = _credential(db_path, owner, row['key_revision'])
    # Always construct the cancel path against fixed api.higgsfield.ai from validated request_id.
    _request_json('POST', f'/requests/{request_id}/cancel', {'Authorization': f'Key {key}'})
    return _update_job(db_path, job_id, owner, status='canceled', error='Canceled by user.')


def resolve_job_media(db_path: Path | str, root: Path | str, job_id: str, owner: str) -> Path:
    row = _get_row(db_path, job_id, owner)
    if row['status'] != 'completed' or not row['local_video_path']:
        raise FileNotFoundError('Completed video media is not available.')
    target = Path(row['local_video_path']).resolve()
    expected_dir = _job_dir(root, job_id).resolve()
    if expected_dir not in target.parents or not target.is_file():
        raise FileNotFoundError('Generated video file is missing.')
    return target


def delete_job(db_path: Path | str, root: Path | str, job_id: str, owner: str) -> dict[str, Any]:
    with _polling_lock:
        _polling_lock.wait_for(lambda: job_id not in _polling)
        _refuse_while_submitting(_get_row(db_path, job_id, owner))
        with closing(_connect(db_path)) as c, c:
            c.execute('DELETE FROM native_cloud_video_jobs WHERE id=? AND owner=?', (job_id, owner))
    shutil.rmtree(_job_dir(root, job_id), ignore_errors=True)
    return {'deleted': True, 'id': job_id}


def erase_owner_media(db_path: Path | str, root: Path | str, owner: str) -> None:
    """Drain downloads and retire their rows before another poll can start."""
    with _polling_lock:
        _polling_lock.wait_for(lambda: owner not in _polling.values())
        with closing(_connect(db_path)) as c, c:
            ids = [row[0] for row in c.execute('SELECT id FROM native_cloud_video_jobs WHERE owner=?', (owner,))]
            c.execute('DELETE FROM native_cloud_video_jobs WHERE owner=?', (owner,))
    for job_id in ids:
        shutil.rmtree(_job_dir(root, job_id), ignore_errors=True)


def promote_to_editor_project(db_path: Path | str, root: Path | str, job_id: str, owner: str) -> dict[str, Any]:
    """Import a completed Premium Video MP4 into a real CLIPEX editor project."""
    row = _get_row(db_path, job_id, owner)
    if row['status'] != 'completed':
        raise ValueError('Only completed Premium Video generations can be opened in the Editor.')
    existing_pid = row['editor_project_id'] or ''
    if existing_pid and (Path(root) / existing_pid / 'source.mp4').is_file():
        return {'project_id': existing_pid, 'clip_index': 1, 'reused': True}

    out_file = resolve_job_media(db_path, root, job_id, owner)
    probe: dict[str, Any] = {'duration': float(row['duration_s'])}
    try:
        from clipper import media_env
        probed = media_env.probe_media(out_file)
        if isinstance(probed, dict) and probed:
            probe = probed
    except Exception:
        pass
    dur = float(probe.get('duration') or row['duration_s'] or 5.0)

    project_id = uuid.uuid4().hex
    pdir = Path(root) / project_id
    pdir.mkdir(parents=True, exist_ok=True)
    try:
        shutil.copy2(out_file, pdir / 'source.mp4')
        shutil.copy2(out_file, pdir / 'clip-1.mp4')
        clip_entry = {
            'start': 0.0,
            'end': round(dur, 3),
            'score': 95,
            'rank': 1,
            'subscores': {'hook': 95, 'flow': 95, 'value': 95, 'trend': 95},
            'reasons': [f"Premium Video ({row['model_label']}) · {row['resolution']}"],
            'hook_window': [0.0, round(min(3.0, dur), 2)],
            'scoring_mode': 'cloud_video',
            'words': [],
        }
        (pdir / 'manifest.json').write_text(json.dumps([clip_entry]), encoding='utf-8')
        (pdir / 'transcript.json').write_text(
            json.dumps({'words': [], 'meta': {'engine': 'higgsfield_byok'}}),
            encoding='utf-8',
        )
        (pdir / 'request.json').write_text(
            json.dumps({'words': [], 'query': row['prompt'], 'origin': 'cloud_video'}),
            encoding='utf-8',
        )
        meta = {
            'source': probe,
            'clip_count': 1,
            'origin': 'cloud_video',
            'provider': PROVIDER_ID,
            'cloud_video_job_id': job_id,
            'model_id': row['model_id'],
            'model_label': row['model_label'],
            'mode': row['mode'],
            'resolution': row['resolution'],
            'aspect_ratio': row['aspect_ratio'],
            'duration_s': row['duration_s'],
            'prompt': row['prompt'],
            'transcription': {'engine': 'higgsfield_byok'},
        }
        (pdir / 'meta.json').write_text(json.dumps(meta), encoding='utf-8')

        with closing(sqlite3.connect(db_path, timeout=10)) as c, c:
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
            linked = c.execute(
                'UPDATE native_cloud_video_jobs SET editor_project_id=?, updated_at=? WHERE id=? AND owner=?',
                (project_id, int(time.time()), job_id, owner),
            )
            if not linked.rowcount:
                raise KeyError('Job not found')
    except Exception:
        shutil.rmtree(pdir, ignore_errors=True)
        raise

    try:
        from clipper import catalog
        catalog.index_project(db_path, root, project_id, owner)
    except Exception:
        pass
    try:
        from clipper import teams
        teams.log_audit(
            db_path,
            owner,
            'cloud_video.opened_in_editor',
            'project',
            project_id,
            {'cloud_video_job_id': job_id, 'model_id': row['model_id']},
        )
    except Exception:
        pass

    return {'project_id': project_id, 'clip_index': 1, 'reused': False}
