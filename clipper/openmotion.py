"""Native OpenMotion motion-graphics engine & Motion Package v0.2 compositor.

Inspired by and compatible with OpenMotion (https://github.com/nexu-io/openmotion,
Apache-2.0) and its Motion Package v0.2 document format (MOTION.md, DESIGN.md,
motion-package.json). Renders real anti-aliased animated title slates, branded
intros/outros, lower-thirds, brand bugs, reactive audio waveforms, progress bars,
color grades, transitions, and animated captions directly into H.264 MP4 outputs
using local Pillow, OpenCV, NumPy, and FFmpeg — $0/render with no mandatory
external API keys and no bundled proprietary/Webflow-licensed JS binaries.
"""
from __future__ import annotations

import hashlib
import html
import io
import json
import math
import os
import re
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import httpx
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from clipper import auto_edit, branding, brandkit, editor, media_env, producer, render_engines, watermark

OPENMOTION_SPEC_VERSION = '0.2'
HEX_COLOR_RE = re.compile(r'^#[0-9a-fA-F]{6}$')

PLATFORM_PRESETS: dict[str, dict[str, Any]] = {
    'tiktok': {
        'id': 'tiktok',
        'label': 'TikTok (9:16)',
        'ratio': '9:16',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 600,
    },
    'instagram_reels': {
        'id': 'instagram_reels',
        'label': 'Instagram Reels (9:16)',
        'ratio': '9:16',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 90,
    },
    'youtube_shorts': {
        'id': 'youtube_shorts',
        'label': 'YouTube Shorts (9:16)',
        'ratio': '9:16',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 180,
    },
    'feed_portrait': {
        'id': 'feed_portrait',
        'label': 'Portrait Feed (4:5)',
        'ratio': '4:5',
        'width': 1080,
        'height': 1350,
        'max_duration_s': 300,
    },
    'linkedin': {
        'id': 'linkedin',
        'label': 'LinkedIn (1:1)',
        'ratio': '1:1',
        'width': 1080,
        'height': 1080,
        'max_duration_s': 600,
    },
    'youtube': {
        'id': 'youtube',
        'label': 'YouTube (16:9)',
        'ratio': '16:9',
        'width': 1920,
        'height': 1080,
        'max_duration_s': 3600,
    },
}

OPENMOTION_STYLES: dict[str, dict[str, Any]] = {
    'podcast_captions': {
        'id': 'podcast_captions',
        'name': 'Podcast captions',
        'tagline': 'Kinetic speech-synced captions + reactive waveform',
        'description': (
            'Crisp studio grade, bold pop captions synced to speech, a live '
            'brand-tinted audio waveform bar, top speaker/brand pill, and '
            'smooth dissolve transitions.'
        ),
        'default_ratio': '9:16',
        'default_platform': 'tiktok',
        'caption_style': 'pop',
        'color_grade': 'clean',
        'transition': 'dissolve',
        'default_primary': '#111827',
        'default_accent': '#38BDF8',
        'intro_default': False,
        'outro_default': True,
        'waveform': True,
        'progress_bar': True,
        'dynamic_zoom': False,
        'letterbox': False,
        'music_default': False,
        'serif': False,
        'badges': ['Kinetic captions', 'Live waveform', 'Loudness normalized'],
    },
    'social_highlights': {
        'id': 'social_highlights',
        'name': 'Social media highlights',
        'tagline': 'High-energy vertical hooks, punch-in zoom & pop text',
        'description': (
            'Built for TikTok, Instagram Reels, and YouTube Shorts with an '
            'animated opening hook banner, Ken Burns dynamic zoom, punchy pop '
            'captions, vibrant color grade, progress bar, and wipe transitions.'
        ),
        'default_ratio': '9:16',
        'default_platform': 'tiktok',
        'caption_style': 'pop',
        'color_grade': 'vibrant',
        'transition': 'wipeleft',
        'default_primary': '#0F172A',
        'default_accent': '#A3E635',
        'intro_default': True,
        'outro_default': False,
        'waveform': False,
        'progress_bar': True,
        'dynamic_zoom': True,
        'letterbox': False,
        'music_default': True,
        'serif': False,
        'badges': ['Hook banner', 'Dynamic zoom', '9:16 Shorts ready'],
    },
    'business_promo': {
        'id': 'business_promo',
        'name': 'Business and promotional videos',
        'tagline': 'Branded intro slate, lower-third bar & CTA outro',
        'description': (
            'Polished corporate identity with an animated logo intro card, '
            'sliding lower-third brand bar, persistent corner bug, high-contrast '
            'box-highlight captions, slide transitions, and a branded CTA outro.'
        ),
        'default_ratio': '9:16',
        'default_platform': 'instagram_reels',
        'caption_style': 'box-highlight',
        'color_grade': 'clean',
        'transition': 'slideleft',
        'default_primary': '#0B1120',
        'default_accent': '#6366F1',
        'intro_default': True,
        'outro_default': True,
        'waveform': False,
        'progress_bar': True,
        'dynamic_zoom': False,
        'letterbox': False,
        'music_default': True,
        'serif': False,
        'badges': ['Intro + CTA outro', 'Logo & lower-third', 'Brand colors'],
    },
    'cinematic_storytelling': {
        'id': 'cinematic_storytelling',
        'name': 'Cinematic storytelling',
        'tagline': 'Filmic grade, matte bars, title slate & crossfades',
        'description': (
            'Refined visual mood with cinematic color balance, vignette, subtle '
            'editorial matte bars, wide-tracked serif title intro, gentle camera '
            'push-in, minimal subtitles, crossfades, and an ambient audio bed.'
        ),
        'default_ratio': '9:16',
        'default_platform': 'youtube_shorts',
        'caption_style': 'clean',
        'color_grade': 'cinematic',
        'transition': 'fade',
        'default_primary': '#09090B',
        'default_accent': '#F59E0B',
        'intro_default': True,
        'outro_default': True,
        'waveform': False,
        'progress_bar': False,
        'dynamic_zoom': True,
        'letterbox': True,
        'music_default': True,
        'serif': True,
        'badges': ['Filmic grade', 'Matte bars', 'Ambient score'],
    },
}

DEFAULT_STYLE_ID = 'social_highlights'
PREVIEW_MAX_LONG_EDGE = 960
PREVIEW_MAX_DURATION_S = 20.0
INTRO_DURATION_S = 2.0
OUTRO_DURATION_S = 2.2
XFADE_DURATION_S = 0.45
RENDER_FPS = 30

