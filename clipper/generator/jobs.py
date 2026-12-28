"""Disk-backed generation jobs shared by the API and MCP tools."""
from __future__ import annotations

import re
import threading
import uuid
from pathlib import Path
from typing import Any

from clipper.generator.manifest_io import atomic_write_text, dump_json, read_json

_ID = re.compile(r'^[a-f0-9]{32}$')


def new_id() -> str:
    return uuid.uuid4().hex


class JobStore:
    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def path_for(self, job_id: str) -> Path:
        if not _ID.fullmatch(job_id or ''):
            raise ValueError('invalid job id')
        return self.root / f'{job_id}.json'

    def create(self, payload: dict[str, Any]) -> dict[str, Any]:
        job_id = str(payload.get('job_id') or '')
        dest = self.path_for(job_id)
        with self._lock:
            if dest.exists():
                raise ValueError('job already exists')
            atomic_write_text(dest, dump_json(payload))
        return payload

    def update(self, job_id: str, **fields: Any) -> dict[str, Any]:
        dest = self.path_for(job_id)
        with self._lock:
            current = read_json(dest)
            if not isinstance(current, dict):
                raise ValueError('job record is corrupt')
            current.update(fields)
            atomic_write_text(dest, dump_json(current))
            return current

    def get(self, job_id: str) -> dict[str, Any] | None:
        try:
            dest = self.path_for(job_id)
        except ValueError:
            return None
        if not dest.is_file():
            return None
        data = read_json(dest)
        return data if isinstance(data, dict) else None


def public_job(job: dict[str, Any]) -> dict[str, Any]:
    """Fields MCP clients poll. Owner and filesystem workspace stay off this view."""
    keys = (
        'job_id', 'project_id', 'kind', 'status', 'stage', 'shot_index', 'qa_retries',
        'mp4_path', 'qa_report', 'storyboard_path', 'provider_mode', 'error',
        'concept_id', 'made_for_kids', 'summary', 'frames',
    )
    return {key: job.get(key) for key in keys}
