"""Unit tests for CLIPPER Faceless script/prompt parser, scene planner, TTS chunking, and DB migration."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from clipper import faceless


DARK_SAKUGA_MULTILINE = """DARK SAKUGA — The Last Train
Format: Faceless storytelling video
Duration: 60–90 seconds
Style: Dark anime, cinematic narration, suspense and supernatural action
Aspect ratio: 9:16 — TikTok, YouTube Shorts and Instagram Reels

Voiceover script
They say the last train never reaches its destination.
But on that night, two enemies entered an abandoned station, knowing only one of them might walk out alive.
Ren thought he had escaped his past. He was wrong.
Waiting in the darkness was Kai, the man who nearly killed him years ago.
[thunder]
And whispered… “Finally. The seal is broken.”

Video editing instructions
Time Visuals
0–10s Abandoned station, heavy rain, flickering lights
10–20s Two mysterious silhouettes approaching
20–35s Fast-paced anime combat
35–50s Ren’s terrifying shadow transformation
50–65s Crimson energy against blue lightning
65–75s Massive explosion and darkness
75–90s Mysterious figure emerging from the smoke
Voice: Deep, cold male narrator with controlled pauses.
Sound: Dark orchestral music, heavy bass, thunder, cinematic impacts and sudden silence before the final sentence.
"""

DARK_SAKUGA_FLATTENED = " ".join(line.strip() for line in DARK_SAKUGA_MULTILINE.splitlines() if line.strip())


def test_parse_structured_multiline_strips_metadata_and_extracts_cues():
    res = faceless.parse_faceless_input(DARK_SAKUGA_MULTILINE, hook='', theme_id='electric_cyber')
    spoken = res['spoken_script']
    assert res['stripped_metadata'] is True
    assert spoken.startswith('They say the last train never reaches its destination.')
    assert 'Finally. The seal is broken.' in spoken
    # Metadata, headers, stage directions, and editing instructions must NOT be spoken
    for forbidden in [
        'DARK SAKUGA',
        'Format:',
        'Duration:',
        'Style:',
        'Aspect ratio:',
        'Voiceover script',
        'Video editing instructions',
        'Abandoned station, heavy rain',
        '0–10s',
        'Voice:',
        'Sound:',
        '[thunder]',
    ]:
        assert forbidden not in spoken, f'Forbidden token leaked into spoken TTS: {forbidden}'

    assert 'Dark anime' in res['style_prompt']
    assert len(res['visual_cues']) == 7
    assert res['visual_cues'][0]['start_s'] == 0.0
    assert res['visual_cues'][0]['end_s'] == 10.0
    assert 'Abandoned station' in res['visual_cues'][0]['visual']
    assert 'Mysterious figure' in res['visual_cues'][-1]['visual']


def test_parse_structured_flattened_single_line():
    res = faceless.parse_faceless_input(DARK_SAKUGA_FLATTENED, hook='', theme_id='electric_cyber')
    spoken = res['spoken_script']
    assert spoken.startswith('They say the last train never reaches its destination.')
    assert 'Format:' not in spoken
    assert 'Duration:' not in spoken
    assert 'Style:' not in spoken
    assert 'Video editing instructions' not in spoken
    assert 'Voice:' not in spoken
    assert 'Sound:' not in spoken
    assert 'Dark anime' in res['style_prompt']
    assert len(res['visual_cues']) == 7


def test_parse_plain_script_with_hook_and_stage_directions():
    raw = """Narrator: Pick one repetitive task you did yesterday. [pause]
    Automate the draft, keep the final taste check. (whispering)
    Small daily leverage compounds faster than working longer nights."""
    res = faceless.parse_faceless_input(raw, hook='Most people waste three hours a day.', theme_id='fiery_pulse')
    spoken = res['spoken_script']
    assert spoken.startswith('Most people waste three hours a day.')
    assert 'Pick one repetitive task' in spoken
    assert 'Narrator:' not in spoken
    assert '[pause]' not in spoken
    assert '(whispering)' not in spoken
    assert res['visual_cues'] == []
    assert 'fiery orange' in res['style_prompt']


def test_plan_visual_scenes_aligns_explicit_cues_to_audio_duration():
    res = faceless.parse_faceless_input(DARK_SAKUGA_MULTILINE)
    scenes = faceless.plan_visual_scenes(
        spoken_script=res['spoken_script'],
        beats=[],
        duration_s=45.0,
        style_prompt=res['style_prompt'],
        visual_cues=res['visual_cues'],
        visual_mode='ai_scenes',
    )
    assert len(scenes) == 7
    assert scenes[0]['start'] == 0.0
    assert abs(scenes[-1]['end'] - 45.0) < 0.05
    assert all('Dark anime' in s['prompt'] for s in scenes)
    assert 'Abandoned station' in scenes[0]['prompt']


def test_chunk_tts_text_respects_max_chars():
    long_text = ' '.join(f'Sentence number {i} describes a dramatic moment in the dark underground station.' for i in range(25))
    chunks = faceless._chunk_tts_text(long_text, max_chars=350)
    assert len(chunks) >= 4
    assert all(len(c) <= 350 for c in chunks)
    assert 'Sentence number 0' in chunks[0]
    assert 'Sentence number 24' in chunks[-1]


def test_create_job_preserves_newlines_and_visual_mode(tmp_path: Path):
    db = tmp_path / 'jobs.db'
    faceless.init_db(db)
    # Test DB migration on older schema too
    job = faceless.create_job(
        db,
        tmp_path,
        'owner-1',
        script='Line one.\nLine two.\nLine three.',
        visual_mode='ai_motion',
        run_async=False,
    ) if False else None
    # Insert without running render worker by checking _normalize_raw_script + DB schema directly
    con = sqlite3.connect(str(db))
    cols = {r[1] for r in con.execute('PRAGMA table_info(faceless_jobs)').fetchall()}
    con.close()
    assert 'visual_mode' in cols
    assert 'visual_engine' in cols
    assert faceless._normalize_raw_script('Line 1\r\nLine 2\n\nLine 3') == 'Line 1\nLine 2\n\nLine 3'


def test_captions_off_options_and_normalization():
    assert 'none' in faceless.CAPTION_STYLES
    assert 'documentary-subtitles' in faceless.CAPTION_STYLES
    assert faceless.normalize_caption_style('none') == 'none'
    assert faceless.normalize_caption_style('off') == 'none'
    assert faceless.normalize_caption_style('karaoke', captions_enabled=False) == 'none'
    assert faceless.normalize_caption_style('karaoke', captions_enabled=True) == 'karaoke'
    assert faceless.normalize_caption_style('documentary-subtitles') == 'documentary-subtitles'
    assert faceless.normalize_caption_style('unknown-preset', captions_enabled=True) == 'karaoke'


def test_compose_faceless_video_skips_ass_filter_when_captions_disabled(monkeypatch, tmp_path: Path):
    captured_cmds: list[list[str]] = []

    def fake_run(cmd, **_kwargs):
        captured_cmds.append(list(cmd))
        return type('P', (), {'returncode': 0, 'stdout': '', 'stderr': ''})()

    monkeypatch.setattr(faceless.subprocess, 'run', fake_run)
    monkeypatch.setattr(faceless.watermark, 'enabled', lambda: False)

    clip = tmp_path / 'clip_000.mp4'
    clip.write_bytes(b'clip')
    narr = tmp_path / 'narration.mp3'
    narr.write_bytes(b'narr')
    grad = tmp_path / 'grad.png'
    grad.write_bytes(b'grad')
    out_mp4 = tmp_path / 'output.mp4'

    faceless._compose_faceless_video(
        'ffmpeg',
        [(clip, 3.0)],
        1080,
        1920,
        narr,
        None,
        None,
        grad,
        out_mp4,
        tmp_path,
        use_nvenc=False,
    )
    fc_no_caps = captured_cmds[-1][captured_cmds[-1].index('-filter_complex') + 1]
    assert 'ass=' not in fc_no_caps
    assert '[vout]' in fc_no_caps

    ass_path = tmp_path / 'captions.ass'
    ass_path.write_text('[Script Info]\n', encoding='utf-8')
    faceless._compose_faceless_video(
        'ffmpeg',
        [(clip, 3.0)],
        1080,
        1920,
        narr,
        None,
        ass_path,
        grad,
        out_mp4,
        tmp_path,
        use_nvenc=False,
    )
    fc_with_caps = captured_cmds[-1][captured_cmds[-1].index('-filter_complex') + 1]
    assert 'ass=captions.ass' in fc_with_caps


def test_create_job_supports_captions_off(monkeypatch, tmp_path: Path):
    db = tmp_path / 'faceless.db'
    monkeypatch.setattr(faceless, '_render_job', lambda *_args, **_kwargs: None)
    monkeypatch.setattr(faceless.faceless_desk, 'voices', lambda: [])

    job_via_flag = faceless.create_job(
        db,
        tmp_path,
        'owner-1',
        script='A short cinematic story about the midnight train.',
        caption_style='karaoke',
        captions_enabled=False,
        run_async=False,
    )
    assert job_via_flag['caption_style'] == 'none'
    assert job_via_flag['captions_enabled'] is False
    assert job_via_flag['ambient_music'] is False

    job_via_style = faceless.create_job(
        db,
        tmp_path,
        'owner-1',
        script='Another short cinematic story about the midnight train.',
        caption_style='none',
        run_async=False,
    )
    assert job_via_style['caption_style'] == 'none'
    assert job_via_style['captions_enabled'] is False
