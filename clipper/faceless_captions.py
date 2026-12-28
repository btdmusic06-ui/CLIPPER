"""Original faceless caption presets, rendered through the same ASS/libass path as export."""
from __future__ import annotations

import functools
import math
import re
import subprocess
import tempfile
import threading
from pathlib import Path

from clipper.offline_worker_runtime import worker_env

# Each new look has a deliberately bounded burn-in implementation. Visuals and
# sample labels are original; the family names also match the Studio preset library.
# Fields: label, family, description, layout, font, size relative to short side,
# alignment (top/bottom), box, bold, italic, uppercase, spacing, outline, shadow.
PRESETS = {
    'comic-outline': ('Comic outline', 'Viral & comic', 'Tilted bold comic outlines with a popping active word.', 'pop', 'Trebuchet MS', .066, 2, False, True, True, True, 0, 5, 3),
    'kinetic-stamp': ('Kinetic stamp', 'Viral & comic', 'One large punchy word at a time with a stamped scale-in.', 'stamp', 'DejaVu Sans', .080, 2, False, True, False, True, 0, 6, 3),
    'dual-emphasis': ('Dual emphasis', 'Viral & comic', 'Two-tone text with the current word in the chosen accent.', 'dual', 'DejaVu Sans', .063, 2, False, True, False, False, 0, 4, 3),
    'karaoke-sweep': ('Karaoke sweep', 'Word highlights', 'Timed progressive fill using actual word timings.', 'sweep', 'DejaVu Sans', .061, 2, False, True, False, False, 0, 4, 1),
    'karaoke-pill': ('Karaoke pill', 'Word highlights', 'Highlighted words above a dark opaque caption backing.', 'word', 'DejaVu Sans', .058, 2, True, True, False, False, 0, 8, 0),
    'reveal-words': ('Reveal words', 'Word highlights', 'Words appear in sequence and stay visible until the next phrase.', 'reveal', 'DejaVu Sans', .059, 2, False, True, False, False, 0, 4, 1),
    'subtitle-bar': ('Subtitle bar', 'Documentary & editorial', 'Calm phrase-level lettering with a dark subtitle backing.', 'phrase', 'DejaVu Sans', .051, 2, True, False, False, False, 0, 7, 0),
    'editorial-quote': ('Editorial quote', 'Documentary & editorial', 'Elegant italic serif phrases with a restrained fade-in.', 'fade', 'Georgia', .055, 2, False, False, True, False, 1, 3, 2),
    'top-note': ('Top note', 'Documentary & editorial', 'Clean upper safe-zone captions for visuals with lower detail.', 'phrase', 'DejaVu Sans', .051, 8, False, False, False, False, 0, 4, 0),
    'terminal-type': ('Terminal type', 'Retro & editorial', 'Monospaced progressive reveal in a dark type block.', 'reveal', 'Consolas', .054, 2, True, False, False, False, 1, 6, 0),
    'news-lower-third': ('News lower third', 'Retro & editorial', 'Left-aligned safe-zone editorial bar, phrase by phrase.', 'phrase', 'DejaVu Sans', .050, 1, True, True, False, False, 0, 7, 0),
    'signal-glow': ('Signal glow', 'Retro & editorial', 'Active word glows softly in the selected color.', 'glow', 'Consolas', .057, 2, False, True, False, True, 1, 3, 2),
}

LEGACY = {
    'karaoke': ('Karaoke', 'Word highlights', 'Current word in the selected accent.'),
    'clean': ('Clean', 'Documentary & editorial', 'Simple white lettering.'),
    'bold': ('Bold', 'Viral & comic', 'Heavy outline around the active captions.'),
    'pop': ('Pop', 'Viral & comic', 'Enlarged active word with a scale transition.'),
    'bounce': ('Bounce', 'Viral & comic', 'Spring-like active word scale.'),
    'box-highlight': ('Box highlight', 'Word highlights', 'Word emphasis on a colored box.'),
    'neon-glow': ('Neon glow', 'Retro & editorial', 'Soft glow on the current word.'),
    'cinema': ('Cinema', 'Documentary & editorial', 'Cinematic tracked text with shadow.'),
    'viral-punch': ('Viral punch', 'Viral & comic', 'High-impact word scale and hard shadow.'),
    'glass-pill': ('Glass pill', 'Word highlights', 'Translucent dark caption backing.'),
    'editorial-serif': ('Editorial serif', 'Documentary & editorial', 'Serif type with italic word accent.'),
    'retro-vhs': ('Retro VHS', 'Retro & editorial', 'Monospace with a dark bar.'),
    'brutalist': ('Brutalist', 'Viral & comic', 'Heavy color block treatment.'),
    'underline-accent': ('Underline accent', 'Word highlights', 'Accent underline follows the active word.'),
    'documentary-subtitles': ('Documentary subtitles', 'Documentary & editorial', 'Calm phrase-level documentary subtitles.'),
}

