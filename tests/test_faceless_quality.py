"""Focused optional-offline narration and image-cache tests. No models are loaded."""
import json
from pathlib import Path
from unittest.mock import patch

import pytest

from clipper import faceless_desk as d, faceless_kokoro as k, faceless_kokoro_worker as w

CONFIG = ('CLIPPER_KOKORO_MODEL', 'CLIPPER_KOKORO_VOICES', 'CLIPPER_KOKORO_PYTHON',
          'CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', 'CLIPPER_KOKORO_WHISPER_MODEL',
          'CLIPPER_SDXL_MODEL_DIR')


@pytest.fixture(autouse=True)
def config_only(monkeypatch):
    for name in CONFIG:
        monkeypatch.delenv(name, raising=False)
    k._probe.cache_clear()
    yield
    k._probe.cache_clear()


def fixture_model(path):
    for name in ('unet', 'vae', 'text_encoder', 'text_encoder_2', 'tokenizer', 'tokenizer_2', 'scheduler'):
        (path/name).mkdir(parents=True)
    for name in ('unet', 'vae', 'text_encoder', 'text_encoder_2'):
        (path/name/'test.fp16.safetensors').touch()
    (path/'model_index.json').touch()


def test_explicit_picture_cache_and_status_never_reveal_paths(tmp_path, monkeypatch):
    worker = tmp_path/'python.exe'
    worker.touch()
    directory = tmp_path/'private-label'/'sdxl'
    fixture_model(directory)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(directory))
    assert d.sdxl_snapshot(tmp_path/'not-existing-cache') == directory
    status = d.picture_status(worker, tmp_path/'not-existing-cache')
    assert status['available'] and 'CUDA' in status['reason']
    assert 'private-label' not in json.dumps(status)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', 'https://forbidden.invalid/model')
    assert not d.picture_status(worker, tmp_path/'not-existing-cache')['available']


def test_optional_voice_no_config_does_not_probe():
    with patch.object(k, '_worker', side_effect=AssertionError('Do not start a voice worker without configuration.')):
        assert k.config() is None
        assert not k.status()['available']


def test_optional_voice_probe_only_supported_presets_and_private_status(tmp_path, monkeypatch):
    model = tmp_path/'named-private-model.onnx'
    voices = tmp_path/'private-voice-pack.bin'
    model.touch()
    voices.touch()
    monkeypatch.setenv('CLIPPER_KOKORO_MODEL', str(model))
    monkeypatch.setenv('CLIPPER_KOKORO_VOICES', str(voices))
    monkeypatch.setattr(k, '_worker', lambda config, request, timeout:
                        {'voices': ['af_heart', 'invented_voice'], 'whisper': False})
    status = k.status()
    assert status['available'] and [v['id'] for v in status['choices']] == ['local:kokoro:af_heart']
    assert 'private-model' not in json.dumps(status) and 'private-voice-pack' not in json.dumps(status)
    assert status['timing'] == 'estimated'
    with pytest.raises(RuntimeError, match='no longer available'):
        k.synthesize('This voice is not installed', tmp_path/'narration.wav', 'local:kokoro:invented_voice')
    monkeypatch.setenv('CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', 'relative/untrusted/path')
    assert not k.status()['available']


def test_phrase_segmentation_and_real_clock_estimation():
    text = 'The rain stopped. The little cup cooled on the table! One short line remained.'
    pieces = w.phrases(text)
    assert len(pieces) == 3
    assert ' '.join(pieces) == text
    assert all(len(p) <= 170 for p in w.phrases('word '*200))
    timed = w.estimate_phrase(pieces[0].split(), 1.0, 1.8)
    assert timed[0]['start'] == 1
    assert timed[-1]['end'] == pytest.approx(2.8)
    assert [t['text'] for t in timed] == pieces[0].split()


def test_whisper_adopt_only_exact_words_and_valid_timing():
    original = ['Hello,', 'world.']
    heard = [{'text':'hello', 'start':.1, 'end':.42}, {'text':'world', 'start':.5, 'end':.8}]
    result = w.matched_timing(original, heard, 1)
    assert [x['text'] for x in result] == original
    assert result[1]['start'] == .5
    assert w.matched_timing(original, [dict(heard[0], text='invented'), heard[1]], 1) is None
    assert w.matched_timing(original, [dict(heard[0], end=float('nan')), heard[1]], 1) is None
    assert w.matched_timing(original, [heard[0], dict(heard[1], start=.15)], 1) is None

def test_documentary_subtitles_are_phrase_level_and_syntax_safe():
    words = [{'text':'The cup', 'start':.1, 'end':.7},
             {'text':'waits.', 'start':.7, 'end':1.2},
             {'text':r'{\pos(1,2)}', 'start':1.5, 'end':2.1},
             {'text':'Here.', 'start':2.1,'end':2.6}]
    ass = d.documentary_captions(words, 3.0, 1080, 1920)
    cues = [line for line in ass.splitlines() if line.startswith('Dialogue:')]
    assert len(cues) == 2
    assert '0:00:00.10,0:00:01.30' in cues[0] and 'The cup waits.' in cues[0]
    assert '0:00:01.50,0:00:02.70' in cues[1]
    assert r'{\pos(1,2)}' not in ass and 'pos(1,2)' in ass
    assert 'PlayResX: 1080' in ass and 'PlayResY: 1920' in ass
