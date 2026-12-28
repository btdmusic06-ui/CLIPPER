"""Validated source-clock captions and safe render-side text helpers.

The manual cue track replaces automatic word captions in a rendered revision;
it never changes the source transcript used by other tools.
"""
from __future__ import annotations

import html
import re
from typing import Any
from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_CAPTION_CUES = 500


def normalize_caption_text(value: str) -> str:
    """Preserve readable Unicode and simple line breaks, not control characters."""
    value = str(value).replace('\r\n', '\n').replace('\r', '\n').replace('\u2028', '\n').replace('\u2029', '\n')
    value = re.sub(r'[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]', ' ', value)
    return '\n'.join(line.strip() for line in value.split('\n') if line.strip())


def ass_caption_text(value: str, *, multiline: bool = True) -> str:
    """Break lines only with a generated ASS new-line token, never user override tags.

    Full-width lookalikes preserve visible braces/backslashes without introducing
    ASS override blocks, drawing mode, karaoke commands or line injection.
    """
    safe = normalize_caption_text(value).replace('\\', '＼').replace('{', '｛').replace('}', '｝')
    return safe.replace('\n', r'\N' if multiline else ' ')


def subtitle_caption_text(value: str) -> str:
    # SRT/VTT support markup; custom captions are plain text. No blank lines or
    # raw timing arrows in the payload can manufacture additional subtitle cues.
    return html.escape(normalize_caption_text(value), quote=False)


class CaptionCue(BaseModel):
    model_config = ConfigDict(extra='forbid')
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)
    text: str = Field(min_length=1, max_length=300)

    @model_validator(mode='after')
    def validate_cue(self):
        if self.end - self.start < 0.05 - 1e-6:
            raise ValueError('Caption duration must be at least 0.05 seconds')
        self.text = normalize_caption_text(self.text)
        if not self.text:
            raise ValueError('Caption text cannot be blank')
        return self


def validated_cues(cues: list[CaptionCue], source_start: float, source_end: float) -> list[dict[str, Any]]:
    """Validate original-clip bounds, ordering and non-overlap."""
    result = []
    previous_end = source_start
    for cue in cues:
        if cue.start < source_start - 1e-6 or cue.end > source_end + 1e-6:
            raise ValueError('Caption cues must be inside the original source clip')
        lo, hi = max(cue.start, source_start), min(cue.end, source_end)
        if lo < previous_end - 1e-6:
            raise ValueError('Caption cues must be sorted and cannot overlap')
        if hi - lo < 0.05 - 1e-6:
            raise ValueError('Caption duration must be at least 0.05 seconds')
        result.append({'start': lo, 'end': hi, 'text': cue.text})
        previous_end = hi
    return result


def map_caption_cues(cues: list[dict[str, Any]], source_start: float, keep_segments: list[tuple[float, float]]) -> list[dict[str, Any]]:
    """Intersect the source cue track with each kept interval in output order.

    Intervals are relative to source_start. The returned timeline starts at 0,
    includes only visible cue portions, and has no gaps from removed footage.
    """
    output = []
    offset = 0.0
    for start, end in keep_segments:
        lo_bound, hi_bound = source_start + start, source_start + end
        for cue in cues:
            lo, hi = max(lo_bound, float(cue['start'])), min(hi_bound, float(cue['end']))
            if hi > lo:
                output.append({
                    'start': round(offset + lo - lo_bound, 6),
                    'end': round(offset + hi - lo_bound, 6),
                    'text': cue['text'],
                })
        offset += end - start
    return [cue for cue in output if cue['end'] > cue['start']]


def clip_caption_cues(clip: dict[str, Any]) -> list[dict[str, Any]]:
    return map_caption_cues(clip['caption_cues'], float(clip['start']), [(0.0, float(clip['end'] - clip['start']))])
