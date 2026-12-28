"""Timed text uses source timestamps and is rendered into the actual MP4."""
from pathlib import Path
import subprocess

from fastapi import HTTPException
import pytest

from clipper import editor, media_env
from clipper.branding import Brand, TextOverlay, branded_captions, remap_text_overlays


def test_text_clips_and_sanitizes_ass():
    layer = TextOverlay(start=11, end=13, text=r"Hello {\b9} world", position="middle")
    ass = branded_captions({"start": 12, "end": 14, "words": []}, Brand(text_overlays=[layer]))
    line = next(line for line in ass.splitlines() if line.startswith("Dialogue: 3,"))
    assert line.startswith("Dialogue: 3,0:00:00.00,0:00:01.00,")
    assert r"{\b9}" not in line
    assert "Hello" in line and "world" in line


def test_text_follows_source_segments_and_cuts():
    layer = TextOverlay(start=11, end=13, text="Overlay")
    result = remap_text_overlays([layer], 10, [(0, 1.5), (2, 4)])
    assert [(x.start, x.end) for x in result] == [(1, 1.5), (1.5, 2.5)]
    clip = {"start": 10, "end": 14, "words": []}
    spec = editor.timeline_spec(clip, editor.Timeline(
        segments=[{"start": 12, "end": 14}, {"start": 10, "end": 11.5}],
        brand=Brand(text_overlays=[layer]),
    ))
    ass = branded_captions(spec["parts"][0], Brand(**spec["parts"][0]["brand"]))
    assert "Dialogue: 3,0:00:00.00,0:00:01.00," in ass
    with pytest.raises(HTTPException):
        editor.prepare(clip, editor.Edit(start=10, end=14, brand=Brand(
            text_overlays=[TextOverlay(start=9, end=10.5, text="Out of bounds")]
        )))


def test_timed_text_actual_frames(tmp_path: Path):
    ff = media_env.find_binary("ffmpeg")
    if not ff or not media_env.find_binary("ffprobe"):
        pytest.skip("FFmpeg/FFprobe required")
    src, out = tmp_path / "source.mp4", tmp_path / "text.mp4"
    subprocess.run([ff, "-v", "error", "-y", "-f", "lavfi", "-i",
                    "color=black:s=320x240:r=24:d=3", "-c:v", "libx264",
                    str(src)], check=True, timeout=30)
    clip = {"start": 0, "end": 3, "words": []}
    spec = editor.prepare(clip, editor.Edit(start=0, end=3, ratio="1:1",
        resolution="720p", fps=24, encoder="libx264", brand=Brand(
            text_overlays=[TextOverlay(start=1, end=2, text="VISIBLE TEXT", font_size=70)]
        )))
    editor.export(src, spec, out, marked=False)
    def bright_pixels(t):
        result = subprocess.run([ff, "-v", "error", "-ss", str(t), "-i",
            str(out), "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"],
            capture_output=True, check=True, timeout=30)
        return sum(v > 200 for v in result.stdout)
    assert bright_pixels(0.5) == 0
    assert bright_pixels(1.5) > 100
    assert bright_pixels(2.5) == 0
