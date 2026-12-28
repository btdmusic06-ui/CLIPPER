import os
import json, os, tempfile, unittest, uuid
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('CLIPPER_DATA', tempfile.mkdtemp())
from clipper import api, accounts
from fastapi.testclient import TestClient

PASSWORD = 'long-password-123'
WORDS = [{'start': 0, 'end': 3, 'text': 'Hello world.'}, {'start': 3, 'end': 5, 'text': 'Finish.'}]


class StudioTests(unittest.TestCase):
    def setUp(self):
        self._root = tempfile.TemporaryDirectory()
        self.root = Path(self._root.name)
        os.environ['CLIPPER_ENFORCE_ENTITLEMENTS'] = '0'
        api.ROOT = self.root
        self.c = TestClient(api.app)
        # These tests fake the render output bytes; finishing (watermark/audio
        # post-processing) would run FFmpeg on them, so stub it like export.
        self._finish = patch.object(api, '_finish_render', lambda *args, **kwargs: None)
        self._finish.start()

    def tearDown(self):
        self._finish.stop()
        self._root.cleanup()

    def sign_in(self):
        r = self.c.post('/auth/register', json={'email': 'studio@example.com', 'password': PASSWORD})
        self.assertEqual(r.status_code, 201, r.text)
        r = self.c.post('/auth/login', json={'email': 'studio@example.com', 'password': PASSWORD})
        self.assertEqual(r.status_code, 200, r.text)
        with closing(accounts.connect(self.root / 'jobs.db')) as db:
            return db.execute('SELECT id FROM accounts WHERE email=?', ('studio@example.com',)).fetchone()['id']

    def seed_project(self, owner):
        pid = uuid.uuid4().hex
        p = self.root / pid
        p.mkdir()
        manifest = [{'start': 0, 'end': 5, 'score': 80, 'rank': 82, 'words': WORDS}]
        (p / 'manifest.json').write_text(json.dumps(manifest))
        (p / 'clip-1.mp4').write_bytes(b'clipdata')
        (p / 'source.mp4').write_bytes(b'source')
        with closing(api.db()) as db, db:
            db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))
        return pid

    def test_landing_and_studio_pages_and_bundled_assets(self):
        landing = self.c.get('/')
        self.assertEqual(landing.status_code, 200)
        for marker in ('Turn Long Videos Into', 'Viral Moments.', 'studioUrlInput',
                       'getClipsBtn', 'compareContainer', 'splitHandle',
                       'sc-panel-captions', 'sc-panel-reframe', 'sc-panel-audio',
                       'faq-btn', 'href="/studio"', '/assets/landing.css', '/assets/landing.js',
                       '/assets/brand/clipper-lockup.png', '/assets/brand/clipper-mark.png',
                       '/assets/brand/favicon.ico', '/assets/brand/favicon-32.png',
                       '/assets/brand/favicon-16.png', '/assets/brand/apple-touch-icon.png',
                       '/assets/brand/site.webmanifest', '</html>'):
            self.assertIn(marker, landing.text, marker)
        self.assertNotIn('fonts.googleapis', landing.text)
        self.assertNotIn('fonts.gstatic', landing.text)
        self.assertNotIn('cdn.tailwindcss.com', landing.text)

        studio = self.c.get('/studio')
        self.assertEqual(studio.status_code, 200)
        self.assertIn('authform', studio.text)
        self.assertIn('view-editor', studio.text)
        self.assertIn('adaptive-nav', studio.text)
        for asset in ('/assets/app.js', '/assets/style.css',
                      '/assets/landing.js', '/assets/landing.css',
                      '/assets/fonts/InterVariable.woff2',
                      '/assets/fonts/JetBrainsMono-Regular.woff2',
                      '/assets/fonts/JetBrainsMono-Medium.woff2',
                      '/assets/fonts/JetBrainsMono-Bold.woff2',
                      '/favicon.ico',
                      '/assets/brand/favicon.ico',
                      '/assets/brand/favicon-32.png',
                      '/assets/brand/favicon-16.png',
                      '/assets/brand/apple-touch-icon.png',
                      '/assets/brand/icon-192.png',
                      '/assets/brand/icon-512.png',
                      '/assets/brand/clipper-mark.png',
                      '/assets/brand/clipper-lockup.png',
                      '/assets/brand/clipper-stacked.png',
                      '/assets/brand/site.webmanifest'):
            r = self.c.get(asset)
            self.assertEqual(r.status_code, 200, asset)
            self.assertGreater(len(r.content), 100, asset)
        manifest = self.c.get('/assets/brand/site.webmanifest').json()
        self.assertEqual(manifest['short_name'], 'Clipper')
        self.assertEqual(len(manifest['icons']), 2)
        for ref in ('/assets/brand/clipper-lockup.png',
                    '/assets/brand/clipper-mark.png', '/assets/brand/favicon.ico',
                    '/assets/brand/apple-touch-icon.png', '/assets/brand/site.webmanifest'):
            self.assertIn(ref, studio.text, ref)
        self.assertNotIn('◈', studio.text)
        self.assertNotIn('data:image/svg+xml', studio.text)
        self.assertNotIn('fonts.googleapis', studio.text)
        self.assertNotIn('fonts.gstatic', studio.text)
        for css_url in ('/assets/style.css', '/assets/landing.css'):
            css = self.c.get(css_url).text
            self.assertNotIn('fonts.googleapis', css, css_url)
            self.assertNotIn('fonts.gstatic', css, css_url)
            self.assertNotIn('cdn.', css.lower(), css_url)
        landing_css = self.c.get('/assets/landing.css').text
        self.assertIn('container-type:inline-size', landing_css)
        landing_js = self.c.get('/assets/landing.js').text
        for snippet in ('pointerdown', 'pointermove', 'pointerup', 'sc-tab', 'sc-preset', 'faq-btn',
                        '/api/capabilities', '/auth/session', '/projects', '/studio?project='):
            self.assertIn(snippet, landing_js, snippet)
        # Ensure all simulated landing demos have been eliminated
        self.assertNotIn('setInterval', landing_js)
        self.assertNotIn('projects.unshift', landing_js)
        self.assertNotIn('demo-podcast-ep42', landing_js)
        self.assertNotIn('href="#"', landing.text)
        # Verify /auth/session returns 200 without 401 console noise when unauthenticated
        anon_sess = self.c.get('/auth/session')
        self.assertEqual(anon_sess.status_code, 200)
        self.assertEqual(anon_sess.json(), {'authenticated': False, 'account': None})

    def test_studio_engines_ui_and_capabilities_contracts(self):
        caps = self.c.get('/api/capabilities')
        self.assertEqual(caps.status_code, 200)
        body = caps.json()
        self.assertIn('features', body)
        self.assertIn('nvenc', body)
        self.assertIn('faster_whisper', body)

        studio = self.c.get('/studio').text
        for marker in (
            'homeCapsList', 'createCapsList',
            'previewOverlayCanvas', 'overlayFace', 'overlaySafe', 'overlayHook',
            'reframeMode', 'reframeOffsetX', 'reframeOffsetY', 'reframeZoom', 'reframeTelemetry',
            'audioRemoveSilence', 'audioMinSilence', 'audioSilencePad', 'audioRemoveFillers', 'audioDenoise', 'audioLoudnorm',
            'importSourceTabs', 'importUrl', 'importLength', 'importLanguage',
            'exportResolution', 'exportFps', 'exportEncoder', 'exportEncoderNote',
            'batchPreferLatest', 'batchZipBtn',
        ):
            self.assertIn(marker, studio, marker)

        app_js = self.c.get('/assets/app.js').text
        for endpoint in ('/api/capabilities', '/projects/import-url', '/tracking?ratio=', '/export-zip', 'consumeLandingQueryAndIntent'):
            self.assertIn(endpoint, app_js, endpoint)

    def test_edit_and_timeline_accept_reframe_audio_resolution_fps_encoder(self):
        owner = self.sign_in()
        pid = self.seed_project(owner)

        def fake_export(source, spec, out):
            spec['encoder'] = 'libx264' if spec.get('requested_encoder') == 'libx264' else 'h264_nvenc'
            Path(out).write_bytes(b'rendered')

        with patch.object(api, 'export', side_effect=fake_export):
            r = self.c.post(f'/projects/{pid}/clips/1/edits', json={
                'start': 0, 'end': 4, 'ratio': '9:16',
                'resolution': '1440p', 'fps': 60, 'encoder': 'libx264',
                'reframe': {'mode': 'manual', 'offset_x': 0.25, 'offset_y': -0.1, 'zoom': 1.25},
                'audio': {'remove_silence': True, 'min_silence_s': 0.6, 'silence_pad_s': 0.12, 'remove_fillers': True, 'denoise': True, 'loudnorm': True},
                'brand': {'style': 'karaoke', 'accent': '#A855F7', 'watermark': 'Clipper', 'watermark_logo': True},
            })
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(r.json()['encoder'], 'libx264')
        rev = r.json()['revision']
        stored = json.loads((self.root / pid / f'edit-{rev}.json').read_text())
        self.assertEqual(stored['resolution'], '1440p')
        self.assertEqual(stored['fps'], 60)
        self.assertEqual(stored['requested_encoder'], 'libx264')
        self.assertEqual(stored['encoder'], 'libx264')
        self.assertEqual(stored['reframe']['mode'], 'manual')
        self.assertEqual(stored['reframe']['offset_x'], 0.25)
        self.assertTrue(stored['audio']['denoise'])
        self.assertTrue(stored['audio']['loudnorm'])
        self.assertTrue(stored['audio']['remove_silence'])
        self.assertTrue(stored['audio']['remove_fillers'])

        def fake_timeline(source, spec, out, **kwargs):
            for part in spec['parts']:
                part['encoder'] = 'h264_nvenc'
            Path(out).write_bytes(b'timeline')

        with patch.object(api, 'export_timeline', side_effect=fake_timeline):
            rt = self.c.post(f'/projects/{pid}/clips/1/timeline', json={
                'segments': [{'start': 0, 'end': 3}, {'start': 3, 'end': 5}],
                'ratio': '4:5', 'resolution': '720p', 'fps': 30, 'encoder': 'h264_nvenc',
                'reframe': {'mode': 'split'},
                'audio': {'denoise': True, 'loudnorm': True},
            })
            self.assertEqual(rt.status_code, 200, rt.text)
            self.assertEqual(rt.json()['encoder'], 'h264_nvenc')
        rev_t = rt.json()['revision']
        stored_t = json.loads((self.root / pid / f'edit-{rev_t}.json').read_text())
        self.assertEqual(stored_t['resolution'], '720p')
        self.assertEqual(stored_t['fps'], 30)
        self.assertEqual(stored_t['requested_encoder'], 'h264_nvenc')
        self.assertEqual(stored_t['reframe']['mode'], 'split')
        self.assertTrue(stored_t['audio']['denoise'])

    def test_edit_revision_stores_clip_index_and_brand_validation(self):
        owner = self.sign_in()
        pid = self.seed_project(owner)
        base = f'/projects/{pid}/clips/1/edits'
        bad = self.c.post(base, json={'start': 0, 'end': 4, 'brand': {'weight': 'heavy'}})
        self.assertEqual(bad.status_code, 422, bad.text)
        bad_pos = self.c.post(base, json={'start': 0, 'end': 4, 'brand': {'position': 'left'}})
        self.assertEqual(bad_pos.status_code, 422, bad_pos.text)

        def fake_export(source, spec, out):
            Path(out).write_bytes(b'rendered')

        with patch.object(api, 'export', side_effect=fake_export) as mocked:
            r = self.c.post(base, json={
                'start': 1, 'end': 4, 'ratio': '1:1', 'words': ['Edited', 'Finish.'],
                'brand': {'style': 'bold', 'accent': '#7C3AED', 'watermark': 'Studio',
                          'watermark_logo': True,
                          'font_size': 76, 'weight': 'regular', 'position': 'top'},
            })
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(mocked.call_count, 1)
        body = r.json()
        rev = body['revision']
        stored = json.loads((self.root / pid / f'edit-{rev}.json').read_text())
        self.assertEqual(stored['index'], 1)
        self.assertEqual(stored['brand']['weight'], 'regular')
        self.assertEqual(stored['brand']['position'], 'top')
        self.assertTrue(stored['brand']['watermark_logo'])
        self.assertEqual(stored['ratio'], '1:1')
        self.assertEqual(body['download'], f'/projects/{pid}/edits/{rev}/download')
        self.assertEqual(self.c.get(body['download']).status_code, 200)
        revs = self.c.get(f'/projects/{pid}/revisions').json()
        self.assertEqual(revs[0]['revision'], rev)
        self.assertEqual(revs[0]['spec']['index'], 1)

    def test_timeline_revision_stores_index_parts_and_downloads(self):
        owner = self.sign_in()
        pid = self.seed_project(owner)

        def fake_timeline(source, spec, out, **kwargs):
            Path(out).write_bytes(b'timeline')

        with patch.object(api, 'export_timeline', side_effect=fake_timeline) as mocked:
            r = self.c.post(f'/projects/{pid}/clips/1/timeline', json={
                'segments': [{'start': 0, 'end': 4}, {'start': 3, 'end': 5}], 'ratio': '4:5',
                'brand': {'weight': 'regular', 'position': 'middle'},
            })
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(mocked.call_count, 1)
        rev = r.json()['revision']
        stored = json.loads((self.root / pid / f'edit-{rev}.json').read_text())
        self.assertEqual(stored['index'], 1)
        self.assertEqual(stored['ratio'], '4:5')
        self.assertEqual(len(stored['parts']), 2)
        self.assertEqual(stored['duration'], 6)
        self.assertEqual(self.c.get(r.json()['download']).status_code, 200)

        cross = TestClient(api.app)
        cross.post('/auth/register', json={'email': 'other@example.com', 'password': PASSWORD})
        cross.post('/auth/login', json={'email': 'other@example.com', 'password': PASSWORD})
        self.assertEqual(cross.get(r.json()['download']).status_code, 404)
        self.assertEqual(cross.get(f'/projects/{pid}/revisions').status_code, 404)


if __name__ == '__main__':
    unittest.main()
