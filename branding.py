from pathlib import Path
from typing import Literal
import re
from pydantic import BaseModel, Field
from advanced import captions
import media_env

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


class Brand(BaseModel):
    style: str = 'karaoke'
    accent: str = Field(default='#A855F7', pattern=r'^#[0-9a-fA-F]{6}$')
    watermark: str = Field(default='', max_length=60)
    watermark_logo: bool = False
    font_size: int = Field(default=68, ge=24, le=120)
    weight: Literal['regular', 'bold'] = 'bold'
    position: Literal['bottom', 'middle', 'top'] = 'bottom'


def brand_watermark_asset():
    asset = BRAND_ASSETS['lockup']
    if not asset.is_file():
        raise FileNotFoundError(f'Missing CLIPPER brandmark asset: {asset}')
    return asset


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
):
    brand = Brand(**clip.get('brand', {}))
    ff = media_env.ffmpeg_bin()
    base = [
        ff, '-v', 'error', '-y',
        '-ss', str(clip['start']),
        '-i', str(source),
        '-t', str(clip['end'] - clip['start']),
    ]
    v_enc = media_env.video_encoder_args(gpu)
    fps_args = ['-r', str(int(fps))] if fps else []
    a_args = (['-af', audio_filter] if audio_filter else []) + ['-c:a', 'aac', '-b:a', '192k'] if has_audio else ['-an']

    base_reframe = reframe_vf or f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1'

    if reframe_split_fc:
        fc_parts = [reframe_split_fc.replace('[in_v]', '[0:v]'), f'[reframed]ass={ass_name}[v]']
        extra_inputs: list[str] = []
        out_label = '[v]'
        if brand.watermark_logo:
            logo = brand_watermark_asset()
            wm_w = max(140, round(w * 0.17))
            margin = max(24, round(min(w, h) * 0.035))
            extra_inputs = ['-i', str(logo)]
            fc_parts.append(f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm]')
            fc_parts.append(f'[v][wm]overlay=W-w-{margin}:{margin}[out]')
            out_label = '[out]'
        fc = ';'.join(fc_parts)
        map_audio = ['-map', '0:a?'] if has_audio else []
        return base + extra_inputs + ['-filter_complex', fc, '-map', out_label] + map_audio + fps_args + v_enc + a_args + [out.name]

    video_vf = f'{base_reframe},ass={ass_name}'
    if brand.watermark_logo:
        logo = brand_watermark_asset()
        wm_w = max(140, round(w * 0.17))
        margin = max(24, round(min(w, h) * 0.035))
        fc = (
            f'[0:v]{video_vf}[v];'
            f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm];'
            f'[v][wm]overlay=W-w-{margin}:{margin}[out]'
        )
        map_audio = ['-map', '0:a?'] if has_audio else []
        return base + ['-i', str(logo), '-filter_complex', fc, '-map', '[out]'] + map_audio + fps_args + v_enc + a_args + [out.name]

    return base + ['-vf', video_vf] + fps_args + v_enc + a_args + [out.name]


def branded_captions(clip, brand):
    if brand.style not in ('karaoke', 'clean', 'bold'):
        raise ValueError('Unknown style')
    color = brand.accent[5:7] + brand.accent[3:5] + brand.accent[1:3]
    ass = captions(clip).replace('DejaVu Sans,68,', 'DejaVu Sans,' + str(brand.font_size) + ',')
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
    if brand.watermark:
        safe = re.sub(r'[\\{}\r\n\x00-\x1f]', ' ', brand.watermark)
        from advanced import ass_time
        ass += f'Dialogue: 1,0:00:00.00,{ass_time(clip["end"] - clip["start"])},Default,,0,0,0,,{{\\an8\\fs36\\c&HFFFFFF&}}{safe}\n'
    return ass


def suggest_broll(clip, assets):
    """Lexical suggestions for user-owned assets; no automatic insertion."""
    tokens = lambda s: set(re.findall(r'\w+', s.lower()))
    query = tokens(' '.join(w['text'] for w in clip['words']))
    ranked = [(len(query & tokens(a['tags'])), a['id']) for a in assets]
    return [dict(asset_id=i, match=s) for s, i in sorted(ranked, reverse=True) if s][:5]
