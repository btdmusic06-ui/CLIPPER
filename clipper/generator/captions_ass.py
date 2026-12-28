"""2–3 word ASS captions from WordBoundary timestamps. MarginV=420, zero skip, zero overlap."""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from clipper.generator.constants import CAPTION_MARGIN_V, HEIGHT, WIDTH

_ASS_HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial Black,72,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,{margin_v},1
Style: Active,Arial Black,76,&H0000D7FF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def _ass_time(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = seconds % 60
    return f'{h:d}:{m:02d}:{s:05.2f}'


def _escape(text: str) -> str:
    return (text or '').replace('\\', r'\\').replace('{', r'\{').replace('}', r'\}')


def normalize_words(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in words:
        text = str(item.get('text') or '').strip()
        if not text:
            continue
        start = float(item['start'])
        end = float(item['end'])
        if end <= start:
            end = start + 0.05
        out.append({'start': start, 'end': end, 'text': text})
    out.sort(key=lambda w: (w['start'], w['end']))
    return out


def chunk_words(words: list[dict[str, Any]], *, min_words: int = 2, max_words: int = 3) -> list[dict[str, Any]]:
    """Group WordBoundary tokens into 2–3 word caption chunks with no skips."""
    tokens = normalize_words(words)
    chunks: list[dict[str, Any]] = []
    i = 0
    n = len(tokens)
    while i < n:
        remaining = n - i
        if remaining <= max_words:
            take = remaining
        elif remaining == max_words + 1:
            take = 2
        else:
            take = max_words
        if take < min_words and remaining >= min_words:
            take = min_words
        group = tokens[i:i + take]
        chunks.append({
            'start': group[0]['start'],
            'end': group[-1]['end'],
            'text': ' '.join(w['text'] for w in group),
            'words': group,
        })
        i += take
    return chunks


def validate_captions(words: list[dict[str, Any]], chunks: list[dict[str, Any]]) -> dict[str, Any]:
    tokens = normalize_words(words)
    spoken = [w['text'] for w in tokens]
    captioned: list[str] = []
    overlaps = 0
    prev_end = -1.0
    for chunk in chunks:
        captioned.extend(str(chunk.get('text') or '').split())
        start = float(chunk['start'])
        end = float(chunk['end'])
        if start < prev_end - 1e-4:
            overlaps += 1
        prev_end = max(prev_end, end)
    skipped = 0
    if spoken != captioned:
        # Count missing tokens in order.
        si = 0
        for token in spoken:
            if si < len(captioned) and captioned[si] == token:
                si += 1
            else:
                skipped += 1
        skipped += max(0, len(captioned) - si)
    return {
        'ok': skipped == 0 and overlaps == 0 and spoken == captioned,
        'skipped_words': skipped,
        'overlapping_intervals': overlaps,
        'word_count': len(spoken),
        'chunk_count': len(chunks),
    }


def build_ass(
    words: list[dict[str, Any]],
    *,
    width: int = WIDTH,
    height: int = HEIGHT,
    margin_v: int = CAPTION_MARGIN_V,
    highlight: bool = True,
) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
    chunks = chunk_words(words)
    report = validate_captions(words, chunks)
    if not report['ok']:
        raise ValueError(f'Caption validation failed: {report}')
    lines = [_ASS_HEADER.format(width=width, height=height, margin_v=margin_v)]
    for chunk in chunks:
        start = _ass_time(chunk['start'])
        end = _ass_time(max(chunk['end'], chunk['start'] + 0.08))
        if highlight and chunk.get('words'):
            rebuilt = []
            cursor = chunk['start']
            for idx, word in enumerate(chunk['words']):
                gap = max(0.0, word['start'] - cursor)
                if gap > 0.01:
                    rebuilt.append(r'{\k%d}' % int(round(gap * 100)))
                dur_cs = max(1, int(round((word['end'] - word['start']) * 100)))
                prefix = '' if idx == 0 else ' '
                rebuilt.append(prefix + r'{\k%d}%s' % (dur_cs, _escape(word['text'])))
                cursor = word['end']
            text = ''.join(rebuilt)
            lines.append(f'Dialogue: 0,{start},{end},Active,,0,0,0,,{text}\n')
        else:
            lines.append(f'Dialogue: 0,{start},{end},Default,,0,0,0,,{_escape(chunk["text"])}\n')
    return ''.join(lines), chunks, report


def write_ass(words: list[dict[str, Any]], dest: Path, **kwargs: Any) -> dict[str, Any]:
    ass, chunks, report = build_ass(words, **kwargs)
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(ass, encoding='utf-8')
    return {'path': str(dest), 'chunks': chunks, 'report': report, 'margin_v': kwargs.get('margin_v', CAPTION_MARGIN_V)}


_DIALOGUE = re.compile(r'^Dialogue:', re.MULTILINE)


def ass_has_margin(ass_text: str, margin_v: int = CAPTION_MARGIN_V) -> bool:
    return f',{margin_v},1' in ass_text or f',{margin_v}\n' in ass_text
