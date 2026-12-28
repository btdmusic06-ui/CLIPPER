"""Engine 3 — Real OpenCV face & active-speaker tracking and dynamic reframe."""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field, model_validator
from clipper.gaming_split import GamingSplit, filter_graph as gaming_filter_graph

SAFE_ZONES = {
    '9:16': {'top': 0.14, 'bottom': 0.22, 'left': 0.06, 'right': 0.16},
    '4:5': {'top': 0.10, 'bottom': 0.16, 'left': 0.06, 'right': 0.08},
    '1:1': {'top': 0.08, 'bottom': 0.14, 'left': 0.06, 'right': 0.06},
    '16:9': {'top': 0.08, 'bottom': 0.12, 'left': 0.05, 'right': 0.05},
}


class ReframeOptions(BaseModel):
    mode: str = Field(default='auto', pattern=r'^(auto|manual|split|fit|gaming_split)$')
    require_detected: bool = False  # Explicit tracking revisions never silently become centre crops.
    offset_x: float = Field(default=0.0, ge=-1.0, le=1.0)
    offset_y: float = Field(default=0.0, ge=-1.0, le=1.0)
    zoom: float = Field(default=1.0, ge=1.0, le=2.0)
    gaming: GamingSplit | None = None

    @model_validator(mode='after')
    def gaming_mode(self):
        if self.mode == 'gaming_split':
            if self.gaming is None or self.require_detected:
                raise ValueError('Gaming Split needs two manual regions, not face detection.')
        elif self.gaming is not None:
            raise ValueError('Gaming Split regions require gaming_split mode.')
        return self


def _load_cascades(cv2):
    cascades = []
    for fname in ('haarcascade_frontalface_default.xml', 'haarcascade_frontalface_alt2.xml', 'haarcascade_profileface.xml'):
        p = Path(cv2.data.haarcascades) / fname
        if p.is_file():
            clf = cv2.CascadeClassifier(str(p))
            if not clf.empty():
                cascades.append((fname, clf))
    return cascades


def _mouth_motion_energy(prev_gray, curr_gray, box: tuple[int, int, int, int]) -> float:
    """Estimate active-speaker mouth/jaw motion energy in the lower 40% of a face box."""
    if prev_gray is None or curr_gray is None:
        return 0.0
    x, y, w, h = box
    ih, iw = curr_gray.shape[:2]
    mx0 = max(0, x + int(w * 0.2))
    mx1 = min(iw, x + int(w * 0.8))
    my0 = max(0, y + int(h * 0.55))
    my1 = min(ih, y + int(h * 0.98))
    if mx1 - mx0 < 6 or my1 - my0 < 6:
        return 0.0
    roi_prev = prev_gray[my0:my1, mx0:mx1]
    roi_curr = curr_gray[my0:my1, mx0:mx1]
    if roi_prev.shape != roi_curr.shape:
        return 0.0
    diff = abs(roi_curr.astype('float32') - roi_prev.astype('float32'))
    return float(diff.mean() / 255.0)


def _merge_boxes(boxes: list[tuple[int, int, int, int]]) -> list[tuple[int, int, int, int]]:
    """Deduplicate overlapping boxes from multiple Haar cascades using IoU."""
    if not boxes:
        return []
    ordered = sorted(boxes, key=lambda b: b[2] * b[3], reverse=True)
    kept: list[tuple[int, int, int, int]] = []
    for b in ordered:
        bx, by, bw, bh = b
        overlap = False
        for kx, ky, kw, kh in kept:
            ix0, iy0 = max(bx, kx), max(by, ky)
            ix1, iy1 = min(bx + bw, kx + kw), min(by + bh, ky + kh)
            if ix1 > ix0 and iy1 > iy0:
                inter = (ix1 - ix0) * (iy1 - iy0)
                union = bw * bh + kw * kh - inter
                if union > 0 and inter / union > 0.35:
                    overlap = True
                    break
        if not overlap:
            kept.append(b)
    return kept


