"""Persisted brand templates and user-owned overlay assets."""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

ASSET_KINDS = ('logo', 'intro', 'outro', 'music', 'broll')
IMAGE_KINDS = {'logo'}
VIDEO_KINDS = {'intro', 'outro', 'broll'}
AUDIO_KINDS = {'music'}
MAX_ASSET_BYTES = {
    'logo': 8 * 1024 * 1024,
    'intro': 200 * 1024 * 1024,
    'outro': 200 * 1024 * 1024,
    'music': 40 * 1024 * 1024,
    'broll': 200 * 1024 * 1024,
}
SAFE_NAME = re.compile(r'^[A-Za-z0-9._-]{1,80}$')


class BrandKit(BaseModel):
    name: str = Field(default='Default', max_length=80)
    caption_style: Literal[
        'karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight',
        'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
        'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
    ] = 'karaoke'
    accent: str = Field(default='#A3E635', pattern=r'^#[0-9a-fA-F]{6}$')
    highlight: str = Field(default='#A3E635', pattern=r'^#[0-9a-fA-F]{6}$')
    font: str = Field(default='Inter', max_length=40)
    font_size: int = Field(default=68, ge=24, le=120)
    weight: Literal['regular', 'bold'] = 'bold'
    position: Literal['bottom', 'middle', 'top'] = 'bottom'
    watermark: str = Field(default='', max_length=60)
    watermark_logo: bool = False
    custom_logo: bool = False
    logo_x: float = Field(default=0.82, ge=0.0, le=1.0)
    logo_y: float = Field(default=0.04, ge=0.0, le=1.0)
    logo_scale: float = Field(default=0.17, ge=0.05, le=0.5)
    music_volume: float = Field(default=0.22, ge=0.0, le=1.0)
    music_duck: bool = True


def kit_dir(root: Path, account_id: str) -> Path:
    if not re.fullmatch(r'[a-f0-9]{32}', account_id or ''):
        raise ValueError('Invalid account')
    path = root / 'brandkit' / account_id
    path.mkdir(parents=True, exist_ok=True)
    return path


def kit_path(root: Path, account_id: str) -> Path:
    return kit_dir(root, account_id) / 'kit.json'


def default_kit() -> dict[str, Any]:
    data = BrandKit().model_dump()
    data['assets'] = {kind: None for kind in ASSET_KINDS}
    return data


def load_kit(root: Path, account_id: str) -> dict[str, Any]:
    path = kit_path(root, account_id)
    data = default_kit()
    if path.is_file():
        try:
            stored = json.loads(path.read_text())
        except json.JSONDecodeError:
            stored = {}
        if isinstance(stored, dict):
            merged = BrandKit(**{k: stored[k] for k in BrandKit.model_fields if k in stored}).model_dump()
            data.update(merged)
    assets = {}
    folder = kit_dir(root, account_id)
    for kind in ASSET_KINDS:
        match = next((p for p in folder.glob(f'{kind}.*') if p.is_file()), None)
        assets[kind] = match.name if match else None
    data['assets'] = assets
    return data


