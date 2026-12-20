"""Inspiration Gallery: real built-in local preset templates + workspace-published clip templates."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from clipper import brandkit

SYSTEM_TEMPLATES: list[dict[str, Any]] = [
    {
        'id': 'sys-kinetic-pop',
        'title': 'Kinetic Pop Vertical',
        'description': 'High-energy 9:16 vertical short preset with pop-scale captions and lime highlight.',
        'category': 'short-form',
        'aspect_ratio': '9:16',
        'preset': {
            'caption_style': 'pop',
            'accent': '#A3E635',
            'highlight': '#A3E635',
            'font': 'Inter',
            'font_size': 72,
            'weight': 'bold',
            'position': 'bottom',
            'music_volume': 0.2,
            'music_duck': True,
        },
    },
    {
        'id': 'sys-box-explainer',
        'title': 'Box-Highlight Explainer',
        'description': 'Crisp 9:16 educational preset with solid pill caption background.',
        'category': 'educational',
        'aspect_ratio': '9:16',
        'preset': {
            'caption_style': 'box-highlight',
            'accent': '#38BDF8',
            'highlight': '#38BDF8',
            'font': 'Inter',
            'font_size': 64,
            'weight': 'bold',
            'position': 'middle',
            'music_volume': 0.16,
            'music_duck': True,
        },
    },
    {
        'id': 'sys-clean-podcast',
        'title': 'Clean Podcast Widescreen',
        'description': 'Minimalist 16:9 podcast highlight preset with clean subtitles.',
        'category': 'podcast',
        'aspect_ratio': '16:9',
        'preset': {
            'caption_style': 'clean',
            'accent': '#F8FAFC',
            'highlight': '#F8FAFC',
            'font': 'Inter',
            'font_size': 56,
            'weight': 'regular',
            'position': 'bottom',
            'music_volume': 0.12,
            'music_duck': True,
        },
    },
    {
        'id': 'sys-bold-square',
        'title': 'Bold Square Social',
        'description': '1:1 social feed preset with heavy outline bold captions and amber accent.',
        'category': 'social',
        'aspect_ratio': '1:1',
        'preset': {
            'caption_style': 'bold',
            'accent': '#F59E0B',
            'highlight': '#F59E0B',
            'font': 'Inter',
            'font_size': 68,
            'weight': 'bold',
            'position': 'bottom',
            'music_volume': 0.22,
            'music_duck': True,
        },
    },
]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS gallery_items (
            id TEXT PRIMARY KEY,
            owner_id TEXT,
            project_id TEXT,
            clip_index INTEGER,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            category TEXT NOT NULL,
            aspect_ratio TEXT NOT NULL,
            preset_json TEXT NOT NULL,
            is_system_template INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )'''
    )
    return c


def ensure_system_templates(path: Path | str) -> None:
    now = _utc_now()
    with closing(connect(path)) as c, c:
        for tpl in SYSTEM_TEMPLATES:
            c.execute(
                '''INSERT OR IGNORE INTO gallery_items
                   (id, owner_id, project_id, clip_index, title, description, category, aspect_ratio, preset_json, is_system_template, created_at)
                   VALUES (?,NULL,NULL,NULL,?,?,?,?,?,1,?)''',
                (
                    tpl['id'],
                    tpl['title'],
                    tpl['description'],
                    tpl['category'],
                    tpl['aspect_ratio'],
                    json.dumps(tpl['preset']),
                    now,
                ),
            )


def _row_to_item(r: sqlite3.Row) -> dict[str, Any]:
    return {
        'id': r['id'],
        'owner_id': r['owner_id'],
        'project_id': r['project_id'],
        'clip_index': r['clip_index'],
        'title': r['title'],
        'description': r['description'],
        'category': r['category'],
        'aspect_ratio': r['aspect_ratio'],
        'preset': json.loads(r['preset_json']),
        'is_system_template': bool(r['is_system_template']),
        'created_at': r['created_at'],
    }


def list_gallery(
    path: Path | str,
    owner_id: str,
    *,
    aspect_ratio: str | None = None,
    category: str | None = None,
    search: str | None = None,
) -> list[dict[str, Any]]:
    ensure_system_templates(path)
    sql = 'SELECT * FROM gallery_items WHERE (is_system_template = 1 OR owner_id = ?)'
    params: list[Any] = [owner_id]
    if aspect_ratio:
        sql += ' AND aspect_ratio = ?'
        params.append(aspect_ratio)
    if category:
        sql += ' AND category = ?'
        params.append(category)
    if search and search.strip():
        like = f'%{search.strip().lower()}%'
        sql += ' AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)'
        params.extend([like, like, like])
    sql += ' ORDER BY is_system_template ASC, created_at DESC'
    with closing(connect(path)) as c:
        rows = c.execute(sql, params).fetchall()
    return [_row_to_item(r) for r in rows]


def publish_item(
    path: Path | str,
    owner_id: str,
    *,
    project_id: str,
    clip_index: int,
    title: str,
    description: str = '',
    category: str = 'workspace',
    aspect_ratio: str = '9:16',
    preset: dict[str, Any],
) -> dict[str, Any]:
    ensure_system_templates(path)
    clean_title = (title or '').strip()
    if not clean_title or len(clean_title) > 100:
        raise ValueError('Title must be 1-100 characters')
    item_id = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO gallery_items
               (id, owner_id, project_id, clip_index, title, description, category, aspect_ratio, preset_json, is_system_template, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,0,?)''',
            (
                item_id,
                owner_id,
                project_id,
                clip_index,
                clean_title,
                (description or '').strip()[:300],
                (category or 'workspace').strip()[:40],
                aspect_ratio,
                json.dumps(preset),
                now,
            ),
        )
        row = c.execute('SELECT * FROM gallery_items WHERE id=?', (item_id,)).fetchone()
    return _row_to_item(row)


def apply_template(path: Path | str, root: Path, owner_id: str, item_id: str) -> dict[str, Any] | None:
    ensure_system_templates(path)
    with closing(connect(path)) as c:
        row = c.execute(
            'SELECT * FROM gallery_items WHERE id=? AND (is_system_template = 1 OR owner_id = ?)',
            (item_id, owner_id),
        ).fetchone()
    if not row:
        return None
    item = _row_to_item(row)
    preset = item['preset']
    allowed_fields = {k: preset[k] for k in brandkit.BrandKit.model_fields if k in preset}
    updated_kit = brandkit.save_kit(root, owner_id, allowed_fields)
    return {'applied_item_id': item['id'], 'applied_title': item['title'], 'brand_kit': updated_kit}
