"""AI Producer multi-clip engine, reference-style extraction, and pinned revision comments."""
from __future__ import annotations

import json
import os
import re
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from clipper import audio_ops, branding, media_env


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect_comments(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS clip_comments (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            clip_index INTEGER NOT NULL,
            owner_id TEXT NOT NULL,
            timestamp_sec REAL NOT NULL DEFAULT 0.0,
            x REAL NOT NULL DEFAULT 0.5,
            y REAL NOT NULL DEFAULT 0.5,
            instruction TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            revision_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )'''
    )
    return c


def list_comments(path: Path | str, project_id: str, clip_index: int) -> list[dict[str, Any]]:
    with closing(connect_comments(path)) as c:
        rows = c.execute(
            'SELECT * FROM clip_comments WHERE project_id=? AND clip_index=? ORDER BY timestamp_sec ASC, created_at ASC',
            (project_id, clip_index),
        ).fetchall()
    return [dict(r) for r in rows]


def create_comment(
    path: Path | str,
    project_id: str,
    clip_index: int,
    owner_id: str,
    *,
    timestamp_sec: float = 0.0,
    x: float = 0.5,
    y: float = 0.5,
    instruction: str,
) -> dict[str, Any]:
    clean = (instruction or '').strip()
    if not clean or len(clean) > 500:
        raise ValueError('Instruction must be 1-500 characters')
    cid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect_comments(path)) as c, c:
        c.execute(
            '''INSERT INTO clip_comments
               (id, project_id, clip_index, owner_id, timestamp_sec, x, y, instruction, status, revision_id, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)''',
            (cid, project_id, clip_index, owner_id, float(timestamp_sec), float(x), float(y), clean, 'open', None, now, now),
        )
    return {
        'id': cid,
        'project_id': project_id,
        'clip_index': clip_index,
        'owner_id': owner_id,
        'timestamp_sec': float(timestamp_sec),
        'x': float(x),
        'y': float(y),
        'instruction': clean,
        'status': 'open',
        'revision_id': None,
        'created_at': now,
        'updated_at': now,
    }


def update_comment(
    path: Path | str,
    project_id: str,
    clip_index: int,
    comment_id: str,
    *,
    instruction: str | None = None,
    status: str | None = None,
    timestamp_sec: float | None = None,
) -> dict[str, Any] | None:
    if status is not None and status not in ('open', 'resolved', 'dismissed'):
        raise ValueError('Invalid comment status')
    now = _utc_now()
    with closing(connect_comments(path)) as c, c:
        row = c.execute(
            'SELECT * FROM clip_comments WHERE id=? AND project_id=? AND clip_index=?',
            (comment_id, project_id, clip_index),
        ).fetchone()
        if not row:
            return None
        new_inst = row['instruction'] if instruction is None else instruction.strip()
        if not new_inst or len(new_inst) > 500:
            raise ValueError('Instruction must be 1-500 characters')
        new_status = row['status'] if status is None else status
        new_ts = row['timestamp_sec'] if timestamp_sec is None else float(timestamp_sec)
        c.execute(
            'UPDATE clip_comments SET instruction=?, status=?, timestamp_sec=?, updated_at=? WHERE id=?',
            (new_inst, new_status, new_ts, now, comment_id),
        )
        updated = c.execute('SELECT * FROM clip_comments WHERE id=?', (comment_id,)).fetchone()
    return dict(updated)


def mark_comments_resolved(path: Path | str, comment_ids: list[str], revision_id: str) -> None:
    if not comment_ids:
        return
    now = _utc_now()
    with closing(connect_comments(path)) as c, c:
        for cid in comment_ids:
            c.execute(
                "UPDATE clip_comments SET status='resolved', revision_id=?, updated_at=? WHERE id=?",
                (revision_id, now, cid),
            )


def _closest_aspect_ratio(w: int, h: int) -> str:
    if w <= 0 or h <= 0:
        return '9:16'
    ar = w / h
    targets = {'9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1.0, '16:9': 16 / 9}
    return min(targets.keys(), key=lambda k: abs(targets[k] - ar))


def extract_reference_style(
    video_path: Path,
    *,
    start: float | None = None,
    end: float | None = None,
) -> dict[str, Any]:
    """Run real FFmpeg/ffprobe + OpenCV cut-cadence and loudness analysis to build a style profile."""
    import cv2
    import numpy as np

    probe = media_env.probe_media(video_path)
    width = int(probe.get('width') or 0)
    height = int(probe.get('height') or 0)
    total_dur = float(probe.get('duration') or 0.0)
    aspect_ratio = _closest_aspect_ratio(width, height)

    s_sec = max(0.0, float(start)) if start is not None else 0.0
    e_sec = min(total_dur, float(end)) if (end is not None and total_dur > 0) else total_dur
    if e_sec <= s_sec:
        e_sec = max(s_sec + 1.0, total_dur)
    span = max(0.5, e_sec - s_sec)

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f'Unable to open reference video: {video_path}')
    fps = float(cap.get(cv2.CAP_PROP_FPS) or probe.get('fps') or 30.0)
    if fps <= 0:
        fps = 30.0
    step = max(1, int(round(fps * 0.25)))  # 4 samples/sec

    start_frame = int(round(s_sec * fps))
    end_frame = int(round(e_sec * fps))
    if start_frame > 0:
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)

    prev_gray = None
    prev_hist = None
    cut_times: list[float] = []
    motions: list[float] = []
    brightnesses: list[float] = []
    sampled = 0
    fidx = start_frame

    while fidx <= end_frame or end_frame <= 0:
        ret, frame = cap.read()
        if not ret:
            break
        if (fidx - start_frame) % step == 0:
            ts = round(fidx / fps, 3)
            small = cv2.resize(frame, (160, 90))
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            brightnesses.append(float(gray.mean() / 255.0))
            hist = cv2.calcHist([gray], [0], None, [32], [0, 256])
            cv2.normalize(hist, hist)
            if prev_hist is not None:
                corr = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_CORREL))
                sc = max(0.0, min(1.0, (1.0 - corr) / 2.0))
                if sc >= 0.16 and (not cut_times or ts - cut_times[-1] >= 0.4):
                    cut_times.append(ts)
            if prev_gray is not None:
                motions.append(float(np.abs(gray.astype(np.float32) - prev_gray.astype(np.float32)).mean() / 255.0))
            prev_gray = gray
            prev_hist = hist
            sampled += 1
        fidx += 1
    cap.release()

    cuts_per_min = round((len(cut_times) / span) * 60.0, 2)
    avg_shot_dur = round(span / (len(cut_times) + 1), 2)
    avg_motion = round(sum(motions) / max(1, len(motions)), 4)
    avg_bright = round(sum(brightnesses) / max(1, len(brightnesses)), 4)

    if avg_shot_dur <= 2.5 or cuts_per_min >= 20 or avg_motion >= 0.05:
        pacing = 'fast'
        rec_caption = 'pop'
        rec_silence_cut = True
    elif avg_shot_dur <= 5.5 or cuts_per_min >= 10:
        pacing = 'medium'
        rec_caption = 'bounce'
        rec_silence_cut = True
    else:
        pacing = 'slow'
        rec_caption = 'karaoke'
        rec_silence_cut = False

    audio_stats = audio_ops.measure_audio_stats(video_path, start=s_sec, end=e_sec) if media_env.has_audio_stream(video_path) else {}

    return {
        'aspect_ratio': aspect_ratio,
        'width': width,
        'height': height,
        'fps': round(fps, 2),
        'duration': round(span, 3),
        'frames_sampled': sampled,
        'cut_count': len(cut_times),
        'cut_timestamps': cut_times[:50],
        'cuts_per_minute': cuts_per_min,
        'avg_shot_duration_sec': avg_shot_dur,
        'avg_motion': avg_motion,
        'avg_brightness': avg_bright,
        'pacing': pacing,
        'audio': audio_stats,
        'recommended': {
            'ratio': aspect_ratio,
            'caption_style': rec_caption,
            'remove_silence': rec_silence_cut,
            'loudnorm': True,
            'denoise': True,
            'target_lufs': -14.0,
        },
        'extracted_at': _utc_now(),
    }


def _ollama_hook_for_clip(text: str) -> str | None:
    if os.environ.get('CLIPPER_OLLAMA') != '1':
        return None
    caps = media_env.capabilities()
    ol = caps.get('ollama') or {}
    models = ol.get('models') or []
    if not ol.get('available') or not models:
        return None
    try:
        base = os.environ.get('OLLAMA_HOST', 'http://127.0.0.1:11434').rstrip('/')
        resp = httpx.post(
            f'{base}/api/generate',
            json={
                'model': models[0],
                'prompt': f'Write a punchy 5-word video hook headline for this clip transcript. Return only the headline:\n{text[:300]}',
                'stream': False,
            },
            timeout=6.0,
        )
        if resp.status_code == 200:
            out = (resp.json().get('response') or '').strip().splitlines()[0].strip(' "\'')
            if out:
                return out[:80]
    except Exception:
        pass
    return None


def build_producer_plan(
    clips: list[dict[str, Any]],
    *,
    max_clips: int = 3,
    aspect_ratio: str = '9:16',
    resolution: str | None = None,
    caption_style: str | None = None,
    style_profile: dict[str, Any] | None = None,
    broll_assets: list[dict[str, Any]] | None = None,
    brand_kit: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Generate concrete Edit specs for top N clips using Ollama (if enabled) or deterministic local scoring."""
    eff_resolution = resolution or '720p'
    rec = (style_profile or {}).get('recommended') or {}
    eff_ratio = rec.get('ratio') or aspect_ratio or '9:16'
    eff_style = caption_style or rec.get('caption_style') or (brand_kit or {}).get('caption_style') or 'pop'
    if eff_style not in branding.CAPTION_PRESETS:
        eff_style = 'pop'
    accent = (brand_kit or {}).get('accent') or '#A3E635'

    indexed = list(enumerate(clips, 1))
    indexed.sort(key=lambda pair: float(pair[1].get('score', 0.0)), reverse=True)
    selected = indexed[: max(1, min(10, int(max_clips)))]

    engine_used = 'deterministic-local'
    plan_items: list[dict[str, Any]] = []
    for clip_index, clip in selected:
        words = clip.get('words') or []
        text = ' '.join(w.get('text', '').strip() for w in words).strip()
        hook = _ollama_hook_for_clip(text)
        if hook:
            engine_used = 'ollama+local'
        else:
            tokens = text.split()[:6]
            hook = ' '.join(tokens)[:72] if tokens else f'Highlight #{clip_index}'

        broll_suggestions = branding.suggest_broll_ranges(clip, broll_assets or [])
        broll_ranges = [
            {'asset_id': s['asset_id'], 'start': s['start'], 'end': s['end']}
            for s in broll_suggestions[:2]
        ]

        edit_spec = {
            'start': float(clip['start']),
            'end': float(clip['end']),
            'ratio': eff_ratio,
            'resolution': eff_resolution,
            'brand': {
                'style': eff_style,
                'accent': accent,
                'hook_text': hook,
            },
            'audio': {
                'remove_silence': bool(rec.get('remove_silence', False)),
                'denoise': bool(rec.get('denoise', True)),
                'loudnorm': bool(rec.get('loudnorm', True)),
            },
            'broll_ranges': broll_ranges,
        }
        plan_items.append({
            'clip_index': clip_index,
            'score': float(clip.get('score', 0.0)),
            'hook_text': hook,
            'broll_suggestions': broll_suggestions,
            'edit_spec': edit_spec,
        })

    return {
        'engine': engine_used,
        'clip_count': len(plan_items),
        'aspect_ratio': eff_ratio,
        'resolution': eff_resolution,
        'style_applied': bool(style_profile),
        'items': plan_items,
        'created_at': _utc_now(),
    }


def parse_comment_instructions(
    comments: list[dict[str, Any]],
    original_clip: dict[str, Any],
) -> tuple[dict[str, Any], list[str]]:
    """Parse concrete edit actions from pinned comments into an Edit payload dict."""
    start = float(original_clip['start'])
    end = float(original_clip['end'])
    ratio = '9:16'
    brand: dict[str, Any] = {'style': 'karaoke'}
    reframe: dict[str, Any] | None = None
    audio: dict[str, Any] | None = None
    applied: list[str] = []

    for c in comments:
        raw = str(c.get('instruction') or '').strip()
        low = raw.lower()
        if not low:
            continue

        # Aspect ratio
        for r_tok in ('9:16', '16:9', '1:1', '4:5'):
            if r_tok in low:
                ratio = r_tok
                applied.append(f'ratio={r_tok}')
                break
        else:
            if 'square' in low:
                ratio = '1:1'
                applied.append('ratio=1:1')
            elif 'landscape' in low or 'widescreen' in low:
                ratio = '16:9'
                applied.append('ratio=16:9')
            elif 'vertical' in low:
                ratio = '9:16'
                applied.append('ratio=9:16')

        # Caption preset
        for preset in (
            'underline-accent', 'editorial-serif', 'box-highlight', 'viral-punch',
            'glass-pill', 'neon-glow', 'retro-vhs', 'brutalist', 'cinema',
            'bounce', 'pop', 'bold', 'clean', 'karaoke',
        ):
            if preset in low:
                brand['style'] = preset
                applied.append(f'caption_style={preset}')
                break

        # Zoom
        zm = re.search(r'zoom\s*(?:to\s*)?(\d+(?:\.\d+)?)', low)
        if zm:
            zval = max(1.0, min(2.0, float(zm.group(1))))
            reframe = {'mode': 'auto', 'zoom': zval}
            applied.append(f'zoom={zval}')
        elif 'zoom in' in low:
            reframe = {'mode': 'auto', 'zoom': 1.25}
            applied.append('zoom=1.25')

        # Trim start / end
        m_start = re.search(r'(?:trim|cut)\s+(?:first|start)?\s*(\d+(?:\.\d+)?)\s*s?', low)
        m_end = re.search(r'(?:trim|cut)\s+(?:last|end)\s*(\d+(?:\.\d+)?)\s*s?', low)
        if m_end:
            delta = float(m_end.group(1))
            if end - delta - start >= 0.6:
                end = round(end - delta, 3)
                applied.append(f'trim_end=-{delta}s')
        elif m_start:
            delta = float(m_start.group(1))
            if end - (start + delta) >= 0.6:
                start = round(start + delta, 3)
                applied.append(f'trim_start=+{delta}s')

        # Audio / speech enhancement / silence
        if any(k in low for k in ('enhance speech', 'denoise', 'loudnorm', 'clean audio')):
            audio = dict(audio or {}, denoise=True, loudnorm=True)
            applied.append('enhance_speech')
        if any(k in low for k in ('remove silence', 'silence cut', 'cut silence', 'dead air')):
            audio = dict(audio or {}, remove_silence=True)
            applied.append('remove_silence')

        # Hook text
        hm = re.search(r'hook\s*:\s*["\']?([^"\']{2,100})["\']?', raw, flags=re.IGNORECASE)
        if hm:
            brand['hook_text'] = hm.group(1).strip()
            applied.append(f"hook_text={brand['hook_text']}")

    payload: dict[str, Any] = {
        'start': start,
        'end': end,
        'ratio': ratio,
        'resolution': '720p',
        'brand': brand,
    }
    if reframe is not None:
        payload['reframe'] = reframe
    if audio is not None:
        payload['audio'] = audio
    return payload, applied
