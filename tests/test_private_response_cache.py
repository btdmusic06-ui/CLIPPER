"""Authenticated media must never be reusable by a different signed-in account."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from contextlib import closing
from uuid import uuid4

from fastapi.testclient import TestClient
from clipper import accounts, api


def owner_switch(tmp_path):
    password = 'Synthetic-cache-test-password-2026'
    client = TestClient(api.app)
    other = TestClient(api.app)
    for c, email in ((client, 'cache-a@example.invalid'), (other, 'cache-b@example.invalid')):
        assert c.post('/auth/register', json={'email': email, 'password': password}).status_code == 201
        assert c.post('/auth/login', json={'email': email, 'password': password}).status_code == 200
    def project(email, data):
        with closing(accounts.connect(tmp_path/'jobs.db')) as db:
            owner = db.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()['id']
        pid, rev = uuid4().hex, uuid4().hex
        root = tmp_path / pid
        root.mkdir()
        (root/'manifest.json').write_text(json.dumps([{'start': 0, 'end': 3, 'words': []}]))
        (root/'clip-1.mp4').write_bytes(data)
        (root/f'edit-{rev}.mp4').write_bytes(data)
        (root/f'edit-{rev}.json').write_text(json.dumps({'index': 1, 'start': 0, 'end': 3}))
        with closing(api.db()) as db, db:
            db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))
        return pid, rev
    a, ar = project('cache-a@example.invalid', b'OWNER_A_SYNTHETIC_MEDIA')
    b, br = project('cache-b@example.invalid', b'OWNER_B_SYNTHETIC_MEDIA')
    return client, password, a, ar, b, br


def private(response):
    assert response.headers['cache-control'] == 'private, no-store'
    assert response.headers['cdn-cache-control'] == 'no-store'
    assert response.headers['vercel-cdn-cache-control'] == 'no-store'
    vary = {part.strip().lower() for part in response.headers['vary'].split(',')}
    assert {'cookie', 'authorization'} <= vary or '*' in vary


class PrivateResponseCacheTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        root_patch = patch.object(api, 'ROOT', Path(root.name))
        root_patch.start()
        self.addCleanup(root_patch.stop)
        env_patch = patch.dict(os.environ, {'CLIPPER_AUTH_RATELIMIT': '0', 'CLIPPER_COOKIE_SECURE': '0', 'CLIPPER_FREE_MODE': '1'})
        env_patch.start()
        self.addCleanup(env_patch.stop)
        self.owner_switch = owner_switch(Path(root.name))

    def test_same_browser_account_switch_full_range_and_denials(self):
        c, password, a, ar, b, br = self.owner_switch
        orig = f'/projects/{a}/clips/1/download'
        edit = f'/projects/{a}/edits/{ar}/download'
        for path in (orig, edit):
            full = c.get(path, headers={'Origin': 'http://127.0.0.1:5273'})
            assert full.status_code == 200 and full.content == b'OWNER_A_SYNTHETIC_MEDIA'
            private(full)
            assert 'origin' in full.headers['vary'].lower()
            partial = c.get(path, headers={'Range': 'bytes=0-6'})
            assert partial.status_code == 206 and partial.content == b'OWNER_A'
            assert partial.headers['content-range'].startswith('bytes 0-6/')
            assert partial.headers['accept-ranges'] == 'bytes'
            private(partial)
        for path in (f'/projects/{a}', f'/projects/{a}/revisions', '/auth/session', '/auth/me', '/projects', '/api/billing/me', '/publishing'):
            response = c.get(path)
            assert response.status_code == 200
            private(response)
        private(c.post('/auth/logout'))
        for path in (edit, orig):
            for headers in ({}, {'Range': 'bytes=0-6'}):
                denied = c.get(path, headers=headers)
                assert denied.status_code == 401 and b'SYNTHETIC_MEDIA' not in denied.content
                private(denied)
        login = c.post('/auth/login', json={'email': 'cache-b@example.invalid', 'password': password})
        assert login.status_code == 200
        private(login)
        for path in (edit, orig, f'/projects/{a}', f'/projects/{a}/revisions'):
            for headers in ({}, {'Range': 'bytes=0-6'}):
                denied = c.get(path, headers=headers)
                assert denied.status_code == 404 and b'OWNER_A' not in denied.content
                private(denied)
        own = f'/projects/{b}/edits/{br}/download'
        response = c.get(own)
        assert response.status_code == 200 and response.content == b'OWNER_B_SYNTHETIC_MEDIA'
        private(response)
        response = c.get(own, headers={'Range': 'bytes=0-6'})
        assert response.status_code == 206 and response.content == b'OWNER_B'
        private(response)
        response = c.get(own, headers={'Range': 'bytes=9999-99999'})
        assert response.status_code == 416
        private(response)


    def test_early_api_rejections_and_public_static_caching(self):
        c, _, _, _, _, _ = self.owner_switch
        rejection = c.post('/auth/login', json={}, headers={'Origin': 'https://untrusted.example.invalid'})
        assert rejection.status_code == 403
        private(rejection)
        for path in ('/health', '/', '/assets/app.js'):
            response = c.get(path)
            assert response.status_code == 200
            assert response.headers.get('cache-control') != 'private, no-store'
            assert 'authorization' not in response.headers.get('vary', '').lower()