def save_kit(root: Path, account_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    current = load_kit(root, account_id)
    incoming = {k: payload[k] for k in BrandKit.model_fields if k in payload}
    merged = BrandKit(**{**{k: current[k] for k in BrandKit.model_fields}, **incoming})
    kit_path(root, account_id).write_text(json.dumps(merged.model_dump(), indent=2))
    return load_kit(root, account_id)


def asset_file(root: Path, account_id: str, kind: str) -> Path | None:
    if kind not in ASSET_KINDS:
        raise ValueError('Unknown asset kind')
    folder = kit_dir(root, account_id)
    return next((p for p in folder.glob(f'{kind}.*') if p.is_file()), None)


def store_asset(root: Path, account_id: str, kind: str, filename: str, data: bytes) -> dict[str, Any]:
    if kind not in ASSET_KINDS:
        raise ValueError('Unknown asset kind')
    if not data:
        raise ValueError('Empty asset')
    if len(data) > MAX_ASSET_BYTES[kind]:
        raise ValueError(f'{kind} exceeds size limit')
    suffix = Path(filename or '').suffix.lower()
    allowed = {
        'logo': {'.png', '.webp'},
        'intro': {'.mp4', '.mov', '.webm', '.mkv'},
        'outro': {'.mp4', '.mov', '.webm', '.mkv'},
        'broll': {'.mp4', '.mov', '.webm', '.mkv'},
        'music': {'.mp3', '.wav', '.m4a', '.aac'},
    }[kind]
    if suffix not in allowed:
        raise ValueError(f'Unsupported {kind} file type')
    folder = kit_dir(root, account_id)
    for old in folder.glob(f'{kind}.*'):
        old.unlink(missing_ok=True)
    dest = folder / f'{kind}{suffix}'
    dest.write_bytes(data)
    return load_kit(root, account_id)


def delete_asset(root: Path, account_id: str, kind: str) -> dict[str, Any]:
    path = asset_file(root, account_id, kind)
    if path:
        path.unlink(missing_ok=True)
    return load_kit(root, account_id)


def copy_kit_tree(src_root: Path, dest_root: Path) -> None:
    src = src_root / 'brandkit'
    if src.is_dir():
        shutil.copytree(src, dest_root / 'brandkit', dirs_exist_ok=True)


BROLL_ALLOWED_VIDEO = {'.mp4', '.mov', '.webm', '.mkv'}
BROLL_ALLOWED_IMAGE = {'.png', '.jpg', '.jpeg', '.webp'}
BROLL_ALLOWED_EXTS = BROLL_ALLOWED_VIDEO | BROLL_ALLOWED_IMAGE


def broll_library_dir(root: Path, account_id: str) -> Path:
    d = kit_dir(root, account_id) / 'broll_library'
    d.mkdir(parents=True, exist_ok=True)
    return d


def _broll_index_path(root: Path, account_id: str) -> Path:
    return broll_library_dir(root, account_id) / 'index.json'


def list_broll_assets(root: Path, account_id: str) -> list[dict[str, Any]]:
    idx_path = _broll_index_path(root, account_id)
    if not idx_path.is_file():
        return []
    try:
        items = json.loads(idx_path.read_text())
    except Exception:
        return []
    lib_dir = broll_library_dir(root, account_id)
    return [it for it in items if (lib_dir / it.get('stored_name', '')).is_file()]


def _save_broll_index(root: Path, account_id: str, items: list[dict[str, Any]]) -> None:
    _broll_index_path(root, account_id).write_text(json.dumps(items, indent=2))


def add_broll_asset(root: Path, account_id: str, filename: str, data: bytes, tags: str = '') -> dict[str, Any]:
    import uuid
    from datetime import datetime, timezone
    from clipper import media_env

    if not data:
        raise ValueError('Empty B-roll asset')
    if len(data) > MAX_ASSET_BYTES['broll']:
        raise ValueError('B-roll asset exceeds size limit')
    suffix = Path(filename or '').suffix.lower()
    if suffix not in BROLL_ALLOWED_EXTS:
        raise ValueError(f'Unsupported B-roll file type: {suffix}')

    asset_id = uuid.uuid4().hex
    stored_name = f'{asset_id}{suffix}'
    lib_dir = broll_library_dir(root, account_id)
    dest = lib_dir / stored_name
    dest.write_bytes(data)

    is_image = suffix in BROLL_ALLOWED_IMAGE
    duration = 0.0
    width = 0
    height = 0
    if is_image:
        try:
            from PIL import Image
            with Image.open(dest) as img:
                width, height = img.size
        except Exception:
            pass
    else:
        probe = media_env.probe_media(dest)
        duration = round(float(probe.get('duration') or 0.0), 3)
        width = int(probe.get('width') or 0)
        height = int(probe.get('height') or 0)

    clean_tags = ', '.join(t.strip() for t in re.split(r'[,;]+', tags or '') if t.strip())
    entry = {
        'id': asset_id,
        'filename': Path(filename or stored_name).name[:80],
        'stored_name': stored_name,
        'media_type': 'image' if is_image else 'video',
        'tags': clean_tags,
        'duration': duration,
        'width': width,
        'height': height,
        'size_bytes': len(data),
        'created_at': datetime.now(timezone.utc).isoformat(),
    }
    items = list_broll_assets(root, account_id)
    items.append(entry)
    _save_broll_index(root, account_id, items)
    return entry


def get_broll_asset_path(root: Path, account_id: str, asset_id: str) -> Path | None:
    if not re.fullmatch(r'[a-f0-9]{32}', asset_id or ''):
        return None
    for it in list_broll_assets(root, account_id):
        if it['id'] == asset_id:
            p = broll_library_dir(root, account_id) / it['stored_name']
            return p if p.is_file() else None
    return None


def delete_broll_asset(root: Path, account_id: str, asset_id: str) -> bool:
    items = list_broll_assets(root, account_id)
    kept = []
    removed = False
    lib_dir = broll_library_dir(root, account_id)
    for it in items:
        if it['id'] == asset_id:
            (lib_dir / it['stored_name']).unlink(missing_ok=True)
            removed = True
        else:
            kept.append(it)
    if removed:
        _save_broll_index(root, account_id, kept)
    return removed
