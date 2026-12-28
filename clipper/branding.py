from pathlib import Path
from typing import Literal
import re
from pydantic import BaseModel, Field, model_validator
from clipper.advanced import captions
from clipper import media_env, watermark

BRAND_DIR = Path(__file__).parent / 'web' / 'brand'
BRAND_ASSETS = {
    'mark': BRAND_DIR / 'clipper-mark.png',
    'lockup': BRAND_DIR / 'clipper-lockup.png',
    'stacked': BRAND_DIR / 'clipper-stacked.png',
    'favicon': BRAND_DIR / 'favicon.ico',
    'favicon_32': BRAND_DIR / 'favicon-32.png',
    'favicon_16': BRAND_DIR / 'favicon-16.png',
    'apple_touch_icon': BRAND_DIR / 'apple-touch-icon.png',
    'icon_192': BRAND_DIR / 'icon-192.png',
    'icon_512': BRAND_DIR / 'icon-512.png',
    'manifest': BRAND_DIR / 'site.webmanifest',
}
DEFAULT_WATERMARK_TEXT = 'Clipper'
WATERMARK_PRESETS = ('Clipper', 'Made with Clipper')


class TextOverlay(BaseModel):
    # Absolute source time, not the current preview's clock.
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)
    text: str = Field(max_length=140)
    position: Literal['top', 'middle', 'bottom'] = 'middle'
    color: str = Field(default='#FFFFFF', pattern=r'^#[0-9a-fA-F]{6}$')
    font_size: int = Field(default=52, ge=24, le=96)

    @model_validator(mode='after')
    def positive_duration(self):
        if self.end <= self.start:
            raise ValueError('Text overlay out must be after in')
        return self


class Brand(BaseModel):
    style: str = 'karaoke'
    accent: str = Field(default='#A855F7', pattern=r'^#[0-9a-fA-F]{6}$')
    watermark: str = Field(default='', max_length=60)
    watermark_logo: bool = False
    font_size: int = Field(default=68, ge=24, le=120)
    weight: Literal['regular', 'bold'] = 'bold'
    position: Literal['bottom', 'middle', 'top'] = 'bottom'
    custom_logo: bool = False
    logo_x: float = Field(default=0.82, ge=0.0, le=1.0)
    logo_y: float = Field(default=0.04, ge=0.0, le=1.0)
    logo_scale: float = Field(default=0.17, ge=0.05, le=0.5)
    hook_text: str = Field(default='', max_length=120)
    hook_position: Literal['top', 'middle', 'bottom'] = 'top'
    highlight: str = Field(default='#A855F7', pattern=r'^#[0-9a-fA-F]{6}$')
    text_overlays: list[TextOverlay] = Field(default_factory=list, max_length=12)


def brand_watermark_asset():
    asset = BRAND_ASSETS['lockup']
    if not asset.is_file():
        raise FileNotFoundError(f'Missing CLIPPER brandmark asset: {asset}')
    return asset


def resolve_logo_asset(clip, *, marked: bool = False) -> Path | None:
    """The logo to overlay. A video that already carries the CLIPEX mark skips the optional second one."""
    brand = Brand(**clip.get('brand', {}))
    custom = clip.get('logo_path')
    if brand.custom_logo and custom and Path(custom).is_file():
        return Path(custom)
    if brand.watermark_logo and not marked:
        return brand_watermark_asset()
    return None


def logo_overlay_geom(brand: Brand, w: int, h: int) -> tuple[int, str, str]:
    wm_w = max(48, round(w * float(brand.logo_scale)))
    if brand.custom_logo:
        x = f'(W-w)*{float(brand.logo_x):.4f}'
        y = f'(H-h)*{float(brand.logo_y):.4f}'
    else:
        margin = max(24, round(min(w, h) * 0.035))
        wm_w = max(140, round(w * 0.17))
        x = f'W-w-{margin}'
        y = str(margin)
    return wm_w, x, y


