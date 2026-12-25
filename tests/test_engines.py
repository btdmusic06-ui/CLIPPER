"""Unit and API tests for CLIPPER AI & GPU media engines (Engines 1-5 + ZIP + capabilities)."""
import io
import json
import os
import subprocess
import tempfile
import unittest
import uuid
import zipfile
from contextlib import closing
from pathlib import Path
from unittest.mock import MagicMock, patch

_BASE = tempfile.TemporaryDirectory()
os.environ.setdefault('CLIPPER_DATA', _BASE.name)

from clipper import accounts, api, audio_ops, ingestion, intelligence, media_env, vision
from fastapi.testclient import TestClient

PASSWORD = 'long-password-123'


class SSRFGuardTests(unittest.TestCase):
    def test_blocks_unsafe_schemes_and_credentials(self):
        for bad in (
            '',
            'file:///etc/passwd',
            'ftp://example.com/video.mp4',
            'gopher://127.0.0.1:70/',
            'javascript:alert(1)',
            'https://user:pass@example.com/video.mp4',
            'https://example.com/a\r\nb',
        ):
            with self.subTest(url=bad):
                with self.assertRaises(ingestion.UnsafeURLError):
                    ingestion.validate_public_url(bad, resolve_dns=False)

    def test_blocks_loopback_private_link_local_and_metadata(self):
        for bad in (
            'http://localhost/video.mp4',
            'http://sub.localhost/video.mp4',
            'http://printer.local/video.mp4',
            'http://metadata.google.internal/computeMetadata/v1/',
            'http://127.0.0.1/video.mp4',
            'http://[::1]/video.mp4',
            'http://10.0.0.12/video.mp4',
            'http://172.16.5.4/video.mp4',
            'http://192.168.1.50/video.mp4',
            'http://169.254.169.254/latest/meta-data/',
            'http://[::ffff:127.0.0.1]/video.mp4',
            'http://0.0.0.0/video.mp4',
        ):
            with self.subTest(url=bad):
                with self.assertRaises(ingestion.UnsafeURLError):
                    ingestion.validate_public_url(bad, resolve_dns=False)

    def test_blocks_dns_resolving_to_private_ip(self):
        fake_addr = [(2, 1, 0, '', ('10.20.30.40', 443))]
        with patch('socket.getaddrinfo', return_value=fake_addr):
            with self.assertRaises(ingestion.UnsafeURLError):
                ingestion.validate_public_url('https://rebind.example.com/v.mp4', resolve_dns=True)

    def test_allows_public_ip_resolution(self):
        fake_addr = [(2, 1, 0, '', ('93.184.216.34', 443))]
        with patch('socket.getaddrinfo', return_value=fake_addr):
            ok = ingestion.validate_public_url('https://example.com/watch?v=123', resolve_dns=True)
            self.assertEqual(ok, 'https://example.com/watch?v=123')


class TranscriptionContractTests(unittest.TestCase):
    def test_sanitize_words_enforces_monotonic_finite_bounds(self):
        raw = [
            {'start': -0.5, 'end': 0.2, 'text': ' Hello '},
            {'start': 0.1, 'end': 0.1, 'text': 'world'},
            {'start': float('nan'), 'end': 1.0, 'text': 'bad'},
            {'start': 0.5, 'end': 0.9, 'text': '   '},
            {'start': 0.6, 'end': 1.2, 'text': 'done.', 'prob': 0.94},
        ]
        cleaned = ingestion.sanitize_words(raw)
        self.assertEqual([w['text'] for w in cleaned], ['Hello', 'world', 'done.'])
        self.assertEqual(cleaned[0]['start'], 0.0)
        self.assertGreater(cleaned[1]['end'], cleaned[1]['start'])
        self.assertGreaterEqual(cleaned[1]['start'], cleaned[0]['start'])
        self.assertEqual(cleaned[2]['prob'], 0.94)

    def test_transcribe_video_falls_back_from_cuda_to_cpu(self):
        calls = []

        def fake_run(path, size, device, compute_type, language):
            calls.append((device, compute_type))
            if device == 'cuda':
                raise RuntimeError('simulated CUDA error')
            return [{'start': 0.0, 'end': 1.0, 'text': 'Fallback.'}], {
                'engine': 'faster-whisper', 'device': device, 'compute_type': compute_type,
            }

        with patch.object(media_env, 'capabilities', return_value={'cuda': {'available': True}}), \
                patch.object(media_env, 'cuda_whisper_libs', return_value=(True, None)):
            with patch.object(ingestion, '_run_whisper', side_effect=fake_run):
                words, meta = ingestion.transcribe_video('dummy.mp4', model_size='tiny', device='auto')
        self.assertEqual(calls, [('cuda', 'float16'), ('cpu', 'int8')])
        self.assertEqual(words[0]['text'], 'Fallback.')
        self.assertTrue(meta['fallback_from_cuda'])
        self.assertEqual(meta['device'], 'cpu')


