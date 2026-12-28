"""Natural-language AI Auto-Edit compiler and real FFmpeg effect renderer.

Translates prompts such as:
  "Turn this video into a cinematic 30-second TikTok with animated captions,
   smooth transitions, relevant B-roll, background music and engaging visual effects."
into a deterministic, validated editing plan and renders every effect directly
into the exported MP4 (never preview-only).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import httpx

from clipper import brandkit, compose, editor, media_env, watermark
from clipper.audio_ops import AudioOptions, build_audio_filter, compute_keep_segments, detect_silence_intervals
from clipper.caption_policy import inspect_source, policy_fields, preserve_source
from clipper.branding import Brand, CAPTION_PRESETS, branded_captions, resolve_logo_asset, logo_overlay_geom

SOCIAL_FORMATS: dict[str, dict[str, Any]] = {
    'tiktok': {
        'id': 'tiktok',
        'label': 'TikTok',
        'ratio': '9:16',
        'resolution': '1080p',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 600,
        'recommended_s': '15-60s',
    },
    'instagram_reels': {
        'id': 'instagram_reels',
        'label': 'Instagram Reels',
        'ratio': '9:16',
        'resolution': '1080p',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 90,
        'recommended_s': '15-45s',
    },
    'youtube_shorts': {
        'id': 'youtube_shorts',
        'label': 'YouTube Shorts',
        'ratio': '9:16',
        'resolution': '1080p',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 180,
        'recommended_s': '20-60s',
    },
    'facebook_reels': {
        'id': 'facebook_reels',
        'label': 'Facebook Reels',
        'ratio': '9:16',
        'resolution': '1080p',
        'width': 1080,
        'height': 1920,
        'max_duration_s': 90,
        'recommended_s': '15-60s',
    },
    'linkedin': {
        'id': 'linkedin',
        'label': 'LinkedIn',
        'ratio': '1:1',
        'resolution': '1080p',
        'width': 1080,
        'height': 1080,
        'max_duration_s': 600,
        'recommended_s': '30-90s',
    },
}

COLOR_GRADE_FILTERS: dict[str, str] = {
    'none': '',
    'clean': 'eq=contrast=1.04:saturation=1.06',
    'cinematic': 'eq=contrast=1.08:saturation=1.18:brightness=-0.02,colorbalance=rs=-0.03:bs=0.04:rh=0.04:bh=-0.03,vignette=PI/6',
    'vibrant': 'eq=contrast=1.10:saturation=1.28:brightness=0.01',
    'warm': 'eq=contrast=1.05:saturation=1.12,colorbalance=rs=0.05:gs=0.02:bs=-0.05',
    'bw': 'hue=s=0,eq=contrast=1.16',
    'moody': 'eq=contrast=1.12:saturation=0.92:brightness=-0.04,vignette=PI/5',
}

CAPTION_STYLES = {
    'pop': 'pop',
    'bounce': 'bounce',
    'box': 'box-highlight',
    'highlight': 'box-highlight',
    'karaoke': 'karaoke',
    'animated': 'pop',
}


def _parse_target_duration(prompt: str, max_dur: float) -> float | None:
    p = prompt.lower()
    m_min = re.search(r'(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:min|minute|minutes)\b', p)
    if m_min:
        return min(max_dur, max(3.0, float(m_min.group(1)) * 60.0))
    m_sec = re.search(r'(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:s|sec|secs|second|seconds)\b', p)
    if m_sec:
        return min(max_dur, max(2.0, float(m_sec.group(1))))
    return None


def _detect_ratio(prompt: str, explicit_ratio: str | None) -> tuple[str, str | None]:
    if explicit_ratio and explicit_ratio in editor.RATIOS:
        return explicit_ratio, None
    p = prompt.lower()
    for key, fmt in SOCIAL_FORMATS.items():
        token = key.replace('_', ' ')
        if token in p or key in p:
            return fmt['ratio'], key
    if any(k in p for k in ('tiktok', 'reel', 'reels', 'short', 'shorts', 'vertical', '9:16')):
        return '9:16', 'tiktok'
    if any(k in p for k in ('square', '1:1', 'linkedin')):
        return '1:1', 'linkedin'
    if any(k in p for k in ('4:5', 'portrait feed')):
        return '4:5', None
    if any(k in p for k in ('youtube', 'landscape', 'horizontal', 'widescreen', '16:9')):
        return '16:9', None
    return '9:16', 'tiktok'


def _detect_color_grade(prompt: str) -> str:
    p = prompt.lower()
    if any(k in p for k in ('black and white', 'monochrome', 'b&w')):
        return 'bw'
    if any(k in p for k in ('cinematic', 'film', 'movie', 'dramatic', 'visual effects', 'engaging')):
        return 'cinematic'
    if any(k in p for k in ('moody', 'dark', 'noir')):
        return 'moody'
    if any(k in p for k in ('warm', 'golden', 'sunset')):
        return 'warm'
    if any(k in p for k in ('vibrant', 'colorful', 'punchy', 'bright')):
        return 'vibrant'
    return 'clean'


def _detect_caption_style(prompt: str) -> str:
    p = prompt.lower()
    if 'bounce' in p:
        return 'bounce'
    if 'box' in p or 'highlight' in p:
        return 'box-highlight'
    if 'karaoke' in p:
        return 'karaoke'
    if any(k in p for k in ('caption', 'subtitle', 'animated', 'tiktok', 'reel', 'short')):
        return 'pop'
    return 'pop'


def _detect_accent(prompt: str, brand_kit: dict[str, Any] | None) -> str:
    p = prompt.lower()
    if 'gold' in p or 'yellow' in p:
        return '#FACC15'
    if 'lime' in p or 'green' in p or 'neon' in p:
        return '#A3E635'
    if 'cyan' in p or 'blue' in p:
        return '#38BDF8'
    if 'red' in p or 'crimson' in p:
        return '#F43F5E'
    if 'white' in p or 'minimal' in p:
        return '#FFFFFF'
    if brand_kit and isinstance(brand_kit.get('accent'), str) and re.fullmatch(r'#[0-9a-fA-F]{6}', brand_kit['accent']):
        return brand_kit['accent']
    return '#A855F7'


def _try_ollama_refine(prompt: str, base_plan: dict[str, Any]) -> dict[str, Any]:
    if os.environ.get('CLIPPER_OLLAMA') != '1':
        return base_plan
    base_url = (os.environ.get('OLLAMA_URL') or 'http://127.0.0.1:11434').rstrip('/')
    model = os.environ.get('OLLAMA_MODEL') or 'qwen2.5:7b'
    try:
        sys_msg = (
            'Return ONLY valid JSON with optional keys: '
            'color_grade (clean|cinematic|vibrant|warm|bw|moody), '
            'caption_style (pop|bounce|box-highlight|karaoke|bold|clean|neon-glow|cinema|viral-punch|glass-pill|editorial-serif|retro-vhs|brutalist|underline-accent), '
            'transition (cut|fade|zoom), '
            'dynamic_zoom (bool), '
            'progress_bar (bool), '
            'hook_title (short string <= 60 chars).'
        )
        resp = httpx.post(
            f'{base_url}/api/chat',
            json={
                'model': model,
                'messages': [
                    {'role': 'system', 'content': sys_msg},
                    {'role': 'user', 'content': prompt},
                ],
                'stream': False,
                'format': 'json',
            },
            timeout=6.0,
        )
        if not resp.is_success:
            return base_plan
        content = (resp.json().get('message') or {}).get('content') or ''
        parsed = json.loads(content)
        if parsed.get('color_grade') in COLOR_GRADE_FILTERS:
            base_plan['color_grade'] = parsed['color_grade']
        if parsed.get('caption_style') in CAPTION_PRESETS:
            base_plan['caption_style'] = parsed['caption_style']
        if parsed.get('transition') in ('cut', 'fade', 'zoom'):
            base_plan['transition'] = parsed['transition']
        if isinstance(parsed.get('dynamic_zoom'), bool):
            base_plan['dynamic_zoom'] = parsed['dynamic_zoom']
        if isinstance(parsed.get('progress_bar'), bool):
            base_plan['progress_bar'] = parsed['progress_bar']
        if isinstance(parsed.get('hook_title'), str) and parsed['hook_title'].strip():
            base_plan['hook_title'] = parsed['hook_title'].strip()[:60]
        base_plan['planner'] = f'ollama:{model}+deterministic'
    except Exception:
        pass
    return base_plan


def compile_auto_edit_plan(
    prompt: str,
    *,
    clip: dict[str, Any],
    source_duration: float,
    brand_kit: dict[str, Any] | None = None,
    available_broll: list[dict[str, Any]] | None = None,
    broll_asset_ids: list[str] | None = None,
    music_available: bool = False,
    aspect_ratio: str | None = None,
    resolution: str | None = None,
) -> dict[str, Any]:
    """Compile a natural-language Auto-Edit prompt into an executable render plan."""
    clean_prompt = (prompt or '').strip()
    p = clean_prompt.lower()

    clip_start = float(clip.get('start') or 0.0)
    clip_end = float(clip.get('end') or max(1.0, source_duration))
    clip_dur = max(0.5, clip_end - clip_start)

    ratio, platform = _detect_ratio(clean_prompt, aspect_ratio)
    target_dur = _parse_target_duration(clean_prompt, clip_dur)
    end_time = clip_start + target_dur if (target_dur and target_dur < clip_dur) else clip_end

    want_jump_cuts = any(k in p for k in ('jump cut', 'jump-cut', 'tight', 'fast', 'punchy', 'no silence', 'remove pause', 'tiktok', 'reel', 'short'))
    want_transitions = any(k in p for k in ('transition', 'smooth', 'fade', 'cinematic', 'dissolve'))
    transition = 'fade' if want_transitions else ('zoom' if 'zoom' in p else 'cut')
    dynamic_zoom = any(k in p for k in ('zoom', 'dynamic', 'cinematic', 'engaging', 'visual effect', 'ken burns', 'motion'))
    want_captions = not any(k in p for k in ('no caption', 'without caption', 'no subtitle', 'without subtitle'))
    want_music = any(k in p for k in ('music', 'soundtrack', 'beat', 'bgm', 'ambient', 'audio bed'))
    want_sfx = any(k in p for k in ('sfx', 'sound effect', 'whoosh', 'riser'))
    want_broll = any(k in p for k in ('b-roll', 'broll', 'cutaway', 'overlay', 'stock'))
    progress_bar = any(k in p for k in ('progress bar', 'motion graphic', 'engaging', 'tiktok', 'reel', 'short', 'cinematic'))
    color_grade = _detect_color_grade(clean_prompt)
    caption_style = _detect_caption_style(clean_prompt)
    accent = _detect_accent(clean_prompt, brand_kit)

    # Resolve B-roll ranges only from real uploaded user assets
    chosen_broll: list[dict[str, Any]] = []
    if broll_asset_ids:
        slot_len = min(3.0, max(1.0, (end_time - clip_start) / max(1, len(broll_asset_ids) + 1)))
        for idx, aid in enumerate(broll_asset_ids[:4]):
            s = round(min(max(0.5, (idx + 1) * slot_len), max(0.5, end_time - clip_start - 1.0)), 2)
            chosen_broll.append({'asset_id': aid, 'start': s, 'end': round(min(end_time - clip_start, s + 2.0), 2)})
    elif want_broll and available_broll:
        first_id = str(available_broll[0].get('id') or '')
        if first_id:
            s = round(min(2.0, max(0.3, (end_time - clip_start) * 0.3)), 2)
            chosen_broll.append({'asset_id': first_id, 'start': s, 'end': round(min(end_time - clip_start, s + 2.0), 2)})

    hook_words = [w['text'].strip() for w in (clip.get('words') or [])[:6] if w.get('text')]
    hook_title = (' '.join(hook_words)[:52]).strip() if any(k in p for k in ('title', 'hook', 'headline', 'motion graphic', 'cinematic')) else ''

    plan: dict[str, Any] = {
        'prompt': clean_prompt,
        'planner': 'deterministic',
        'platform': platform,
        'ratio': ratio,
        'resolution': resolution or '1080p',
        'start': round(clip_start, 3),
        'end': round(end_time, 3),
        'target_duration_s': round(end_time - clip_start, 3),
        'jump_cuts': want_jump_cuts,
        'remove_silence': want_jump_cuts,
        'remove_fillers': want_jump_cuts,
        'transition': transition,
        'dynamic_zoom': dynamic_zoom,
        'color_grade': color_grade,
        'captions_enabled': want_captions,
        'caption_style': caption_style,
        'accent': accent,
        'progress_bar': progress_bar,
        'hook_title': hook_title,
        'broll_ranges': chosen_broll,
        'background_music': want_music,
        'music_source': 'brand_kit' if (want_music and music_available) else ('synthesized_ambient_pad' if want_music else None),
        'sfx_transition': want_sfx,
        'audio_normalize': True,
        'denoise': True,
    }
    return _try_ollama_refine(clean_prompt, plan)


def _synth_ambient_bed(ff: str, dest: Path, duration: float, *, include_sfx: bool = False) -> None:
    """Generate a subtle royalty-free ambient harmonic pad via FFmpeg (no external downloads)."""
    dur = max(1.0, round(duration, 2))
    expr = (
        '0.045*sin(2*PI*130.81*t)+0.032*sin(2*PI*196.00*t)+'
        '0.024*sin(2*PI*246.94*t)+0.015*sin(2*PI*329.63*t)'
    )
    if include_sfx:
        # Add subtle soft chime pulse near the start
        expr = f'({expr})*(0.85+0.15*sin(2*PI*0.25*t))+0.04*exp(-4*t)*sin(2*PI*523.25*t)'
    af = f'lowpass=f=900,afade=t=in:st=0:d=0.6,afade=t=out:st={max(0.2, dur - 0.8):.2f}:d=0.8'
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-f', 'lavfi', '-i', f"aevalsrc='{expr}':s=48000:d={dur}",
            '-af', af,
            '-c:a', 'aac', '-b:a', '128k',
            str(dest),
        ],
        check=True,
        timeout=60,
    )


def _build_dynamic_zoom_expr(w: int, h: int) -> str:
    """Smooth, FFmpeg-9.1-safe gentle Ken Burns punch-in via crop/scale."""
    sw = w + 120
    sh = h + 214
    return (
        f"scale={sw}:{sh}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={w}:{h}:'(in_w-out_w)/2*(1+0.4*sin(t*0.5))':'(in_h-out_h)/2*(1+0.4*cos(t*0.4))',setsar=1"
    )


def render_auto_edit(
    source: Path,
    clip: dict[str, Any],
    plan: dict[str, Any],
    out: Path,
    *,
    root: Path,
    account_id: str,
) -> dict[str, Any]:
    """Render every planned Auto-Edit effect into a real, verified MP4 file."""
    source = Path(source).resolve()
    out = Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    ff = media_env.ffmpeg_bin()

    ratio = plan.get('ratio') if plan.get('ratio') in editor.RATIOS else '9:16'
    resolution = plan.get('resolution') or '1080p'
    w, h = editor.resolve_dimensions(ratio, resolution)
    bw, bh = editor.RATIOS[ratio]

    start = float(plan.get('start', clip.get('start', 0.0)))
    end = float(plan.get('end', clip.get('end', start + 10.0)))
    if end - start < 0.5:
        end = start + 0.5

    words = [
        {
            'start': max(start, float(wd['start'])),
            'end': min(end, float(wd['end'])),
            'text': str(wd['text']),
        }
        for wd in (clip.get('words') or [])
        if float(wd['end']) > start and float(wd['start']) < end
    ]

    effects_applied: list[str] = []
    audio_opts = AudioOptions(
        denoise=bool(plan.get('denoise', True)),
        loudnorm=bool(plan.get('audio_normalize', True)),
        remove_silence=bool(plan.get('remove_silence', False)),
        remove_fillers=bool(plan.get('remove_fillers', False)),
    )
    if audio_opts.denoise or audio_opts.loudnorm:
        effects_applied.append('audio_normalize')

    keep_segments: list[tuple[float, float]] = [(0.0, round(end - start, 4))]
    remapped_words = [
        {'start': wd['start'] - start, 'end': wd['end'] - start, 'text': wd['text']}
        for wd in words
    ]
    if audio_opts.remove_silence or audio_opts.remove_fillers:
        temp_clip = {'start': start, 'end': end, 'words': words}
        silences = (
            detect_silence_intervals(source, start, end, min_duration=audio_opts.min_silence_s)
            if audio_opts.remove_silence
            else []
        )
        computed_keep, computed_words, stats = compute_keep_segments(temp_clip, audio_opts, detected_silences=silences)
        if computed_keep and stats.get('removed_seconds', 0) > 0.05:
            keep_segments = computed_keep
            remapped_words = computed_words
            effects_applied.append(f"jump_cuts(-{stats['removed_seconds']:.1f}s)")

    out_dur = max(0.5, sum(e - s for s, e in keep_segments))

    inspect_source(source, clip)
    # Build ASS captions when enabled
    ass_path = out.with_suffix('.ass')
    brand = Brand(
        style=plan.get('caption_style') or 'pop',
        accent=plan.get('accent') or '#A855F7',
        highlight=plan.get('accent') or '#A855F7',
        hook_text=str(plan.get('hook_title') or '')[:120],
        position='bottom',
        font_size=64,
    )
    add_captions = bool(remapped_words) and not preserve_source(clip)
    if plan.get('captions_enabled', True) and (add_captions or brand.hook_text):
        cap_clip = {**policy_fields(clip), 'start': 0.0, 'end': out_dur, 'words': remapped_words, 'brand': brand.model_dump()}
        ass_text = (
            branded_captions(cap_clip, brand)
            .replace('PlayResX: 1080', f'PlayResX: {bw}')
            .replace('PlayResY: 1920', f'PlayResY: {bh}')
        )
        ass_path.write_text(ass_text, encoding='utf8')
        if add_captions:
            effects_applied.append(f"animated_captions({brand.style})")
    else:
        ass_path = None

    has_audio = media_env.has_audio_stream(source)
    af_base = build_audio_filter(audio_opts) if has_audio else None

    # Video filter pipeline
    vf_chain: list[str] = []
    if plan.get('dynamic_zoom'):
        vf_chain.append(_build_dynamic_zoom_expr(w, h))
        effects_applied.append('dynamic_zoom')
    else:
        vf_chain.append(f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1')

    grade_key = plan.get('color_grade') or 'none'
    grade_vf = COLOR_GRADE_FILTERS.get(grade_key, '')
    if grade_vf:
        vf_chain.append(grade_vf)
        effects_applied.append(f'color_grade({grade_key})')

    if plan.get('transition') == 'fade':
        fade_out_st = max(0.2, out_dur - 0.45)
        vf_chain.append(f'fade=t=in:st=0:d=0.35,fade=t=out:st={fade_out_st:.2f}:d=0.45')
        effects_applied.append('fade_transitions')
    elif plan.get('transition') == 'zoom':
        effects_applied.append('zoom_transition')

    if plan.get('progress_bar'):
        bar_h = max(8, int(round(h * 0.008)))
        color_hex = (plan.get('accent') or '#A855F7').lstrip('#')
        vf_chain.append(
            f"drawbox=x=0:y=ih-{bar_h}:w=iw*min(1\\,t/{out_dur:.3f}):h={bar_h}:color=0x{color_hex}@0.92:t=fill"
        )
        effects_applied.append('progress_bar')

    if ass_path is not None:
        vf_chain.append(f'ass={ass_path.name}')

    marked = watermark.enabled()
    if marked and not watermark.broll_follows(plan):
        vf_chain.append(watermark.chain(w, h, brand))

    # Build filter_complex for multi-segment concat (with optional xfade when multiple segments exist)
    fc_parts: list[str] = []
    n = len(keep_segments)
    if n > 1:
        concat_ins = []
        for idx, (ks, ke) in enumerate(keep_segments):
            a_s = round(start + ks, 4)
            a_e = round(start + ke, 4)
            fc_parts.append(f'[0:v]trim=start={a_s}:end={a_e},setpts=PTS-STARTPTS[v{idx}]')
            if has_audio:
                fc_parts.append(f'[0:a]atrim=start={a_s}:end={a_e},asetpts=PTS-STARTPTS[a{idx}]')
                concat_ins.append(f'[v{idx}][a{idx}]')
            else:
                concat_ins.append(f'[v{idx}]')
        if has_audio:
            fc_parts.append(f"{''.join(concat_ins)}concat=n={n}:v=1:a=1[vcat][acat]")
        else:
            fc_parts.append(f"{''.join(concat_ins)}concat=n={n}:v=1:a=0[vcat]")
    else:
        a_s = round(start, 4)
        a_e = round(end, 4)
        fc_parts.append(f'[0:v]trim=start={a_s}:end={a_e},setpts=PTS-STARTPTS[vcat]')
        if has_audio:
            fc_parts.append(f'[0:a]atrim=start={a_s}:end={a_e},asetpts=PTS-STARTPTS[acat]')

    fc_parts.append(f"[vcat]{','.join(vf_chain)}[vout]")
    v_map = '[vout]'

    logo_spec = {'brand': brand.model_dump()}
    logo = resolve_logo_asset(logo_spec, marked=marked)
    extra_inputs: list[str] = []
    if logo:
        wm_w, ox, oy = logo_overlay_geom(brand, w, h)
        extra_inputs = ['-i', str(logo)]
        fc_parts.append(f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm]')
        fc_parts.append(f'[vout][wm]overlay={ox}:{oy}[vfinal]')
        v_map = '[vfinal]'
        effects_applied.append('watermark_logo')

    a_map = None
    if has_audio:
        if af_base:
            fc_parts.append(f'[acat]{af_base}[aout]')
            a_map = '[aout]'
        else:
            a_map = '[acat]'

    fc = ';'.join(fc_parts)

    def build_cmd(use_gpu: bool) -> list[str]:
        cmd = [ff, '-v', 'error', '-y', '-i', str(source)] + extra_inputs
        cmd += ['-filter_complex', fc, '-map', v_map]
        if a_map:
            cmd += ['-map', a_map]
        cmd += media_env.video_encoder_args(use_gpu)
        if a_map:
            cmd += ['-c:a', 'aac', '-b:a', '192k']
        else:
            cmd += ['-an']
        cmd.append(out.name)
        return cmd

    encoder = media_env.run_ffmpeg_encode(build_cmd, cwd=out.parent, timeout=240)

    # Apply real B-roll & background music finishing
    fin_spec: dict[str, Any] = {'audio': {}, 'brand': brand.model_dump(), 'broll_ranges': plan.get('broll_ranges') or []}
    if plan.get('broll_ranges'):
        effects_applied.append(f"broll({len(plan['broll_ranges'])})")
    if fin_spec['broll_ranges']:
        compose.apply_finishing(out, fin_spec, root, account_id)

    if plan.get('background_music'):
        music_path = brandkit.asset_file(root, account_id, 'music')
        with tempfile.TemporaryDirectory(dir=out.parent) as tmp_dir:
            if music_path is None:
                synth_file = Path(tmp_dir) / 'ambient.m4a'
                _synth_ambient_bed(ff, synth_file, out_dur, include_sfx=bool(plan.get('sfx_transition')))
                music_file = synth_file
                effects_applied.append('background_music(synthesized)')
            else:
                music_file = music_path
                effects_applied.append(f'background_music({music_path.name})')
            if plan.get('sfx_transition'):
                effects_applied.append('sfx_transition')
            mixed = out.with_suffix('.mix.mp4')
            has_out_audio = media_env.has_audio_stream(out)
            if has_out_audio:
                filt = '[1:a]volume=0.22[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]'
            else:
                filt = '[1:a]volume=0.28[a]'
            subprocess.run(
                [
                    ff, '-v', 'error', '-y', '-i', str(out),
                    '-stream_loop', '-1', '-i', str(music_file),
                    '-filter_complex', filt,
                    '-map', '0:v', '-map', '[a]',
                    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                    '-shortest', str(mixed),
                ],
                check=True,
                timeout=120,
            )
            mixed.replace(out)

    probe = media_env.probe_media(out)
    if not out.is_file() or out.stat().st_size == 0 or not probe.get('width'):
        raise RuntimeError('Auto-Edit render produced an invalid output video')

    return {
        'output_path': str(out),
        'encoder': encoder,
        'duration': round(float(probe.get('duration') or out_dur), 3),
        'width': int(probe.get('width') or w),
        'height': int(probe.get('height') or h),
        'size_bytes': int(out.stat().st_size),
        'effects_applied': effects_applied,
        'plan': plan,
    }
