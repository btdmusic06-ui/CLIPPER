"""Manual caption edits are rendered and exported, not merely previewed."""
from __future__ import annotations

import json
import subprocess
import uuid
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from clipper import accounts, caption_preview, editor, media_env, watermark
from clipper.branding import Brand, TextOverlay, branded_captions
from clipper.caption_cues import CaptionCue, map_caption_cues, subtitle_caption_text
from clipper.audio_ops import AudioOptions

SOURCE = {'start': 1.0, 'end': 5.0, 'words': [
    {'start': 1.0, 'end': 1.8, 'text': 'WRONG'}, {'start': 2.0, 'end': 2.5, 'text': 'um'},
    {'start': 3.0, 'end': 3.8, 'text': 'original'},
]}
CUES = [{'start': 1.5, 'end': 2.2, 'text': 'FIRST TEXT'}, {'start': 3.2, 'end': 4.2, 'text': 'SECOND TEXT'}]
SETTINGS = dict(ratio='1:1', resolution='720p', fps=24, encoder='libx264', brand=Brand(style='clean'))


def test_manual_cues_replace_auto_and_preserve_full_source_draft():
    spec = editor.prepare(SOURCE, editor.Edit(start=2, end=4, caption_cues=CUES, **SETTINGS))
    assert spec['caption_cues'] == CUES
    ass = branded_captions(spec, Brand(**spec['brand']))
    assert 'WRONG' not in ass and 'original' not in ass
    assert 'Dialogue: 0,0:00:00.00,0:00:00.20,' in ass
    assert 'Dialogue: 0,0:00:01.20,0:00:02.00,' in ass
    assert 'FIRST TEXT' in ass and 'SECOND TEXT' in ass
    assert editor.output_caption_segments(spec) == [
        {'start': 0.0, 'end': 0.2, 'text': 'FIRST TEXT'},
        {'start': 1.2, 'end': 2.0, 'text': 'SECOND TEXT'},
    ]


def test_null_keeps_word_corrections_and_empty_manual_suppresses_only_captions():
    auto = editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=None,
                          words=['Correct', 'um', 'original'], **SETTINGS))
    assert 'caption_cues' not in auto
    ass = branded_captions(auto, Brand(**auto['brand']))
    assert 'Correct' in ass and 'WRONG' not in ass
    empty = editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[], brand=Brand(
        hook_text='Hook retained', text_overlays=[TextOverlay(start=2, end=3, text='Overlay retained')]),
    ))
    ass = branded_captions(empty, Brand(**empty['brand']))
    assert 'Dialogue: 0,' not in ass
    assert 'Hook retained' in ass and 'Overlay retained' in ass
    assert editor.output_caption_segments(empty) == []


@pytest.mark.parametrize('bad', [
    {'start': 1, 'end': 1.001, 'text': 'short'}, {'start': 1, 'end': float('nan'), 'text': 'bad'},
    {'start': 1, 'end': 2, 'text': '   '}, {'start': 1, 'end': 2, 'text': 'x' * 301},
    {'start': 1, 'end': 2, 'text': 'ok', 'override_tag': 'bad'},
])
def test_bad_cue_rejected(bad):
    with pytest.raises(ValidationError):
        CaptionCue(**bad)


def test_source_bounds_order_and_count_rejected():
    with pytest.raises(HTTPException):
        editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[{'start': 0.5, 'end': 1.1, 'text': 'outside'}]))
    with pytest.raises(HTTPException):
        editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[
            {'start': 1, 'end': 2, 'text': 'one'}, {'start': 1.9, 'end': 3, 'text': 'overlap'}]))
    with pytest.raises(HTTPException):
        editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=list(reversed(CUES))))
    with pytest.raises(ValidationError):
        editor.Edit(start=1, end=5, caption_cues=[CUES[0]] * 501)


def test_safe_manual_ass_and_subtitle_plain_text():
    text = "Hola, ñ — 漢字\r\n" + r"{\pos(1,2)}" + "\n\n<fake> & -->"
    spec = editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[{'start': 1, 'end': 2, 'text': text}]))
    ass = branded_captions(spec, Brand(**spec['brand']))
    assert ass.count('Dialogue: 0,') == 1
    assert r'{\pos(1,2)}' not in ass
    assert 'Hola, ñ — 漢字' in ass and r'\N' in ass
    payload = subtitle_caption_text(text)
    assert '&lt;fake&gt;' in payload and '&amp;' in payload and '--&gt;' in payload
    assert '\n\n' not in payload