def ffmpeg_export_args(
    source,
    clip,
    out,
    ass_name,
    w,
    h,
    *,
    gpu: bool = False,
    reframe_vf: str | None = None,
    reframe_split_fc: str | None = None,
    audio_filter: str | None = None,
    fps: int | None = None,
    has_audio: bool = True,
    marked: bool = False,
):
    brand = Brand(**clip.get('brand', {}))
    mark = f',{watermark.chain(w, h, brand)}' if marked else ''
    ff = media_env.ffmpeg_bin()
    gaming = (clip.get('reframe') or {}).get('mode') == 'gaming_split'
    base = [
        ff, '-v', 'error', '-y',
        '-ss', str(clip['start']),
        *(['-protocol_whitelist', 'file,pipe', '-copyts', '-start_at_zero'] if gaming else []),
        '-i', str(source),
    ]
    dur_args = ['-t', f"{clip['end'] - clip['start']:.6f}"]
    v_enc = media_env.video_encoder_args(gpu)
    fps_args = ['-r', str(int(fps))] if fps else []
    a_args = (['-af', audio_filter] if audio_filter else []) + ['-c:a', 'aac', '-b:a', '192k'] if has_audio else ['-an']

    base_reframe = reframe_vf or f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1'

    if reframe_split_fc:
        if gaming:
            # The first decoded timestamp can be after the seek. Enforce an
            # end-exclusive source-clock trim before the portrait graph, using
            # the same interval for original audio and the existing captions.
            start, end = float(clip['start']), float(clip['end'])
            bound = f'trim=start={start:.8f}:end={end:.8f},setpts=PTS-{start:.8f}/TB'
            fc_parts = [f'[0:v:0]{bound}[gaming_in]', reframe_split_fc.replace('[in_v]', '[gaming_in]'), f'[reframed]ass={ass_name}{mark}[v]']
            if has_audio:
                fc_parts.append(f'[0:a:0]atrim=start={start:.8f}:end={end:.8f},asetpts=PTS-{start:.8f}/TB[gaming_audio]')
        else:
            fc_parts = [reframe_split_fc.replace('[in_v]', '[0:v]'), f'[reframed]ass={ass_name}{mark}[v]']
        extra_inputs: list[str] = []
        out_label = '[v]'
        logo = resolve_logo_asset(clip, marked=marked)
        if logo:
            wm_w, ox, oy = logo_overlay_geom(brand, w, h)
            extra_inputs = ['-i', str(logo)]
            fc_parts.append(f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm]')
            fc_parts.append(f'[v][wm]overlay={ox}:{oy}[out]')
            out_label = '[out]'
        fc = ';'.join(fc_parts)
        map_audio = (['-map', '[gaming_audio]'] if gaming else ['-map', '0:a?']) if has_audio else []
        return base + extra_inputs + ['-filter_complex', fc, '-map', out_label] + map_audio + dur_args + fps_args + v_enc + a_args + [out.name]

    video_vf = f'{base_reframe},ass={ass_name}{mark}'
    logo = resolve_logo_asset(clip, marked=marked)
    if logo:
        wm_w, ox, oy = logo_overlay_geom(brand, w, h)
        fc = (
            f'[0:v]{video_vf}[v];'
            f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm];'
            f'[v][wm]overlay={ox}:{oy}[out]'
        )
        map_audio = ['-map', '0:a?'] if has_audio else []
        return base + ['-i', str(logo), '-filter_complex', fc, '-map', '[out]'] + map_audio + dur_args + fps_args + v_enc + a_args + [out.name]

    return base + ['-vf', video_vf] + dur_args + fps_args + v_enc + a_args + [out.name]


CAPTION_PRESETS = (
    'karaoke',
    'clean',
    'bold',
    'pop',
    'bounce',
    'box-highlight',
    'neon-glow',
    'cinema',
    'viral-punch',
    'glass-pill',
    'editorial-serif',
    'retro-vhs',
    'brutalist',
    'underline-accent',
)


def remap_text_overlays(overlays, clip_start, keep_segments):
    """Intersect source-clock text with the surviving ranges, in output order."""
    mapped = []
    output_start = 0.0
    for start, end in keep_segments:
        source_start, source_end = clip_start + start, clip_start + end
        for overlay in overlays:
            lo, hi = max(source_start, overlay.start), min(source_end, overlay.end)
            if hi > lo:
                mapped.append(overlay.model_copy(update={
                    'start': output_start + lo - source_start,
                    'end': output_start + hi - source_start,
                }))
        output_start += end - start
    return mapped


