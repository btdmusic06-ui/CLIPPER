"""Private Cloudflare R2 (S3-compatible) storage layer with local fallback.

All object keys are strictly tenant-scoped under ``users/{owner_id}/...``.
When R2 environment variables are unset, files are stored privately under
``ROOT / '_storage'`` and served via HMAC-signed short-lived download URLs.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from clipper import accounts, media_env

DEFAULT_QUOTAS_GB = {
    'free': 2,
    'starter': 25,
    'pro': 100,
    'business': 500,
}
SIGNED_URL_TTL = 900
TEMP_TTL_HOURS_DEFAULT = 24
_LOCAL_SECRET_FALLBACK = secrets.token_hex(32)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _r2_endpoint() -> str:
    explicit = (os.environ.get('R2_ENDPOINT') or '').strip()
    if explicit:
        return explicit.rstrip('/')
    account_id = (os.environ.get('R2_ACCOUNT_ID') or '').strip()
    if account_id:
        return f'https://{account_id}.r2.cloudflarestorage.com'
    return ''


def _r2_bucket() -> str:
    return (os.environ.get('R2_BUCKET') or '').strip()


def _r2_access_key() -> str:
    return (os.environ.get('R2_ACCESS_KEY_ID') or '').strip()


def _r2_secret_key() -> str:
    return (os.environ.get('R2_SECRET_ACCESS_KEY') or '').strip()


def is_r2_configured() -> bool:
    return bool(_r2_endpoint() and _r2_bucket() and _r2_access_key() and _r2_secret_key())


def storage_status() -> dict[str, Any]:
    configured = is_r2_configured()
    return {
        'configured': configured,
        'backend': 'r2' if configured else 'local-private',
        'bucket_set': bool(_r2_bucket()),
        'endpoint_set': bool(_r2_endpoint()),
        'temp_ttl_hours': int(os.environ.get('R2_TEMP_TTL_HOURS') or TEMP_TTL_HOURS_DEFAULT),
    }


def _s3_client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        's3',
        endpoint_url=_r2_endpoint(),
        aws_access_key_id=_r2_access_key(),
        aws_secret_access_key=_r2_secret_key(),
        region_name='auto',
        config=Config(signature_version='s3v4', retries={'max_attempts': 3}),
    )


def _signing_master() -> bytes:
    """Operator secret for token signing, stable across restarts and workers.

    Preference: CLIPPER_STORAGE_SIGNING_SECRET, then CLIPPER_GATEWAY_SECRET,
    then a generated key file in the data directory (same pattern as the
    social-token key file). The previous per-process random fallback made
    signed URLs fail whenever the engine restarted or a second worker ran.
    """
    raw = (os.environ.get('CLIPPER_STORAGE_SIGNING_SECRET') or '').strip()
    if not raw:
        raw = (os.environ.get('CLIPPER_GATEWAY_SECRET') or '').strip()
    if raw:
        return raw.encode('utf-8')
    try:
        path = media_env.default_data_dir() / '.storage_signing.key'
        if path.is_file():
            existing = path.read_text(encoding='utf-8').strip()
            if existing:
                return existing.encode('utf-8')
        path.parent.mkdir(parents=True, exist_ok=True)
        generated = secrets.token_hex(32)
        tmp = path.with_suffix('.key.tmp')
        tmp.write_text(generated + '\n', encoding='utf-8')
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, path)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
        return generated.encode('utf-8')
    except Exception:
        return _LOCAL_SECRET_FALLBACK.encode('utf-8')


def _signing_secret() -> bytes:
    # Derive a storage-only subkey so the gateway HMAC secret (or the env
    # secret above) is never literally the storage token signing key.
    return hmac.new(_signing_master(), b'clipper-storage-token-v1', hashlib.sha256).digest()


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path, timeout=30.0)
    c.row_factory = sqlite3.Row
    try:
        c.execute('PRAGMA journal_mode=WAL')
    except Exception:
        pass
    c.execute(
        '''CREATE TABLE IF NOT EXISTS storage_objects(
            key TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            project_id TEXT,
            kind TEXT,
            size_bytes INTEGER NOT NULL,
            content_type TEXT,
            backend TEXT NOT NULL,
            expires_at INTEGER,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute('CREATE INDEX IF NOT EXISTS idx_storage_owner ON storage_objects(owner)')
    c.execute('CREATE INDEX IF NOT EXISTS idx_storage_project ON storage_objects(project_id)')
    c.execute(
        '''CREATE TABLE IF NOT EXISTS multipart_uploads(
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL,
            filename TEXT NOT NULL,
            content_type TEXT,
            total_size INTEGER,
            key TEXT NOT NULL,
            r2_upload_id TEXT,
            parts_json TEXT NOT NULL,
            status TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            created_at TEXT NOT NULL
        )'''
    )
    c.commit()
    return c


def _safe_filename(name: str) -> str:
    base = Path(name or 'media.mp4').name
    cleaned = re.sub(r'[^A-Za-z0-9._-]+', '_', base).strip('._')
    return (cleaned or 'media.mp4')[:120]


def make_object_key(owner_id: str, filename: str, *, project_id: str | None = None, kind: str = 'uploads') -> str:
    if not owner_id or '/' in owner_id or '..' in owner_id:
        raise ValueError('Invalid owner id')
    safe_kind = re.sub(r'[^a-z0-9_-]+', '', (kind or 'uploads').lower()) or 'uploads'
    safe_name = _safe_filename(filename)
    token = uuid.uuid4().hex[:12]
    if project_id:
        safe_proj = re.sub(r'[^a-zA-Z0-9_-]+', '', project_id)
        return f'users/{owner_id}/projects/{safe_proj}/{safe_kind}/{token}-{safe_name}'
    return f'users/{owner_id}/{safe_kind}/{token}-{safe_name}'


def assert_owner(key: str, owner_id: str) -> None:
    if not key or not key.startswith(f'users/{owner_id}/') or '..' in key.split('/'):
        raise HTTPException(403, 'Access denied to storage object')


def _local_path(root: Path, key: str) -> Path:
    base = (Path(root) / '_storage').resolve()
    target = (base / key).resolve()
    if base not in target.parents and target != base:
        raise HTTPException(403, 'Invalid storage path')
    return target


def _quota_gb_for_plan(db_path: Path | str, plan: str | None) -> int:
    canonical = accounts.entitlement_plan(plan)
    try:
        with closing(connect(db_path)) as c:
            has_cfg = c.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='plan_configs'"
            ).fetchone()
            if has_cfg:
                row = c.execute(
                    'SELECT storage_quota_gb FROM plan_configs WHERE plan_id=?',
                    (canonical,),
                ).fetchone()
                if row and row['storage_quota_gb']:
                    return int(row['storage_quota_gb'])
    except Exception:
        pass
    return DEFAULT_QUOTAS_GB.get(canonical, 2)


def user_storage_usage(db_path: Path | str, owner_id: str, plan: str | None = 'free') -> dict[str, Any]:
    quota_gb = _quota_gb_for_plan(db_path, plan)
    quota_bytes = quota_gb * 1024 * 1024 * 1024
    with closing(connect(db_path)) as c:
        row = c.execute(
            'SELECT COALESCE(SUM(size_bytes), 0) AS used, COUNT(*) AS objects FROM storage_objects WHERE owner=?',
            (owner_id,),
        ).fetchone()
    used_bytes = int(row['used'] or 0) if row else 0
    obj_count = int(row['objects'] or 0) if row else 0
    return {
        'used_bytes': used_bytes,
        'quota_bytes': quota_bytes,
        'quota_gb': quota_gb,
        'object_count': obj_count,
        'remaining_bytes': max(0, quota_bytes - used_bytes),
        'backend': 'r2' if is_r2_configured() else 'local-private',
    }


def check_quota(db_path: Path | str, owner_id: str, plan: str | None, additional_bytes: int) -> None:
    if additional_bytes <= 0 or accounts.is_admin_id(db_path, owner_id):
        return
    usage = user_storage_usage(db_path, owner_id, plan)
    if usage['used_bytes'] + additional_bytes > usage['quota_bytes']:
        if accounts.free_mode():
            raise HTTPException(507, f"Storage capacity ({usage['quota_gb']} GB) reached. Delete older files and retry.")
        raise HTTPException(
            402,
            detail={
                'code': 'storage_quota_exceeded',
                'message': f"Storage quota ({usage['quota_gb']} GB) exceeded. Delete older files or upgrade your plan.",
                'used_bytes': usage['used_bytes'],
                'quota_bytes': usage['quota_bytes'],
                'required_bytes': additional_bytes,
            },
        )


def _owner_plan(db_path: Path | str, owner_id: str) -> str:
    try:
        acct = accounts.account(db_path, owner_id)
        return str(acct.get('plan') or 'free') if acct else 'free'
    except Exception:
        return 'free'


def max_part_bytes() -> int:
    """Hard cap for one multipart part / one signed local upload (CLIPPER_MAX_UPLOAD_MB)."""
    try:
        mb = int(os.environ.get('CLIPPER_MAX_UPLOAD_MB') or 4096)
    except ValueError:
        mb = 4096
    return max(1, mb) * 1024 * 1024


def _sign_token(payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, separators=(',', ':'), sort_keys=True).encode('utf-8')
    b64 = base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')
    sig = hmac.new(_signing_secret(), b64.encode('ascii'), hashlib.sha256).hexdigest()
    return f'{b64}.{sig}'


def verify_token(token: str) -> dict[str, Any]:
    if not token or '.' not in token:
        raise HTTPException(403, 'Invalid storage signature')
    b64, sig = token.split('.', 1)
    expected = hmac.new(_signing_secret(), b64.encode('ascii'), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        raise HTTPException(403, 'Invalid storage signature')
    try:
        pad = '=' * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(b64 + pad))
    except Exception:
        raise HTTPException(403, 'Invalid storage token payload')
    if int(payload.get('exp', 0)) < int(time.time()):
        raise HTTPException(403, 'Storage URL expired')
    return payload


def create_signed_upload(
    db_path: Path | str,
    owner_id: str,
    plan: str | None,
    filename: str,
    *,
    content_type: str = 'video/mp4',
    size_bytes: int = 0,
    project_id: str | None = None,
    kind: str = 'uploads',
    expires_in: int = SIGNED_URL_TTL,
) -> dict[str, Any]:
    if size_bytes > 0:
        check_quota(db_path, owner_id, plan, size_bytes)
    key = make_object_key(owner_id, filename, project_id=project_id, kind=kind)
    expires_in = max(60, min(3600, int(expires_in)))
    if is_r2_configured():
        client = _s3_client()
        params: dict[str, Any] = {'Bucket': _r2_bucket(), 'Key': key, 'ContentType': content_type}
        if size_bytes > 0:
            # Binding Content-Length into the signature stops a client from
            # uploading more than the size its quota was checked against.
            params['ContentLength'] = int(size_bytes)
        url = client.generate_presigned_url(
            'put_object',
            Params=params,
            ExpiresIn=expires_in,
        )
        backend = 'r2'
    else:
        payload: dict[str, Any] = {'op': 'put', 'key': key, 'owner': owner_id, 'exp': int(time.time()) + expires_in}
        if size_bytes > 0:
            payload['size'] = int(size_bytes)
        token = _sign_token(payload)
        url = f'/api/storage/upload/{token}'
        backend = 'local-private'
    return {
        'key': key,
        'upload_url': url,
        'method': 'PUT',
        'content_type': content_type,
        'expires_in': expires_in,
        'backend': backend,
    }


def create_signed_download(
    db_path: Path | str,
    owner_id: str,
    key: str,
    *,
    expires_in: int = SIGNED_URL_TTL,
) -> dict[str, Any]:
    assert_owner(key, owner_id)
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT owner, backend, content_type, size_bytes FROM storage_objects WHERE key=?', (key,)).fetchone()
    if not row or row['owner'] != owner_id:
        raise HTTPException(404, 'Storage object not found')
    expires_in = max(60, min(3600, int(expires_in)))
    if row['backend'] == 'r2' and is_r2_configured():
        client = _s3_client()
        url = client.generate_presigned_url(
            'get_object',
            Params={'Bucket': _r2_bucket(), 'Key': key},
            ExpiresIn=expires_in,
        )
        backend = 'r2'
    else:
        token = _sign_token({'op': 'get', 'key': key, 'owner': owner_id, 'exp': int(time.time()) + expires_in})
        url = f'/api/storage/download/{token}'
        backend = 'local-private'
    return {
        'key': key,
        'download_url': url,
        'expires_in': expires_in,
        'backend': backend,
        'content_type': row['content_type'],
        'size_bytes': int(row['size_bytes']),
    }


def record_object(
    db_path: Path | str,
    *,
    key: str,
    owner_id: str,
    size_bytes: int,
    content_type: str = 'application/octet-stream',
    backend: str = 'local-private',
    project_id: str | None = None,
    kind: str = 'uploads',
    expires_at: int | None = None,
) -> None:
    with closing(connect(db_path)) as c, c:
        c.execute(
            '''INSERT INTO storage_objects(key, owner, project_id, kind, size_bytes, content_type, backend, expires_at, created_at)
               VALUES(?,?,?,?,?,?,?,?,?)
               ON CONFLICT(key) DO UPDATE SET size_bytes=excluded.size_bytes, content_type=excluded.content_type,
                 backend=excluded.backend, expires_at=excluded.expires_at''',
            (key, owner_id, project_id, kind, int(size_bytes), content_type, backend, expires_at, _utc_now()),
        )


def put_bytes_private(
    db_path: Path | str,
    root: Path,
    owner_id: str,
    key: str,
    data: bytes,
    *,
    content_type: str = 'application/octet-stream',
    project_id: str | None = None,
    kind: str = 'uploads',
    expires_at: int | None = None,
) -> dict[str, Any]:
    assert_owner(key, owner_id)
    check_quota(db_path, owner_id, _owner_plan(db_path, owner_id), len(data))
    if is_r2_configured():
        client = _s3_client()
        client.put_object(Bucket=_r2_bucket(), Key=key, Body=data, ContentType=content_type)
        backend = 'r2'
    else:
        dest = _local_path(root, key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        backend = 'local-private'
    record_object(
        db_path,
        key=key,
        owner_id=owner_id,
        size_bytes=len(data),
        content_type=content_type,
        backend=backend,
        project_id=project_id,
        kind=kind,
        expires_at=expires_at,
    )
    return {'key': key, 'size_bytes': len(data), 'backend': backend}


def store_file_private(
    db_path: Path | str,
    root: Path,
    owner_id: str,
    key: str,
    src_path: Path | str,
    *,
    content_type: str = 'video/mp4',
    project_id: str | None = None,
    kind: str = 'exports',
    expires_at: int | None = None,
) -> dict[str, Any]:
    """Stream a local file to R2 (when configured) or private local storage without loading into RAM."""
    assert_owner(key, owner_id)
    src = Path(src_path).resolve()
    if not src.is_file():
        raise FileNotFoundError(f'Source file missing: {src}')
    size_bytes = int(src.stat().st_size)
    check_quota(db_path, owner_id, _owner_plan(db_path, owner_id), size_bytes)
    if is_r2_configured():
        client = _s3_client()
        client.upload_file(
            str(src),
            _r2_bucket(),
            key,
            ExtraArgs={'ContentType': content_type},
        )
        backend = 'r2'
    else:
        dest = _local_path(root, key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)
        backend = 'local-private'
    record_object(
        db_path,
        key=key,
        owner_id=owner_id,
        size_bytes=size_bytes,
        content_type=content_type,
        backend=backend,
        project_id=project_id,
        kind=kind,
        expires_at=expires_at,
    )
    return {'key': key, 'size_bytes': size_bytes, 'backend': backend}


def resolve_local_file(db_path: Path | str, root: Path, key: str, owner_id: str) -> Path:
    assert_owner(key, owner_id)
    target = _local_path(root, key)
    if not target.is_file():
        raise HTTPException(404, 'Stored file not found')
    return target


def init_multipart_upload(
    db_path: Path | str,
    root: Path,
    owner_id: str,
    plan: str | None,
    filename: str,
    *,
    content_type: str = 'video/mp4',
    total_size: int = 0,
    project_id: str | None = None,
    kind: str = 'uploads',
) -> dict[str, Any]:
    if total_size > 0:
        check_quota(db_path, owner_id, plan, total_size)
    upload_id = uuid.uuid4().hex
    key = make_object_key(owner_id, filename, project_id=project_id, kind=kind)
    ttl_hours = int(os.environ.get('R2_TEMP_TTL_HOURS') or TEMP_TTL_HOURS_DEFAULT)
    expires_at = int(time.time()) + max(1, ttl_hours) * 3600
    r2_upload_id = None
    if is_r2_configured():
        client = _s3_client()
        resp = client.create_multipart_upload(Bucket=_r2_bucket(), Key=key, ContentType=content_type)
        r2_upload_id = resp['UploadId']
    else:
        part_dir = Path(root) / '_storage' / '_multipart' / upload_id
        part_dir.mkdir(parents=True, exist_ok=True)
    with closing(connect(db_path)) as c, c:
        c.execute(
            '''INSERT INTO multipart_uploads(id, owner, filename, content_type, total_size, key, r2_upload_id, parts_json, status, expires_at, created_at)
               VALUES(?,?,?,?,?,?,?,?,?,?,?)''',
            (upload_id, owner_id, _safe_filename(filename), content_type, int(total_size or 0), key, r2_upload_id, '[]', 'open', expires_at, _utc_now()),
        )
    return {
        'upload_id': upload_id,
        'key': key,
        'backend': 'r2' if r2_upload_id else 'local-private',
        'expires_at': expires_at,
    }


def upload_part(
    db_path: Path | str,
    root: Path,
    owner_id: str,
    upload_id: str,
    part_number: int,
    data: bytes,
) -> dict[str, Any]:
    if not 1 <= part_number <= 10000:
        raise HTTPException(422, 'Invalid part number')
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM multipart_uploads WHERE id=?', (upload_id,)).fetchone()
    if not row:
        raise HTTPException(404, 'Upload session not found')
    if row['owner'] != owner_id:
        raise HTTPException(403, 'Access denied to upload session')
    if row['status'] != 'open':
        raise HTTPException(409, f"Upload session is {row['status']}")
    if len(data) > max_part_bytes():
        raise HTTPException(413, 'Upload part exceeds the maximum allowed size')
    declared = int(row['total_size'] or 0)
    if declared > 0:
        already = sum(
            int(p.get('size_bytes') or 0)
            for p in json.loads(row['parts_json'] or '[]')
            if int(p.get('part_number') or 0) != part_number
        )
        if already + len(data) > declared:
            raise HTTPException(422, 'Upload parts exceed the declared total size')

    parts: list[dict[str, Any]] = json.loads(row['parts_json'] or '[]')
    if row['r2_upload_id'] and is_r2_configured():
        client = _s3_client()
        resp = client.upload_part(
            Bucket=_r2_bucket(),
            Key=row['key'],
            PartNumber=part_number,
            UploadId=row['r2_upload_id'],
            Body=data,
        )
        etag = resp['ETag']
    else:
        part_dir = Path(root) / '_storage' / '_multipart' / upload_id
        part_dir.mkdir(parents=True, exist_ok=True)
        (part_dir / f'part-{part_number:05d}').write_bytes(data)
        etag = hashlib.sha256(data).hexdigest()[:32]

    parts = [p for p in parts if int(p['part_number']) != part_number]
    parts.append({'part_number': part_number, 'etag': etag, 'size_bytes': len(data)})
    parts.sort(key=lambda p: int(p['part_number']))
    with closing(connect(db_path)) as c, c:
        c.execute('UPDATE multipart_uploads SET parts_json=? WHERE id=?', (json.dumps(parts), upload_id))
    return {'upload_id': upload_id, 'part_number': part_number, 'etag': etag, 'size_bytes': len(data)}


def complete_multipart_upload(
    db_path: Path | str,
    root: Path,
    owner_id: str,
    plan: str | None,
    upload_id: str,
) -> dict[str, Any]:
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM multipart_uploads WHERE id=?', (upload_id,)).fetchone()
    if not row:
        raise HTTPException(404, 'Upload session not found')
    if row['owner'] != owner_id:
        raise HTTPException(403, 'Access denied to upload session')
    if row['status'] != 'open':
        raise HTTPException(409, f"Upload session is {row['status']}")

    parts: list[dict[str, Any]] = sorted(json.loads(row['parts_json'] or '[]'), key=lambda p: int(p['part_number']))
    if not parts:
        raise HTTPException(422, 'No uploaded parts found')
    total_size = sum(int(p['size_bytes']) for p in parts)
    check_quota(db_path, owner_id, plan, total_size)

    if row['r2_upload_id'] and is_r2_configured():
        client = _s3_client()
        client.complete_multipart_upload(
            Bucket=_r2_bucket(),
            Key=row['key'],
            UploadId=row['r2_upload_id'],
            MultipartUpload={
                'Parts': [{'PartNumber': int(p['part_number']), 'ETag': p['etag']} for p in parts]
            },
        )
        backend = 'r2'
    else:
        part_dir = Path(root) / '_storage' / '_multipart' / upload_id
        dest = _local_path(root, row['key'])
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('wb') as out_f:
            for p in parts:
                part_file = part_dir / f"part-{int(p['part_number']):05d}"
                if not part_file.is_file():
                    raise HTTPException(409, f"Missing part {p['part_number']}")
                out_f.write(part_file.read_bytes())
        shutil.rmtree(part_dir, ignore_errors=True)
        backend = 'local-private'

    record_object(
        db_path,
        key=row['key'],
        owner_id=owner_id,
        size_bytes=total_size,
        content_type=row['content_type'] or 'video/mp4',
        backend=backend,
        kind='uploads',
    )
    with closing(connect(db_path)) as c, c:
        c.execute("UPDATE multipart_uploads SET status='completed' WHERE id=?", (upload_id,))
    return {'key': row['key'], 'size_bytes': total_size, 'backend': backend}


def abort_multipart_upload(db_path: Path | str, root: Path, owner_id: str, upload_id: str) -> dict[str, Any]:
    with closing(connect(db_path)) as c:
        row = c.execute('SELECT * FROM multipart_uploads WHERE id=?', (upload_id,)).fetchone()
    if not row:
        raise HTTPException(404, 'Upload session not found')
    if row['owner'] != owner_id:
        raise HTTPException(403, 'Access denied to upload session')
    if row['r2_upload_id'] and is_r2_configured():
        try:
            _s3_client().abort_multipart_upload(
                Bucket=_r2_bucket(), Key=row['key'], UploadId=row['r2_upload_id']
            )
        except Exception:
            pass
    shutil.rmtree(Path(root) / '_storage' / '_multipart' / upload_id, ignore_errors=True)
    with closing(connect(db_path)) as c, c:
        c.execute("UPDATE multipart_uploads SET status='aborted' WHERE id=?", (upload_id,))
    return {'status': 'aborted', 'upload_id': upload_id}


def _delete_object_rows(root: Path, rows: list[sqlite3.Row]) -> int:
    deleted = 0
    s3 = _s3_client() if (is_r2_configured() and any(r['backend'] == 'r2' for r in rows)) else None
    for row in rows:
        key = row['key']
        if row['backend'] == 'r2' and s3 is not None:
            try:
                s3.delete_object(Bucket=_r2_bucket(), Key=key)
            except Exception:
                pass
        else:
            try:
                p = _local_path(root, key)
                if p.is_file():
                    p.unlink()
            except Exception:
                pass
        deleted += 1
    return deleted


def delete_project_objects(db_path: Path | str, root: Path, owner_id: str, project_id: str) -> int:
    with closing(connect(db_path)) as c, c:
        rows = c.execute(
            'SELECT key, backend FROM storage_objects WHERE owner=? AND project_id=?',
            (owner_id, project_id),
        ).fetchall()
        count = _delete_object_rows(root, rows)
        c.execute('DELETE FROM storage_objects WHERE owner=? AND project_id=?', (owner_id, project_id))
    return count


def delete_user_objects(db_path: Path | str, root: Path, owner_id: str) -> int:
    with closing(connect(db_path)) as c, c:
        rows = c.execute('SELECT key, backend FROM storage_objects WHERE owner=?', (owner_id,)).fetchall()
        count = _delete_object_rows(root, rows)
        c.execute('DELETE FROM storage_objects WHERE owner=?', (owner_id,))
        c.execute('DELETE FROM multipart_uploads WHERE owner=?', (owner_id,))
    user_dir = Path(root) / '_storage' / 'users' / owner_id
    shutil.rmtree(user_dir, ignore_errors=True)
    return count


def cleanup_expired_temp_files(db_path: Path | str, root: Path) -> dict[str, int]:
    now = int(time.time())
    removed_objects = 0
    removed_uploads = 0
    with closing(connect(db_path)) as c, c:
        exp_objs = c.execute(
            'SELECT key, backend FROM storage_objects WHERE expires_at IS NOT NULL AND expires_at<=?',
            (now,),
        ).fetchall()
        if exp_objs:
            removed_objects = _delete_object_rows(root, exp_objs)
            c.execute(
                'DELETE FROM storage_objects WHERE expires_at IS NOT NULL AND expires_at<=?',
                (now,),
            )
        exp_ups = c.execute(
            "SELECT id, key, r2_upload_id FROM multipart_uploads WHERE status='open' AND expires_at<=?",
            (now,),
        ).fetchall()
        for up in exp_ups:
            if up['r2_upload_id'] and is_r2_configured():
                try:
                    _s3_client().abort_multipart_upload(
                        Bucket=_r2_bucket(), Key=up['key'], UploadId=up['r2_upload_id']
                    )
                except Exception:
                    pass
            shutil.rmtree(Path(root) / '_storage' / '_multipart' / up['id'], ignore_errors=True)
            c.execute("UPDATE multipart_uploads SET status='expired' WHERE id=?", (up['id'],))
            removed_uploads += 1
    return {'removed_objects': removed_objects, 'removed_uploads': removed_uploads}
