"""Visual frame indexing (OpenCV) and hybrid transcript+visual re-query for ClipAnything."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from clipper import vision
from clipper.engine import candidates
from clipper.intelligence import score_candidate

VISUAL_QUERY_SIGNALS: dict[str, tuple[str, ...]] = {
    'face': ('face', 'faces', 'person', 'speaker', 'talking', 'portrait', 'closeup', 'close-up', 'close up', 'reaction'),
    'closeup': ('closeup', 'close-up', 'close up', 'tight', 'portrait'),
    'motion': ('motion', 'movement', 'moving', 'action', 'fast', 'dynamic', 'energetic', 'active'),
    'scene_change': ('scene', 'cut', 'cuts', 'transition', 'change', 'shot', 'b-roll', 'broll'),
    'bright': ('bright', 'light', 'sunny', 'daylight', 'vibrant', 'lit'),
    'dark': ('dark', 'dim', 'night', 'moody', 'shadow', 'low-light'),
    'static': ('static', 'calm', 'still', 'steady', 'talking head'),
}


def _tokens(text: str) -> set[str]:
    return set(re.findall(r'[a-z0-9]+', (text or '').lower()))


def build_visual_index(
    video_path: Path,
    *,
    sample_interval: float = 0.5,
    window_size: float = 4.0,
) -> dict[str, Any]:
    """Sample frames with OpenCV and compute per-window visual metrics and tags."""
    import cv2
    import numpy as np

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f'Unable to open video for visual indexing: {video_path}')

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    if fps <= 0:
        fps = 30.0
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration = frame_count / fps if frame_count > 0 else 0.0
    cascades = vision._load_cascades(cv2)

    step_frames = max(1, int(round(fps * max(0.2, sample_interval))))
    frames_data: list[dict[str, Any]] = []
    prev_gray = None
    prev_hist = None

    idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if idx % step_frames == 0:
            ts = round(idx / fps, 3)
            # Resize for fast consistent analysis
            h, w = frame.shape[:2]
            scale = min(1.0, 320.0 / max(1, w))
            small = cv2.resize(frame, (max(32, int(w * scale)), max(32, int(h * scale)))) if scale < 1.0 else frame
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            brightness = float(gray.mean() / 255.0)

            hist = cv2.calcHist([gray], [0], None, [32], [0, 256])
            cv2.normalize(hist, hist)
            if prev_hist is not None:
                corr = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_CORREL))
                scene_change = max(0.0, min(1.0, (1.0 - corr) / 2.0))
            else:
                scene_change = 0.0

            if prev_gray is not None and prev_gray.shape == gray.shape:
                motion = float(np.abs(gray.astype(np.float32) - prev_gray.astype(np.float32)).mean() / 255.0)
            else:
                motion = 0.0

            raw_boxes: list[tuple[int, int, int, int]] = []
            for _, clf in cascades:
                detected = clf.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(24, 24))
                for (bx, by, bw, bh) in detected:
                    raw_boxes.append((int(bx), int(by), int(bw), int(bh)))
            boxes = vision._merge_boxes(raw_boxes)
            area = max(1, gray.shape[0] * gray.shape[1])
            face_area = max(((bw * bh) / area for (_, _, bw, bh) in boxes), default=0.0)

            frames_data.append({
                'time': ts,
                'brightness': round(brightness, 4),
                'scene_change': round(scene_change, 4),
                'motion': round(motion, 4),
                'face_count': len(boxes),
                'face_area_ratio': round(face_area, 4),
            })
            prev_gray = gray
            prev_hist = hist
        idx += 1

    cap.release()
    if duration <= 0 and frames_data:
        duration = frames_data[-1]['time'] + sample_interval

    windows: list[dict[str, Any]] = []
    if frames_data:
        win = max(1.0, float(window_size))
        t = 0.0
        while t < max(duration, 0.5):
            w_end = min(duration, t + win)
            if w_end - t < 0.5 and windows:
                break
            chunk = [f for f in frames_data if t <= f['time'] <= w_end]
            if not chunk:
                chunk = [min(frames_data, key=lambda f: abs(f['time'] - (t + w_end) / 2.0))]
            avg_bright = sum(f['brightness'] for f in chunk) / len(chunk)
            max_scene = max(f['scene_change'] for f in chunk)
            avg_motion = sum(f['motion'] for f in chunk) / len(chunk)
            face_frames = sum(1 for f in chunk if f['face_count'] > 0)
            face_ratio = face_frames / len(chunk)
            max_faces = max(f['face_count'] for f in chunk)
            max_face_area = max(f['face_area_ratio'] for f in chunk)

            tags: list[str] = []
            if face_ratio > 0:
                tags.append('face')
            if max_face_area >= 0.08:
                tags.append('close-up face')
            if avg_motion >= 0.04:
                tags.append('high motion')
            elif avg_motion < 0.015:
                tags.append('static')
            if max_scene >= 0.15:
                tags.append('scene change')
            if avg_bright >= 0.55:
                tags.append('bright')
            elif avg_bright <= 0.25:
                tags.append('dark')

            windows.append({
                'start': round(t, 3),
                'end': round(w_end, 3),
                'avg_brightness': round(avg_bright, 4),
                'max_scene_change': round(max_scene, 4),
                'avg_motion': round(avg_motion, 4),
                'face_presence_ratio': round(face_ratio, 4),
                'max_face_count': max_faces,
                'max_face_area_ratio': round(max_face_area, 4),
                'visual_tags': tags,
            })
            t += win

    return {
        'duration': round(duration, 3),
        'fps': round(fps, 3),
        'frames_sampled': len(frames_data),
        'source_mtime': video_path.stat().st_mtime,
        'frames': frames_data,
        'windows': windows,
    }


def get_or_build_visual_index(project_dir: Path, *, force: bool = False) -> dict[str, Any]:
    src = project_dir / 'source.mp4'
    if not src.is_file():
        return {'duration': 0.0, 'fps': 0.0, 'frames_sampled': 0, 'frames': [], 'windows': []}
    cache_path = project_dir / 'visual_index.json'
    src_mtime = src.stat().st_mtime
    if not force and cache_path.is_file():
        try:
            cached = json.loads(cache_path.read_text())
            if abs(float(cached.get('source_mtime', -1)) - src_mtime) < 1e-3 and cached.get('windows') is not None:
                return cached
        except Exception:
            pass
    index = build_visual_index(src)
    cache_path.write_text(json.dumps(index))
    return index


def _window_visual_metrics(visual_index: dict[str, Any], start: float, end: float) -> dict[str, Any]:
    frames = [f for f in visual_index.get('frames', []) if start <= f['time'] <= end]
    if not frames:
        all_frames = visual_index.get('frames', [])
        if all_frames:
            mid = (start + end) / 2.0
            frames = [min(all_frames, key=lambda f: abs(f['time'] - mid))]
    if not frames:
        return {
            'avg_brightness': 0.0,
            'max_scene_change': 0.0,
            'avg_motion': 0.0,
            'face_presence_ratio': 0.0,
            'max_face_count': 0,
            'max_face_area_ratio': 0.0,
        }
    return {
        'avg_brightness': round(sum(f['brightness'] for f in frames) / len(frames), 4),
        'max_scene_change': round(max(f['scene_change'] for f in frames), 4),
        'avg_motion': round(sum(f['motion'] for f in frames) / len(frames), 4),
        'face_presence_ratio': round(sum(1 for f in frames if f['face_count'] > 0) / len(frames), 4),
        'max_face_count': max(f['face_count'] for f in frames),
        'max_face_area_ratio': round(max(f['face_area_ratio'] for f in frames), 4),
    }


def _detect_visual_intents(query: str) -> list[str]:
    q_lower = (query or '').lower()
    matched: list[str] = []
    for intent, phrases in VISUAL_QUERY_SIGNALS.items():
        if any(p in q_lower for p in phrases):
            matched.append(intent)
    return matched


def _score_visual_window(metrics: dict[str, Any], intents: list[str]) -> tuple[float, list[str]]:
    signals: list[str] = []
    if not intents:
        # Mild baseline visual quality score (0..100)
        base = (
            metrics['face_presence_ratio'] * 40.0
            + min(1.0, metrics['avg_motion'] * 8.0) * 30.0
            + min(1.0, metrics['max_scene_change'] * 2.5) * 30.0
        )
        if metrics['face_presence_ratio'] > 0:
            signals.append('face_present')
        if metrics['avg_motion'] >= 0.03:
            signals.append('motion')
        if metrics['max_scene_change'] >= 0.15:
            signals.append('scene_change')
        return round(min(100.0, base), 2), signals

    scores: list[float] = []
    for intent in intents:
        if intent == 'face':
            s = min(100.0, metrics['face_presence_ratio'] * 85.0 + min(1.0, metrics['max_face_area_ratio'] * 5.0) * 15.0)
            if metrics['face_presence_ratio'] > 0:
                signals.append('face_present')
            scores.append(s)
        elif intent == 'closeup':
            s = min(100.0, metrics['max_face_area_ratio'] * 450.0 + metrics['face_presence_ratio'] * 30.0)
            if metrics['max_face_area_ratio'] >= 0.05:
                signals.append('close_up_face')
            scores.append(s)
        elif intent == 'motion':
            s = min(100.0, metrics['avg_motion'] * 650.0)
            if metrics['avg_motion'] >= 0.02:
                signals.append('high_motion')
            scores.append(s)
        elif intent == 'scene_change':
            s = min(100.0, metrics['max_scene_change'] * 220.0)
            if metrics['max_scene_change'] >= 0.10:
                signals.append('scene_change')
            scores.append(s)
        elif intent == 'bright':
            s = min(100.0, metrics['avg_brightness'] * 125.0)
            if metrics['avg_brightness'] >= 0.45:
                signals.append('bright_frame')
            scores.append(s)
        elif intent == 'dark':
            s = min(100.0, (1.0 - metrics['avg_brightness']) * 125.0)
            if metrics['avg_brightness'] <= 0.35:
                signals.append('dark_frame')
            scores.append(s)
        elif intent == 'static':
            s = min(100.0, max(0.0, (1.0 - metrics['avg_motion'] * 10.0) * 100.0))
            if metrics['avg_motion'] < 0.03:
                signals.append('static_frame')
            scores.append(s)
    return round(sum(scores) / max(1, len(scores)), 2), signals


def search_project(
    project_dir: Path,
    query: str,
    *,
    limit: int = 5,
    min_duration: float = 2.0,
    max_duration: float = 60.0,
) -> dict[str, Any]:
    """Re-query an existing project combining transcript search and OpenCV visual frame index."""
    clean_q = (query or '').strip()
    limit = max(1, min(20, int(limit)))

    words: list[dict[str, Any]] = []
    tfile = project_dir / 'transcript.json'
    if tfile.is_file():
        try:
            words = json.loads(tfile.read_text()).get('words') or []
        except Exception:
            words = []
    if not words:
        rfile = project_dir / 'request.json'
        if rfile.is_file():
            try:
                words = json.loads(rfile.read_text()).get('words') or []
            except Exception:
                words = []

    visual_index = get_or_build_visual_index(project_dir)
    intents = _detect_visual_intents(clean_q)
    q_tokens = _tokens(clean_q)

    # Collect candidate windows from existing manifest clips, transcript candidates, and visual windows
    windows_raw: list[tuple[float, float, list[dict[str, Any]]]] = []
    manifest_file = project_dir / 'manifest.json'
    if manifest_file.is_file():
        try:
            for c in json.loads(manifest_file.read_text()):
                windows_raw.append((float(c['start']), float(c['end']), c.get('words') or []))
        except Exception:
            pass

    if words:
        span = max(0.5, words[-1]['end'] - words[0]['start'])
        eff_min = min(float(min_duration), max(0.5, span * 0.4))
        for c in candidates(words, limit=10, query=clean_q, min_duration=eff_min, max_duration=max_duration):
            windows_raw.append((float(c['start']), float(c['end']), c.get('words') or []))

    for vw in visual_index.get('windows', []):
        s, e = float(vw['start']), float(vw['end'])
        w_in = [w for w in words if w['end'] > s and w['start'] < e]
        windows_raw.append((s, e, w_in))

    # Deduplicate near-identical windows
    deduped: list[tuple[float, float, list[dict[str, Any]]]] = []
    for s, e, ws in windows_raw:
        if e - s < 0.4:
            continue
        if any(abs(s - ds) < 0.5 and abs(e - de) < 0.5 for ds, de, _ in deduped):
            continue
        deduped.append((s, e, ws))

    results: list[dict[str, Any]] = []
    for s, e, ws in deduped:
        text = ' '.join(w['text'].strip() for w in ws).strip()
        w_tokens = _tokens(text)
        overlap = sorted(q_tokens & w_tokens) if q_tokens else []
        if ws:
            scored = score_candidate(ws, query=clean_q)
            base_t = float(scored['score'])
            overlap_boost = (len(overlap) / max(1, len(q_tokens))) * 45.0 if q_tokens else 0.0
            transcript_score = round(min(100.0, base_t * 0.55 + overlap_boost), 2)
        else:
            transcript_score = 0.0

        metrics = _window_visual_metrics(visual_index, s, e)
        visual_score, vis_signals = _score_visual_window(metrics, intents)

        matched_signals = list(vis_signals)
        if overlap:
            matched_signals.extend(f'transcript:{tok}' for tok in overlap[:5])

        if intents and overlap:
            combined = round(0.5 * transcript_score + 0.5 * visual_score, 2)
        elif intents:
            combined = round(0.2 * transcript_score + 0.8 * visual_score, 2)
        elif q_tokens:
            combined = round(0.8 * transcript_score + 0.2 * visual_score, 2)
        else:
            combined = round(0.6 * transcript_score + 0.4 * visual_score, 2)

        results.append({
            'start': round(s, 3),
            'end': round(e, 3),
            'duration': round(e - s, 3),
            'text': text,
            'transcript_score': transcript_score,
            'visual_score': visual_score,
            'combined_score': combined,
            'matched_signals': matched_signals,
            'visual_metrics': metrics,
        })

    results.sort(key=lambda r: (r['combined_score'], r['visual_score'], r['transcript_score']), reverse=True)
    return {
        'query': clean_q,
        'visual_intents': intents,
        'frames_indexed': visual_index.get('frames_sampled', 0),
        'results': results[:limit],
    }
