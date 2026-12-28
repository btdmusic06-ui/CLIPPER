"""Atomic manifest reads and writes.

Batch rendering and YouTube scheduling share one manifest. Each update re-reads
the file under an exclusive lock and replaces it with ``os.replace``, so one
writer cannot drop the other's fields.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None  # type: ignore[assignment]


class ManifestError(ValueError):
    """The manifest is missing or not the expected object."""


class ManifestLock:
    """Exclusive lock beside the manifest. Re-entrant across processes."""

    def __init__(self, path: str | Path):
        self.path = Path(path).with_name(Path(path).name + '.lock')
        self._handle = None

    def __enter__(self) -> 'ManifestLock':
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._handle = open(self.path, 'a+b')
        if fcntl is not None:
            fcntl.flock(self._handle.fileno(), fcntl.LOCK_EX)
        else:
            import msvcrt
            self._handle.seek(0)
            msvcrt.locking(self._handle.fileno(), msvcrt.LK_LOCK, 1)
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        handle = self._handle
        self._handle = None
        if handle is None:
            return
        try:
            if fcntl is not None:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
            else:
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        finally:
            handle.close()


def atomic_write_text(path: str | Path, text: str) -> None:
    """Write text via a temp file in the same directory, then replace."""
    dest = Path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f'.{dest.name}.{os.getpid()}.tmp')
    try:
        with open(tmp, 'w', encoding='utf-8', newline='\n') as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, dest)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def dump_json(data: Any) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + '\n'


def read_json(path: str | Path) -> Any:
    return json.loads(Path(path).read_text(encoding='utf-8'))


def load_manifest(path: str | Path) -> dict[str, Any]:
    data = read_json(path)
    if not isinstance(data, dict) or not isinstance(data.get('concepts'), list):
        raise ManifestError('manifest needs an object with a concepts list')
    return data


def update_manifest(path: str | Path, mutate) -> dict[str, Any]:
    """Re-read, apply ``mutate(manifest)``, and write under the file lock."""
    dest = Path(path)
    with ManifestLock(dest):
        current = load_manifest(dest)
        updated = mutate(current)
        if not isinstance(updated, dict):
            raise ManifestError('manifest update did not return an object')
        atomic_write_text(dest, dump_json(updated))
        return updated


def update_concept(path: str | Path, concept_id: str, patch: dict[str, Any]) -> dict[str, Any]:
    """Merge ``patch`` into one concept without touching the other concepts."""
    target = str(concept_id)

    def mutate(manifest: dict[str, Any]) -> dict[str, Any]:
        found = False
        concepts = []
        for concept in manifest.get('concepts') or []:
            if isinstance(concept, dict) and str(concept.get('id')) == target:
                merged = dict(concept)
                merged.update(patch)
                concepts.append(merged)
                found = True
            else:
                concepts.append(concept)
        if not found:
            raise ManifestError(f'concept {target} is not in the manifest')
        manifest['concepts'] = concepts
        return manifest

    return update_manifest(path, mutate)
