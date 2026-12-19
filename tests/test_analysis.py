"""Capability adapters and honest fallbacks for optional analysis engines."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('CLIPPER_DATA', tempfile.mkdtemp())

from clipper.analysis.clipsai_backend import find_clip_windows, words_in_window
from clipper.analysis.detect import probe_optional_engines
from clipper.analysis.diarization import assign_speakers, diarize_speakers
from clipper.analysis.faces import detect_faces_insightface, insightface_available
from clipper import api, media_env
from fastapi.testclient import TestClient


class CapabilityProbeTests(unittest.TestCase):
    def test_probe_reports_real_install_state(self):
        body = probe_optional_engines()
        for key in ('faster_whisper', 'av', 'pyannote', 'insightface', 'onnxruntime', 'clipsai', 'numpy', 'opencv'):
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
        for key in ('ffmpeg', 'faster_whisper', 'opencv', 'pyannote', 'insightface', 'clipsai', 'engines', 'features'):
            self.assertIn(key, body)
        self.assertIn('whisper', body['engines'])
        self.assertIn('speaker_diarization', body['features'])
        self.assertIn('clipsai_boundaries', body['features'])
        # Status must match the live probe, not a hardcoded claim
        self.assertEqual(body['features']['speaker_diarization'], bool(body['pyannote']['active']))
        self.assertEqual(body['features']['clipsai_boundaries'], bool(body['clipsai']['active']))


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


class FaceAndClipsFallbackTests(unittest.TestCase):
    def test_insightface_absent_returns_none_not_fake_boxes(self):
        if insightface_available():
            self.skipTest('InsightFace is installed; absence path is not under test')
        self.assertIsNone(detect_faces_insightface(object()))

    def test_clipsai_unavailable_is_honest(self):
        result = find_clip_windows('missing.mp4')
        if result['available']:
            self.assertEqual(result['engine'], 'clipsai')
            self.assertTrue(result['windows'])
        else:
            self.assertEqual(result['engine'], 'clipper-intelligence')
            self.assertEqual(result['windows'], [])
            self.assertTrue(result['reason'])

    def test_words_in_window_uses_real_timestamps(self):
        words = [
            {'start': 0.0, 'end': 1.0, 'text': 'A'},
            {'start': 1.2, 'end': 2.0, 'text': 'B'},
            {'start': 5.0, 'end': 6.0, 'text': 'C'},
        ]
        kept = words_in_window(words, 1.0, 2.5)
        self.assertEqual([w['text'] for w in kept], ['B'])
