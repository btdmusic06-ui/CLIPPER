"""Timeline source-clock editing and owner-scoped revision round trips with real media."""
from __future__ import annotations

import array
import hashlib
import json
import math
from contextlib import closing
from pathlib import Path
import subprocess
import uuid

import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException
from pydantic import ValidationError

from clipper import accounts, auth, editor, media_env, watermark
from clipper.audio_ops import AudioOptions


SOURCE = {'start': 0.3, 'end': 5.7, 'source_has_captions': False, 'words': [
    {'start': 0.8, 'end': 1.5, 'text': 'First original'},
    {'start': 3.8, 'end': 4.3, 'text': 'Second original'},
    {'start': 4.9, 'end': 5.4, 'text': 'Third original'},
]}
REGIONS = [{'start': 0.9, 'end': 1.4}, {'start': 3.8, 'end': 4.1},
           {'start': 4.1, 'end': 4.4}, {'start': 4.9, 'end': 5.3}]
SEGMENTS = [{'start': 3.4, 'end': 5.6}, {'start': 0.6, 'end': 2.4}]
CUES = [{'start': 0.9, 'end': 1.3, 'text': 'RED'},
        {'start': 3.8, 'end': 4.3, 'text': 'GREEN'},
        {'start': 4.9, 'end': 5.3, 'text': 'BLUE'}]
SETTINGS = dict(ratio='16:9', resolution='720p', fps=24, encoder='libx264', caption_mode='generate')


@pytest.mark.parametrize('bad_regions', [
    [{'start': 1, 'end': 1.01}], [{'start': 2, 'end': 1}],
    [{'start': float('nan'), 'end': 2}], [{'start': 1, 'end': float('inf')}],
    [{'start': True, 'end': 2}], [{'start': '1', 'end': 2}],
    [{'start': 1, 'end': 2, 'gain': 1}],
    [{'start': 1, 'end': 2}, {'start': 1.9, 'end': 3}],
    [{'start': 2, 'end': 3}, {'start': 0.5, 'end': 1}],
    [{'start': 1, 'end': 2}] * 21,
])
def test_source_regions_reject_malformed_or_overlapping_ranges(bad_regions):
    with pytest.raises(ValidationError):
        AudioOptions(source_regions=bad_regions)


def test_source_regions_validate_bounds_and_cleanup_without_mutating_legacy_options():
    with pytest.raises(ValidationError):
        AudioOptions(source_regions=REGIONS, source_start=1, source_end=2)
    with pytest.raises(ValidationError):
        AudioOptions(source_regions=REGIONS, source_fade_in_s=0.2, source_fade_out_s=0.2)
    with pytest.raises(ValidationError):
        AudioOptions(source_regions=[], source_fade_in_s=0.1)
    for options in (AudioOptions(source_regions=[{'start': 0.2, 'end': 1}]),
                    AudioOptions(source_regions=[{'start': 5, 'end': 6}]),
                    AudioOptions(source_regions=REGIONS, remove_silence=True),
                    AudioOptions(source_regions=[], remove_fillers=True)):
        with pytest.raises(HTTPException) as error:
            editor.prepare(SOURCE, editor.Edit(start=0.6, end=2.4, audio=options, **SETTINGS))
        assert error.value.status_code == 422
    # Reject oversized text even in a source range excluded from the current picture trim.
    with pytest.raises(HTTPException) as error:
        editor.prepare(SOURCE, editor.Edit(start=0.6, end=2.4, words=['Safe', 'x' * 501, 'Safe'], **SETTINGS))
    assert error.value.status_code == 422
    legacy = editor.prepare(SOURCE, editor.Edit(start=0.6, end=2.4,
                            audio=AudioOptions(source_start=1, source_end=2), **SETTINGS))
    assert legacy['audio']['source_regions'] is None
    assert legacy['audio']['source_start'] == 1
    merged = editor.timeline_spec(SOURCE, editor.Timeline(segments=SEGMENTS,
                                  audio=AudioOptions(source_regions=REGIONS), **SETTINGS))
    assert merged['audio']['source_regions'] == REGIONS
    assert all(part['audio']['source_regions'] == REGIONS for part in merged['parts'])
    assert merged['duration'] == pytest.approx(4.0)