def branded_captions(clip, brand):
    if brand.style not in CAPTION_PRESETS:
        raise ValueError('Unknown style')
    source_color = brand.accent
    if brand.style != 'clean' and brand.highlight.upper() != '#A855F7':
        source_color = brand.highlight
    color = source_color[5:7] + source_color[3:5] + source_color[1:3]
    ass = captions(clip).replace('DejaVu Sans,68,', 'DejaVu Sans,' + str(brand.font_size) + ',')
    if brand.style == 'pop':
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\fscx125\fscy125\t(0,140,\fscx100\fscy100)\c&H' + color + '&}',
        )
    elif brand.style == 'bounce':
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\fscx90\fscy128\t(0,100,\fscx112\fscy92)\t(100,220,\fscx100\fscy100)\c&H' + color + '&}',
        )
    elif brand.style == 'box-highlight':
        ass = ass.replace(',1,5,0,2,', ',3,8,0,2,')
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\bord10\3c&H' + color + r'&\4c&H000000&\c&HFFFFFF&}',
        )
    elif brand.style == 'neon-glow':
        ass = ass.replace(',1,5,0,2,', ',1,3,0,2,')
        ass = ass.replace(
            r'{\c&HFFFFFF&}',
            r'{\blur0\bord3\3c&H000000&\c&HFFFFFF&}',
        )
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\blur6\bord4\3c&H' + color + r'&\c&HFFFFFF&}',
        )
    elif brand.style == 'cinema':
        ass = ass.replace(',100,100,0,0,', ',100,100,1.5,0,')
        ass = ass.replace(',1,5,0,2,', ',1,2,4,2,')
        ass = ass.replace(r'\c&H00FFFF&', r'\c&H' + color + '&')
    elif brand.style == 'viral-punch':
        ass = ass.replace(',1,5,0,2,', ',1,8,5,2,')
        ass = ass.replace(
            r'{\c&HFFFFFF&}',
            r'{\fscx100\fscy100\c&HFFFFFF&}',
        )
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\fscx132\fscy132\t(0,110,\fscx108\fscy108)\c&H' + color + '&}',
        )
    elif brand.style == 'glass-pill':
        ass = ass.replace('&H00000000,&H00000000,', '&H6618181B,&H6618181B,')
        ass = ass.replace(',1,5,0,2,', ',3,12,0,2,')
        ass = ass.replace(r'\c&H00FFFF&', r'\c&H' + color + '&')
    elif brand.style == 'editorial-serif':
        ass = ass.replace('DejaVu Sans,', 'Georgia,')
        ass = ass.replace(',1,5,0,2,', ',1,3,3,2,')
        ass = ass.replace(
            r'{\c&HFFFFFF&}',
            r'{\i0\c&HFFFFFF&}',
        )
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\i1\c&H' + color + '&}',
        )
    elif brand.style == 'retro-vhs':
        ass = ass.replace('DejaVu Sans,', 'Consolas,')
        ass = ass.replace(',100,100,0,0,', ',100,100,2,0,')
        ass = ass.replace(',1,5,0,2,', ',3,8,0,2,')
        ass = ass.replace(r'\c&H00FFFF&', r'\c&H' + color + '&')
    elif brand.style == 'brutalist':
        ass = ass.replace(',1,5,0,2,', ',3,10,4,2,')
        ass = ass.replace(
            r'{\c&HFFFFFF&}',
            r'{\bord10\3c&H000000&\4c&H000000&\c&HFFFFFF&}',
        )
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\bord10\3c&H' + color + r'&\4c&H000000&\c&H09090B&}',
        )
    elif brand.style == 'underline-accent':
        ass = ass.replace(',1,5,0,2,', ',1,5,2,2,')
        ass = ass.replace(
            r'{\c&HFFFFFF&}',
            r'{\u0\c&HFFFFFF&}',
        )
        ass = ass.replace(
            r'{\c&H00FFFF&}',
            r'{\u1\c&H' + color + '&}',
        )
    else:
        ass = ass.replace(r'\c&H00FFFF&', r'\c&H' + color + '&')
    if brand.style == 'clean':
        ass = ass.replace(r'\c&H' + color + '&', r'\c&HFFFFFF&')
    if brand.style == 'bold':
        ass = ass.replace(',1,5,0,2,', ',1,9,2,2,')
    if brand.weight == 'regular':
        ass = ass.replace(',-1,0,0,0,', ',0,0,0,0,')
    if brand.position == 'middle':
        ass = ass.replace(',2,70,70,280,1\n', ',5,70,70,0,1\n')
    elif brand.position == 'top':
        ass = ass.replace(',2,70,70,280,1\n', ',8,70,70,70,1\n')
    from clipper.advanced import ass_time
    duration = ass_time(clip['end'] - clip['start'])
    if brand.watermark:
        safe = re.sub(r'[\\{}\r\n\x00-\x1f]', ' ', brand.watermark)
        ass += f'Dialogue: 1,0:00:00.00,{duration},Default,,0,0,0,,{{\\an8\\fs36\\c&HFFFFFF&}}{safe}\n'
    if brand.hook_text:
        safe_hook = re.sub(r'[\\{}\r\n\x00-\x1f]', ' ', brand.hook_text)
        align = {'top': 8, 'middle': 5, 'bottom': 2}[brand.hook_position]
        ass += f'Dialogue: 2,0:00:00.00,{duration},Default,,0,0,0,,{{\\an{align}\\fs52\\b1\\c&HFFFFFF&}}{safe_hook}\n'
    for layer in brand.text_overlays:
        lo, hi = max(clip['start'], layer.start), min(clip['end'], layer.end)
        safe_text = re.sub(r'[\\{}\r\n\x00-\x1f]', ' ', layer.text).strip()
        if hi <= lo or not safe_text:
            continue
        align = {'top': 8, 'middle': 5, 'bottom': 2}[layer.position]
        tint = layer.color[5:7] + layer.color[3:5] + layer.color[1:3]
        start, end = ass_time(lo - clip['start']), ass_time(hi - clip['start'])
        ass += (
            f'Dialogue: 3,{start},{end},Default,,0,0,0,,'
            f'{{\\an{align}\\fs{layer.font_size}\\b1\\bord3\\3c&H000000&\\c&H{tint}&}}{safe_text}\n'
        )
    return ass


