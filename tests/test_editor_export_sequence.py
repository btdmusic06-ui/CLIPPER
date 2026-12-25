"""Verify source-range editing changes actual MP4 frames, not just UI state."""
import subprocess

import pytest

from clipper import editor, media_env


def test_reordered_source_ranges_export_real_frames(tmp_path):
    ff = media_env.find_binary("ffmpeg")
    if not ff or not media_env.find_binary("ffprobe"):
        pytest.skip("FFmpeg/FFprobe required for media integration test")
    src = tmp_path / "source.mp4"
    out = tmp_path / "reordered.mp4"
    subprocess.run(
        [
            ff, "-v", "error", "-y",
            "-f", "lavfi", "-i", "color=c=red:s=320x240:r=24:d=2",
            "-f", "lavfi", "-i", "color=c=blue:s=320x240:r=24:d=2",
            "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
            "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]",
            "-map", "[v]", "-map", "2:a", "-t", "4", "-c:v",
            "libx264", "-c:a", "aac", str(src),
        ],
        check=True, timeout=60,
    )
    original = {"start": 0, "end": 4, "words": []}
    req = editor.Timeline(
        segments=[{"start": 2.25, "end": 3.5}, {"start": 0.25, "end": 1.5}],
        ratio="1:1", resolution="720p", encoder="libx264", fps=24,
    )
    spec = editor.timeline_spec(original, req)
    editor.export_timeline(src, spec, out)
    probe = media_env.probe_media(out)
    assert abs(float(probe["duration"]) - 2.5) < 0.2
    assert (probe["width"], probe["height"]) == (720, 720)

    def rgb(t):
        result = subprocess.run(
            [ff, "-v", "error", "-ss", str(t), "-i", str(out), "-vf",
             "scale=1:1", "-frames:v", "1", "-pix_fmt", "rgb24", "-f",
             "rawvideo", "-"],
            capture_output=True, check=True, timeout=30,
        )
        return tuple(result.stdout[:3])

    first, second = rgb(0.4), rgb(1.7)
    assert first[2] > first[0] + 70, (first, second)
    assert second[0] > second[2] + 70, (first, second)