def test_manual_cues_follow_trim_reorder_and_removed_gaps():
    remapped = map_caption_cues([{'start': 2, 'end': 4, 'text': 'SPAN'}], 1, [(0, 1.5), (2, 4)])
    assert remapped == [
        {'start': 1.0, 'end': 1.5, 'text': 'SPAN'},
        {'start': 1.5, 'end': 2.5, 'text': 'SPAN'},
    ]
    spec = editor.timeline_spec(SOURCE, editor.Timeline(
        segments=[{'start': 3, 'end': 5}, {'start': 1, 'end': 2.7}], caption_cues=CUES, **SETTINGS))
    assert spec['caption_cues'] == CUES
    assert editor.output_caption_segments(spec['parts'][0]) == [{'start': 0.2, 'end': 1.2, 'text': 'SECOND TEXT'}]
    assert editor.output_caption_segments(spec['parts'][1]) == [{'start': 0.5, 'end': 1.2, 'text': 'FIRST TEXT'}]


@pytest.fixture
def synthetic_source(tmp_path: Path):
    ff = media_env.find_binary('ffmpeg')
    if not ff or not media_env.find_binary('ffprobe'):
        pytest.skip('FFmpeg/FFprobe required')
    source = tmp_path / 'source.mp4'
    subprocess.run([ff, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:s=320x240:r=24:d=6',
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(source)], check=True, timeout=30)
    return ff, source


def bright_pixels(ff, out: Path, time: float, threshold: int = 200):
    result = subprocess.run([ff, '-v', 'error', '-ss', str(time), '-i', str(out), '-frames:v', '1',
                             '-pix_fmt', 'gray', '-f', 'rawvideo', '-'],
                            capture_output=True, check=True, timeout=30)
    assert result.stdout
    return sum(value > threshold for value in result.stdout)


def test_actual_manual_captions_render_into_mp4_and_revision_output(synthetic_source, tmp_path):
    ff, source = synthetic_source
    spec = editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[
        {'start': 2, 'end': 3, 'text': 'CUSTOM CAPTION'}], **SETTINGS))
    out = tmp_path / 'manual.mp4'
    editor.export(source, spec, out, marked=False)
    assert 'CUSTOM CAPTION' in out.with_suffix('.ass').read_text(encoding='utf-8')
    assert 'WRONG' not in out.with_suffix('.ass').read_text(encoding='utf-8')
    assert bright_pixels(ff, out, 0.4) == 0
    assert bright_pixels(ff, out, 1.5) > 100
    assert bright_pixels(ff, out, 2.6) == 0
    assert spec['caption_output'] == [{'start': 1.0, 'end': 2.0, 'text': 'CUSTOM CAPTION'}]


def test_actual_reordered_timeline_burns_manual_cues(synthetic_source, tmp_path, monkeypatch):
    ff, source = synthetic_source
    spec = editor.timeline_spec(SOURCE, editor.Timeline(
        segments=[{'start': 3, 'end': 5}, {'start': 1, 'end': 2.7}], caption_cues=CUES, **SETTINGS))
    out = tmp_path / 'timeline.mp4'
    monkeypatch.setattr(watermark, 'enabled', lambda: False)
    editor.export_timeline(source, spec, out)
    assert bright_pixels(ff, out, 0.6) > 100
    assert bright_pixels(ff, out, 1.6) == 0
    assert bright_pixels(ff, out, 2.8) > 100
    assert bright_pixels(ff, out, 3.55) == 0
    assert [cue['text'] for cue in spec['caption_output']] == ['SECOND TEXT', 'FIRST TEXT']
    assert spec['caption_output'][0]['start'] == pytest.approx(0.2, abs=0.02)
    assert spec['caption_output'][1]['start'] == pytest.approx(2.5, abs=0.08)


def test_actual_removed_filler_remaps_manual_caption(synthetic_source, tmp_path):
    ff, source = synthetic_source
    spec = editor.prepare(SOURCE, editor.Edit(start=1, end=5, caption_cues=[
        {'start': 1.5, 'end': 3.5, 'text': 'SPAN ACROSS CUT'}],
        audio=AudioOptions(remove_fillers=True), **SETTINGS))
    out = tmp_path / 'cut-caption.mp4'
    editor.export(source, spec, out, marked=False)
    assert spec['audio_stats']['removed_seconds'] == pytest.approx(0.5, abs=0.05)
    assert spec['caption_output'] == [
        {'start': 0.5, 'end': 1.0, 'text': 'SPAN ACROSS CUT'},
        {'start': 1.0, 'end': 2.0, 'text': 'SPAN ACROSS CUT'},
    ]
    assert bright_pixels(ff, out, 0.2) == 0
    assert bright_pixels(ff, out, 0.7) > 100
    assert bright_pixels(ff, out, 1.5) > 100
    assert bright_pixels(ff, out, 2.4) == 0


