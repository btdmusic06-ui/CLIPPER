"""Source caption recognition: text must follow speech, not merely be visible."""
import os
import shutil
import subprocess
from unittest.mock import patch

import pytest

from clipper import source_captions as c


def _words():
    return [{"text": txt, "start": i, "end": i + .8}
            for i, txt in enumerate("apple tree copper bell paper boat silver spoon open door blue light".split())]


def test_changing_text_matches_speech_at_different_times():
    times = c._sample_times(0, 12)
    frames = [["Apple tree!!!"], ["COPPER BELL"], [], ["SILVER spoon"], ["OPEN door"], []]
    assert c._match_frames(times, frames, c._timed_words(_words(), 0, 12))


def test_static_slogan_or_logo_is_not_caption():
    times = c._sample_times(0, 12)
    frames = [["Apple tree", "Silver spoon"]] * len(times)
    assert not c._match_frames(times, frames, c._timed_words(_words(), 0, 12))


def test_changing_unrelated_or_wrongly_timed_text_is_not_caption():
    times = c._sample_times(0, 12)
    frames = [["Silver spoon"], ["Open door"], ["Blue light"], ["Apple tree"], ["Copper bell"], ["Paper boat"]]
    assert not c._match_frames(times, frames, c._timed_words(_words(), 0, 12))


def test_speech_must_match_more_than_one_frame():
    times = c._sample_times(0, 12)
    assert not c._match_frames(times, [["Apple tree"], [], [], [], [], []], c._timed_words(_words(), 0, 12))


def test_no_ocr_or_failed_frame_decode_keeps_legacy_behavior(tmp_path):
    p = tmp_path / "sample.mp4"
    p.write_bytes(b"invalid video")
    with patch.object(c.shutil, "which", return_value=None):
        assert c.detect_source_captions(p, 0, 12, _words()) is False
    with patch.object(c.shutil, "which", return_value="ocr"), patch.object(c, "_run", side_effect=TimeoutError):
        assert c.detect_source_captions(p, 0, 12, _words()) is False


@pytest.mark.skipif(not os.environ.get("CLIPEX_TEST_LOCAL_OCR"), reason="opt-in installed/local OCR smoke")
def test_local_source_detection_end_to_end(tmp_path):
    """Uses only synthetic pixels, FFmpeg and the installed OCR. No network."""
    from PIL import Image, ImageDraw, ImageFont
    font = None
    for name in ("arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            font = ImageFont.truetype(name, 37)
            break
        except OSError:
            continue
    if font is None:
        pytest.skip("test font unavailable")
    if not shutil.which("tesseract") and os.name != "nt":
        pytest.skip("local OCR unavailable")
    lines = ["Apple tree", "Copper bell", "Paper boat", "Silver spoon", "Open door", "Blue light"]
    for case, expected in (("changing", True), ("static", False), ("clean", False)):
        for i in range(6):
            img = Image.new("RGB", (480, 360), (40 + 3*i, 46, 61))
            if case != "clean":
                d = ImageDraw.Draw(img)
                d.text((240, 290), lines[i] if case == "changing" else "Apple tree",
                       font=font, anchor="mm", fill="white", stroke_width=2, stroke_fill="black")
            img.save(tmp_path / f"frame{i}.png")
        src = tmp_path / (case + ".mp4")
        subprocess.run([c.ffmpeg_bin(), "-nostdin", "-v", "error", "-framerate", "1/2", "-i",
                        str(tmp_path / "frame%d.png"), "-r", "5", "-pix_fmt", "yuv420p",
                        "-c:v", "libx264", str(src)], check=True, timeout=15)
        assert c.detect_source_captions(src, 0, 12, _words()) is expected
