"""End-to-end synthetic tests for AI Director + Premium Video (Higgsfield BYOK).

Uses real Windows DPAPI storage on an isolated temp SQLite database and mock HTTP
transport only. Zero live provider requests, zero real secrets, zero paid calls.
Compatible with both `python -m unittest` and `pytest`.
"""
from __future__ import annotations

from contextlib import closing
import json
import sqlite3
import ssl
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from clipper import cloud_script, cloud_video

SYNTH_HF_KEY = 'hf_synth_id_990011:synth_secret_val_aabbccddeeff'
SYNTH_HF_KEY_2 = 'hf_synth_id_990022:synth_secret_val_rotated_998877'
SYNTH_PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64
SYNTH_MP4 = b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 128


class CloudAiByokTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.db = self.root / 'vault.sqlite'

    def tearDown(self):
        self._tmp.cleanup()

    def test_subscription_and_oauth_tokens_rejected_for_director_and_higgsfield(self):
        bad_tokens = [
            'sk-ant-oat01-fictional-claude-sub-token',
            'sk-ant-ort01-fictional-refresh-token',
            'sk-ant-sid01-fictional-session-cookie',
            'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.signature123',
            'sess-fictional-chatgpt-login-session',
            'chatgpt-fictional-subscription-token',
            'codex-oauth-fictional-token-value',
            'ya29.fictional-google-oauth-token',
            'Bearer sk-proj-fictional-token',
            'Key hf_synth_id_123456:secret_value_123456',
            'https://api.openai.com/v1/responses',
            'sessionKey=sk-ant-sid01-cookie-value',
        ]
        for token in bad_tokens:
            with self.assertRaises(ValueError, msg=f'Director accepted forbidden token: {token}'):
                cloud_script.key_value('claude', token)
            with self.assertRaises(ValueError, msg=f'Director(openai) accepted forbidden token: {token}'):
                cloud_script.key_value('openai', token)
            with self.assertRaises(ValueError, msg=f'Higgsfield accepted forbidden token: {token}'):
                cloud_video.validate_higgsfield_key(token)

        # Higgsfield rejects text-provider API keys and malformed strings
        for invalid_hf in [
            'sk-ant-api03-fictional-claude-key',
            'sk-proj-fictional-openai-key',
            'AIzaFictionalGeminiKey1234567',
            'missing_colon_entirely_1234567890',
            'short:secret_value_123456',
            'valid_id_123:short',
            'a:b:c_extra_colon_12345678',
        ]:
            with self.assertRaises(ValueError, msg=f'Higgsfield accepted invalid key: {invalid_hf}'):
                cloud_video.validate_higgsfield_key(invalid_hf)

        self.assertEqual(cloud_video.validate_higgsfield_key(SYNTH_HF_KEY), SYNTH_HF_KEY)

    def test_windows_dpapi_vault_isolation_masking_rotation_and_erase(self):
        if not cloud_script.available():
            self.skipTest('Windows DPAPI required')

        # Save AI Director key for alice
        d_status = cloud_script.save(self.db, 'alice', 'claude', 'claude-sonnet-4-5', 'sk-ant-api03-fictional-director-key')
        claude_entry = next(p for p in d_status['providers'] if p['id'] == 'claude')
        self.assertTrue(claude_entry['configured'])
        self.assertEqual(claude_entry['masked_key'], cloud_script.MASKED_KEY)
        self.assertEqual(claude_entry['tier'], 'primary')
        self.assertNotIn('fictional-director-key', json.dumps(d_status))

        # Save Higgsfield key for alice
        v_status = cloud_video.save_key(self.db, 'alice', SYNTH_HF_KEY)
        self.assertTrue(v_status['configured'])
        self.assertEqual(v_status['masked_key'], cloud_video.MASKED_KEY)
        self.assertIsInstance(v_status['updated_at'], int)
        self.assertNotIn(SYNTH_HF_KEY, json.dumps(v_status))
        self.assertNotIn('synth_secret_val', json.dumps(v_status))
        self.assertNotIn(SYNTH_HF_KEY.encode(), self.db.read_bytes())

        # Bob has zero visibility into Alice's keys
        bob_status = cloud_video.status(self.db, 'bob')
        self.assertFalse(bob_status['configured'])
        self.assertEqual(bob_status['masked_key'], '')

        # Cross-account ciphertext theft fails DPAPI entropy check
        rev1 = cloud_video._revision_for(self.db, 'alice')
        self.assertEqual(cloud_video._credential(self.db, 'alice', rev1), SYNTH_HF_KEY)
        with closing(sqlite3.connect(self.db)) as c, c:
            cipher = c.execute("SELECT encrypted FROM native_cloud_video_keys WHERE owner='alice'").fetchone()[0]
            c.execute(
                'INSERT INTO native_cloud_video_keys(owner, provider, encrypted, revision, updated_at) VALUES(?,?,?,?,?)',
                ('bob', cloud_video.PROVIDER_ID, cipher, rev1, 1),
            )
        with self.assertRaises(cloud_script.SecretStoreError):
            cloud_video._credential(self.db, 'bob', rev1)

        # Cross-domain ciphertext check (video ciphertext cannot decrypt in text vault)
        with self.assertRaises(cloud_script.SecretStoreError):
            cloud_script._dpapi(bytes(cipher), 'alice', cloud_video.PROVIDER_ID, protect=False)

        # Rotation invalidates old revision
        cloud_video.save_key(self.db, 'alice', SYNTH_HF_KEY_2)
        rev2 = cloud_video._revision_for(self.db, 'alice')
        self.assertNotEqual(rev1, rev2)
        with self.assertRaises(cloud_video.VideoCloudError):
            cloud_video._credential(self.db, 'alice', rev1)
        self.assertEqual(cloud_video._credential(self.db, 'alice', rev2), SYNTH_HF_KEY_2)

        # Remove & erase_owner clean everything
        removed = cloud_video.remove_key(self.db, 'alice')
        self.assertFalse(removed['configured'])
        cloud_script.erase_owner(self.db, 'bob')
        self.assertFalse(cloud_video.status(self.db, 'bob')['configured'])

    def test_signed_storage_headers(self):
        signed = {'content-type': 'image/png', 'x-amz-tagging': 'retention=temporary'}
        self.assertEqual(cloud_video._upload_headers(signed, 'image/png', 42), {
            'Content-Type': 'image/png', 'Content-Length': '42', 'x-amz-tagging': 'retention=temporary'})
        for bad in (None, {'Authorization': 'key'}, {'Content-Length': '1'}, {'x-amz-tagging': 'x\r\ny'}):
            with self.assertRaises(cloud_video.VideoCloudError):
                cloud_video._upload_headers(bad, 'image/png', 42)

    def test_documented_models_and_cost_estimates(self):
        est_wan = cloud_video.estimate_cost('alibaba/happy-wan/text-to-video', 10, '1080p', '9:16')
        self.assertAlmostEqual(est_wan['estimated_cost_usd'], 2.00, places=4)
        self.assertFalse(est_wan['requires_media_upload'])

        est_kling = cloud_video.estimate_cost('kling-video/v4.0/text-to-video', 5, '1080p', '16:9')
        self.assertAlmostEqual(est_kling['estimated_cost_usd'], 0.9395, places=4)

        est_i2v = cloud_video.estimate_cost('kling-video/v4.0/image-to-video', 5, '720p', '9:16')
        self.assertTrue(est_i2v['requires_media_upload'])
        self.assertAlmostEqual(est_i2v['estimated_cost_usd'], 0.6285, places=4)

        # Reject fabricated models, arbitrary URLs, invalid durations/resolutions
        for bad_model in ('https://evil.invalid/model', 'higgsfield/fake-model', '../escape'):
            with self.assertRaises(ValueError):
                cloud_video.estimate_cost(bad_model, 5, '720p')
        with self.assertRaises(ValueError):
            cloud_video.estimate_cost('kling-video/v4.0/text-to-video', 99, '720p')
        with self.assertRaises(ValueError):
            cloud_video.estimate_cost('kling-video/v4.0/text-to-video', 5, '8k')

    def test_no_generation_without_consent_cost_cap_or_media_consent(self):
        if not cloud_script.available():
            self.skipTest('Windows DPAPI required')
        cloud_video.save_key(self.db, 'alice', SYNTH_HF_KEY)
        calls: list[tuple] = []

        def fake_req(*args, **kwargs):
            calls.append(args)
            return {'request_id': 'req_should_not_run', 'status': 'queued'}

        with mock.patch.object(cloud_video, '_request_json', side_effect=fake_req):
            # Missing consent
            with self.assertRaises(ValueError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='alibaba/happy-wan/text-to-video',
                    prompt='A sunset over quiet mountains',
                    duration_s=5, resolution='720p', aspect_ratio='9:16',
                    consent=False, max_estimated_cost_usd=1.00,
                )
            # Estimated cost exceeds cap ($0.50 > $0.10)
            with self.assertRaises(ValueError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='alibaba/happy-wan/text-to-video',
                    prompt='A sunset over quiet mountains',
                    duration_s=5, resolution='720p', aspect_ratio='9:16',
                    consent=True, max_estimated_cost_usd=0.10,
                )
            # Cap above global sanity ceiling ($25)
            with self.assertRaises(ValueError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='alibaba/happy-wan/text-to-video',
                    prompt='A sunset over quiet mountains',
                    duration_s=5, resolution='720p', aspect_ratio='9:16',
                    consent=True, max_estimated_cost_usd=500.0,
                )
            # Image-to-video without explicit media upload consent
            with self.assertRaises(ValueError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='kling-video/v4.0/image-to-video',
                    prompt='Slow camera push toward a coffee cup',
                    duration_s=5, resolution='720p', aspect_ratio='9:16',
                    consent=True, max_estimated_cost_usd=1.00,
                    media_upload_consent=False, reference_image=SYNTH_PNG,
                )
            # Image-to-video with invalid non-image bytes
            with self.assertRaises(ValueError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='kling-video/v4.0/image-to-video',
                    prompt='Slow camera push toward a coffee cup',
                    duration_s=5, resolution='720p', aspect_ratio='9:16',
                    consent=True, max_estimated_cost_usd=1.00,
                    media_upload_consent=True, reference_image=b'not-an-image',
                )
        self.assertEqual(calls, [])

    def test_ssrf_and_arbitrary_url_denial(self):
        for bad_url in [
            'http://cdn.higgsfield.ai/video.mp4',
            'https://127.0.0.1/video.mp4',
            'https://169.254.169.254/latest/meta-data',
            'https://[::1]/video.mp4',
            'https://user:pass@cdn.higgsfield.ai/video.mp4',
            'https://cdn.higgsfield.ai:8443/video.mp4',
            'https://evil.example.com/video.mp4',
            'file:///C:/Windows/win.ini',
        ]:
            with self.assertRaises(cloud_video.VideoCloudError, msg=f'Allowed unsafe URL: {bad_url}'):
                cloud_video._validate_https_asset_url(bad_url)

        # Allowed CDN hostname resolving to private/loopback IP must be rejected
        with mock.patch.object(
            cloud_video.socket,
            'getaddrinfo',
            return_value=[(2, 1, 6, '', ('169.254.169.254', 443))],
        ):
            with self.assertRaises(cloud_video.VideoCloudError):
                cloud_video._validate_https_asset_url('https://cdn.higgsfield.ai/render/out.mp4')

        # Direct TLS only, no redirects, rejects arbitrary path
        seen: list[tuple] = []

        class FakeResp:
            status = 302

        class FakeConn:
            def __init__(self, host, port, timeout, context):
                seen.append(('init', host, port))
                assert host == 'api.higgsfield.ai' and port == 443
                assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
            def set_debuglevel(self, n):
                assert n == 0
            def request(self, method, path, body=None, headers=None):
                seen.append(('req', method, path))
            def getresponse(self):
                return FakeResp()
            def close(self):
                seen.append(('close',))

        with mock.patch.object(cloud_video.http.client, 'HTTPSConnection', FakeConn):
            with self.assertRaises(cloud_video.VideoCloudError):
                cloud_video._request_json('POST', '/alibaba/happy-wan/text-to-video', {'Authorization': 'Key test'}, {'prompt': 'x'})
        self.assertEqual(seen, [('init', 'api.higgsfield.ai', 443), ('req', 'POST', '/alibaba/happy-wan/text-to-video'), ('close',)])
        with self.assertRaises(cloud_video.VideoCloudError):
            cloud_video._request_json('GET', 'https://evil.invalid/steal', {})

    def test_e2e_mock_transport_poll_editor_handoff_and_cross_account_denial(self):
        if not cloud_script.available():
            self.skipTest('Windows DPAPI required')
        cloud_video.save_key(self.db, 'alice', SYNTH_HF_KEY)
        requests_seen: list[tuple] = []
        poll_step = {'n': 0}

        def mock_api(method, path, headers, payload=None):
            requests_seen.append((method, path, dict(headers), payload))
            assert headers.get('Authorization') == f'Key {SYNTH_HF_KEY}'
            if method == 'POST' and path == '/alibaba/happy-wan/text-to-video':
                return {
                    'status': 'queued',
                    'request_id': 'hf_req_1234567890abcdef',
                    # Hostile redirect URLs must be completely ignored by poll/cancel!
                    'status_url': 'http://169.254.169.254/latest/meta-data',
                    'cancel_url': 'https://evil.example/cancel',
                }
            if method == 'GET' and path == '/requests/hf_req_1234567890abcdef/status':
                poll_step['n'] += 1
                if poll_step['n'] == 1:
                    return {'status': 'in_progress', 'request_id': 'hf_req_1234567890abcdef'}
                return {
                    'status': 'completed',
                    'request_id': 'hf_req_1234567890abcdef',
                    'video': {'url': 'https://cdn.higgsfield.ai/outputs/synth-video.mp4'},
                }
            raise AssertionError(f'Unexpected request: {method} {path}')

        downloads_seen: list[tuple[str, Path]] = []

        def mock_download(url, dest):
            downloads_seen.append((url, dest))
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(SYNTH_MP4)
            return len(SYNTH_MP4)

        with mock.patch.object(cloud_video, '_request_json', side_effect=mock_api), \
             mock.patch.object(cloud_video, '_download_asset', side_effect=mock_download):
            created = cloud_video.create_job(
                self.db, self.root, 'alice',
                model_id='alibaba/happy-wan/text-to-video',
                prompt='Cinematic aerial glide over lantern-lit harbor',
                duration_s=5, resolution='720p', aspect_ratio='9:16',
                consent=True, max_estimated_cost_usd=0.50,
            )
            self.assertEqual(created['status'], 'queued')
            self.assertEqual(created['estimated_cost_usd'], 0.50)
            self.assertNotIn(SYNTH_HF_KEY, json.dumps(created))

            # Cross-account denial for bob
            self.assertEqual(cloud_video.list_jobs(self.db, 'bob'), [])
            with self.assertRaises(KeyError):
                cloud_video.poll_job(self.db, self.root, created['id'], 'bob')
            with self.assertRaises(KeyError):
                cloud_video.cancel_job(self.db, created['id'], 'bob')
            with self.assertRaises(KeyError):
                cloud_video.promote_to_editor_project(self.db, self.root, created['id'], 'bob')

            # Poll 1 -> in_progress (verifies hostile status_url ignored!)
            p1 = cloud_video.poll_job(self.db, self.root, created['id'], 'alice')
            self.assertEqual(p1['status'], 'in_progress')
            self.assertEqual(requests_seen[-1][1], '/requests/hf_req_1234567890abcdef/status')

            # Poll 2 -> completed + local download
            p2 = cloud_video.poll_job(self.db, self.root, created['id'], 'alice')
            self.assertEqual(p2['status'], 'completed')
            self.assertTrue(p2['has_media'])
            self.assertEqual(len(downloads_seen), 1)
            media_path = cloud_video.resolve_job_media(self.db, self.root, created['id'], 'alice')
            self.assertEqual(media_path.read_bytes(), SYNTH_MP4)

            # Bob still cannot access completed media or open in editor
            with self.assertRaises(KeyError):
                cloud_video.resolve_job_media(self.db, self.root, created['id'], 'bob')

            # Real Editor Handoff
            handoff = cloud_video.promote_to_editor_project(self.db, self.root, created['id'], 'alice')
            self.assertFalse(handoff['reused'])
            self.assertEqual(handoff['clip_index'], 1)
            pdir = self.root / handoff['project_id']
            self.assertTrue((pdir / 'source.mp4').is_file())
            self.assertTrue((pdir / 'clip-1.mp4').is_file())
            manifest = json.loads((pdir / 'manifest.json').read_text(encoding='utf-8'))
            meta = json.loads((pdir / 'meta.json').read_text(encoding='utf-8'))
            self.assertEqual(len(manifest), 1)
            self.assertEqual(meta['origin'], 'cloud_video')
            self.assertEqual(meta['provider'], 'higgsfield')
            # Zero secret leakage in exported editor project metadata!
            for fname in ('manifest.json', 'transcript.json', 'request.json', 'meta.json'):
                raw_text = (pdir / fname).read_text(encoding='utf-8')
                self.assertNotIn(SYNTH_HF_KEY, raw_text)
                self.assertNotIn('synth_secret_val', raw_text)

            # Calling handoff a second time reuses the project cleanly
            reused = cloud_video.promote_to_editor_project(self.db, self.root, created['id'], 'alice')
            self.assertTrue(reused['reused'])
            self.assertEqual(reused['project_id'], handoff['project_id'])

            # DB jobs table has owner='alice' and status='complete'
            with closing(sqlite3.connect(self.db)) as c:
                row = c.execute('SELECT status, owner FROM jobs WHERE id=?', (handoff['project_id'],)).fetchone()
            self.assertEqual(row, ('complete', 'alice'))

    def test_cancellation_provider_errors_and_i2v_upload_consent(self):
        if not cloud_script.available():
            self.skipTest('Windows DPAPI required')
        cloud_video.save_key(self.db, 'alice', SYNTH_HF_KEY)
        seen: list[tuple] = []

        def mock_cancel_flow(method, path, headers, payload=None):
            seen.append((method, path, payload))
            if method == 'POST' and path == '/kling-video/v4.0/text-to-video':
                return {'status': 'queued', 'request_id': 'hf_req_cancel_0001'}
            if method == 'POST' and path == '/requests/hf_req_cancel_0001/cancel':
                return {'status': 'canceled'}
            raise AssertionError(f'Unexpected: {method} {path}')

        with mock.patch.object(cloud_video, '_request_json', side_effect=mock_cancel_flow):
            job = cloud_video.create_job(
                self.db, self.root, 'alice',
                model_id='kling-video/v4.0/text-to-video',
                prompt='Raindrops falling on a window pane',
                duration_s=5, resolution='720p', aspect_ratio='16:9',
                consent=True, max_estimated_cost_usd=1.00,
            )
            canceled = cloud_video.cancel_job(self.db, job['id'], 'alice')
            self.assertEqual(canceled['status'], 'canceled')
            self.assertEqual(seen[-1][1], '/requests/hf_req_cancel_0001/cancel')

        # Provider terminal error & reflected secret protection
        def mock_nsfw(method, path, headers, payload=None):
            if method == 'POST':
                return {'status': 'queued', 'request_id': 'hf_req_err_00002'}
            return {'status': 'nsfw'}

        with mock.patch.object(cloud_video, '_request_json', side_effect=mock_nsfw):
            err_job = cloud_video.create_job(
                self.db, self.root, 'alice',
                model_id='alibaba/happy-wan/text-to-video',
                prompt='Synthetic test prompt',
                duration_s=3, resolution='720p', aspect_ratio='9:16',
                consent=True, max_estimated_cost_usd=0.50,
            )
            polled = cloud_video.poll_job(self.db, self.root, err_job['id'], 'alice')
            self.assertEqual(polled['status'], 'nsfw')
            self.assertNotIn(SYNTH_HF_KEY, polled['error'])

        # Secret reflection in provider response is blocked
        with mock.patch.object(
            cloud_video,
            '_request_json',
            return_value={'status': 'queued', 'request_id': 'hf_req_reflect_3', 'echo': SYNTH_HF_KEY},
        ):
            with self.assertRaises(cloud_video.VideoCloudError):
                cloud_video.create_job(
                    self.db, self.root, 'alice',
                    model_id='alibaba/happy-wan/text-to-video',
                    prompt='Synthetic test prompt',
                    duration_s=3, resolution='720p', aspect_ratio='9:16',
                    consent=True, max_estimated_cost_usd=0.50,
                )

        # Image-to-video upload with explicit media_upload_consent=True
        uploaded: list[tuple] = []

        def mock_i2v(method, path, headers, payload=None):
            if path == '/files/generate-upload-url':
                return {
                    'upload_url': 'https://cdn.higgsfield.ai/presigned/upload-1',
                    'public_url': 'https://cdn.higgsfield.ai/public/ref-1.png',
                }
            if path == '/kling-video/v4.0/image-to-video':
                assert payload['image_url'] == 'https://cdn.higgsfield.ai/public/ref-1.png'
                return {'status': 'queued', 'request_id': 'hf_req_i2v_00004'}
            raise AssertionError(f'Unexpected {method} {path}')

        with mock.patch.object(cloud_video, '_request_json', side_effect=mock_i2v), \
             mock.patch.object(cloud_video, '_resolve_public_ips', return_value=['203.0.113.10']), \
             mock.patch.object(cloud_video, '_upload_asset', side_effect=lambda u, ct, d, headers: uploaded.append((u, ct, len(d)))):
            i2v_job = cloud_video.create_job(
                self.db, self.root, 'alice',
                model_id='kling-video/v4.0/image-to-video',
                prompt='Subtle wind moves the leaves in this photograph',
                duration_s=5, resolution='720p', aspect_ratio='9:16',
                consent=True, max_estimated_cost_usd=1.00,
                media_upload_consent=True, reference_image=SYNTH_PNG,
            )
            self.assertEqual(i2v_job['mode'], 'image_to_video')
            self.assertEqual(len(uploaded), 1)
            self.assertEqual(uploaded[0][1], 'image/png')

    def test_existing_five_director_providers_and_dpapi_compat(self):
        if not cloud_script.available():
            self.skipTest('Windows DPAPI required')
        fake_keys = {
            'gemini': 'AIzafictional-test-credential',
            'claude': 'sk-ant-api03-fictional-test-credential',
            'openai': 'sk-proj-fictional-test-credential',
            'grok': 'xai-fictional-test-credential',
            'groq': 'gsk_fictional-test-credential',
        }
        models = {
            'gemini': 'gemini-fictional-text',
            'claude': 'claude-fictional-text',
            'openai': 'gpt-fictional-text',
            'grok': 'grok-fictional-text',
            'groq': 'openai/fictional-text',
        }
        text = json.dumps({'title': 'Paper boat', 'visual_anchor': 'Table', 'scenes': [{'role': 'Hook', 'narration': 'Fold', 'visual': 'Sheet'}]})
        for provider, key in fake_keys.items():
            st = cloud_script.save(self.db, 'alice', provider, models[provider], key)
            entry = next(p for p in st['providers'] if p['id'] == provider)
            self.assertTrue(entry['configured'])
            self.assertEqual(entry['masked_key'], cloud_script.MASKED_KEY)
            self.assertNotIn(key, json.dumps(st))
            rev = cloud_script.revision_for(self.db, 'alice', provider, models[provider])

            def transport(actual, _path, _headers, _payload):
                if actual == 'gemini':
                    return {'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': text}]}}]}
                if actual == 'claude':
                    return {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': text}]}
                if actual == 'groq':
                    return {'choices': [{'finish_reason': 'stop', 'message': {'content': text}}]}
                return {'status': 'completed', 'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': text}]}]}

            with mock.patch.object(cloud_script, '_request_json', side_effect=transport):
                self.assertEqual(cloud_script.generate(self.db, 'alice', provider, models[provider], rev, 'paper boat'), text)

        # Verify 5-column native_cloud_text_keys schema compatibility
        with closing(sqlite3.connect(self.db)) as c, c:
            cipher = c.execute("SELECT encrypted FROM native_cloud_text_keys WHERE owner='alice' AND provider='openai'").fetchone()[0]
            rev_o = cloud_script.revision_for(self.db, 'alice', 'openai', models['openai'])
            c.execute('INSERT INTO native_cloud_text_keys VALUES (?,?,?,?,?)', ('bob', 'openai', models['openai'], cipher, rev_o))
        with self.assertRaises(cloud_script.SecretStoreError):
            cloud_script._credential(self.db, 'bob', 'openai', models['openai'], rev_o)


if __name__ == '__main__':
    unittest.main()
