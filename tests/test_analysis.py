"""Capability adapters and honest fallbacks for optional analysis engines."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('CLIPPER_DATA', tempfile.mkdtemp())

from clipper.analysis.detect import probe_optional_engines
from clipper.analysis.diarization import assign_speakers, diarize_speakers
from clipper.analysis.faces import detect_faces_insightface, insightface_available
from clipper import api, media_env
from fastapi.testclient import TestClient


class CapabilityProbeTests(unittest.TestCase):
    def test_probe_reports_real_install_state(self):
        body = probe_optional_engines()
        for key in ('faster_whisper', 'av', 'pyannote', 'insightface', 'onnxruntime', 'numpy', 'opencv'):
            self.assertIn(key, body)
            self.assertIn('installed', body[key])
            self.assertIsInstance(body[key]['installed'], bool)
        # pyannote cannot be active without a token, even if the package exists
        if not (os.environ.get('HF_TOKEN') or os.environ.get('HUGGINGFACE_TOKEN')):
            self.assertFalse(body['pyannote']['active'])
            self.assertFalse(body['pyannote']['hf_token'])

    def test_capabilities_endpoint_includes_optional_engines(self):
        media_env._CAP_CACHE = None
        client = TestClient(api.app)
        r = client.get('/api/capabilities')
        self.assertEqual(r.status_code, 200)
        body = r.json()
        for key in ('ffmpeg', 'faster_whisper', 'opencv', 'pyannote', 'insightface', 'engines', 'features'):
            self.assertIn(key, body)
        self.assertIn('whisper', body['engines'])
        self.assertIn('speaker_diarization', body['features'])
        # Status must match the live probe, not a hardcoded claim
        self.assertEqual(body['features']['speaker_diarization'], bool(body['diarization']['active']))


class DiarizationFallbackTests(unittest.TestCase):
    def test_missing_token_or_package_does_not_invent_speakers(self):
        with tempfile.TemporaryDirectory() as d:
            media = Path(d) / 'clip.mp4'
            media.write_bytes(b'not-a-real-video')
            with patch.dict(os.environ, {'HF_TOKEN': '', 'HUGGINGFACE_TOKEN': ''}, clear=False):
                result = diarize_speakers(media)
        self.assertFalse(result['available'])
        self.assertEqual(result['turns'], [])
        self.assertEqual(result['speakers'], [])
        self.assertTrue(result['reason'])

    def test_assign_speakers_only_labels_overlapping_turns(self):
        words = [
            {'start': 0.0, 'end': 1.0, 'text': 'Hello'},
            {'start': 2.0, 'end': 3.0, 'text': 'World'},
            {'start': 8.0, 'end': 9.0, 'text': 'Later'},
        ]
        turns = [
            {'start': 0.0, 'end': 1.5, 'speaker': 'SPEAKER_00'},
            {'start': 1.8, 'end': 3.2, 'speaker': 'SPEAKER_01'},
        ]
        labeled = assign_speakers(words, turns)
        self.assertEqual(labeled[0]['speaker'], 'SPEAKER_00')
        self.assertEqual(labeled[1]['speaker'], 'SPEAKER_01')
        self.assertNotIn('speaker', labeled[2])
        unlabeled = assign_speakers(words, [])
        self.assertTrue(all('speaker' not in w for w in unlabeled))


class FaceFallbackTests(unittest.TestCase):
    def test_insightface_absent_returns_none_not_fake_boxes(self):
        if insightface_available():
            self.skipTest('InsightFace is installed; absence path is not under test')
        self.assertIsNone(detect_faces_insightface(object()))


class LocalDiarizationUnitTests(unittest.TestCase):
    def test_resolve_hf_token_checks_standard_env_and_cache(self):
        from clipper.analysis.diarization import resolve_hf_token

        with patch.dict(
            os.environ,
            {
                'HF_TOKEN': '',
                'HUGGINGFACE_HUB_TOKEN': 'hf_test_hub_tok',
                'HUGGING_FACE_HUB_TOKEN': '',
                'HUGGINGFACE_TOKEN': '',
            },
            clear=False,
        ):
            self.assertEqual(resolve_hf_token(), 'hf_test_hub_tok')

        with tempfile.TemporaryDirectory() as d:
            tok_file = Path(d) / 'token'
            tok_file.write_text('hf_cached_tok' + chr(10), encoding='utf-8')
            with patch.dict(
                os.environ,
                {
                    'HF_TOKEN': '',
                    'HUGGINGFACE_HUB_TOKEN': '',
                    'HUGGING_FACE_HUB_TOKEN': '',
                    'HUGGINGFACE_TOKEN': '',
                    'HF_HOME': d,
                },
                clear=False,
            ):
                self.assertEqual(resolve_hf_token(), 'hf_cached_tok')

    def test_cluster_embeddings_separates_two_speakers_and_keeps_one_speaker_together(self):
        import numpy as np
        from clipper.analysis.diarization import _cluster_embeddings

        rng = np.random.default_rng(42)
        base_a = np.zeros(192, dtype=np.float32)
        base_a[:64] = 1.0
        base_b = np.zeros(192, dtype=np.float32)
        base_b[64:128] = 1.0

        def noisy(v, n):
            arr = np.stack([v + rng.normal(0, 0.05, size=192).astype(np.float32) for _ in range(n)])
            return arr / np.linalg.norm(arr, axis=1, keepdims=True)

        # Single speaker -> 1 cluster
        solo = noisy(base_a, 8)
        solo_labels = _cluster_embeddings(solo, [1.5] * 8)
        self.assertEqual(len(set(solo_labels)), 1)

        # Two alternating speakers -> 2 distinct clusters matching alternation
        a_vecs = noisy(base_a, 4)
        b_vecs = noisy(base_b, 4)
        mixed = np.vstack([a_vecs[0], b_vecs[0], a_vecs[1], b_vecs[1], a_vecs[2], b_vecs[2], a_vecs[3], b_vecs[3]])
        mixed_labels = _cluster_embeddings(mixed, [1.5] * 8)
        self.assertEqual(len(set(mixed_labels)), 2)
        self.assertEqual(mixed_labels[0], mixed_labels[2])
        self.assertEqual(mixed_labels[1], mixed_labels[3])
        self.assertNotEqual(mixed_labels[0], mixed_labels[1])


def test_transcribe_without_faster_whisper_explains_how_to_install(monkeypatch, tmp_path):
    import sys
    import pytest
    from clipper import ingestion

    monkeypatch.setitem(sys.modules, 'faster_whisper', None)  # import now raises ImportError
    with pytest.raises(RuntimeError, match='pip install faster-whisper'):
        ingestion.transcribe_video(tmp_path / 'missing.mp4')