def suggest_broll(clip, assets):
    """Lexical suggestions for user-owned assets; no automatic insertion."""
    tokens = lambda s: set(re.findall(r'\w+', s.lower()))
    query = tokens(' '.join(w['text'] for w in clip['words']))
    ranked = [(len(query & tokens(a['tags'])), a['id']) for a in assets]
    return [dict(asset_id=i, match=s) for s, i in sorted(ranked, reverse=True) if s][:5]


def suggest_broll_ranges(clip, assets):
    """Build ranked B-roll range suggestions using suggest_broll plus clip word timestamps."""
    base_matches = suggest_broll(clip, assets)
    if not base_matches:
        return []
    by_id = {a['id']: a for a in assets}
    words = clip.get('words') or []
    clip_start = float(clip.get('start', 0.0))
    clip_end = float(clip.get('end', clip_start + 3.0))
    clip_dur = max(0.5, clip_end - clip_start)
    tok = lambda s: set(re.findall(r'\w+', (s or '').lower()))

    suggestions = []
    for m in base_matches:
        asset = by_id.get(m['asset_id'])
        if not asset:
            continue
        asset_tags = tok(asset.get('tags', ''))
        matched_words = [w for w in words if tok(w.get('text', '')) & asset_tags]
        matched_tags = sorted({t for w in matched_words for t in (tok(w.get('text', '')) & asset_tags)})
        if matched_words:
            rel_start = max(0.0, float(matched_words[0]['start']) - clip_start)
            natural_end = float(matched_words[-1]['end']) - clip_start
            asset_dur = float(asset.get('duration') or 0.0)
            span = max(1.5, natural_end - rel_start)
            if asset_dur > 0:
                span = min(span, max(1.5, asset_dur))
            rel_end = min(clip_dur, rel_start + span)
        else:
            rel_start = 0.0
            rel_end = min(clip_dur, 2.5)
        suggestions.append({
            'asset_id': asset['id'],
            'filename': asset.get('filename', ''),
            'start': round(rel_start, 3),
            'end': round(max(rel_start + 0.5, rel_end), 3),
            'score': m['match'],
            'matched_tags': matched_tags,
        })
    return suggestions


def words_to_segments(words, base_start: float = 0.0, group_size: int = 6):
    """Group clip words into relative timed caption segments."""
    segments = []
    for i in range(0, len(words), group_size):
        chunk = words[i:i + group_size]
        if not chunk:
            continue
        s = max(0.0, float(chunk[0]['start']) - base_start)
        e = max(s + 0.1, float(chunk[-1]['end']) - base_start)
        text = ' '.join(str(w.get('text', '')).strip() for w in chunk).strip()
        if text:
            segments.append({'start': round(s, 3), 'end': round(e, 3), 'text': text})
    return segments


def _fmt_srt_time(seconds: float) -> str:
    ms = max(0, int(round(seconds * 1000)))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms_rem = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms_rem:03d}'


def _fmt_vtt_time(seconds: float) -> str:
    ms = max(0, int(round(seconds * 1000)))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms_rem = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}.{ms_rem:03d}'


def format_srt(segments) -> str:
    blocks = []
    for idx, seg in enumerate(segments, 1):
        blocks.append(
            f"{idx}\n{_fmt_srt_time(float(seg['start']))} --> {_fmt_srt_time(float(seg['end']))}\n{str(seg['text']).strip()}"
        )
    return '\n\n'.join(blocks) + ('\n' if blocks else '')


def format_vtt(segments) -> str:
    blocks = ['WEBVTT']
    for seg in segments:
        blocks.append(
            f"{_fmt_vtt_time(float(seg['start']))} --> {_fmt_vtt_time(float(seg['end']))}\n{str(seg['text']).strip()}"
        )
    return '\n\n'.join(blocks) + '\n'