def smooth_crop_keyframes(
    samples: list[dict[str, Any]],
    source_width: int,
    source_height: int,
    target_w: int = 1080,
    target_h: int = 1920,
    alpha: float = 0.25,
    deadband_ratio: float = 0.04,
) -> list[dict[str, Any]]:
    """Produce smoothed crop coordinates with hysteresis deadband to prevent jitter."""
    if source_width <= 0 or source_height <= 0:
        return []
    target_ar = target_w / max(target_h, 1)
    source_ar = source_width / max(source_height, 1)

    if source_ar >= target_ar:
        crop_w = min(source_width, max(2, int(round(source_height * target_ar)) // 2 * 2))
        crop_h = source_height
    else:
        crop_w = source_width
        crop_h = min(source_height, max(2, int(round(source_width / target_ar)) // 2 * 2))

    max_x = max(0, source_width - crop_w)
    max_y = max(0, source_height - crop_h)
    cur_x = max_x / 2.0
    cur_y = max_y / 2.0
    deadband_x = max(2.0, source_width * deadband_ratio)
    deadband_y = max(2.0, source_height * deadband_ratio)

    out: list[dict[str, Any]] = []
    previous_face = None
    for s in sorted(samples, key=lambda item: item['time']):
        cx = float(s.get('center_x', source_width / 2.0))
        cy = float(s.get('center_y', source_height / 2.0))
        target_x = max(0.0, min(float(max_x), cx - crop_w / 2.0))
        target_y = max(0.0, min(float(max_y), cy - crop_h / 2.0))
        switch = bool(s.get('face_detected') and previous_face and (
            abs(cx - previous_face[0]) > source_width * .28 or abs(cy - previous_face[1]) > source_height * .35))
        if s.get('face_detected'):
            if previous_face is None or switch:
                # Lock immediately on acquisition/speaker switch; never pan through empty space.
                cur_x, cur_y = target_x, target_y
            previous_face = (cx, cy)
        if abs(target_x - cur_x) > deadband_x:
            cur_x += (target_x - cur_x) * alpha
        if abs(target_y - cur_y) > deadband_y:
            cur_y += (target_y - cur_y) * alpha
        out.append({
            'time': round(float(s['time']), 3),
            'cut': switch,
            'x': round(cur_x, 1),
            'y': round(cur_y, 1),
            'width': crop_w,
            'height': crop_h,
            'x_norm': round(cur_x / max(1, source_width), 4),
            'y_norm': round(cur_y / max(1, source_height), 4),
        })
    return out


def analyze_video_tracking(
    video: str | Path,
    start: float,
    end: float,
    *,
    sample_interval: float = 0.5,
    target_ratio: str = '9:16',
    hook_window: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Track faces and active-speaker mouth energy across [start, end] using OpenCV."""
    import cv2

    cap = cv2.VideoCapture(str(video))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    cascades = _load_cascades(cv2)

    samples: list[dict[str, Any]] = []
    keyframes: list[dict[str, Any]] = []
    detected_frames = 0
    total_frames = 0
    max_faces_seen = 0
    detector_used = 'opencv-haar-mouth-activity'
    prev_x = width / 2.0 if width else 0.0
    prev_y = height / 2.0 if height else 0.0
    prev_gray = None

    try:
        t = float(start)
        step = max(0.2, float(sample_interval))
        # Seek once and then read forward. A seek per sample makes the decoder
        # restart from the previous keyframe every time.
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
        half_frame = 0.5 / fps if fps > 0 else 0.02
        while t < end and width > 0 and height > 0:
            ok = cap.grab()
            while ok and cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0 < t - half_frame:
                ok = cap.grab()
            ok, frame = cap.retrieve() if ok else (False, None)
            if not ok or frame is None:
                break
            total_frames += 1
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            scale = 1.0
            det_gray = gray
            if width > 640:
                scale = 640.0 / width
                det_gray = cv2.resize(gray, (640, max(1, int(round(height * scale)))))

            raw_boxes: list[tuple[int, int, int, int]] = []
            detector_name = 'opencv-haar-mouth-activity'
            insight_faces = None
            try:
                from clipper.analysis.faces import detect_faces_insightface
                insight_faces = detect_faces_insightface(frame)
            except Exception:
                insight_faces = None
            if insight_faces:
                detector_name = 'insightface-onnx-mouth-activity'
                for face in insight_faces:
                    raw_boxes.append((int(face['x']), int(face['y']), int(face['w']), int(face['h'])))
            else:
                for idx, (_name, clf) in enumerate(cascades):
                    found = clf.detectMultiScale(det_gray, 1.12, 4, minSize=(24, 24))
                    for (fx, fy, fw, fh) in found:
                        raw_boxes.append((
                            int(round(fx / scale)),
                            int(round(fy / scale)),
                            int(round(fw / scale)),
                            int(round(fh / scale)),
                        ))
                    if raw_boxes and idx == 0:
                        break

            boxes = _merge_boxes(raw_boxes)
            if detector_name.startswith('insightface'):
                detector_used = detector_name
            max_faces_seen = max(max_faces_seen, len(boxes))

            best_box = None
            active_score = 0.0
            if boxes:
                detected_frames += 1
                scored = []
                for b in boxes:
                    bx, by, bw, bh = b
                    cx = bx + bw / 2.0
                    area = (bw * bh) / max(1.0, float(width * height))
                    continuity = 1.0 / (1.0 + abs(cx - prev_x) / max(1.0, float(width)) * 2.0)
                    mouth = _mouth_motion_energy(prev_gray, gray, b)
                    # Weight face prominence + continuity + mouth motion activity
                    priority = area * 4.0 + continuity * 0.6 + mouth * 6.0
                    scored.append((priority, mouth, b))
                scored.sort(key=lambda item: item[0], reverse=True)
                _, active_score, best_box = scored[0]
                bx, by, bw, bh = best_box
                prev_x = bx + bw / 2.0
                prev_y = by + bh / 2.0

            rel_t = round(max(0.0, t - start), 3)
            samples.append({
                'time': rel_t,
                'center_x': round(prev_x, 2),
                'center_y': round(prev_y, 2),
                'face_detected': best_box is not None,
                'active_score': round(active_score, 4),
            })

            kf: dict[str, Any] = {
                't': rel_t,
                'center_x': round(prev_x / max(1, width), 4),
                'center_y': round(prev_y / max(1, height), 4),
                'face_detected': best_box is not None,
                'active_score': round(active_score, 4),
                'face_count': len(boxes),
            }
            if best_box is not None:
                bx, by, bw, bh = best_box
                kf['box'] = {
                    'x': round(bx / width, 4),
                    'y': round(by / height, 4),
                    'w': round(bw / width, 4),
                    'h': round(bh / height, 4),
                }
            secondary = next((b for b in boxes if b != best_box), None)
            if secondary is not None:
                kf['secondary_box'] = {
                    'x': round(secondary[0] / width, 4),
                    'y': round(secondary[1] / height, 4),
                    'w': round(secondary[2] / width, 4),
                    'h': round(secondary[3] / height, 4),
                }
            keyframes.append(kf)
            prev_gray = gray
            t += step
    finally:
        cap.release()

    ratio_map = {'9:16': (1080, 1920), '1:1': (1080, 1080), '4:5': (1080, 1350), '16:9': (1920, 1080)}
    tw, th = ratio_map.get(target_ratio, (1080, 1920))
    crop_kf = smooth_crop_keyframes(samples, width, height, tw, th)
    for kf, ck in zip(keyframes, crop_kf):
        kf['crop_x_norm'] = ck['x_norm']
        kf['crop_y_norm'] = ck['y_norm']

    confidence = round(detected_frames / max(1, total_frames), 4) if total_frames else 0.0
    duration = round(max(0.0, end - start), 3)

    return {
        'detector': detector_used,
        'source_width': width,
        'source_height': height,
        'fps': round(fps, 3) if math.isfinite(fps) else 0.0,
        'duration': duration,
        'frames_sampled': total_frames,
        'faces_detected_frames': detected_frames,
        'tracking_confidence': confidence,
        'speaker_count_estimate': max_faces_seen,
        'samples': samples,
        'crop_path': crop_kf,
        'keyframes': keyframes,
        'safe_zone': SAFE_ZONES.get(target_ratio, SAFE_ZONES['9:16']),
        'hook_window': hook_window or {'start': 0.0, 'end': min(3.5, duration), 'score': None, 'label': 'Opening'},
    }


def tracking_window(tracking: dict, start: float, end: float) -> dict:
    """Cut analysis on the same clock as the selected source trim, never borrowing a face from another shot."""
    result = dict(tracking)
    for name, key in [('samples', 'time'), ('keyframes', 't'), ('crop_path', 'time')]:
        result[name] = [
            {**point, key: round(float(point[key]) - start, 4)} for point in tracking.get(name, [])
            if isinstance(point, dict) and isinstance(point.get(key), (int, float))
            and start <= point[key] < end
        ]
    result['duration'] = round(end - start, 4)
    result['frames_sampled'] = len(result['keyframes'])
    result['faces_detected_frames'] = sum(bool(k.get('face_detected')) for k in result['keyframes'])
    result['tracking_confidence'] = result['faces_detected_frames'] / max(1, result['frames_sampled'])
    return result


def distinct_pair(frame: dict):
    """Spatial left/right order keeps panels stable when the primary speaker changes."""
    if not isinstance(frame, dict) or not frame.get('face_detected'):
        return None
    centers = []
    for key in ('box', 'secondary_box'):
        b = frame.get(key)
        if not isinstance(b, dict):
            return None
        try:
            x, y, w, h = (float(b[d]) for d in ('x', 'y', 'w', 'h'))
        except (TypeError, ValueError, KeyError):
            return None
        if not all(math.isfinite(v) for v in (x, y, w, h)) or not (0 < w <= 1 and 0 < h <= 1):
            return None
        cx, cy = x + w / 2, y + h / 2
        if not (0 <= cx <= 1 and 0 <= cy <= 1):
            return None
        centers.append((cx, cy))
    if abs(centers[0][0] - centers[1][0]) < 0.035:
        return None  # Older manifests sometimes recorded the primary face twice.
    return sorted(centers)


def piecewise_linear_expr(points: list[tuple[float, float]], max_points: int = 240, cut_times: tuple[float, ...] = ()) -> str:
    """FFmpeg expression interpolating (time, value) points.

    The if() calls form a balanced tree. One nested chain per point exceeds
    FFmpeg's expression depth after about 100 points, which failed the render.
    Points are uniformly decimated above max_points so long clips stay well
    below Windows' 32 KB CreateProcess command-line limit (WinError 206).
    """
    if not points:
        return '0'
    if max_points >= 2 and len(points) > max_points:
        step = (len(points) - 1) / (max_points - 1)
        points = [points[round(i * step)] for i in range(max_points)]
    ends: list[float] = []
    leaves: list[str] = []
    for (a, x), (b, y) in zip(points, points[1:]):
        if b <= a:
            continue
        hold = x == y or any(a < cut <= b for cut in cut_times)
        leaf = f'{x:.3f}' if hold else f'{x:.3f}+({y - x:.3f})*clip((t-{a:.3f})/{b - a:.3f},0,1)'
        if hold and leaves and leaves[-1] == leaf:
            ends[-1] = b  # merge a run where the crop does not move
            continue
        ends.append(b)
        leaves.append(leaf)
    leaves.append(f'{points[-1][1]:.3f}')

    def node(lo: int, hi: int) -> str:
        if lo == hi:
            return leaves[lo]
        mid = (lo + hi) // 2
        return f'if(lt(t,{ends[mid]:.3f}),{node(lo, mid)},{node(mid + 1, hi)})'

    return node(0, len(leaves) - 1)


def crop_expression_for_axis(
    path: list[dict[str, Any]],
    source_span: float,
    scaled_span: float,
    output_span: int,
    axis_key: str = 'x',
) -> str:
    """Build piecewise-linear FFmpeg crop expression for x or y."""
    default_expr = '(in_w-out_w)/2' if axis_key == 'x' else '(in_h-out_h)/2'
    if not path or source_span <= 0 or scaled_span <= output_span:
        return default_expr
    max_off = max(0.0, scaled_span - output_span)
    points = [
        (float(p['time']), max(0.0, min(max_off, float(p[axis_key]) * scaled_span / source_span)))
        for p in path
    ]
    return piecewise_linear_expr(points, cut_times=tuple(sorted(float(p['time']) for p in path if p.get('cut'))))


def build_reframe_filter(
    source_width: int,
    source_height: int,
    out_w: int,
    out_h: int,
    reframe: ReframeOptions | dict[str, Any] | None = None,
    tracking: dict[str, Any] | None = None,
) -> tuple[str, bool]:
    """Return (filter_fragment, is_split_complex).

    When is_split_complex is False, filter_fragment is a simple single-stream `-vf` chain
    ending at exact (out_w, out_h) with setsar=1.
    When is_split_complex is True, filter_fragment is a split-screen filter_complex snippet
    expecting `[in_v]` and producing `[reframed]`.
    """
    opts = reframe if isinstance(reframe, ReframeOptions) else ReframeOptions(**(reframe or {}))

    if opts.mode == 'gaming_split':
        if out_h * 9 != out_w * 16:
            raise ValueError('Gaming Split requires the 9:16 portrait canvas.')
        return gaming_filter_graph(opts.gaming, out_w, out_h), True

    if opts.mode == 'fit':
        vf = (
            f'scale={out_w}:{out_h}:force_original_aspect_ratio=decrease:flags=lanczos,'
            f'pad={out_w}:{out_h}:(ow-iw)/2:(oh-ih)/2,setsar=1'
        )
        return vf, False

    if opts.mode == 'split' and out_h >= out_w:
        half_h = (out_h // 2) // 2 * 2
        rem_h = out_h - half_h
        # The non-strict legacy split retains manual left/right defaults with no pair.
        top_x, bot_x = '(in_w-out_w)*0.2', '(in_w-out_w)*0.8'
        top_y = bot_y = '(in_h-out_h)/2'
        pairs = [(float(k['t']), pair) for k in (tracking or {}).get('keyframes', [])
                 if (pair := distinct_pair(k)) and isinstance(k.get('t'), (float, int)) and math.isfinite(k['t'])]
        if pairs:
            def follow(panel, axis, dim):
                path = sorted((t, p[panel][axis]) for t, p in pairs)
                expr = piecewise_linear_expr(path, max_points=32)
                return f'clip(in_{dim}*({expr})-out_{dim}/2,0,in_{dim}-out_{dim})'
            top_x, top_y = follow(0, 0, 'w'), follow(0, 1, 'h')
            bot_x, bot_y = follow(1, 0, 'w'), follow(1, 1, 'h')
        fc = (
            f'[in_v]split=2[sp_top][sp_bot];'
            f"[sp_top]scale={out_w}:{half_h}:force_original_aspect_ratio=increase:flags=lanczos,crop={out_w}:{half_h}:x='{top_x}':y='{top_y}',setsar=1[v_top];"
            f"[sp_bot]scale={out_w}:{rem_h}:force_original_aspect_ratio=increase:flags=lanczos,crop={out_w}:{rem_h}:x='{bot_x}':y='{bot_y}',setsar=1[v_bot];"
            f'[v_top][v_bot]vstack=inputs=2[reframed]'
        )
        return fc, True

    zoom = max(1.0, min(2.0, float(opts.zoom)))
    scale_w = int(round(out_w * zoom)) // 2 * 2
    scale_h = int(round(out_h * zoom)) // 2 * 2

    if opts.mode == 'manual':
        fx = (opts.offset_x + 1.0) / 2.0
        fy = (opts.offset_y + 1.0) / 2.0
        vf = (
            f'scale={scale_w}:{scale_h}:force_original_aspect_ratio=increase:flags=lanczos,'
            f"crop={out_w}:{out_h}:x='(in_w-out_w)*{fx:.4f}':y='(in_h-out_h)*{fy:.4f}',setsar=1"
        )
        return vf, False

    # Auto mode: use smoothed face/active-speaker crop expression when available
    if tracking and tracking.get('samples') and source_width > 0 and source_height > 0:
        path = smooth_crop_keyframes(tracking['samples'], source_width, source_height, out_w, out_h)
        target_ar = out_w / max(1, out_h)
        source_ar = source_width / max(1, source_height)
        if source_ar >= target_ar:
            scaled_w = source_width * (scale_h / source_height)
            expr_x = crop_expression_for_axis(path, source_width, scaled_w, out_w, 'x')
            vf = (
                f'scale={scale_w}:{scale_h}:force_original_aspect_ratio=increase:flags=lanczos,'
                f"crop={out_w}:{out_h}:x='{expr_x}':y='(in_h-out_h)/2',setsar=1"
            )
            return vf, False
        else:
            scaled_h = source_height * (scale_w / source_width)
            expr_y = crop_expression_for_axis(path, source_width, scaled_h, out_h, 'y')
            vf = (
                f'scale={scale_w}:{scale_h}:force_original_aspect_ratio=increase:flags=lanczos,'
                f"crop={out_w}:{out_h}:x='(in_w-out_w)/2':y='{expr_y}',setsar=1"
            )
            return vf, False

    vf = f'scale={scale_w}:{scale_h}:force_original_aspect_ratio=increase:flags=lanczos,crop={out_w}:{out_h},setsar=1'
    return vf, False
