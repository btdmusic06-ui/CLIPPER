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
    caption_style: Literal['karaoke', 'clean', 'bold'] = 'karaoke'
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
