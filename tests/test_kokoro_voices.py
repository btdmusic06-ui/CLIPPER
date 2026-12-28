"""Synthetic fixtures only: no installed voice assets or model inference in unit tests."""
import json
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pytest
from clipper import faceless_kokoro as k, faceless_kokoro_worker as w

CONFIG = ('CLIPPER_KOKORO_MODEL', 'CLIPPER_KOKORO_VOICES', 'CLIPPER_KOKORO_PYTHON',
          'CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', 'CLIPPER_KOKORO_WHISPER_MODEL', 'CLIPPER_MODELS')


@pytest.fixture(autouse=True)
def isolate_config(monkeypatch):
    for name in CONFIG:
        monkeypatch.delenv(name, raising=False)
    k._probe.cache_clear()
    yield
    k._probe.cache_clear()


def test_catalog_is_fixed_english_narration():
    assert set(k.VOICE_CHOICES) == set(w.PRESETS)
    assert len(k.VOICE_CHOICES) == 28
    assert sum(v['locale']=='en-US' and v['gender']=='Female' for v in k.VOICE_CHOICES.values()) == 11
    assert sum(v['locale']=='en-US' and v['gender']=='Male' for v in k.VOICE_CHOICES.values()) == 9
    assert sum(v['locale']=='en-GB' and v['gender']=='Female' for v in k.VOICE_CHOICES.values()) == 4
    assert sum(v['locale']=='en-GB' and v['gender']=='Male' for v in k.VOICE_CHOICES.values()) == 4
    assert all(v['style']=='Neural narration' for v in k.VOICE_CHOICES.values())


def test_standard_pack_rejects_bad_arrays_unknown_voices_and_nonfinite(tmp_path):
    pack = tmp_path / 'voices-v1.0.npz'
    good = np.ones((510, 1, 256), dtype=np.float32)
    bad = good.copy();bad[0,0,0] = np.nan
    np.savez(pack, af_heart=good, bm_george=good,
             af_sky=np.ones((2, 1, 256), dtype=np.float32),
             am_eric=bad, af_bella=np.zeros_like(good),
             af_nova=good.astype(np.float64), unknown=good, jf_alpha=good)
    assert w.valid_pack_presets(np, pack) == ['af_heart','bm_george']


def test_deterministic_local_discovery_explicit_config_precedence(tmp_path, monkeypatch):
    root = tmp_path/'engine-models';root.mkdir()
    folder = root/'kokoro';folder.mkdir()
    model = folder/'kokoro-v1.0.onnx';model.touch()
    voice = folder/'voices-v1.0.bin';voice.touch()
    monkeypatch.setenv('CLIPPER_MODELS', str(root))
    result = k.config()
    assert result['source']=='engine-models' and Path(result['model'])==model and Path(result['voice_pack'])==voice
    # Invalid or partial explicit config never falls back to another pack.
    monkeypatch.setenv('CLIPPER_KOKORO_MODEL','https://invalid.example/model')
    assert k.config() is None
    other = tmp_path/'private-operator.onnx';other.touch()
    monkeypatch.setenv('CLIPPER_KOKORO_MODEL',str(other))
    assert k.config() is None
    monkeypatch.setenv('CLIPPER_KOKORO_VOICES',str(voice))
    assert k.config()['source']=='explicit' and Path(k.config()['model'])==other
    with patch.object(k,'_worker',return_value={'voices':['af_heart','bf_emma','invented'],'whisper':False}):
        status=k.status()
        assert status['voice_count']==2 and status['setup_state']=='ready'
        assert [v['id'] for v in status['choices']]==['local:kokoro:af_heart','local:kokoro:bf_emma']
        assert 'private-operator' not in json.dumps(status)
        with pytest.raises(RuntimeError,match='no longer available'):
            k.synthesize('Synthetic private text',tmp_path/'output.wav','local:kokoro:invented')


def test_missing_default_model_folder_never_scans_or_starts_worker(tmp_path, monkeypatch):
    monkeypatch.setenv('CLIPPER_MODELS',str(tmp_path))
    (tmp_path/'kokoro-v1.0.onnx').touch()
    (tmp_path/'voices-v1.0.bin').touch()
    with patch.object(k,'_worker',side_effect=AssertionError('Never probe another directory')):
        assert k.config() is None
        status=k.status()
        assert status['setup_state']=='not-configured' and status['voice_count']==0
    monkeypatch.setenv('CLIPPER_MODELS','https://invalid.example/models')
    assert k.config() is None