class ScoringAndVisionTests(unittest.TestCase):
    def test_calibrated_scoring_is_deterministic_and_explainable(self):
        strong = [
            {'start': 0.0, 'end': 1.5, 'text': 'Why do most creators fail?'},
            {'start': 1.6, 'end': 5.0, 'text': 'Because they skip the first three seconds, so viewers scroll away.'},
            {'start': 5.1, 'end': 12.0, 'text': 'Instead, start with a clear question and deliver the real result quickly.'},
            {'start': 12.1, 'end': 19.0, 'text': 'That single change doubled our retention and transformed our growth!'},
        ]
        weak = [
            {'start': 0.0, 'end': 0.5, 'text': 'um'},
            {'start': 3.5, 'end': 4.0, 'text': 'uh'},
            {'start': 8.0, 'end': 8.5, 'text': 'like'},
            {'start': 14.0, 'end': 15.0, 'text': 'stuff'},
        ]
        s1 = intelligence.score_candidate(strong, query='retention growth', visual_confidence=0.85)
        s2 = intelligence.score_candidate(strong, query='retention growth', visual_confidence=0.85)
        w1 = intelligence.score_candidate(weak, query='retention growth', visual_confidence=0.1)
        self.assertEqual(s1, s2)
        self.assertGreater(s1['score'], w1['score'])
        for key in ('hook', 'story', 'pacing', 'clarity', 'visual', 'relevance', 'audio'):
            self.assertIn(key, s1['subscores'])
        self.assertTrue(s1['reasons'])
        self.assertGreater(s1['hook_window']['end'], 0.0)

    def test_reframe_smoothing_and_modes(self):
        samples = [
            {'time': 0.0, 'center_x': 200, 'center_y': 540},
            {'time': 0.5, 'center_x': 960, 'center_y': 540},
            {'time': 1.0, 'center_x': 1700, 'center_y': 540},
        ]
        for ratio, (tw, th) in (('9:16', (1080, 1920)), ('1:1', (1080, 1080)), ('4:5', (1080, 1350)), ('16:9', (1920, 1080))):
            kf = vision.smooth_crop_keyframes(samples, 1920, 1080, tw, th)
            self.assertEqual(len(kf), 3)
            for p in kf:
                self.assertGreaterEqual(p['x'], 0)
                self.assertLessEqual(p['x'], 1920 - p['width'])

        vf_manual, is_split_m = vision.build_reframe_filter(
            1920, 1080, 1080, 1920,
            vision.ReframeOptions(mode='manual', offset_x=0.5, offset_y=-0.2, zoom=1.2),
        )
        self.assertFalse(is_split_m)
        self.assertIn('crop=1080:1920', vf_manual)

        fc_split, is_split_s = vision.build_reframe_filter(
            1920, 1080, 1080, 1920,
            vision.ReframeOptions(mode='split'),
        )
        self.assertTrue(is_split_s)
        self.assertIn('vstack=inputs=2', fc_split)