def details(styles):
    return [{'id': key, 'label': meta[0], 'category': meta[1], 'description': meta[2]}
            for key in styles if (meta := PRESETS.get(key) or LEGACY.get(key))]

def _safe(text):
    return re.sub(r'[\x00-\x1f\x7f]', ' ', str(text)).translate(str.maketrans({'{':'｛', '}':'｝', '\\':'＼'})).strip()[:100]

def _stamp(ticks):
    return f'{ticks//360000}:{ticks//6000%60:02}:{ticks//100%60:02}.{ticks%100:02}'

def _bgr(hex_color):
    return hex_color[5:7] + hex_color[3:5] + hex_color[1:3]

def _groups(words, duration, max_chars, max_words):
    """Use only valid bounded source-timed words, with no overlapping events."""
    limit = max(0, round(duration * 100))
    groups, current = [], []
    last_end = 0
    for word in words:
        try:
            token = _safe(word['text'])
            start, end = float(word['start']), float(word['end'])
            if not token or not math.isfinite(start) or not math.isfinite(end) or start < 0 or end <= start:
                continue
            start = max(last_end, round(start * 100))
            end = min(limit, round(end * 100))
            if start >= end:
                continue
        except (KeyError, ValueError, TypeError, OverflowError):
            continue
        if current and (len(current) >= max_words or len(' '.join(t[0] for t in current)) + len(token) + 1 > max_chars
                        or start - current[-1][2] > 45):
            groups.append(current)
            current = []
        current.append((token, start, end))
        last_end = end
        if re.search(r'[.!?][\'"”)]*$', token):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups

