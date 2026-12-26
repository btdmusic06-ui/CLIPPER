import math, os, re
from pathlib import Path

from clipper import media_env, watermark
from clipper.caption_policy import preserve_source
from clipper.caption_cues import ass_caption_text, clip_caption_cues


def rank(clips, query):
    terms = set(re.findall(r'\w+', query.lower()))
    for c in clips:
        tokens = set(re.findall(r'\w+', ' '.join(w['text'] for w in c['words']).lower()))
        c['relevance'] = len(terms & tokens) / max(1, len(terms))
        c['rank'] = round(0.6 * c['score'] + 40 * c['relevance'], 2) if terms else c['score']
    return sorted(clips, key=lambda c: -c['rank'])


def crop_path(samples, width, height, alpha=0.25):
    crop = min(width, int(height * 9 / 16) // 2 * 2)
    x = (width - crop) / 2
    out = []
    for s in sorted(samples, key=lambda s: s['time']):
        target = max(0, min(width - crop, s['center_x'] - crop / 2))
        x += (target - x) * alpha
        out.append({'time': s['time'], 'x': round(x), 'width': crop})
    return out


def ass_time(t):
    cs = max(0, round(t * 100))
    return f'{cs // 360000}:{cs // 6000 % 60:02}:{cs // 100 % 60:02}.{cs % 100:02}'


def captions(clip):
    header = (
        '[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n'
        '[V4+ Styles]\n'
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, '
        'Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, '
        'Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'
        'Style: Default,DejaVu Sans,68,&H0000FFFF,&H00FFFFFF,&H00000000,&H00000000,'
        '-1,0,0,0,100,100,0,0,1,5,0,2,70,70,280,1\n'
        '[Events]\n'
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    )
    if preserve_source(clip):
        return header  # The source pixels are kept; branding may still append intentional overlays.
    lines = []
    if clip.get('caption_cues') is not None:
        # Manual cues are whole-line timed captions rather than invented word timings.
        # The highlight marker is intentionally generated, then branded_captions
        # applies the selected existing caption preset.
        for cue in clip_caption_cues(clip):
            start, end = ass_time(cue['start']), ass_time(cue['end'])
            safe = ass_caption_text(cue['text'])
            if start != end and safe:
                lines.append(
                    f"Dialogue: 0,{start},{end},Default,,0,0,0,,{{\\c&H00FFFF&}}{safe}"
                )
        return header + '\n'.join(lines) + '\n'
    words = clip['words']
    base = clip['start']
    for i in range(0, len(words), 4):
        group = words[i:i + 4]
        for j, w in enumerate(group):
            end = group[j + 1]['start'] if j + 1 < len(group) else w['end']
            if end <= w['start']:
                continue
            parts = []
            for k, v in enumerate(group):
                safe = ass_caption_text(v['text'], multiline=False)
                parts.append((r'{\c&H00FFFF&}' if k == j else r'{\c&HFFFFFF&}') + safe)
            lines.append(
                f"Dialogue: 0,{ass_time(w['start'] - base)},{ass_time(end - base)},Default,,0,0,0,,{' '.join(parts)}"
            )
    return header + '\n'.join(lines) + '\n'


def render(video, clip, out, gpu=None, *, tracking=None, audio_filter=None):
    """Render a 9:16 clip with burned ASS captions, optional dynamic face reframe, and NVENC/CPU fallback."""
    out = Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    ass = out.with_suffix('.ass')
    ass.write_text(captions(clip), encoding='utf8')

    crop_vf = 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1'
    if tracking and tracking.get('samples') and tracking.get('source_width') and tracking.get('source_height'):
        from clipper import vision
        vf_part, is_split = vision.build_reframe_filter(
            tracking['source_width'], tracking['source_height'], 1080, 1920,
            reframe={'mode': 'auto'}, tracking=tracking,
        )
        if not is_split:
            crop_vf = vf_part
    elif os.environ.get('CLIPPER_FACE_CROP') == '1':
        from clipper.intelligence import face_samples, crop_expression
        samples, w, h = face_samples(video, clip['start'], clip['end'])
        if w and h and w / h >= 1080 / 1920:
            crop = crop_expression(crop_path(samples, w, h), w, w * 1920 / h)
            crop_vf = f"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:x='{crop}',setsar=1"

    mark = f',{watermark.chain(1080, 1920)}' if watermark.enabled() else ''
    ff = media_env.ffmpeg_bin()
    has_audio = media_env.has_audio_stream(video)

    def build_cmd(use_gpu: bool) -> list[str]:
        cmd = [
            ff, '-hide_banner', '-loglevel', 'error', '-y',
            '-ss', str(clip['start']), '-i', str(Path(video).resolve()),
            '-t', str(clip['end'] - clip['start']),
            '-vf', f'{crop_vf},ass={ass.name}{mark}',
        ]
        cmd += media_env.video_encoder_args(use_gpu)
        if has_audio:
            if audio_filter:
                cmd += ['-af', audio_filter]
            cmd += ['-c:a', 'aac', '-b:a', '192k']
        else:
            cmd += ['-an']
        cmd.append(out.name)
        return cmd

    encoder = media_env.run_ffmpeg_encode(build_cmd, cwd=out.parent, timeout=300, prefer_gpu=gpu)
    clip['encoder'] = encoder
    return encoder