class AudioRemapAndNvencFallbackTests(unittest.TestCase):
    def test_dead_air_and_filler_removal_remaps_words_cumulatively(self):
        clip = {
            'start': 10.0,
            'end': 20.0,
            'words': [
                {'start': 10.0, 'end': 11.0, 'text': 'First'},
                {'start': 11.1, 'end': 11.4, 'text': 'um'},
                # 2.6s silence gap between 11.4 and 14.0
                {'start': 14.0, 'end': 15.0, 'text': 'Second'},
                # 2.0s silence gap between 15.0 and 17.0
                {'start': 17.0, 'end': 18.0, 'text': 'Third.'},
            ],
        }
        opts = audio_ops.AudioOptions(remove_silence=True, min_silence_s=0.7, silence_pad_s=0.1, remove_fillers=True)
        keep, remapped, stats = audio_ops.compute_keep_segments(clip, opts)
        self.assertGreater(stats['removed_seconds'], 3.5)
        self.assertEqual(stats['removed_fillers'], 1)
        self.assertEqual([w['text'] for w in remapped], ['First', 'Second', 'Third.'])
        # Cumulative timestamps must remain strictly monotonic and within trimmed duration
        for i in range(len(remapped)):
            self.assertLess(remapped[i]['start'], remapped[i]['end'])
            self.assertLessEqual(remapped[i]['end'], stats['trimmed_duration'] + 0.1)
            if i > 0:
                self.assertGreaterEqual(remapped[i]['start'], remapped[i - 1]['start'])
        # Second word should have shifted much earlier than original rel-4.0s
        self.assertLess(remapped[1]['start'], 2.2)

    def test_audio_filter_chain(self):
        af = audio_ops.build_audio_filter(audio_ops.AudioOptions(denoise=True, loudnorm=True))
        self.assertEqual(af, 'afftdn=nf=-25,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000')
        self.assertIsNone(audio_ops.build_audio_filter(audio_ops.AudioOptions()))

    def test_nvenc_encode_falls_back_to_libx264_on_gpu_failure(self):
        seen_gpu = []

        def build_cmd(use_gpu):
            seen_gpu.append(use_gpu)
            return ['ffmpeg', '-c:v', 'h264_nvenc' if use_gpu else 'libx264']

        fake_fail = MagicMock(returncode=1)
        fake_ok = MagicMock(returncode=0)
        with patch.object(media_env, 'should_use_gpu', return_value=True):
            with patch('subprocess.run', side_effect=[fake_fail, fake_ok]):
                enc = media_env.run_ffmpeg_encode(build_cmd, cwd='.', prefer_gpu=True)
        self.assertEqual(seen_gpu, [True, False])
        self.assertEqual(enc, 'libx264')