_FONT_CANDIDATES = {
    'sans_bold': [
        r'C:\Windows\Fonts\segoeuib.ttf',
        r'C:\Windows\Fonts\arialbd.ttf',
        r'C:\Windows\Fonts\calibrib.ttf',
        '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
        '/System/Library/Fonts/Supplemental/Helvetica Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ],
    'sans_regular': [
        r'C:\Windows\Fonts\segoeui.ttf',
        r'C:\Windows\Fonts\arial.ttf',
        r'C:\Windows\Fonts\calibri.ttf',
        '/System/Library/Fonts/Supplemental/Arial.ttf',
        '/System/Library/Fonts/Helvetica.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    ],
    'serif_bold': [
        r'C:\Windows\Fonts\georgiab.ttf',
        r'C:\Windows\Fonts\timesbd.ttf',
        '/System/Library/Fonts/Supplemental/Georgia Bold.ttf',
        '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf',
    ],
    'serif_regular': [
        r'C:\Windows\Fonts\georgia.ttf',
        r'C:\Windows\Fonts\times.ttf',
        '/System/Library/Fonts/Supplemental/Georgia.ttf',
        '/System/Library/Fonts/Supplemental/Times New Roman.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
    ],
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_hex(val: str | None, fallback: str) -> str:
    s = (val or '').strip()
    if HEX_COLOR_RE.fullmatch(s):
        return s.upper()
    if re.fullmatch(r'[0-9a-fA-F]{6}', s):
        return f'#{s.upper()}'
    return fallback.upper()


def _hex_to_rgb(hex_str: str) -> tuple[int, int, int]:
    h = _normalize_hex(hex_str, '#111827').lstrip('#')
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _rgb_to_hex(rgb: tuple[int, int, int]) -> str:
    r, g, b = (max(0, min(255, int(v))) for v in rgb)
    return f'#{r:02X}{g:02X}{b:02X}'


def _mix_rgb(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, float(t)))
    return (
        int(round(a[0] + (b[0] - a[0]) * t)),
        int(round(a[1] + (b[1] - a[1]) * t)),
        int(round(a[2] + (b[2] - a[2]) * t)),
    )


def _ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def _ease_out_back(t: float) -> float:
    t = max(0.0, min(1.0, t))
    c1 = 1.70158
    c3 = c1 + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + c1 * ((t - 1.0) ** 2)


def _ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def _ensure_even(n: float | int) -> int:
    v = max(2, int(round(n)))
    return v if v % 2 == 0 else v - 1


def resolve_dimensions(ratio: str, resolution: str, mode: str = 'export') -> tuple[int, int]:
    """Return even (width, height) for preview or full export mode."""
    eff_ratio = ratio if ratio in editor.RATIOS else '9:16'
    eff_res = resolution or '1080p'
    w, h = editor.resolve_dimensions(eff_ratio, eff_res)
    if mode == 'preview':
        long_edge = max(w, h)
        if long_edge > PREVIEW_MAX_LONG_EDGE:
            scale = PREVIEW_MAX_LONG_EDGE / float(long_edge)
            w = _ensure_even(w * scale)
            h = _ensure_even(h * scale)
    return _ensure_even(w), _ensure_even(h)


def _load_font(size: int, *, bold: bool = True, serif: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    key = ('serif_' if serif else 'sans_') + ('bold' if bold else 'regular')
    for candidate in _FONT_CANDIDATES[key]:
        if os.path.isfile(candidate):
            try:
                return ImageFont.truetype(candidate, max(10, int(size)))
            except Exception:
                continue
    return ImageFont.load_default()


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int, max_lines: int = 3) -> list[str]:
    cleaned = re.sub(r'\s+', ' ', (text or '').strip())
    if not cleaned:
        return []
    words = cleaned.split(' ')
    lines: list[str] = []
    cur = ''
    for word in words:
        trial = f'{cur} {word}'.strip()
        bbox = draw.textbbox((0, 0), trial, font=font)
        if (bbox[2] - bbox[0]) <= max_width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    if len(lines) == max_lines and len(' '.join(lines)) < len(cleaned):
        last = lines[-1].rstrip('.,;:')
        lines[-1] = (last[: max(1, len(last) - 1)] + '…') if len(last) > 3 else last
    return lines


def _extract_color_palette(video_path: Path, max_samples: int = 12) -> dict[str, Any]:
    """Sample frames with OpenCV/NumPy to extract real dominant, accent, and palette hex colors."""
    import cv2

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return {
            'dominant_color': '#111827',
            'accent_color': '#6366F1',
            'palette': ['#111827', '#1E293B', '#6366F1', '#E2E8F0'],
        }
    total_frames = max(1, int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 1))
    stride = max(1, total_frames // max_samples)
    pixels_list: list[np.ndarray] = []
    for idx in range(0, total_frames, stride):
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        small = cv2.resize(frame, (64, 64))
        rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
        pixels_list.append(rgb.reshape(-1, 3))
        if len(pixels_list) >= max_samples:
            break
    cap.release()

    if not pixels_list:
        return {
            'dominant_color': '#111827',
            'accent_color': '#6366F1',
            'palette': ['#111827', '#1E293B', '#6366F1', '#E2E8F0'],
        }

    pixels = np.concatenate(pixels_list, axis=0)
    # Quantize to 24-level buckets (step 32) for fast deterministic clustering
    quant = (pixels // 32) * 32 + 16
    uniq, counts = np.unique(quant, axis=0, return_counts=True)
    order = np.argsort(-counts)
    ordered_colors = uniq[order]

    # Pick dominant color (prefer non-extreme brightness if possible)
    dominant = tuple(int(v) for v in ordered_colors[0])
    for cand in ordered_colors[:10]:
        lum = 0.299 * cand[0] + 0.587 * cand[1] + 0.114 * cand[2]
        if 18 <= lum <= 215:
            dominant = tuple(int(v) for v in cand)
            break

    # Pick most saturated vivid bucket distinct from dominant for accent
    accent = None
    best_score = -1.0
    for cand in ordered_colors[:24]:
        r, g, b = int(cand[0]), int(cand[1]), int(cand[2])
        mx, mn = max(r, g, b), min(r, g, b)
        sat = (mx - mn) / max(1.0, float(mx))
        dist = math.sqrt((r - dominant[0]) ** 2 + (g - dominant[1]) ** 2 + (b - dominant[2]) ** 2)
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        if 45 <= lum <= 235 and dist >= 45:
            score = sat * 1.8 + (dist / 255.0) * 0.4
            if score > best_score:
                best_score = score
                accent = (r, g, b)
    if accent is None:
        # Derive readable complementary accent from dominant
        accent = _mix_rgb((255 - dominant[0], 255 - dominant[1], 255 - dominant[2]), (99, 102, 241), 0.45)

    # Keep accent bright enough for overlays on dark cards
    if (0.299 * accent[0] + 0.587 * accent[1] + 0.114 * accent[2]) < 95:
        accent = _mix_rgb(accent, (255, 255, 255), 0.42)

    palette_hex: list[str] = []
    for cand in [dominant, accent, *[tuple(int(v) for v in c) for c in ordered_colors[:10]]]:
        hx = _rgb_to_hex(cand)
        if hx not in palette_hex:
            palette_hex.append(hx)
        if len(palette_hex) >= 4:
            break

    return {
        'dominant_color': _rgb_to_hex(dominant),
        'accent_color': _rgb_to_hex(accent),
        'palette': palette_hex,
    }


def analyze_reference_video(video_path: Path) -> dict[str, Any]:
    """Analyze a real reference video for pacing, aspect ratio, palette, and recommended style."""
    video_path = Path(video_path).resolve()
    if not video_path.is_file():
        raise FileNotFoundError(f'Reference video not found: {video_path}')

    base = producer.extract_reference_style(video_path)
    palette_info = _extract_color_palette(video_path)

    pacing = str(base.get('pacing') or 'medium')
    avg_bright = float(base.get('avg_brightness') or 0.45)
    cuts_pm = float(base.get('cuts_per_minute') or 0.0)
    has_audio = bool((base.get('audio') or {}).get('duration') or media_env.has_audio_stream(video_path))

    if pacing == 'fast' or cuts_pm >= 20:
        rec_style = 'social_highlights'
        transition = 'wipeleft'
        dynamic_zoom = True
    elif avg_bright < 0.34 or pacing == 'slow':
        rec_style = 'cinematic_storytelling'
        transition = 'fade'
        dynamic_zoom = True
    elif has_audio and cuts_pm < 8 and avg_bright >= 0.34:
        rec_style = 'podcast_captions'
        transition = 'dissolve'
        dynamic_zoom = False
    else:
        rec_style = 'business_promo'
        transition = 'slideleft'
        dynamic_zoom = False

    return {
        **base,
        'primary_color': palette_info['dominant_color'],
        'dominant_color': palette_info['dominant_color'],
        'accent_color': palette_info['accent_color'],
        'palette': palette_info['palette'],
        'recommended_style': rec_style,
        'recommended_transition': transition,
        'recommended_dynamic_zoom': dynamic_zoom,
        'engine': 'opencv+ffprobe-local',
    }


def _try_llm_copy_refine(prompt: str, plan: dict[str, Any]) -> dict[str, Any]:
    """Optional server-side-only copy refinement via local Ollama or configured OpenAI-compatible key."""
    if not prompt.strip():
        return plan

    sys_prompt = (
        'You refine short-form video titles. Return ONLY valid JSON with optional keys: '
        'headline (max 56 chars), subtitle (max 80 chars), outro_cta (max 42 chars).'
    )

    # 1. Local Ollama (free, offline)
    if os.environ.get('CLIPPER_OLLAMA') == '1':
        base_url = (os.environ.get('OLLAMA_URL') or 'http://127.0.0.1:11434').rstrip('/')
        model = os.environ.get('OLLAMA_MODEL') or 'qwen2.5:7b'
        try:
            resp = httpx.post(
                f'{base_url}/api/chat',
                json={
                    'model': model,
                    'messages': [{'role': 'system', 'content': sys_prompt}, {'role': 'user', 'content': prompt}],
                    'stream': False,
                    'format': 'json',
                },
                timeout=6.0,
            )
            if resp.is_success:
                parsed = json.loads((resp.json().get('message') or {}).get('content') or '{}')
                _apply_copy_overrides(plan, parsed, f'ollama:{model}')
                return plan
        except Exception:
            pass

    # 2. Optional server-side OpenAI-compatible API key (disabled unless explicitly configured)
    api_key = (os.environ.get('OPENMOTION_LLM_API_KEY') or '').strip()
    if api_key:
        base_url = (os.environ.get('OPENMOTION_LLM_BASE_URL') or 'https://api.openai.com/v1').rstrip('/')
        model = (os.environ.get('OPENMOTION_LLM_MODEL') or 'gpt-4o-mini').strip()
        try:
            resp = httpx.post(
                f'{base_url}/chat/completions',
                headers={'Authorization': f'Bearer {api_key}'},
                json={
                    'model': model,
                    'response_format': {'type': 'json_object'},
                    'messages': [{'role': 'system', 'content': sys_prompt}, {'role': 'user', 'content': prompt}],
                    'max_tokens': 160,
                },
                timeout=8.0,
            )
            if resp.is_success:
                content = (((resp.json().get('choices') or [{}])[0]).get('message') or {}).get('content') or '{}'
                parsed = json.loads(content)
                _apply_copy_overrides(plan, parsed, f'llm:{model}')
        except Exception:
            pass
    return plan


def _apply_copy_overrides(plan: dict[str, Any], parsed: dict[str, Any], planner_name: str) -> None:
    if isinstance(parsed.get('headline'), str) and parsed['headline'].strip() and not plan.get('_explicit_headline'):
        plan['headline'] = parsed['headline'].strip()[:56]
    if isinstance(parsed.get('subtitle'), str) and parsed['subtitle'].strip() and not plan.get('_explicit_subtitle'):
        plan['subtitle'] = parsed['subtitle'].strip()[:80]
    if isinstance(parsed.get('outro_cta'), str) and parsed['outro_cta'].strip() and not plan.get('_explicit_cta'):
        plan['outro_cta'] = parsed['outro_cta'].strip()[:42]
    plan['planner'] = planner_name


def engine_status() -> dict[str, Any]:
    """Return OpenMotion engine readiness without exposing any secrets or API keys."""
    caps = media_env.capabilities()
    ff = caps.get('ffmpeg') or {}
    nv = caps.get('nvenc') or {}
    fw = caps.get('faster_whisper') or {}
    return {
        'ready': bool(ff.get('available')),
        'engine': 'native-openmotion-ffmpeg',
        'spec_version': OPENMOTION_SPEC_VERSION,
        'license': 'Apache-2.0 (OpenMotion & Hyperframes compatible)',
        'external_api_required': False,
        'cost_per_render_usd': 0.0,
        'optional_llm_configured': bool(
            os.environ.get('CLIPPER_OLLAMA') == '1' or (os.environ.get('OPENMOTION_LLM_API_KEY') or '').strip()
        ),
        'styles_count': len(OPENMOTION_STYLES),
        'platforms_count': len(PLATFORM_PRESETS),
        'capabilities': {
            'ffmpeg': bool(ff.get('available')),
            'nvenc': bool(nv.get('available')),
            'libass_captions': bool(ff.get('libass')),
            'faster_whisper': bool(fw.get('available')),
            'pillow': True,
            'opencv': True,
        },
    }


def list_styles_payload() -> dict[str, Any]:
    return {
        'spec_version': OPENMOTION_SPEC_VERSION,
        'styles': list(OPENMOTION_STYLES.values()),
        'platforms': list(PLATFORM_PRESETS.values()),
    }


def _transition_schedule(durations: list[float], fade: float) -> tuple[list[tuple[float, float]], float]:
    total = durations[0]
    schedule = []
    for duration in durations[1:]:
        overlap = min(fade, max(0.15, min(total, duration) * 0.42))
        offset = max(0.1, round(total - overlap, 3))
        schedule.append((offset, overlap))
        total = offset + duration
    return schedule, total


def compile_motion_plan(
    *,
    style_id: str,
    clip: dict[str, Any],
    source_duration: float,
    mode: str = 'export',
    platform: str | None = None,
    aspect_ratio: str | None = None,
    resolution: str | None = None,
    prompt: str = '',
    brand_name: str = '',
    primary_color: str = '',
    accent_color: str = '',
    headline: str = '',
    subtitle: str = '',
    outro_cta: str = '',
    include_intro: bool | None = None,
    include_outro: bool | None = None,
    captions_enabled: bool = True,
    background_music: bool | None = None,
    brand_kit: dict[str, Any] | None = None,
    has_logo: bool = False,
    reference_profile: dict[str, Any] | None = None,
    engine: str = 'ffmpeg',
    template: str = '',
) -> dict[str, Any]:
    """Compile an OpenMotion editing plan combining style preset, brand kit, prompt & reference analysis."""
    sid = style_id if style_id in OPENMOTION_STYLES else DEFAULT_STYLE_ID
    style = OPENMOTION_STYLES[sid]
    eff_mode = 'preview' if mode == 'preview' else 'export'

    plat_key = platform if (platform in PLATFORM_PRESETS) else style['default_platform']
    plat = PLATFORM_PRESETS[plat_key]
    eff_ratio = aspect_ratio if (aspect_ratio in editor.RATIOS) else (plat['ratio'] if platform else style['default_ratio'])
    eff_res = resolution or '1080p'
    w, h = resolve_dimensions(eff_ratio, eff_res, eff_mode)

    clip_start = max(0.0, float(clip.get('start') or 0.0))
    raw_end = float(clip.get('end') or max(1.0, source_duration))
    if source_duration > 0:
        raw_end = min(raw_end, source_duration)
    if raw_end - clip_start < 0.5:
        raw_end = min(max(clip_start + 0.5, source_duration or 1.0), clip_start + 1.0)

    prompt_low = (prompt or '').lower()
    if any(k in prompt_low for k in ('no caption', 'without caption', 'no subtitle', 'without subtitle')):
        captions_enabled = False

    # Honor explicit short target duration from natural-language prompt
    target_match = auto_edit._parse_target_duration(prompt, max(0.5, raw_end - clip_start))
    if target_match and target_match < (raw_end - clip_start):
        raw_end = clip_start + target_match

    # Fast preview caps body footage at 20s so users get quick visual feedback
    if eff_mode == 'preview' and (raw_end - clip_start) > PREVIEW_MAX_DURATION_S:
        raw_end = clip_start + PREVIEW_MAX_DURATION_S

    body_dur = round(max(0.6, raw_end - clip_start), 3)

    # Color resolution: explicit user input > reference palette > brand kit > style default
    ref = reference_profile if isinstance(reference_profile, dict) else None
    eff_primary = _normalize_hex(
        primary_color or (ref.get('primary_color') if ref else '') or '',
        style['default_primary'],
    )
    eff_accent = _normalize_hex(
        accent_color
        or (ref.get('accent_color') if ref else '')
        or (brand_kit.get('accent') if brand_kit else '')
        or '',
        style['default_accent'],
    )

    eff_brand_name = (brand_name or (brand_kit.get('name') if brand_kit else '') or '').strip()
    if eff_brand_name.lower() == 'default':
        eff_brand_name = ''
    eff_brand_name = eff_brand_name[:60]

    # Headline fallback from transcript words or style/brand
    word_preview = ' '.join(
        str(wd.get('text') or '').strip() for wd in (clip.get('words') or [])[:6] if wd.get('text')
    ).strip()
    default_headline = (
        headline.strip()
        or word_preview
        or (f'{eff_brand_name} Spotlight' if eff_brand_name else style['name'])
    )[:72]
    default_subtitle = (subtitle.strip() or (eff_brand_name if eff_brand_name else style['tagline']))[:100]
    default_cta = (outro_cta.strip() or (f'Follow {eff_brand_name}' if eff_brand_name else 'Watch more · Subscribe'))[:56]

    eff_intro = style['intro_default'] if include_intro is None else bool(include_intro)
    eff_outro = style['outro_default'] if include_outro is None else bool(include_outro)
    eff_music = style['music_default'] if background_music is None else bool(background_music)
    if 'music' in prompt_low or 'soundtrack' in prompt_low or 'ambient' in prompt_low:
        eff_music = True
    if 'no music' in prompt_low or 'without music' in prompt_low:
        eff_music = False

    transition = str((ref.get('recommended_transition') if ref and not prompt else '') or style['transition'])
    if 'fade' in prompt_low or 'cinematic' in prompt_low:
        transition = 'fade'
    elif 'slide' in prompt_low:
        transition = 'slideleft'
    elif 'wipe' in prompt_low:
        transition = 'wipeleft'
    elif 'dissolve' in prompt_low:
        transition = 'dissolve'

    dynamic_zoom = bool(style['dynamic_zoom'] or ('zoom' in prompt_low))

    intro_dur = INTRO_DURATION_S if eff_intro else 0.0
    outro_dur = OUTRO_DURATION_S if eff_outro else 0.0
    durations = ([intro_dur] if eff_intro else []) + [body_dur] + ([outro_dur] if eff_outro else [])
    _, scheduled_duration = _transition_schedule(durations, XFADE_DURATION_S)
    total_dur = round(max(0.6, scheduled_duration), 3)

    plan: dict[str, Any] = {
        'spec_version': OPENMOTION_SPEC_VERSION,
        'style_id': sid,
        'style_name': style['name'],
        'mode': eff_mode,
        'platform': plat_key,
        'ratio': eff_ratio,
        'resolution': eff_res,
        'width': w,
        'height': h,
        'fps': RENDER_FPS,
        'start': round(clip_start, 3),
        'end': round(raw_end, 3),
        'body_duration_s': body_dur,
        'intro_duration_s': intro_dur,
        'outro_duration_s': outro_dur,
        'transition': transition,
        'transition_duration_s': XFADE_DURATION_S,
        'total_duration_s': total_dur,
        'brand_name': eff_brand_name,
        'primary_color': eff_primary,
        'accent_color': eff_accent,
        'has_logo': bool(has_logo),
        'headline': default_headline,
        'subtitle': default_subtitle,
        'outro_cta': default_cta,
        'include_intro': eff_intro,
        'include_outro': eff_outro,
        'captions_enabled': bool(captions_enabled),
        'caption_style': style['caption_style'],
        'color_grade': style['color_grade'],
        'dynamic_zoom': dynamic_zoom,
        'letterbox': bool(style['letterbox']),
        'waveform': bool(style['waveform']),
        'progress_bar': bool(style['progress_bar']),
        'background_music': eff_music,
        'serif': bool(style['serif']),
        'prompt': (prompt or '').strip()[:1000],
        'planner': 'openmotion-deterministic',
        'render_engine': render_engines.validate_engine(engine),
        'render_template': (template or '').strip(),
        'reference_applied': bool(ref),
        'reference_summary': (
            {
                'pacing': ref.get('pacing'),
                'cuts_per_minute': ref.get('cuts_per_minute'),
                'aspect_ratio': ref.get('aspect_ratio'),
                'palette': ref.get('palette'),
                'recommended_style': ref.get('recommended_style'),
            }
            if ref
            else None
        ),
        '_explicit_headline': bool(headline.strip()),
        '_explicit_subtitle': bool(subtitle.strip()),
        '_explicit_cta': bool(outro_cta.strip()),
    }
    plan = _try_llm_copy_refine(prompt, plan)
    for tmp_k in ('_explicit_headline', '_explicit_subtitle', '_explicit_cta'):
        plan.pop(tmp_k, None)
    return plan


def build_motion_package_files(plan: dict[str, Any]) -> dict[str, str]:
    """Generate portable OpenMotion Motion Package v0.2 files (DESIGN.md, MOTION.md, manifest, index.html)."""
    brand_label = plan['brand_name'] or 'CLIPPER Creator'
    primary = plan['primary_color']
    accent = plan['accent_color']
    w, h = plan['width'], plan['height']
    font_family = 'Georgia, serif' if plan['serif'] else 'Inter, Segoe UI, Arial, sans-serif'

    design_md = f"""# DESIGN.md — {brand_label}

Visual tokens for the **{plan['style_name']}** Motion Package ({plan['ratio']}, {w}x{h} @ {plan['fps']}fps).

## Colors
- `colors.primary`: `{primary}`
- `colors.accent`: `{accent}`
- `colors.surface`: `#0E0E10`
- `colors.text`: `#FFFFFF`
- `colors.textMuted`: `#D4D4D8`

## Typography
- `typography.display`: `{font_family}` · Bold · Intro headline & CTA
- `typography.body`: `Inter, Segoe UI, Arial, sans-serif` · Bold · Captions & lower-third

## Safe Zones
- Format: `{plan['platform']}` (`{plan['ratio']}`)
- Top safe margin: `{round(h * 0.08)}px`
- Bottom caption safe margin: `{round(h * 0.14)}px`
- Side padding: `{round(w * 0.07)}px`
"""

    beats: list[str] = []
    t = 0.0
    if plan['include_intro']:
        beats.append(
            f"- **Beat 1 — Branded Intro Slate** (`{t:.2f}s → {plan['intro_duration_s']:.2f}s`): "
            f"Ease-out cubic logo + brand pill reveal, accent bar sweep, headline \"{plan['headline']}\"."
        )
        t = max(0.0, plan['intro_duration_s'] - plan['transition_duration_s'])
    beats.append(
        f"- **Beat {len(beats) + 1} — Main Footage & Motion Overlays** (`{t:.2f}s → {t + plan['body_duration_s']:.2f}s`): "
        f"Source trim `{plan['start']:.2f}s–{plan['end']:.2f}s`, grade `{plan['color_grade']}`, "
        f"captions `{plan['caption_style'] if plan['captions_enabled'] else 'off'}`, "
        f"dynamic_zoom=`{plan['dynamic_zoom']}`, waveform=`{plan['waveform']}`, progress_bar=`{plan['progress_bar']}`."
    )
    t = max(0.0, t + plan['body_duration_s'] - (plan['transition_duration_s'] if plan['include_outro'] else 0.0))
    if plan['include_outro']:
        beats.append(
            f"- **Beat {len(beats) + 1} — Branded Outro CTA** (`{t:.2f}s → {t + plan['outro_duration_s']:.2f}s`): "
            f"Ease-out back CTA reveal \"{plan['outro_cta']}\" with brand identity."
        )

    ref_section = (
        f"\n## Reference Style Provenance\n"
        f"- Pacing: `{plan['reference_summary'].get('pacing')}`\n"
        f"- Cuts/min: `{plan['reference_summary'].get('cuts_per_minute')}`\n"
        f"- Extracted Palette: `{', '.join(plan['reference_summary'].get('palette') or [])}`\n"
        if plan.get('reference_summary')
        else ''
    )

    motion_md = f"""# MOTION.md — {plan['headline']}

Generated by CLIPPER Native OpenMotion Engine (Motion Package v{OPENMOTION_SPEC_VERSION}).

## Design

Design source: [DESIGN.md](DESIGN.md).
Use its `colors.primary` (`{primary}`), `colors.accent` (`{accent}`), and safe zones across every shot.

## Brand Kit

- **Brand Name:** {brand_label}
- **Style Preset:** `{plan['style_id']}` ({plan['style_name']})
- **Headline:** {plan['headline']}
- **Subtitle:** {plan['subtitle']}
- **Outro CTA:** {plan['outro_cta']}
- **Logo Included:** `{plan['has_logo']}`

## Shot Sequence & Timing

- **Transition:** `{plan['transition']}` (`{plan['transition_duration_s']}s`)
- **Total Duration:** `{plan['total_duration_s']:.2f}s`
- **Resolution:** `{w}x{h}` (`{plan['ratio']}`, `{plan['fps']}fps`)
- **Audio Bed:** `{'enabled' if plan['background_music'] else 'original audio only'}`

{chr(10).join(beats)}
{ref_section}
## Attribution

Compatible with OpenMotion Motion Package v{OPENMOTION_SPEC_VERSION} (`nexu-io/openmotion`, Apache-2.0).
"""

    esc_brand = html.escape(brand_label)
    esc_head = html.escape(plan['headline'])
    esc_sub = html.escape(plan['subtitle'])
    esc_cta = html.escape(plan['outro_cta'])

    index_html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{esc_brand} — {esc_head}</title>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    min-height: 100vh; display: grid; place-items: center; background: #09090b;
    font-family: {font_family}; color: #fff; padding: 24px;
  }}
  .stage {{
    position: relative; width: min(420px, 92vw); aspect-ratio: {w} / {h};
    border-radius: 24px; overflow: hidden;
    background: radial-gradient(circle at 80% 15%, {accent}55, transparent 55%),
                linear-gradient(155deg, {primary}, #09090b 78%);
    border: 1px solid rgba(255,255,255,0.12);
    display: flex; flex-direction: column; justify-content: center; gap: 18px;
    padding: 40px 32px; box-shadow: 0 32px 80px rgba(0,0,0,0.65);
  }}
  .pill {{
    display: inline-block; width: fit-content; padding: 6px 14px; border-radius: 999px;
    background: rgba(255,255,255,0.08); border: 1px solid {accent}88;
    font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: {accent};
    animation: rise 0.7s cubic-bezier(0.22,1,0.36,1) both;
  }}
  h1 {{ font-size: clamp(24px, 5vw, 38px); line-height: 1.12; animation: rise 0.8s 0.12s cubic-bezier(0.22,1,0.36,1) both; }}
  .rule {{ height: 5px; width: 96px; border-radius: 999px; background: {accent}; animation: grow 0.8s 0.25s cubic-bezier(0.22,1,0.36,1) both; transform-origin: left; }}
  p {{ color: #d4d4d8; font-size: 15px; line-height: 1.45; font-family: Inter, Segoe UI, Arial, sans-serif; animation: rise 0.8s 0.3s cubic-bezier(0.22,1,0.36,1) both; }}
  .cta {{ margin-top: auto; font-size: 13px; color: #fff; opacity: 0.88; letter-spacing: 0.06em; text-transform: uppercase; }}
  @keyframes rise {{ from {{ opacity: 0; transform: translateY(20px); }} to {{ opacity: 1; transform: translateY(0); }} }}
  @keyframes grow {{ from {{ transform: scaleX(0); }} to {{ transform: scaleX(1); }} }}
</style>
</head>
<body>
  <main class="stage" data-style="{html.escape(plan['style_id'])}" data-duration="{plan['total_duration_s']:.2f}">
    <span class="pill">{esc_brand}</span>
    <h1>{esc_head}</h1>
    <div class="rule"></div>
    <p>{esc_sub}</p>
    <div class="cta">{esc_cta} · {plan['ratio']} · {plan['total_duration_s']:.1f}s</div>
  </main>
</body>
</html>
"""

    files = {
        'DESIGN.md': design_md,
        'MOTION.md': motion_md,
        'index.html': index_html,
        'LICENSE.txt': 'All rights are reserved by the respective rights holders. No license to reuse user-provided content is granted by this package.\n',
    }
    roles = {'DESIGN.md': 'design', 'MOTION.md': 'motion', 'index.html': 'source', 'LICENSE.txt': 'license'}
    inventory = []
    for fname, content in sorted(files.items()):
        data = content.encode('utf-8')
        inventory.append({
            'path': fname,
            'role': roles[fname],
            'sha256': hashlib.sha256(data).hexdigest(),
        })

    package_name = re.sub(r'[^a-z0-9-]+', '-', f"{brand_label}-{plan['style_id']}".lower())
    package_name = re.sub(r'-+', '-', package_name).strip('-')[:64].rstrip('-') or 'clipper-motion'
    manifest = {
        'specVersion': OPENMOTION_SPEC_VERSION,
        'name': package_name,
        'version': '1.0.0',
        'description': 'CLIPEX motion graphics package',
        'license': 'LicenseRef-All-Rights-Reserved',
        'licenseFile': 'LICENSE.txt',
        'motion': 'MOTION.md',
        'design': {'path': 'DESIGN.md', 'format': 'markdown'},
        'files': inventory,
        'extensions': {'clipper.render': {
            'composition': 'index.html',
            'style': plan['style_id'],
            'format': {'ratio': plan['ratio'], 'width': w, 'height': h, 'fps': plan['fps']},
            'durationSeconds': plan['total_duration_s'],
            'generatedAt': _utc_now(),
            'generator': 'CLIPPER Native OpenMotion Engine',
        }},
    }
    files['motion-package.json'] = json.dumps(manifest, indent=2)
    return files


def build_motion_package_zip(files: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        for name, content in sorted(files.items()):
            zf.writestr(name, content.encode('utf-8'))
    return buf.getvalue()


def _make_card_background(w: int, h: int, primary_rgb: tuple[int, int, int], accent_rgb: tuple[int, int, int]) -> Image.Image:
    """Create a rich dark editorial gradient card background with soft radial accent glow."""
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    base_dark = np.array([9.0, 9.0, 12.0], dtype=np.float32)
    prim = np.array(primary_rgb, dtype=np.float32) * 0.85
    acc = np.array(accent_rgb, dtype=np.float32)

    # Diagonal base blend
    diag = np.clip(0.65 * (1.0 - ys) + 0.35 * (1.0 - xs), 0.0, 1.0)[..., None]
    img = base_dark * (1.0 - diag * 0.85) + prim * (diag * 0.85)

    # Soft radial accent glow in upper-right corner
    d1 = np.sqrt(((xs - 0.82) * 1.15) ** 2 + ((ys - 0.16) * 0.9) ** 2)
    glow1 = np.exp(-(d1 ** 2) / 0.16)[..., None] * 0.42
    # Secondary subtle bottom-left glow
    d2 = np.sqrt(((xs - 0.16) * 1.1) ** 2 + ((ys - 0.88) * 1.0) ** 2)
    glow2 = np.exp(-(d2 ** 2) / 0.22)[..., None] * 0.20

    img = np.clip(img + acc * (glow1 + glow2), 0.0, 255.0).astype(np.uint8)
    return Image.fromarray(img, mode='RGB')


def _prepare_logo_square(logo_path: Path | None, size: int) -> Image.Image | None:
    if not logo_path or not Path(logo_path).is_file():
        return None
    try:
        raw = Image.open(logo_path).convert('RGBA')
        raw.thumbnail((size, size), Image.Resampling.LANCZOS)
        canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        canvas.paste(raw, ((size - raw.width) // 2, (size - raw.height) // 2), raw)
        return canvas
    except Exception:
        return None


def _render_motion_card_mp4(
    dest: Path,
    w: int,
    h: int,
    duration: float,
    fps: int,
    card_kind: str,
    plan: dict[str, Any],
    logo_path: Path | None,
) -> str:
    """Render an animated intro or outro slate MP4 via Pillow rawvideo pipe into FFmpeg."""
    ff = media_env.ffmpeg_bin()
    total_frames = max(6, int(round(duration * fps)))
    primary_rgb = _hex_to_rgb(plan['primary_color'])
    accent_rgb = _hex_to_rgb(plan['accent_color'])
    bg = _make_card_background(w, h, primary_rgb, accent_rgb)
    serif = bool(plan.get('serif'))

    unit = min(w, h)
    pad_x = max(28, int(round(w * 0.085)))
    max_text_w = w - pad_x * 2

    title_text = plan['headline'] if card_kind == 'intro' else plan['outro_cta']
    sub_text = plan['subtitle'] if card_kind == 'intro' else (plan['brand_name'] or 'Made with CLIPPER')
    pill_text = (plan['brand_name'] or plan['style_name']).upper()[:28]

    font_pill = _load_font(max(13, int(round(unit * 0.032))), bold=True, serif=False)
    font_title = _load_font(max(24, int(round(unit * (0.072 if card_kind == 'intro' else 0.064)))), bold=True, serif=serif)
    font_sub = _load_font(max(15, int(round(unit * 0.036))), bold=False, serif=False)

    logo_size = max(48, int(round(unit * 0.16)))
    logo_img = _prepare_logo_square(logo_path, logo_size)

    # Pre-measure wrapped lines
    measure_draw = ImageDraw.Draw(bg)
    title_lines = _wrap_text(measure_draw, title_text, font_title, max_text_w, max_lines=3)
    sub_lines = _wrap_text(measure_draw, sub_text, font_sub, max_text_w, max_lines=2)

    title_lh = int(round(unit * (0.088 if card_kind == 'intro' else 0.078)))
    sub_lh = int(round(unit * 0.048))
    pill_h = int(round(unit * 0.064))

    total_block_h = (
        (logo_size + int(unit * 0.04) if logo_img else 0)
        + pill_h
        + int(unit * 0.038)
        + len(title_lines) * title_lh
        + int(unit * 0.035)
        + 10
        + int(unit * 0.035)
        + len(sub_lines) * sub_lh
    )
    base_y = max(int(h * 0.12), (h - total_block_h) // 2)

    def _encode_card(use_gpu: bool) -> subprocess.CompletedProcess[bytes]:
        cmd = [
            ff, '-v', 'error', '-y',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
            '-f', 'lavfi', '-i', f'anullsrc=r=48000:cl=stereo:d={duration:.3f}',
            '-map', '0:v', '-map', '1:a',
            *media_env.video_encoder_args(use_gpu),
            '-r', str(fps), '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
            '-shortest', str(dest),
        ]
        raw_buf = tempfile.TemporaryFile(dir=dest.parent)
        for fidx in range(total_frames):
            t_norm = fidx / max(1, total_frames - 1)
            # Entry curves
            p_logo = _ease_out_back(min(1.0, t_norm / 0.35))
            p_pill = _ease_out_cubic(min(1.0, max(0.0, (t_norm - 0.05) / 0.30)))
            p_title = _ease_out_cubic(min(1.0, max(0.0, (t_norm - 0.12) / 0.36)))
            p_bar = _ease_in_out_cubic(min(1.0, max(0.0, (t_norm - 0.22) / 0.35)))
            p_sub = _ease_out_cubic(min(1.0, max(0.0, (t_norm - 0.28) / 0.32)))
            # Subtle fade out on final 15% of outro
            fade_mul = 1.0
            if card_kind == 'outro' and t_norm > 0.85:
                fade_mul = max(0.0, 1.0 - (t_norm - 0.85) / 0.15)

            frame = bg.copy().convert('RGBA')
            overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
            draw = ImageDraw.Draw(overlay)

            # Subtle geometric framing corners (cinematic/promo polish)
            m = max(18, int(round(unit * 0.05)))
            clen = int(round(unit * 0.06 * p_bar))
            if clen > 2:
                ca = int(115 * fade_mul)
                draw.line([(m, m), (m + clen, m)], fill=(*accent_rgb, ca), width=3)
                draw.line([(m, m), (m, m + clen)], fill=(*accent_rgb, ca), width=3)
                draw.line([(w - m - clen, h - m), (w - m, h - m)], fill=(*accent_rgb, ca), width=3)
                draw.line([(w - m, h - m - clen), (w - m, h - m)], fill=(*accent_rgb, ca), width=3)

            cur_y = base_y
            cx = w // 2

            # Logo badge
            if logo_img is not None:
                l_scale = max(0.6, min(1.08, 0.72 + 0.28 * p_logo))
                draw_sz = max(24, int(round(logo_size * l_scale)))
                scaled_logo = logo_img.resize((draw_sz, draw_sz), Image.Resampling.LANCZOS)
                lx = cx - draw_sz // 2
                ly = cur_y + (logo_size - draw_sz) // 2 + int(round((1.0 - min(1.0, p_logo)) * 18))
                pad_box = max(8, int(round(unit * 0.018)))
                alpha_box = int(round(205 * min(1.0, p_logo) * fade_mul))
                draw.rounded_rectangle(
                    [lx - pad_box, ly - pad_box, lx + draw_sz + pad_box, ly + draw_sz + pad_box],
                    radius=max(12, int(round(unit * 0.032))),
                    fill=(18, 18, 24, alpha_box),
                    outline=(*accent_rgb, int(round(140 * min(1.0, p_logo) * fade_mul))),
                    width=2,
                )
                r, g, b, a = scaled_logo.split()
                a = a.point(lambda px: int(px * min(1.0, p_logo) * fade_mul))
                overlay.alpha_composite(Image.merge('RGBA', (r, g, b, a)), dest=(lx, ly))
                cur_y += logo_size + int(unit * 0.04)

            # Brand eyebrow pill
            pb = draw.textbbox((0, 0), pill_text, font=font_pill)
            pw = (pb[2] - pb[0]) + int(unit * 0.06)
            py = cur_y + int(round((1.0 - p_pill) * 16))
            pa = int(round(235 * p_pill * fade_mul))
            draw.rounded_rectangle(
                [cx - pw // 2, py, cx + pw // 2, py + pill_h],
                radius=pill_h // 2,
                fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], int(round(38 * p_pill * fade_mul))),
                outline=(*accent_rgb, int(round(170 * p_pill * fade_mul))),
                width=2,
            )
            draw.text(
                (cx - (pb[2] - pb[0]) // 2, py + (pill_h - (pb[3] - pb[1])) // 2 - pb[1]),
                pill_text,
                font=font_pill,
                fill=(*accent_rgb, pa),
            )
            cur_y += pill_h + int(unit * 0.038)

            # Headline / CTA
            ta = int(round(255 * p_title * fade_mul))
            y_off = int(round((1.0 - p_title) * 28))
            for idx, line in enumerate(title_lines):
                lb = draw.textbbox((0, 0), line, font=font_title)
                lw = lb[2] - lb[0]
                draw.text(
                    (cx - lw // 2, cur_y + idx * title_lh + y_off),
                    line,
                    font=font_title,
                    fill=(255, 255, 255, ta),
                )
            cur_y += len(title_lines) * title_lh + int(unit * 0.035)

            # Expanding accent bar
            bar_max_w = int(round(unit * 0.24))
            bar_cur_w = max(4, int(round(bar_max_w * p_bar)))
            draw.rounded_rectangle(
                [cx - bar_cur_w // 2, cur_y, cx + bar_cur_w // 2, cur_y + 7],
                radius=4,
                fill=(*accent_rgb, int(round(240 * p_bar * fade_mul))),
            )
            cur_y += 10 + int(unit * 0.035)

            # Subtitle
            sa = int(round(215 * p_sub * fade_mul))
            sy_off = int(round((1.0 - p_sub) * 16))
            for idx, line in enumerate(sub_lines):
                sb = draw.textbbox((0, 0), line, font=font_sub)
                sw = sb[2] - sb[0]
                draw.text(
                    (cx - sw // 2, cur_y + idx * sub_lh + sy_off),
                    line,
                    font=font_sub,
                    fill=(220, 224, 232, sa),
                )

            out_rgb = Image.alpha_composite(frame, overlay).convert('RGB')
            raw_buf.write(out_rgb.tobytes())

        raw_buf.seek(0)
        try:
            return subprocess.run(cmd, stdin=raw_buf, capture_output=True, check=True, timeout=180)
        finally:
            raw_buf.close()

    try:
        if media_env.capabilities().get('nvenc', {}).get('available'):
            _encode_card(True)
            return 'h264_nvenc'
    except Exception:
        pass
    _encode_card(False)
    return 'libx264'


def _render_overlay_pngs(
    tmp_dir: Path,
    w: int,
    h: int,
    plan: dict[str, Any],
    logo_path: Path | None,
) -> tuple[Path | None, Path | None]:
    """Generate transparent RGBA PNGs for animated lower-third/hook banner and top-right brand bug."""
    accent_rgb = _hex_to_rgb(plan['accent_color'])
    unit = min(w, h)
    sid = plan['style_id']

    banner_path: Path | None = None
    bug_path: Path | None = None

    # 1. Animated Hook Banner / Corporate Lower-Third
    show_banner = sid in ('social_highlights', 'business_promo', 'podcast_captions', 'cinematic_storytelling')
    if show_banner and (plan.get('headline') or plan.get('brand_name')):
        bw = min(int(round(w * 0.86)), w - 32)
        bh = max(72, int(round(unit * (0.14 if sid != 'podcast_captions' else 0.11))))
        canvas = Image.new('RGBA', (bw, bh), (0, 0, 0, 0))
        draw = ImageDraw.Draw(canvas)
        radius = max(14, int(round(bh * 0.22)))
        draw.rounded_rectangle(
            [0, 0, bw - 1, bh - 1],
            radius=radius,
            fill=(14, 14, 18, 212),
            outline=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 145),
            width=2,
        )
        stripe_w = max(7, int(round(unit * 0.014)))
        draw.rounded_rectangle(
            [0, int(bh * 0.16), stripe_w, int(bh * 0.84)],
            radius=stripe_w // 2,
            fill=(*accent_rgb, 255),
        )

        text_x = stripe_w + max(16, int(round(unit * 0.032)))
        mini_logo = _prepare_logo_square(logo_path, int(round(bh * 0.60)))
        if mini_logo is not None:
            ly = (bh - mini_logo.height) // 2
            canvas.alpha_composite(mini_logo, dest=(text_x, ly))
            text_x += mini_logo.width + max(12, int(round(unit * 0.025)))

        kicker = (plan['brand_name'] or plan['style_name']).upper()[:28]
        main_txt = (
            plan['headline']
            if sid in ('social_highlights', 'cinematic_storytelling')
            else (plan['brand_name'] or plan['headline'])
        )
        sub_txt = plan['subtitle'] if sid == 'business_promo' else ''

        f_kicker = _load_font(max(11, int(round(bh * 0.18))), bold=True)
        f_main = _load_font(max(16, int(round(bh * 0.30))), bold=True, serif=bool(plan.get('serif')))
        f_sub = _load_font(max(12, int(round(bh * 0.20))), bold=False)

        avail_w = max(80, bw - text_x - 20)
        main_lines = _wrap_text(draw, main_txt, f_main, avail_w, max_lines=1)
        main_line = main_lines[0] if main_lines else main_txt[:36]

        if sub_txt:
            sub_lines = _wrap_text(draw, sub_txt, f_sub, avail_w, max_lines=1)
            sub_line = sub_lines[0] if sub_lines else sub_txt[:42]
            draw.text((text_x, int(bh * 0.13)), main_line, font=f_main, fill=(255, 255, 255, 255))
            draw.text((text_x, int(bh * 0.56)), sub_line, font=f_sub, fill=(*accent_rgb, 240))
        else:
            draw.text((text_x, int(bh * 0.16)), kicker, font=f_kicker, fill=(*accent_rgb, 240))
            draw.text((text_x, int(bh * 0.44)), main_line, font=f_main, fill=(255, 255, 255, 255))

        banner_path = tmp_dir / 'banner.png'
        canvas.save(banner_path)

    # 2. Persistent subtle top-right Brand Bug (when logo or brand name provided)
    if logo_path is not None or plan.get('brand_name'):
        bug_h = max(38, int(round(unit * 0.068)))
        f_bug = _load_font(max(13, int(round(bug_h * 0.40))), bold=True)
        label = (plan['brand_name'] or '')[:22]
        dummy = Image.new('RGBA', (10, 10), (0, 0, 0, 0))
        dd = ImageDraw.Draw(dummy)
        lb = dd.textbbox((0, 0), label, font=f_bug) if label else (0, 0, 0, 0)
        lw = (lb[2] - lb[0]) if label else 0
        mini_sz = int(round(bug_h * 0.68))
        mini = _prepare_logo_square(logo_path, mini_sz)

        pad = max(10, int(round(bug_h * 0.28)))
        bug_w = pad * 2 + (mini_sz + (8 if label else 0) if mini else 0) + lw
        bug_w = max(bug_h, bug_w)
        bug_canvas = Image.new('RGBA', (bug_w, bug_h), (0, 0, 0, 0))
        bd = ImageDraw.Draw(bug_canvas)
        bd.rounded_rectangle(
            [0, 0, bug_w - 1, bug_h - 1],
            radius=bug_h // 2,
            fill=(14, 14, 18, 178),
            outline=(255, 255, 255, 42),
            width=1,
        )
        cx = pad
        if mini is not None:
            bug_canvas.alpha_composite(mini, dest=(cx, (bug_h - mini_sz) // 2))
            cx += mini_sz + (8 if label else 0)
        if label:
            bd.text((cx, (bug_h - (lb[3] - lb[1])) // 2 - lb[1]), label, font=f_bug, fill=(255, 255, 255, 240))
        bug_path = tmp_dir / 'bug.png'
        bug_canvas.save(bug_path)

    return banner_path, bug_path


def _xfade_join(
    ff: str,
    segments: list[tuple[Path, float]],
    out_path: Path,
    transition: str,
    fade_d: float,
) -> str:
    """Join 2 or 3 uniform (fps=30, 48kHz stereo, yuv420p) MP4 clips with xfade + acrossfade."""
    valid_transitions = {'fade', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'dissolve', 'fadeblack'}
    tr = transition if transition in valid_transitions else 'fade'

    if len(segments) == 1:
        segments[0][0].replace(out_path)
        return 'copy'

    fc: list[str] = []
    cur_v = '0:v'
    cur_a = '0:a'
    schedule, _ = _transition_schedule([duration for _, duration in segments], fade_d)

    for i, (offset, eff_fade) in enumerate(schedule, start=1):
        out_v = f'xv{i}'
        out_a = f'xa{i}'
        fc.append(f'[{cur_v}][{i}:v]xfade=transition={tr}:duration={eff_fade:.3f}:offset={offset:.3f}[{out_v}]')
        fc.append(f'[{cur_a}][{i}:a]acrossfade=d={eff_fade:.3f}:c1=tri:c2=tri[{out_a}]')
        cur_v = out_v
        cur_a = out_a

    inputs: list[str] = []
    for p, _ in segments:
        inputs += ['-i', str(p)]

    def build_cmd(use_gpu: bool) -> list[str]:
        return [
            ff, '-v', 'error', '-y',
            *inputs,
            '-filter_complex', ';'.join(fc),
            '-map', f'[{cur_v}]', '-map', f'[{cur_a}]',
            *media_env.video_encoder_args(use_gpu),
            '-r', str(RENDER_FPS), '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
            str(out_path),
        ]

    return media_env.run_ffmpeg_encode(build_cmd, cwd=out_path.parent, timeout=240)


def render_openmotion(
    source: Path,
    clip: dict[str, Any],
    plan: dict[str, Any],
    out: Path,
    *,
    root: Path,
    account_id: str,
    logo_path: Path | None = None,
    progress_cb: Callable[[int, str, str], None] | None = None,
    cancel_cb: Callable[[], bool] | None = None,
) -> dict[str, Any]:
    """Render a complete OpenMotion-styled MP4 with real animated graphics, transitions, and captions."""
    source = Path(source).resolve()
    out = Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    ff = media_env.ffmpeg_bin()

    def _prog(pct: int, step: str, msg: str) -> None:
        if progress_cb:
            progress_cb(pct, step, msg)

    def _check_cancel() -> None:
        if cancel_cb and cancel_cb():
            raise RuntimeError('OpenMotion job canceled')

    w, h = int(plan['width']), int(plan['height'])
    fps = int(plan.get('fps') or RENDER_FPS)
    start = float(plan['start'])
    end = float(plan['end'])
    body_dur = max(0.6, end - start)
    eff_logo = Path(logo_path) if (logo_path and Path(logo_path).is_file()) else brandkit.asset_file(root, account_id, 'logo')

    effects_applied: list[str] = [f"openmotion_style({plan['style_id']})"]
    has_audio = media_env.has_audio_stream(source)
    bw, bh = editor.RATIOS[plan['ratio']] if plan['ratio'] in editor.RATIOS else (1080, 1920)

    words = [
        {
            'start': max(0.0, float(wd['start']) - start),
            'end': min(body_dur, float(wd['end']) - start),
            'text': str(wd['text']),
        }
        for wd in (clip.get('words') or [])
        if float(wd['end']) > start and float(wd['start']) < end
    ]

    with tempfile.TemporaryDirectory(dir=out.parent) as tmp_str:
        tmp_dir = Path(tmp_str)
        _check_cancel()

        # Phase 1: Render branded intro / outro motion-graphics cards
        _prog(50, 'rendering_motion_cards', 'Rendering animated OpenMotion title & brand cards')
        intro_path: Path | None = None
        outro_path: Path | None = None
        card_engine = str(plan.get('render_engine') or 'ffmpeg').lower()
        card_template = str(plan.get('render_template') or '').strip()

        def _render_card(dest_path: Path, dur_s: float, kind: str) -> None:
            if card_engine in ('remotion', 'hyperframes'):
                tpl = card_template or render_engines.default_template_for_engine(card_engine, context='title')
                props = {
                    'title': plan['headline'] if kind == 'intro' else plan['outro_cta'],
                    'subtitle': plan['subtitle'] if kind == 'intro' else (plan.get('brand_name') or 'CLIPEX'),
                    'badge': plan.get('brand_name') or 'CLIPEX',
                    'accent': plan.get('accent_color') or '#38BDF8',
                    'secondaryAccent': plan.get('primary_color') or '#A855F7',
                }
                render_engines.render_with_engine(
                    card_engine,
                    tpl,
                    props,
                    dest_path,
                    width=w,
                    height=h,
                    fps=fps,
                    duration_s=dur_s,
                    quality='draft' if plan.get('mode') == 'preview' else 'looks',
                    on_progress=lambda pct, st, msg: _prog(50 + int(pct * 0.1), f'{card_engine}_{st}', msg),
                )
            else:
                _render_motion_card_mp4(dest_path, w, h, dur_s, fps, kind, plan, eff_logo)

        if plan.get('include_intro'):
            intro_path = tmp_dir / 'intro.mp4'
            _render_card(intro_path, float(plan['intro_duration_s']), 'intro')
            effects_applied.append(f'branded_intro_card({card_engine})' if card_engine != 'ffmpeg' else 'branded_intro_card')
        _check_cancel()
        if plan.get('include_outro'):
            outro_path = tmp_dir / 'outro.mp4'
            _render_card(outro_path, float(plan['outro_duration_s']), 'outro')
            effects_applied.append(f'branded_outro_cta({card_engine})' if card_engine != 'ffmpeg' else 'branded_outro_cta')

        banner_path, bug_path = _render_overlay_pngs(tmp_dir, w, h, plan, eff_logo)
        _check_cancel()

        # Phase 2: Build ASS captions
        ass_path: Path | None = None
        if plan.get('captions_enabled') and words:
            brand_obj = branding.Brand(
                style=plan.get('caption_style') or 'pop',
                accent=plan['accent_color'],
                highlight=plan['accent_color'],
                position='bottom',
                font_size=60 if plan['style_id'] != 'cinematic_storytelling' else 48,
            )
            cap_clip = {'start': 0.0, 'end': body_dur, 'words': words, 'brand': brand_obj.model_dump()}
            ass_text = (
                branding.branded_captions(cap_clip, brand_obj)
                .replace('PlayResX: 1080', f'PlayResX: {bw}')
                .replace('PlayResY: 1920', f'PlayResY: {bh}')
            )
            ass_path = tmp_dir / 'captions.ass'
            ass_path.write_text(ass_text, encoding='utf-8')
            effects_applied.append(f"animated_captions({brand_obj.style})")

        # Phase 3: Compose main footage pass
        _prog(68, 'compositing_video', 'Compositing motion overlays, color grade, captions & audio')
        main_path = tmp_dir / 'main.mp4'
        inputs = ['-i', str(source)]
        next_idx = 1

        if not has_audio:
            inputs += ['-f', 'lavfi', '-i', f'anullsrc=r=48000:cl=stereo:d={body_dur:.3f}']
            silence_idx = next_idx
            next_idx += 1
        else:
            silence_idx = None

        banner_idx = None
        if banner_path is not None:
            inputs += ['-loop', '1', '-t', f'{body_dur:.3f}', '-i', str(banner_path)]
            banner_idx = next_idx
            next_idx += 1

        bug_idx = None
        if bug_path is not None:
            inputs += ['-loop', '1', '-t', f'{body_dur:.3f}', '-i', str(bug_path)]
            bug_idx = next_idx
            next_idx += 1

        fc: list[str] = [f'[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS,fps={fps}[v0]']
        vf_base: list[str] = []
        if plan.get('dynamic_zoom'):
            vf_base.append(auto_edit._build_dynamic_zoom_expr(w, h))
            effects_applied.append('dynamic_zoom')
        else:
            vf_base.append(f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1')

        grade_vf = auto_edit.COLOR_GRADE_FILTERS.get(plan.get('color_grade') or 'none', '')
        if grade_vf:
            vf_base.append(grade_vf)
            effects_applied.append(f"color_grade({plan['color_grade']})")

        if plan.get('letterbox'):
            bar_h = max(16, int(round(h * 0.065)))
            vf_base.append(f'drawbox=x=0:y=0:w=iw:h={bar_h}:color=black@0.95:t=fill')
            vf_base.append(f'drawbox=x=0:y=ih-{bar_h}:w=iw:h={bar_h}:color=black@0.95:t=fill')
            effects_applied.append('cinematic_matte_bars')

        fc.append(f"[v0]{','.join(vf_base)},format=yuv420p[vbase]")
        cur_v = '[vbase]'
        if plan.get('progress_bar'):
            pb_h = max(6, int(round(h * 0.007)))
            hex_c = plan['accent_color'].lstrip('#')
            fc.append(f'color=c=0x{hex_c}@0.95:s={w}x{pb_h}:r={fps}:d={body_dur:.3f},format=rgba[pbar]')
            fc.append(f"[vbase][pbar]overlay=x='-w+w*min(1\\,t/{body_dur:.3f})':y=H-h:eval=frame[vprogress]")
            cur_v = '[vprogress]'
            effects_applied.append('progress_bar')

        # Prepare audio branch early so podcast waveform can tap it
        if has_audio:
            fc.append(
                f'[0:a]atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS,'
                f'aformat=sample_rates=48000:channel_layouts=stereo,'
                f'loudnorm=I=-14:TP=-1.5:LRA=11[a_norm]'
            )
            effects_applied.append('audio_loudnorm')
            if plan.get('waveform'):
                fc.append('[a_norm]asplit=2[aout][awave]')
                wave_w = max(160, int(round(w * 0.72)))
                wave_h = max(48, int(round(min(w, h) * 0.11)))
                wave_hex = plan['accent_color'].lstrip('#')
                fc.append(
                    f'[awave]showwaves=s={wave_w}x{wave_h}:mode=cline:colors=0x{wave_hex}:scale=sqrt:rate={fps},'
                    f'format=rgba[wv]'
                )
                wy = int(round(h * 0.71))
                fc.append(f'{cur_v}[wv]overlay=(W-w)/2:{wy}:format=auto[vwave]')
                cur_v = '[vwave]'
                effects_applied.append('audio_waveform')
                a_map = '[aout]'
            else:
                a_map = '[a_norm]'
        else:
            fc.append(f'[{silence_idx}:a]aformat=sample_rates=48000:channel_layouts=stereo[aout]')
            a_map = '[aout]'

        # Animated Banner / Lower-Third overlay
        if banner_idx is not None:
            b_start = 0.25
            b_end = min(body_dur - 0.1, 3.6 if plan['style_id'] != 'business_promo' else min(body_dur - 0.1, 4.6))
            if b_end - b_start >= 0.4:
                b_fade_out = max(b_start + 0.1, b_end - 0.35)
                by_expr = (
                    f'H*{0.12 if plan["style_id"] == "social_highlights" else 0.73:.2f}'
                    if plan['style_id'] != 'business_promo'
                    else 'H*0.76'
                )
                bx_expr = f'(W-w)/2 - 40*max(0\\,1-(t-{b_start:.2f})/0.35)'
                fc.append(
                    f'[{banner_idx}:v]format=rgba,'
                    f'fade=t=in:st={b_start:.2f}:d=0.30:alpha=1,'
                    f'fade=t=out:st={b_fade_out:.2f}:d=0.35:alpha=1[bn]'
                )
                fc.append(f"{cur_v}[bn]overlay=x='{bx_expr}':y='{by_expr}':enable='between(t,{b_start:.2f},{b_end:.2f})'[vbn]")
                cur_v = '[vbn]'
                effects_applied.append('lower_third_banner')

        # Persistent top-right Brand Bug
        if bug_idx is not None:
            pad_bug = max(18, int(round(min(w, h) * 0.036)))
            fc.append(f'[{bug_idx}:v]format=rgba,colorchannelmixer=aa=0.90[bg]')
            fc.append(f'{cur_v}[bg]overlay=W-w-{pad_bug}:{pad_bug}[vbg]')
            cur_v = '[vbg]'
            effects_applied.append('brand_bug')

        # Burned-in ASS captions last so text sits cleanly above overlays
        if ass_path is not None:
            fc.append(f'{cur_v}ass={ass_path.name}[vcap]')
            cur_v = '[vcap]'

        mark = f'{watermark.chain(w, h)},' if watermark.enabled() else ''
        fc.append(f'{cur_v}{mark}format=yuv420p[vfinal]')

        def build_main_cmd(use_gpu: bool) -> list[str]:
            return [
                ff, '-v', 'error', '-y',
                *inputs,
                '-filter_complex', ';'.join(fc),
                '-map', '[vfinal]', '-map', a_map,
                '-t', f'{body_dur:.3f}',
                *media_env.video_encoder_args(use_gpu),
                '-r', str(fps), '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
                main_path.name,
            ]

        encoder = media_env.run_ffmpeg_encode(build_main_cmd, cwd=tmp_dir, timeout=240)
        _check_cancel()

        # Phase 4: Join intro -> main -> outro with verified FFmpeg xfade / acrossfade
        _prog(82, 'applying_transitions', 'Joining branded slates with smooth transitions')
        segments: list[tuple[Path, float]] = []
        for seg_p in (intro_path, main_path, outro_path):
            if seg_p is not None and seg_p.is_file():
                sp = media_env.probe_media(seg_p)
                sd = float(sp.get('duration') or 1.0)
                segments.append((seg_p, sd))

        if len(segments) > 1:
            joined_path = tmp_dir / 'joined.mp4'
            encoder = _xfade_join(ff, segments, joined_path, plan['transition'], float(plan['transition_duration_s']))
            joined_path.replace(out)
            effects_applied.append(f"xfade({plan['transition']})")
        else:
            main_path.replace(out)

        _check_cancel()

        # Phase 5: Optional background music mix
        if plan.get('background_music'):
            _prog(90, 'mixing_audio', 'Mixing background audio bed')
            music_file = brandkit.asset_file(root, account_id, 'music')
            out_probe = media_env.probe_media(out)
            out_dur = float(out_probe.get('duration') or body_dur)
            if music_file is None:
                synth_file = tmp_dir / 'om_ambient.m4a'
                auto_edit._synth_ambient_bed(ff, synth_file, out_dur, include_sfx=(plan['style_id'] == 'social_highlights'))
                music_file = synth_file
                effects_applied.append('background_music(synthesized)')
            else:
                effects_applied.append(f'background_music({music_file.name})')
            mixed = tmp_dir / 'mixed.mp4'
            subprocess.run(
                [
                    ff, '-v', 'error', '-y',
                    '-i', str(out),
                    '-stream_loop', '-1', '-i', str(music_file),
                    '-filter_complex', '[1:a]volume=0.18[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]',
                    '-map', '0:v', '-map', '[a]',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
                    '-shortest', str(mixed),
                ],
                check=True,
                timeout=120,
            )
            mixed.replace(out)

    probe = media_env.probe_media(out)
    if not out.is_file() or out.stat().st_size == 0 or not probe.get('width'):
        raise RuntimeError('OpenMotion render produced an invalid output MP4')

    return {
        'output_path': str(out),
        'encoder': encoder,
        'duration': round(float(probe.get('duration') or plan['total_duration_s']), 3),
        'width': int(probe.get('width') or w),
        'height': int(probe.get('height') or h),
        'fps': round(float(probe.get('fps') or fps), 2),
        'has_audio': bool(probe.get('has_audio')),
        'size_bytes': int(out.stat().st_size),
        'effects_applied': effects_applied,
        'plan': plan,
    }
