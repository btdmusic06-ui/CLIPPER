"""Thumbnail generator: FFmpeg frame extraction + OpenCV sharpness/face scoring + Pillow compositing."""
from __future__ import annotations

import json
import subprocess
import tempfile
import textwrap
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from clipper import media_env, vision

ASPECT_DIMENSIONS: dict[str, tuple[int, int]] = {
    '16:9': (1280, 720),
    '9:16': (720, 1280),
    '1:1': (1080, 1080),
}

FONT_CANDIDATES = (
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
)


def _hex_to_rgb(color: str, default: tuple[int, int, int] = (163, 230, 53)) -> tuple[int, int, int]:
    c = (color or '').strip().lstrip('#')
    if len(c) == 6:
        try:
            return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16))
        except ValueError:
            pass
    return default


def _load_font(size: int):
    from PIL import ImageFont

    for path in FONT_CANDIDATES:
        if Path(path).is_file():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _extract_candidate_frames(source_video: Path, start: float, end: float, num_candidates: int, out_dir: Path) -> list[tuple[float, Path]]:
    ff = media_env.ffmpeg_bin()
    span = max(0.2, end - start)
    step = span / (num_candidates + 1)
    extracted: list[tuple[float, Path]] = []
    for i in range(1, num_candidates + 1):
        ts = round(start + step * i, 3)
        frame_path = out_dir / f'cand-{i}.png'
        res = subprocess.run(
            [ff, '-v', 'error', '-y', '-ss', str(ts), '-i', str(source_video), '-frames:v', '1', str(frame_path)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode == 0 and frame_path.is_file() and frame_path.stat().st_size > 0:
            extracted.append((ts, frame_path))
    return extracted


def _score_frame(frame_path: Path) -> dict[str, Any]:
    import cv2

    img = cv2.imread(str(frame_path))
    if img is None:
        return {'sharpness': 0.0, 'face_count': 0, 'face_area_ratio': 0.0, 'score': 0.0}
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    cascades = vision._load_cascades(cv2)
    raw_boxes: list[tuple[int, int, int, int]] = []
    for _, clf in cascades:
        detected = clf.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(36, 36))
        for (x, y, w, h) in detected:
            raw_boxes.append((int(x), int(y), int(w), int(h)))
    boxes = vision._merge_boxes(raw_boxes)
    frame_area = max(1, gray.shape[0] * gray.shape[1])
    face_area_ratio = max(((bw * bh) / frame_area for (_, _, bw, bh) in boxes), default=0.0)
    # Normalize sharpness smoothly into 0..100 + face bonus
    sharp_norm = min(100.0, sharpness / 5.0)
    face_bonus = min(40.0, len(boxes) * 20.0 + face_area_ratio * 80.0)
    return {
        'sharpness': round(sharpness, 2),
        'face_count': len(boxes),
        'face_area_ratio': round(face_area_ratio, 4),
        'score': round(sharp_norm + face_bonus, 2),
    }


def _render_thumbnail_png(
    frame_path: Path,
    dest_path: Path,
    *,
    width: int,
    height: int,
    headline: str = '',
    accent_hex: str = '#A3E635',
    logo_path: Path | None = None,
) -> None:
    from PIL import Image, ImageDraw, ImageOps

    accent_rgb = _hex_to_rgb(accent_hex)
    with Image.open(frame_path) as raw:
        canvas = ImageOps.fit(raw.convert('RGBA'), (width, height), method=Image.Resampling.LANCZOS)

    overlay = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Bottom gradient scrim for headline legibility
    scrim_h = int(height * 0.42)
    scrim_top = height - scrim_h
    for y in range(scrim_top, height):
        alpha = int(205 * ((y - scrim_top) / max(1, scrim_h)))
        draw.line([(0, y), (width, y)], fill=(10, 10, 16, alpha))

    # Brand Kit accent bar at top
    bar_h = max(6, int(height * 0.012))
    draw.rectangle([(0, 0), (width, bar_h)], fill=(*accent_rgb, 255))

    clean_headline = (headline or '').strip()
    if clean_headline:
        font_size = max(28, int(min(width, height) * 0.075))
        font = _load_font(font_size)
        max_chars = max(14, int((width * 0.84) / max(1, font_size * 0.56)))
        lines = textwrap.wrap(clean_headline, width=max_chars)[:3]
        line_h = int(font_size * 1.18)
        block_h = line_h * len(lines)
        pad_x = int(width * 0.06)
        start_y = height - block_h - int(height * 0.07)

        # Accent pill behind first line indicator
        draw.rectangle(
            [(pad_x, start_y - 14), (pad_x + int(width * 0.14), start_y - 6)],
            fill=(*accent_rgb, 255),
        )
        for idx, line in enumerate(lines):
            y_pos = start_y + idx * line_h
            # Crisp drop shadow + main white text
            draw.text((pad_x + 3, y_pos + 3), line, font=font, fill=(0, 0, 0, 220))
            draw.text((pad_x, y_pos), line, font=font, fill=(255, 255, 255, 255))

    composed = Image.alpha_composite(canvas, overlay)

    if logo_path and logo_path.is_file():
        try:
            with Image.open(logo_path) as lg:
                logo_img = lg.convert('RGBA')
                target_w = max(48, int(width * 0.15))
                ratio = target_w / max(1, logo_img.width)
                target_h = max(24, int(logo_img.height * ratio))
                logo_resized = logo_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
                margin = max(18, int(min(width, height) * 0.035))
                composed.alpha_composite(logo_resized, (width - target_w - margin, bar_h + margin))
        except Exception:
            pass

    composed.convert('RGB').save(dest_path, format='PNG', optimize=True)


def _index_path(project_dir: Path) -> Path:
    d = project_dir / 'thumbnails'
    d.mkdir(parents=True, exist_ok=True)
    return d / 'index.json'


def _load_index(project_dir: Path) -> list[dict[str, Any]]:
    p = _index_path(project_dir)
    if not p.is_file():
        return []
    try:
        data = json.loads(p.read_text())
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_index(project_dir: Path, items: list[dict[str, Any]]) -> None:
    _index_path(project_dir).write_text(json.dumps(items, indent=2))


def list_thumbnails(project_dir: Path, clip_index: int | None = None) -> list[dict[str, Any]]:
    items = _load_index(project_dir)
    if clip_index is not None:
        items = [it for it in items if int(it.get('clip_index', 0)) == clip_index]
    # Keep only entries whose PNG file still exists
    out = []
    for it in items:
        png = project_dir / 'thumbnails' / f"{it['id']}.png"
        if png.is_file():
            out.append(it)
    return out


def get_thumbnail_file(project_dir: Path, thumb_id: str) -> Path | None:
    if not thumb_id or not all(ch in '0123456789abcdef' for ch in thumb_id) or len(thumb_id) != 32:
        return None
    p = project_dir / 'thumbnails' / f'{thumb_id}.png'
    return p if p.is_file() else None


def generate_thumbnails(
    project_id: str,
    project_dir: Path,
    source_video: Path,
    clip: dict[str, Any],
    clip_index: int,
    *,
    headline: str = '',
    aspect_ratio: str = '16:9',
    count: int = 3,
    brand_kit: dict[str, Any] | None = None,
    logo_path: Path | None = None,
) -> list[dict[str, Any]]:
    if aspect_ratio not in ASPECT_DIMENSIONS:
        raise ValueError(f'Unsupported aspect_ratio: {aspect_ratio}')
    count = max(1, min(6, int(count)))
    width, height = ASPECT_DIMENSIONS[aspect_ratio]
    start = float(clip.get('start', 0.0))
    end = float(clip.get('end', start + 2.0))
    accent_hex = (brand_kit or {}).get('accent') or '#A3E635'

    thumb_dir = project_dir / 'thumbnails'
    thumb_dir.mkdir(parents=True, exist_ok=True)
    num_candidates = max(count * 2, 5)
    created: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc).isoformat()

    with tempfile.TemporaryDirectory(dir=thumb_dir) as tmpdir:
        frames = _extract_candidate_frames(source_video, start, end, num_candidates, Path(tmpdir))
        if not frames:
            raise RuntimeError('Could not extract candidate frames from video')
        scored = []
        for ts, fpath in frames:
            metrics = _score_frame(fpath)
            scored.append((metrics['score'], ts, fpath, metrics))
        scored.sort(key=lambda item: item[0], reverse=True)
        picked = scored[:count]

        for _, ts, fpath, metrics in picked:
            thumb_id = uuid.uuid4().hex
            dest = thumb_dir / f'{thumb_id}.png'
            _render_thumbnail_png(
                fpath,
                dest,
                width=width,
                height=height,
                headline=headline,
                accent_hex=accent_hex,
                logo_path=logo_path,
            )
            created.append({
                'id': thumb_id,
                'clip_index': clip_index,
                'timestamp': ts,
                'aspect_ratio': aspect_ratio,
                'width': width,
                'height': height,
                'headline': headline,
                'sharpness': metrics['sharpness'],
                'face_count': metrics['face_count'],
                'face_area_ratio': metrics['face_area_ratio'],
                'score': metrics['score'],
                'url': f'/projects/{project_id}/thumbnails/{thumb_id}',
                'created_at': now,
            })

    existing = _load_index(project_dir)
    existing.extend(created)
    _save_index(project_dir, existing)
    return created
