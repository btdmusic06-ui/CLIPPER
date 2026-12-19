import json
import os
import subprocess
import tempfile
import time
from pathlib import Path


def test_api_upload_process_edit_download():
    with tempfile.TemporaryDirectory() as d:
        os.environ['CLIPPER_DATA'] = d
        from clipper import api
        api.ROOT = Path(d)
        from fastapi.testclient import TestClient

        c = TestClient(api.app)
        assert c.get('/health').status_code == 200
        assert c.get('/projects/missing').status_code == 401
        r = c.post('/auth/register', json={'email': 'api@example.com', 'password': 'long-password-123'})
        assert r.status_code == 201, r.text
        r = c.post('/auth/login', json={'email': 'api@example.com', 'password': 'long-password-123'})
        assert r.status_code == 200, r.text
        assert 'clipper_session' in c.cookies
        assert c.get('/projects/missing').status_code == 404
        assert c.post('/projects', files={'video': ('x.mp4', b'x')}, data={'transcript': 'bad'}).status_code == 422
        p = Path(d) / 'test.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=320x180:r=10', '-t', '16', '-c:v', 'libx264', str(p)],
            check=True,
        )
        words = [{'start': 0, 'end': 8, 'text': 'How to begin'}, {'start': 8, 'end': 15, 'text': 'Finish.'}]
        with p.open('rb') as f:
            r = c.post('/projects', files={'video': ('test.mp4', f)}, data={'transcript': json.dumps(words), 'query': 'begin'})
        assert r.status_code == 202
        id = r.json()['id']
        s = None
        for _ in range(120):
            s = c.get('/projects/' + id).json()['status']
            if s in ('complete', 'failed'):
                break
            time.sleep(0.5)
        assert s == 'complete', s
        assert len(c.get('/projects/' + id + '/clips').json()) == 1
        assert c.get('/projects/' + id + '/clips/1/download').status_code == 200

        base = f'/projects/{id}/clips/1/edits'
        assert c.post(base, json={'start': -1, 'end': 5}).status_code == 422
        r = c.post(base, json={'start': 1, 'end': 4, 'ratio': '1:1', 'words': ['Edited', 'Finish.']})
        assert r.status_code == 200, r.text
        assert c.get(r.json()['download']).status_code == 200
        rev = r.json()['revision']
        output = Path(d) / id / f'edit-{rev}.mp4'
        dims = subprocess.check_output(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(output)],
            text=True,
        ).strip()
        assert dims == '1080,1080', dims
