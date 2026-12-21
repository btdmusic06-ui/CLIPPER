"""XML export, brand kit persistence, and ingestion limit/flag coverage."""
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

from clipper import ingestion


def test_default_upload_cap_is_four_gib():
    os.environ.pop('CLIPPER_MAX_UPLOAD_MB', None)
    assert ingestion.max_upload_bytes() == 4 * 1024 * 1024 * 1024


def test_upload_cap_respects_env_override():
    previous = os.environ.get('CLIPPER_MAX_UPLOAD_MB')
    os.environ['CLIPPER_MAX_UPLOAD_MB'] = '512'
    try:
        assert ingestion.max_upload_bytes() == 512 * 1024 * 1024
    finally:
        if previous is None:
            os.environ.pop('CLIPPER_MAX_UPLOAD_MB', None)
        else:
            os.environ['CLIPPER_MAX_UPLOAD_MB'] = previous


def test_ytdlp_commands_drop_proto_and_prefer_1080p():
    captured = {}

    def fake_run(cmd, **kwargs):
        captured['cmd'] = cmd
        class Result:
            returncode = 0
            stdout = json.dumps({
                'title': 'Demo',
                'duration': 12,
                'webpage_url': 'https://example.com/watch',
                'width': 1280,
                'height': 720,
            })
            stderr = ''
        return Result()

    with patch('clipper.ingestion.validate_public_url', side_effect=lambda url, resolve_dns=True: url):
        with patch('clipper.ingestion.subprocess.run', side_effect=fake_run):
            meta = ingestion.inspect_remote_media('https://example.com/watch')
    assert meta['title'] == 'Demo'
    assert '--proto' not in captured['cmd']
    assert 'https,http' not in captured['cmd']

    download_cmds = []

    def fake_download(cmd, **kwargs):
        download_cmds.append(cmd)
        class Result:
            returncode = 0
            stdout = ''
            stderr = ''
        return Result()

    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp)
        media = dest / 'downloaded.mp4'
        media.write_bytes(b'not-a-real-video')
        with patch('clipper.ingestion.inspect_remote_media', return_value={'url': 'https://example.com/watch', 'title': 'Demo'}):
            with patch('clipper.ingestion.subprocess.run', side_effect=fake_download):
                with patch('clipper.media_env.probe_media', return_value={'available': True, 'valid': True, 'duration': 12, 'width': 1280, 'height': 720}):
                    ingestion.download_remote_media('https://example.com/watch', dest)
    cmd = download_cmds[0]
    assert '--proto' not in cmd
    assert ingestion.YTDLP_FORMAT in cmd
    assert 'height<=1080' in ingestion.YTDLP_FORMAT
    assert 'height<=2160' not in ingestion.YTDLP_FORMAT


def _login(client, email):
    assert client.post('/auth/register', json={'email': email, 'password': 'long-password-123'}).status_code == 201
    assert client.post('/auth/login', json={'email': email, 'password': 'long-password-123'}).status_code == 200


def test_brand_kit_persistence_and_logo_upload():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as data:
        os.environ['CLIPPER_DATA'] = data
        from clipper import api
        api.ROOT = Path(data)
        from fastapi.testclient import TestClient

        client = TestClient(api.app)
        _login(client, 'brand@example.com')
        empty = client.get('/api/brand-kit')
        assert empty.status_code == 200
        assert empty.json()['assets']['logo'] is None

        saved = client.put('/api/brand-kit', json={
            'name': 'Launch kit',
            'caption_style': 'bold',
            'accent': '#A3E635',
            'highlight': '#A3E635',
            'font_size': 72,
            'custom_logo': True,
            'logo_x': 0.1,
            'logo_y': 0.08,
        })
        assert saved.status_code == 200, saved.text
        assert saved.json()['name'] == 'Launch kit'
        assert saved.json()['caption_style'] == 'bold'

        png = Path(data) / 'logo.png'
        png.write_bytes(
            b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01'
            b'\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x00\x03\x00\x01'
            b'\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82'
        )
        with png.open('rb') as handle:
            uploaded = client.post('/api/brand-kit/assets/logo', files={'file': ('logo.png', handle, 'image/png')})
        assert uploaded.status_code == 200, uploaded.text
        assert uploaded.json()['assets']['logo'] == 'logo.png'
        fetched = client.get('/api/brand-kit/assets/logo')
        assert fetched.status_code == 200
        assert fetched.content.startswith(b'\x89PNG')

        reloaded = client.get('/api/brand-kit').json()
        assert reloaded['name'] == 'Launch kit'
        assert reloaded['assets']['logo'] == 'logo.png'


def test_xml_export_endpoint_returns_fcpxml():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as data:
        os.environ['CLIPPER_DATA'] = data
        from clipper import api
        api.ROOT = Path(data)
        from fastapi.testclient import TestClient

        client = TestClient(api.app)
        _login(client, 'xml@example.com')
        import sqlite3
        conn = sqlite3.connect(Path(data) / 'jobs.db')
        try:
            conn.execute("UPDATE accounts SET plan='pro' WHERE email='xml@example.com'")
            conn.commit()
        finally:
            conn.close()
        source = Path(data) / 'test.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=320x180:r=10', '-t', '16', '-c:v', 'libx264', str(source)],
            check=True,
        )
        words = [{'start': 0, 'end': 8, 'text': 'How to begin'}, {'start': 8, 'end': 15, 'text': 'Finish.'}]
        with source.open('rb') as handle:
            created = client.post('/projects', files={'video': ('test.mp4', handle)}, data={'transcript': json.dumps(words)})
        assert created.status_code == 202, created.text
        project_id = created.json()['id']
        status = None
        for _ in range(120):
            status = client.get('/projects/' + project_id).json()['status']
            if status in ('complete', 'failed'):
                break
            time.sleep(0.5)
        assert status == 'complete', status

        exported = client.get(f'/projects/{project_id}/clips/1/export-xml')
        assert exported.status_code == 200, exported.text
        body = exported.text
        assert '<fcpxml version="1.9">' in body
        assert '<asset-clip ' in body
        assert 'file://' in body
        assert exported.headers['content-type'].startswith('application/xml')

        timeline = client.post(
            f'/projects/{project_id}/clips/1/export-xml',
            json={'segments': [{'start': 1, 'end': 4}, {'start': 8, 'end': 12}], 'ratio': '9:16', 'fps': 30},
        )
        assert timeline.status_code == 200, timeline.text
        assert timeline.text.count('<asset-clip ') == 2


def test_web_studio_rewrites_proxy_local_api():
    config = Path('web/next.config.ts').read_text(encoding='utf-8')
    assert "process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000'" in config
    for source in ("'/auth/:path*'", "'/projects'", "'/projects/:path*'", "'/api/:path*'", "'/health'", "'/publishing'", "'/publishing/:path*'"):
        assert source in config
    studio_page = Path('web/app/studio/page.tsx').read_text(encoding='utf-8')
    assert '@studio/App' in studio_page
    assert Path('desktop/src/renderer/src/App.tsx').is_file()
    assert Path('desktop/src/renderer/src/lib/pending.ts').is_file()
    home = Path('web/app/page.tsx').read_text(encoding='utf-8')
    assert 'HeroImport' in home
    assert 'StickyImportBar' not in home
    assert 'PlatformMarquee' in home