def ffmpeg(*args, output=False):
    return subprocess.run([media_env.ffmpeg_bin(), '-v', 'error', *map(str, args)],
                          capture_output=True, check=True, timeout=90).stdout if output else subprocess.run(
                              [media_env.ffmpeg_bin(), '-v', 'error', *map(str, args)],
                              capture_output=True, check=True, timeout=90)


def calibration(path):
    # Original generated color bars and diagnostic tone, no copyrighted music.
    ffmpeg('-y', '-f', 'lavfi', '-i', 'color=red:s=320x180:r=24:d=2',
           '-f', 'lavfi', '-i', 'color=green:s=320x180:r=24:d=2',
           '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24:d=2',
           '-f', 'lavfi', '-i', 'sine=frequency=997:sample_rate=48000:duration=6',
           '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
           '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-threads', '2',
           '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', path)


def rgb(path, at):
    # Use the upper-left patch to avoid caption pixels.
    return tuple(ffmpeg('-ss', at, '-i', path, '-vf', 'crop=32:32:0:0,scale=1:1',
                        '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-', output=True)[:3])


def decoded_audio(path):
    raw = ffmpeg('-i', path, '-map', '0:a:0', '-f', 's16le', '-ac', '1', '-ar', '48000', '-', output=True)
    return array.array('h', raw)


def rms(samples, start, end):
    interval = samples[round(start*48000):round(end*48000)]
    assert len(interval) > 0
    return math.sqrt(sum(x*x for x in interval) / len(interval))


def expect_color(actual, channel):
    assert all(actual[channel] > v + 60 for i, v in enumerate(actual) if i != channel), actual


