"""FCPXML timeline export for Premiere Pro and DaVinci Resolve."""
from __future__ import annotations

import math
from pathlib import Path
from xml.sax.saxutils import escape


def _seconds(value: float) -> str:
    if not math.isfinite(value) or value < 0:
        value = 0.0
    whole = int(value)
    frac = value - whole
    if abs(frac) < 1e-6:
        return f'{whole}s'
    millis = int(round(value * 1000))
    return f'{millis}/1000s'


def build_fcpxml(
    *,
    source: Path,
    name: str,
    start: float,
    end: float,
    width: int = 1080,
    height: int = 1920,
    fps: int = 30,
    segments: list[tuple[float, float]] | None = None,
) -> str:
    source = Path(source).resolve()
    duration = max(0.04, float(end) - float(start))
    parts = segments or [(float(start), float(end))]
    cleaned: list[tuple[float, float]] = []
    for a, b in parts:
        if b - a >= 0.04:
            cleaned.append((float(a), float(b)))
    if not cleaned:
        cleaned = [(float(start), float(end))]
    total = sum(b - a for a, b in cleaned)
    src_duration = max(float(end), max(b for _, b in cleaned), duration)
    file_url = source.as_uri()
    format_name = f'FFVideoFormat{height}p{fps}'
    clips = []
    offset = 0.0
    for index, (a, b) in enumerate(cleaned, 1):
        span = b - a
        clips.append(
            f'            <asset-clip ref="r2" offset="{_seconds(offset)}" name="{escape(name)} {index}" '
            f'start="{_seconds(a)}" duration="{_seconds(span)}" tcFormat="NDF"/>'
        )
        offset += span
    spine = '\n'.join(clips)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<!DOCTYPE fcpxml>\n'
        '<fcpxml version="1.9">\n'
        '  <resources>\n'
        f'    <format id="r1" name="{escape(format_name)}" frameDuration="1/{int(fps)}s" '
        f'width="{int(width)}" height="{int(height)}"/>\n'
        f'    <asset id="r2" name="{escape(source.name)}" src="{escape(file_url)}" start="0s" '
        f'duration="{_seconds(src_duration)}" hasVideo="1" hasAudio="1" format="r1"/>\n'
        '  </resources>\n'
        '  <library>\n'
        f'    <event name="CLIPPER">\n'
        f'      <project name="{escape(name)}">\n'
        f'        <sequence format="r1" duration="{_seconds(total)}" tcStart="0s" tcFormat="NDF">\n'
        '          <spine>\n'
        f'{spine}\n'
        '          </spine>\n'
        '        </sequence>\n'
        '      </project>\n'
        '    </event>\n'
        '  </library>\n'
        '</fcpxml>\n'
    )
