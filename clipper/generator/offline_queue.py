"""Durable queue for generator and MCP calls made while the engine is offline.

The web tier writes one JSON file per request. When the local engine starts, it
replays those files against itself and marks them done. A second drain skips
files that already finished.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Callable

from clipper.generator.jobs import new_id
from clipper.generator.manifest_io import atomic_write_text

ALLOWED_PREFIXES = ('/api/generator',)
ALLOWED_EXACT = {'/mcp'}


def queue_dir(root: str | Path | None = None) -> Path:
    override = os.environ.get('CLIPPER_OFFLINE_QUEUE_DIR', '').strip()
    if override:
        return Path(override)
    if root is None:
        from clipper import api
        root = api.ROOT
    return Path(root) / '_generator_queue'


def is_allowed(path: str) -> bool:
    if path in ALLOWED_EXACT:
        return True
    return any(path == prefix or path.startswith(prefix + '/') for prefix in ALLOWED_PREFIXES)


def enqueue(directory: str | Path, *, method: str, path: str, body: Any = None, headers: dict[str, str] | None = None) -> dict[str, Any]:
    """Write one queued request. Returns the public offline payload."""
    if not is_allowed(path):
        raise ValueError('only /mcp and /api/generator can be queued')
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    job_id = new_id()
    kept = {}
    for key, value in (headers or {}).items():
        if key.lower() in {'authorization', 'cookie', 'content-type'}:
            kept[key.lower()] = value
    record = {
        'id': job_id,
        'method': method.upper(),
        'path': path,
        'body': body,
        'headers': kept,
        'status': 'queued',
    }
    atomic_write_text(directory / f'{job_id}.json', json.dumps(record, indent=2))
    return {'status': 'engine_offline', 'queued': True, 'job_id': job_id}


def pending(directory: str | Path) -> list[Path]:
    folder = Path(directory)
    if not folder.is_dir():
        return []
    return sorted(path for path in folder.glob('*.json') if path.is_file())


def drain(directory: str | Path, handler: Callable[[dict[str, Any]], Any]) -> list[dict[str, Any]]:
    """Replay queued requests. Failed requests stay on disk for the next start."""
    results = []
    for path in pending(directory):
        try:
            record = json.loads(path.read_text(encoding='utf-8'))
        except (OSError, json.JSONDecodeError):
            path.rename(path.with_name(path.name + '.rejected'))
            continue
        if not isinstance(record, dict) or not is_allowed(str(record.get('path') or '')):
            path.rename(path.with_name(path.name + '.rejected'))
            continue
        try:
            outcome = handler(record)
        except Exception as exc:
            record['status'] = 'retry'
            record['error'] = str(exc)[:300]
            atomic_write_text(path, json.dumps(record, indent=2))
            results.append({'id': record.get('id'), 'ok': False, 'error': record['error']})
            continue
        done = path.with_name(path.name + '.done')
        record['status'] = 'done'
        atomic_write_text(done, json.dumps({'id': record.get('id'), 'result': outcome}, default=str))
        path.unlink(missing_ok=True)
        results.append({'id': record.get('id'), 'ok': True})
    return results


def replay_into_app(record: dict[str, Any]) -> int:
    """Send one queued request to the local API. Returns the status code."""
    import httpx
    from clipper import api

    headers = {key: value for key, value in (record.get('headers') or {}).items() if isinstance(value, str)}
    body = record.get('body')
    content = None if body is None else json.dumps(body).encode()
    if content is not None and 'content-type' not in {key.lower() for key in headers}:
        headers['content-type'] = 'application/json'
    with httpx.Client(transport=httpx.ASGITransport(app=api.app), base_url='http://clipex.local') as client:
        response = client.request(str(record.get('method') or 'POST'), str(record['path']), headers=headers, content=content)
    if response.status_code >= 500:
        raise RuntimeError(f'queued request failed with {response.status_code}')
    return response.status_code


def drain_into_app(root: str | Path | None = None) -> list[dict[str, Any]]:
    return drain(queue_dir(root), replay_into_app)
