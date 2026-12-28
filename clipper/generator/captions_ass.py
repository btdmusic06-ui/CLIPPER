"""2–3 word ASS captions from WordBoundary timings.

Chunks cover every word exactly once, never overlap, and sit in the lower-third
safe zone (`MarginV=420` on a 1080×1920 canvas).
"""
from __future__ import annotations

from dataclasses import dataclass

from clipper.caption_cues import ass_caption_text
from clipper.generator.timing import HEIGHT, WIDTH
from clipper.generator.tts_edge import WordBoundary

MARGIN_V = 420
FONT_NAME = 'Liberation Sans'
FONT_SIZE = 76


@dataclass
class CaptionChunk:
    words: tuple[WordBoundary, ...]
    start: float
    end: float

    @property
    def text(self) -> str:
        return ' '.join(word.text for word in self.words)


def chunk_sizes(count: int) -> list[int]:
    """Group `count` words into chunks of 2 or 3, never dropping a word.

    A single leftover word is only allowed when the whole line is one word.
    Four words become 2+2 so the line does not end on a 1-word chunk.
    """
    if count <= 0:
        return []
    if count == 1:
        return [1]
    sizes: list[int] = []
    remaining = count
    while remaining > 0:
        if remaining == 4:
            sizes.extend([2, 2])
            break
        if remaining in (2, 3):
            sizes.append(remaining)
            break
        sizes.append(3)
        remaining -= 3
    return sizes


def _chunk_run(words: list[WordBoundary], previous_end: float) -> tuple[list[CaptionChunk], float]:
    sizes = chunk_sizes(len(words))
    chunks: list[CaptionChunk] = []
    cursor = 0
    for size in sizes:
        group = tuple(words[cursor:cursor + size])
        cursor += size
        start = float(group[0].start)
        end = float(group[-1].end)
        if start < previous_end:
            start = previous_end
        if end < start + 0.05:
            end = start + 0.05
        chunks.append(CaptionChunk(group, round(start, 4), round(end, 4)))
        previous_end = end
    return chunks, previous_end


def compile_chunks(words: list[WordBoundary]) -> list[CaptionChunk]:
    """Build non-overlapping 2–3 word chunks in the original word order.

    A pause longer than 0.35s starts a new run so one caption cannot swallow
    the silence between shots and push the next beat off its window.
    """
    if not words:
        return []
    runs: list[list[WordBoundary]] = [[words[0]]]
    for word in words[1:]:
        if float(word.start) - float(runs[-1][-1].end) > 0.35:
            runs.append([word])
        else:
            runs[-1].append(word)
    chunks: list[CaptionChunk] = []
    previous_end = 0.0
    for run in runs:
        made, previous_end = _chunk_run(run, previous_end)
        chunks.extend(made)
    if sum(len(chunk.words) for chunk in chunks) != len(words):
        raise RuntimeError('caption chunker dropped or repeated words')
    return chunks


def validate_chunks(chunks: list[CaptionChunk], words: list[WordBoundary]) -> list[str]:
    """Return human-readable errors. An empty list means the track is valid."""
    errors: list[str] = []
    flat = [word.text for chunk in chunks for word in chunk.words]
    source = [word.text for word in words]
    if flat != source:
        errors.append('caption chunks skipped, repeated, or reordered words')
    allow_single = len(words) == 1
    for index, chunk in enumerate(chunks):
        count = len(chunk.words)
        if count < 2 or count > 3:
            if not (allow_single and count == 1):
                errors.append(f'chunk {index} has {count} words; expected 2 or 3')
        if chunk.end <= chunk.start:
            errors.append(f'chunk {index} has a non-positive duration')
    for index in range(len(chunks) - 1):
        if chunks[index].end > chunks[index + 1].start + 1e-6:
            errors.append(f'chunks {index} and {index + 1} overlap')
    return errors


def ass_timestamp(seconds: float) -> str:
    centis = max(0, int(round(float(seconds) * 100)))
    hours, centis = divmod(centis, 360_000)
    minutes, centis = divmod(centis, 6_000)
    secs, centis = divmod(centis, 100)
    return f'{hours}:{minutes:02d}:{secs:02d}.{centis:02d}'


def _karaoke(chunk: CaptionChunk) -> str:
    """Gold active-word pop. Durations stay inside the chunk and sum to its length."""
    span = max(0.05, chunk.end - chunk.start)
    weights = [max(0.05, word.duration) for word in chunk.words]
    total = sum(weights)
    parts: list[str] = []
    used = 0
    for index, word in enumerate(chunk.words):
        if index == len(chunk.words) - 1:
            centis = max(1, int(round(span * 100)) - used)
        else:
            centis = max(1, int(round(span * (weights[index] / total) * 100)))
            used += centis
        parts.append('{\\kf' + str(centis) + '}' + ass_caption_text(word.text, multiline=False))
    return ' '.join(parts)


def build_ass(
    chunks: list[CaptionChunk],
    *,
    font: str = FONT_NAME,
    font_size: int = FONT_SIZE,
    margin_v: int = MARGIN_V,
    play_x: int = WIDTH,
    play_y: int = HEIGHT,
) -> str:
    """Compile an ASS document. Style and every dialogue event use MarginV=420."""
    header = '\n'.join([
        '[Script Info]',
        'ScriptType: v4.00+',
        f'PlayResX: {play_x}',
        f'PlayResY: {play_y}',
        'WrapStyle: 0',
        'ScaledBorderAndShadow: yes',
        '',
        '[V4+ Styles]',
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, '
        'Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, '
        'Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
        (
            f'Style: Stickman,{font},{font_size},&H00FFFFFF,&H0000D7FF,&H00000000,&H64000000,'
            f'-1,0,0,0,100,100,0,0,1,8,2,2,80,80,{margin_v},1'
        ),
        '',
        '[Events]',
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ])
    lines = [header]
    previous_cs = 0
    for chunk in chunks:
        start_cs = max(previous_cs, int(round(chunk.start * 100)))
        end_cs = max(start_cs + 5, int(round(chunk.end * 100)))
        previous_cs = end_cs
        lines.append(
            'Dialogue: 0,'
            f'{ass_timestamp(start_cs / 100)},{ass_timestamp(end_cs / 100)},'
            f'Stickman,,0,0,{margin_v},,{_karaoke(chunk)}'
        )
    return '\n'.join(lines) + '\n'


def compile_ass(words: list[WordBoundary]) -> tuple[str, list[CaptionChunk]]:
    chunks = compile_chunks(words)
    errors = validate_chunks(chunks, words)
    if errors:
        raise ValueError('; '.join(errors))
    return build_ass(chunks), chunks