def test_actual_owner_api_video_and_voice_edits_persist_and_preserve_original(tmp_path: Path, monkeypatch):
    if not media_env.find_binary('ffmpeg') or not media_env.find_binary('ffprobe'):
        pytest.skip('FFmpeg and FFprobe required for media test')
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT', '0')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE', '0')
    monkeypatch.setenv('CLIPPER_REQUIRE_GATEWAY_HMAC', '0')
    from clipper import api
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setattr(watermark, 'enabled', lambda: False)
    auth.auth_rate_limiter.reset()

    def register(which):
        client = TestClient(api.app)
        credentials = {'email': f'timeline-{which}@example.invalid', 'password': 'Synthetic-test-password-2026'}
        assert client.post('/auth/register', json=credentials).status_code == 201
        assert client.post('/auth/login', json=credentials).status_code == 200
        with closing(accounts.connect(tmp_path / 'jobs.db')) as db:
            owner = db.execute('SELECT id FROM accounts WHERE email=?', (credentials['email'],)).fetchone()['id']
        return client, owner

    client, owner = register('owner')
    stranger, _ = register('other')
    pid = uuid.uuid4().hex
    folder = tmp_path / pid
    folder.mkdir()
    source = folder / 'source.mp4'
    calibration(source)
    manifest = folder / 'manifest.json'
    manifest.write_text(json.dumps([SOURCE]), encoding='utf-8')
    original_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    with closing(api.db()) as db, db:
        db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))
    balance = client.get('/auth/me').json()['used']
    base = f'/projects/{pid}/clips/1'
    revision_list = f'/projects/{pid}/revisions'
    preview = base + '/caption-preview'
    assert client.get('/api/capabilities').json()['features']['source_audio_regions'] is True
    assert stranger.post(preview).status_code == 404
    assert client.post(preview).status_code == 200
    assert client.get(preview, headers={'Range': 'bytes=0-31'}).status_code == 206
    preview_path = next(folder.glob('caption-preview-*.mp4'))
    assert media_env.probe_media(preview_path)['duration'] == pytest.approx(5.4, abs=.3)
    base_level = rms(decoded_audio(source), 1.05, 1.25)
    assert rms(decoded_audio(preview_path), 0.8, 1.0) > base_level*.8

    # Trim video and then voice independently; ensure removing all regions doesn't shorten video.
    single_body = dict(**SETTINGS, start=0.6, end=2.4, audio={'source_regions': []}, caption_cues=CUES,
                       words=['First corrected','Second corrected','Third corrected'])
    assert stranger.post(base+'/edits', json=single_body).status_code == 404
    r = client.post(base+'/edits', json=single_body)
    assert r.status_code == 200, r.text
    single = folder / ('edit-' + r.json()['revision'] + '.mp4')
    assert media_env.probe_media(single)['duration'] == pytest.approx(1.8, abs=.15)
    expect_color(rgb(single, 0.4), 0)
    expect_color(rgb(single, 1.6), 1)
    assert rms(decoded_audio(single), .2, 1.4) < base_level*.01
    spec = client.get(revision_list).json()[0]['spec']
    assert spec['editor_draft']['audio']['source_regions'] == []
    assert spec['editor_draft']['words'] == single_body['words']
    assert spec['editor_draft']['caption_cues'] == single_body['caption_cues']

    # Reorder/cut picture, while split/retrim/deleted voice regions retain source alignment.
    body = dict(**SETTINGS, segments=SEGMENTS, audio={'source_regions': REGIONS}, caption_cues=CUES)
    assert client.post(base+'/timeline', json={**body, 'audio': {'source_regions': REGIONS, 'remove_fillers': True}}).status_code == 422
    assert client.post(base+'/timeline', json={**body, 'audio': {'source_regions': [{'start': 0, 'end': 2}]}}).status_code == 422
    assert stranger.post(base+'/timeline', json=body).status_code == 404
    r = client.post(base+'/timeline', json=body)
    assert r.status_code == 200, r.text
    revision = r.json()['revision']
    out = folder / f'edit-{revision}.mp4'
    assert media_env.probe_media(out)['duration'] == pytest.approx(4.0, abs=.15)
    for at, channel in ((.35, 1), (1.25, 2), (2.5, 0), (3.85, 1)):
        expect_color(rgb(out, at), channel)
    samples = decoded_audio(out)
    # A boundary split is adjacent and causes no lost audio; gaps are silent.
    for start, end in ((.56, .86), (1.6, 1.8), (2.7, 2.9)):
        assert rms(samples, start, end) > base_level*.75, (start, end)
    for start, end in ((.12,.24), (1.17,1.35), (2.3,2.42), (3.24,3.8)):
        assert rms(samples, start, end) < base_level*.025, (start, end)
    saved = client.get(revision_list).json()[0]['spec']
    assert saved['editor_draft']['segments'] == SEGMENTS
    assert saved['editor_draft']['audio']['source_regions'] == REGIONS
    assert saved['editor_draft']['caption_cues'] == CUES
    assert [cue['text'] for cue in saved['caption_output']] == ['GREEN','BLUE','RED']
    assert saved['caption_output'][0]['start'] == pytest.approx(0.4, abs=.08)
    assert saved['caption_output'][2]['start'] == pytest.approx(2.5, abs=.1)
    srt = f'/projects/{pid}/edits/{revision}/captions.srt'
    assert client.get(srt).status_code == 200 and 'GREEN' in client.get(srt).text
    assert stranger.get(srt).status_code == 404
    assert stranger.get(revision_list).status_code == 404
    assert client.get(r.json()['download'], headers={'Range': 'bytes=0-31'}).status_code == 206
    assert json.loads(manifest.read_text()) == [SOURCE]
    assert hashlib.sha256(source.read_bytes()).hexdigest() == original_hash
    # A real crossfade on edited picture retains source-aligned audio silence
    # and advances revision caption times by the actual transition overlap.
    fade_body = {**body, 'transition': 'fade'}
    r = client.post(base+'/timeline', json=fade_body)
    assert r.status_code == 200, r.text
    fade = folder / f"edit-{r.json()['revision']}.mp4"
    assert media_env.probe_media(fade)['duration'] == pytest.approx(3.75, abs=.2)
    audio = decoded_audio(fade)
    assert rms(audio, .55, .8) > base_level*.7
    assert rms(audio, 2.03, 2.12) < base_level*.045
    assert rms(audio, 2.45, 2.62) > base_level*.6
    fade_saved = client.get(revision_list).json()[0]['spec']
    assert fade_saved['editor_draft']['transition'] == 'fade'
    assert fade_saved['caption_output'][2]['start'] == pytest.approx(2.25, abs=.14)
    assert json.loads(manifest.read_text()) == [SOURCE]
    assert hashlib.sha256(source.read_bytes()).hexdigest() == original_hash
    assert client.get('/auth/me').json()['used'] == balance