def test_captionless_preview_matches_source_and_reuses_cache(synthetic_source, tmp_path, monkeypatch):
    ff, source = synthetic_source
    monkeypatch.setattr(watermark, 'enabled', lambda: False)
    out = caption_preview.prepare_preview(tmp_path, SOURCE, 1)
    first = out.stat().st_mtime_ns
    assert out == caption_preview.prepare_preview(tmp_path, SOURCE, 1)
    assert out.stat().st_mtime_ns == first
    info = media_env.probe_media(out)
    assert info['valid'] and info['width'] == 720 and info['height'] == 1280
    assert info['duration'] == pytest.approx(4, abs=0.3)
    assert bright_pixels(ff, out, 1.5) == 0


def test_owner_api_render_revision_sidecar_and_preview_authorization(synthetic_source, tmp_path, monkeypatch):
    ff, source = synthetic_source
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import api
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '1')
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setattr(watermark, 'enabled', lambda: False)
    def sign_in(client, email):
        password = 'Synthetic-password-123'
        assert client.post('/auth/register', json={'email': email, 'password': password}).status_code == 201
        assert client.post('/auth/login', json={'email': email, 'password': password}).status_code == 200
        with closing(accounts.connect(tmp_path / 'jobs.db')) as db:
            return db.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()['id']
    client, stranger = TestClient(api.app), TestClient(api.app)
    owner = sign_in(client, 'manual-owner@example.com')
    sign_in(stranger, 'manual-stranger@example.com')
    pid = uuid.uuid4().hex
    project = tmp_path / pid
    project.mkdir()
    (project / 'manifest.json').write_text(json.dumps([SOURCE]), encoding='utf-8')
    (project / 'source.mp4').write_bytes(source.read_bytes())
    with closing(api.db()) as db, db:
        db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))
    preview = f'/projects/{pid}/clips/1/caption-preview'
    assert stranger.post(preview).status_code == 404
    assert stranger.get(preview).status_code == 404
    assert client.get(preview).status_code == 404
    assert client.post(preview).json()['download'] == preview
    ranged = client.get(preview, headers={'Range': 'bytes=0-31'})
    assert ranged.status_code == 206 and len(ranged.content) == 32
    body = {'start': 1, 'end': 5, 'ratio': '1:1', 'resolution': '720p', 'fps': 24,
            'encoder': 'libx264', 'caption_cues': [{'start': 2, 'end': 3, 'text': 'My own caption'}]}
    result = client.post(f'/projects/{pid}/clips/1/edits', json=body)
    assert result.status_code == 200, result.text
    rev = result.json()['revision']
    spec = client.get(f'/projects/{pid}/revisions').json()[0]['spec']
    assert spec['caption_cues'] == body['caption_cues']
    assert spec['caption_output'] == [{'start': 1.0, 'end': 2.0, 'text': 'My own caption'}]
    # Default accent is purple, not white. On a synthetic black source all
    # visible pixels must be the actual burned caption, and only during its cue.
    output = project / f'edit-{rev}.mp4'
    assert bright_pixels(ff, output, 0.4, threshold=40) == 0
    assert bright_pixels(ff, output, 1.5, threshold=40) > 100
    assert bright_pixels(ff, output, 2.6, threshold=40) == 0
    assert 'My own caption' in output.with_suffix('.ass').read_text(encoding='utf-8')
    srt = f'/projects/{pid}/edits/{rev}/captions.srt'
    vtt = f'/projects/{pid}/edits/{rev}/captions.vtt'
    assert stranger.get(srt).status_code == 404
    assert '00:00:01,000 --> 00:00:02,000\nMy own caption' in client.get(srt).text
    assert '00:00:01.000 --> 00:00:02.000\nMy own caption' in client.get(vtt).text
    assert 'WRONG' in client.get(f'/projects/{pid}/clips/1/captions.srt').text
    assert not (project / 'captions-1.json').exists()
    assert json.loads((project / 'manifest.json').read_text()) == [SOURCE]


def test_intro_sidecar_offset_public_capability(tmp_path, monkeypatch):
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import api, compose
    spec = {'use_intro': True, 'caption_output': [{'start': 1, 'end': 2, 'text': 'Hello'}]}
    monkeypatch.setattr(compose, 'apply_finishing', lambda *args: {'intro': True, 'intro_duration': 1.25})
    monkeypatch.setattr(api, 'probe_duration', lambda path: 4.0)
    api._finish_render(tmp_path / 'fake.mp4', spec, 'synthetic-owner')
    assert spec['caption_output'] == [{'start': 2.25, 'end': 3.25, 'text': 'Hello'}]
    safe = api._sanitize_capabilities_for_public({'features': {'manual_caption_cues': True}})
    assert safe['features']['manual_caption_cues'] is True