class CapabilitiesAndBatchZipApiTests(unittest.TestCase):
    def setUp(self):
        self._root = tempfile.TemporaryDirectory()
        self.root = Path(self._root.name)
        os.environ['CLIPPER_ENFORCE_ENTITLEMENTS'] = '0'
        api.ROOT = self.root
        self.c = TestClient(api.app)

    def tearDown(self):
        self._root.cleanup()

    def sign_in(self, client, email='zip@example.com'):
        client.post('/auth/register', json={'email': email, 'password': PASSWORD})
        r = client.post('/auth/login', json={'email': email, 'password': PASSWORD})
        self.assertEqual(r.status_code, 200)
        with closing(accounts.connect(self.root / 'jobs.db')) as db:
            return db.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()['id']

    def test_capabilities_endpoint_and_url_ssrf_api_rejection(self):
        caps = self.c.get('/api/capabilities')
        self.assertEqual(caps.status_code, 200)
        body = caps.json()
        for key in ('ffmpeg', 'ffprobe', 'nvenc', 'cuda', 'faster_whisper', 'yt_dlp', 'opencv', 'ollama', 'features'):
            self.assertIn(key, body)

        # Unauthenticated import-url must be 401
        self.assertEqual(self.c.post('/projects/import-url', json={'url': 'https://example.com/v.mp4'}).status_code, 401)

        self.sign_in(self.c)
        ssrf = self.c.post('/projects/import-url', json={'url': 'http://127.0.0.1:8000/health'})
        self.assertEqual(ssrf.status_code, 422, ssrf.text)
        ssrf_form = self.c.post('/projects', data={'url': 'http://169.254.169.254/latest/meta-data/'})
        self.assertEqual(ssrf_form.status_code, 422, ssrf_form.text)
        # Zero quota charged and zero orphan project directories created
        self.assertEqual(self.c.get('/auth/me').json()['used'], 0)
        self.assertEqual([p.name for p in self.root.iterdir()], ['jobs.db'])

    def test_batch_zip_export_auth_isolation_and_archive_contents(self):
        owner = self.sign_in(self.c, 'owner@example.com')
        pid = uuid.uuid4().hex
        rev = uuid.uuid4().hex
        p = self.root / pid
        p.mkdir()
        manifest = [
            {'start': 0, 'end': 5, 'score': 80, 'words': [{'start': 0, 'end': 2, 'text': 'One.'}]},
            {'start': 6, 'end': 11, 'score': 75, 'words': [{'start': 6, 'end': 8, 'text': 'Two.'}]},
        ]
        (p / 'manifest.json').write_text(json.dumps(manifest))
        (p / 'clip-1.mp4').write_bytes(b'CLIP1_ORIGINAL')
        (p / 'clip-2.mp4').write_bytes(b'CLIP2_ORIGINAL')
        (p / f'edit-{rev}.mp4').write_bytes(b'CLIP1_REVISION')
        (p / f'edit-{rev}.json').write_text(json.dumps({'index': 1, 'ratio': '9:16'}))
        with closing(api.db()) as db, db:
            db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))

        # Unauthenticated -> 401
        self.assertEqual(TestClient(api.app).post(f'/projects/{pid}/export-zip', json={'clips': [1]}).status_code, 401)

        # Cross-account -> 404
        other = TestClient(api.app)
        self.sign_in(other, 'other@example.com')
        self.assertEqual(other.post(f'/projects/{pid}/export-zip', json={'clips': [1]}).status_code, 404)

        # Bad clip index -> 404
        self.assertEqual(self.c.post(f'/projects/{pid}/export-zip', json={'clips': [99]}).status_code, 404)

        # Export clips [1, 2] preferring latest revision for clip 1
        r = self.c.post(f'/projects/{pid}/export-zip', json={'clips': [1, 2], 'prefer_latest_revision': True})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.headers['content-type'], 'application/zip')
        with zipfile.ZipFile(io.BytesIO(r.content), 'r') as zf:
            names = set(zf.namelist())
            self.assertIn(f'clip-01-rev-{rev[:8]}.mp4', names)
            self.assertIn('clip-02.mp4', names)
            self.assertIn('manifest.json', names)
            self.assertEqual(zf.read(f'clip-01-rev-{rev[:8]}.mp4'), b'CLIP1_REVISION')
            self.assertEqual(zf.read('clip-02.mp4'), b'CLIP2_ORIGINAL')


class LongCropExpressionTests(unittest.TestCase):
    """A two-minute clip has 240 tracking points; FFmpeg must still parse the crop."""

    def test_ffmpeg_accepts_a_long_moving_crop(self):
        ffmpeg = media_env.find_binary('ffmpeg')
        if not ffmpeg:
            self.skipTest('FFmpeg is not installed')
        points = [(i * 0.5, float(i * 7 % 100)) for i in range(240)]
        expr = vision.piecewise_linear_expr(points)
        result = subprocess.run(
            [ffmpeg, '-v', 'error', '-f', 'lavfi', '-i', 'color=s=320x180:d=0.2',
             '-vf', f"crop=100:180:x='{expr}':y=0", '-f', 'null', '-'],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stderr[:300])


if __name__ == '__main__':
    unittest.main()