def ass(words, duration, width, height, style, accent):
    """One visible dialogue at any time. No user text interpreted as ASS markup."""
    label, family, desc, layout, font, size, align, box, bold, italic, upper, spacing, outline, shadow = PRESETS[style]
    accent = accent if re.fullmatch(r'#[0-9A-Fa-f]{6}', accent) else '#38BDF8'
    bgr = _bgr(accent).upper()
    portrait = height > width
    font_size = max(20, round(min(width, height) * size))
    # A mobile-safe bottom band above common Shorts controls; top/left styles
    # use a similarly conservative margin. Width margin prevents edge clipping.
    margin_v = round(height * (.17 if portrait else .115))
    side = round(width * .105)
    border = 3 if box else 1
    backdrop = '&H2012161B' if box else '&H00000000'
    outline_color = backdrop if box else '&H0010151B'
    header = (
        '[Script Info]\nScriptType: v4.00+\nWrapStyle: 0\nScaledBorderAndShadow: yes\n'
        f'PlayResX: {width}\nPlayResY: {height}\n\n[V4+ Styles]\n'
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, '
        'Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, '
        'Alignment, MarginL, MarginR, MarginV, Encoding\n'
        f'Style: Faceless,{font},{font_size},&H00FFFFFF,&H00{bgr},{outline_color},{backdrop},'
        f'{-1 if bold else 0},{-1 if italic else 0},0,0,100,100,{spacing},0,{border},{outline},{shadow},{align},{side},{side},{margin_v},1\n\n'
        '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    )
    lines = []
    def line(start, end, text):
        if start < end and text:
            lines.append(f'Dialogue: 0,{_stamp(start)},{_stamp(end)},Faceless,,0,0,0,,{text}')
    # Keep groups small so bold/keyframe animation does not spill into side UI.
    group_chars = max(12, min(32 if portrait else 46, int((width - 2*side) / (font_size * .67))))
    max_words = 1 if layout == 'stamp' else 5 if layout in ('phrase', 'fade', 'sweep') else 4
    for group in _groups(words, duration, group_chars, max_words):
        tokens = [t[0].upper() if upper else t[0] for t in group]
        if layout in ('phrase', 'fade'):
            text = ' '.join(tokens)
            if layout == 'fade':
                text = r'{\fad(125,90)}' + text
            # News bar follows selected accent on first word while the rest stays white.
            if style == 'news-lower-third':
                text = r'{\c&H' + bgr + r'&}' + tokens[0] + r'{\c&HFFFFFF&}' + (' ' + ' '.join(tokens[1:]) if len(tokens)>1 else '')
            line(group[0][1], group[-1][2], text)
            continue
        if layout == 'sweep':
            # ASS karaoke durations include small pauses. End is bounded by the
            # actual group end; progressive fill changes within the same dialogue.
            text = []
            for j, (token, (_, start, end)) in enumerate(zip(tokens, group)):
                target = group[j+1][1] if j+1 < len(group) else end
                text.append(r'{\kf' + str(max(1, target-start)) + r'\c&H' + bgr + r'&\2c&HFFFFFF&}' + token)
            line(group[0][1], group[-1][2], ' '.join(text))
            continue
        for j, (_, start, end) in enumerate(group):
            stop = min(group[j+1][1], end + 45) if j+1 < len(group) else end
            if layout == 'stamp':
                text = r'{\c&H' + bgr + r'&\fscx132\fscy132\t(0,120,\fscx100\fscy100)}' + tokens[j]
            elif layout == 'reveal':
                text = ' '.join(tokens[:j] + [r'{\c&H' + bgr + r'&}' + tokens[j]])
            else:
                pieces = []
                for k, token in enumerate(tokens):
                    if k == j:
                        mark = r'\c&H' + bgr + '&'
                        if layout == 'pop':
                            mark += r'\fscx115\fscy115\t(0,115,\fscx100\fscy100)'
                        elif layout == 'glow':
                            mark = r'\c&HFFFFFF&\3c&H' + bgr + r'&\bord4\blur5'
                        pieces.append('{' + mark + '}' + token)
                    else:
                        tint = 'D8D8D8' if layout=='dual' else 'FFFFFF'
                        pieces.append(r'{\r\c&H' + tint + '&}' + token)
                text = ' '.join(pieces)
            line(start, stop, text)
    return header + '\n'.join(lines) + '\n'


# Only fixed synthetic content goes through preview. No user scripts, audio,
# files, external models, URL, or user-controlled filters. Cache is small/bounded.
PREVIEW_DURATION = 2.8
PREVIEW_WORDS = [
    {'text': text, 'start': start, 'end': end}
    for text, start, end in [('See',0.15,.55),('your',.55,.9),('story',.9,1.35),
                            ('come',1.45,1.8),('to',1.8,2.1),('life!',2.1,2.65)]
]
_PREVIEW_LOCK = threading.BoundedSemaphore(1)

@functools.lru_cache(maxsize=24)
def preview_gif(ass_text, width, height, data_root, ffmpeg):
    if not _PREVIEW_LOCK.acquire(blocking=False):
        raise BlockingIOError('Caption preview is busy. Try again.')
    try:
        # Same frame aspect and ASS PlayRes as export, rendered at one-third
        # resolution; exact ASS is the source of truth for the preview.
        w, h = width//3, height//3
        with tempfile.TemporaryDirectory(prefix='caption-preview-', dir=data_root) as tmp:
            directory = Path(tmp)
            (directory/'sample.ass').write_text(ass_text, encoding='utf-8')
            args = [ffmpeg, '-nostdin', '-v', 'error', '-threads', '1', '-filter_threads', '1',
                    '-f', 'lavfi', '-i', f'color=c=0x202B3A:s={w}x{h}:r=12:d={PREVIEW_DURATION}',
                    '-vf', 'ass=sample.ass', '-an', '-t', str(PREVIEW_DURATION),
                    '-loop', '0', '-f', 'gif', 'pipe:1']
            result = subprocess.run(args, cwd=directory, env=worker_env(scratch=directory),
                                    capture_output=True, timeout=12, check=False,
                                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            if result.returncode or not result.stdout.startswith((b'GIF87a', b'GIF89a')) or not 1 <= len(result.stdout) <= 1024*1024:
                raise RuntimeError('The local caption preview could not be rendered.')
            return result.stdout
    except (OSError, ValueError, subprocess.SubprocessError):
        raise RuntimeError('The local caption preview could not be rendered.') from None
    finally:
        _PREVIEW_LOCK.release()
