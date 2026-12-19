import json, os, tempfile, unittest, uuid
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('CLIPPER_DATA', tempfile.mkdtemp())
import api, accounts
from fastapi.testclient import TestClient

PASSWORD = 'long-password-123'
WORDS = [{'start': 0, 'end': 3, 'text': 'Hello world.'}, {'start': 3, 'end': 5, 'text': 'Finish.'}]


class StudioTests(unittest.TestCase):
    def setUp(self):
        self._root = tempfile.TemporaryDirectory()
        self.root = Path(self._root.name)
        api.ROOT = self.root
        self.c = TestClient(api.app)

    def tearDown(self):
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
        for ref in ('/assets/brand/clipper-lockup.png', '/assets/brand/clipper-stacked.png',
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
        for snippet in ('pointerdown', 'pointermove', 'pointerup', 'sc-tab', 'sc-preset', 'faq-btn'):
            self.assertIn(snippet, landing_js, snippet)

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

        def fake_timeline(source, spec, out):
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
