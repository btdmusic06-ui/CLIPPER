"""Creative Studio: real CPU exports, secure project isolation and Editor handoff."""
from __future__ import annotations

import io
import json
import sqlite3
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageChops, ImageDraw

from clipper import api, auth, creative_video, media_env


BASE = '/api/creative/video/projects'


@pytest.fixture
def env(tmp_path, monkeypatch):
    root = tmp_path / 'data'
    root.mkdir()
    monkeypatch.setattr(api, 'ROOT', root)
    monkeypatch.setenv('CLIPPER_DATA', str(root))
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT', '0')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE', '0')
    monkeypatch.setenv('CLIPPER_REQUIRE_GATEWAY_HMAC', '0')
    monkeypatch.setenv('CLIPPER_WATERMARK', '0')
    auth.auth_rate_limiter.reset()
    return root


def register(email):
    client = TestClient(api.app)
    credentials = {'email': email, 'password': 'PhotoTesterPass123!', 'display_name': 'Synthetic Creative QA'}
    r = client.post('/auth/register', json=credentials)
    assert r.status_code == 201, r.text
    r = client.post('/auth/login', json=credentials)
    assert r.status_code == 200, r.text
    return client, r.json()


def png(color, pattern=False, size=(240, 160)):
    im = Image.new('RGB', size, color)
    if pattern:
        d = ImageDraw.Draw(im)
        d.rectangle((15, 25, 45, 80), fill=(240, 240, 240))
        d.ellipse((140, 50, 200, 110), fill=(12, 12, 12))
    out = io.BytesIO()
    im.save(out, format='PNG')
    return out.getvalue()


def submit(client, **opts):
    uploads = [('files', ('page-1.png', png((220, 30, 20), pattern=True), 'image/png')),
               ('files', ('page-2.png', png((15, 35, 220), pattern=True), 'image/png'))]
    return client.post(BASE, files=uploads, data={'seconds_per_photo':'1.5', **opts})


def await_job(client, job_id, timeout=100):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        r = client.get(f'{BASE}/{job_id}')
        assert r.status_code == 200, r.text
        last = r.json()
        if last['status'] in ('complete', 'failed'):
            assert last['status'] == 'complete', last
            return last
        time.sleep(0.1)
    raise AssertionError(f'Export failed to complete: {last}')


def frame(path, sec):
    raw = subprocess.check_output(
        [media_env.ffmpeg_bin(), '-v', 'error', '-threads', '1', '-ss', str(sec),
         '-i', str(path), '-frames:v', '1', '-vf', 'scale=240:160',
         '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'],
        timeout=30,
    )
    return Image.open(io.BytesIO(raw)).convert('RGB')


def test_auth_owner_namespace_and_invalid_uploads(env, monkeypatch):
    anonymous = TestClient(api.app)
    assert anonymous.get('/api/creative/video/status').status_code == 401
    assert anonymous.get(BASE).status_code == 401
    assert anonymous.get(f'{BASE}/{"f"*32}').status_code == 401
    assert anonymous.post(f'{BASE}/{"f"*32}/open-in-editor').status_code == 401
    assert anonymous.delete(f'{BASE}/{"f"*32}').status_code == 401
    assert anonymous.post(BASE, files={'files': ('a.png', png((0,0,0)), 'image/png')}).status_code == 401
    alice, ai = register('creative-a@example.com')
    bob, bi = register('creative-b@example.com')
    assert ai['creative_owner_id'] != bi['creative_owner_id']
    assert len(ai['creative_owner_id']) == 64
    assert alice.get('/auth/me').json()['creative_owner_id'] == ai['creative_owner_id']
    with sqlite3.connect(env / 'jobs.db') as c:
        account_id = c.execute('SELECT id FROM accounts WHERE email=?', ('creative-a@example.com',)).fetchone()[0]
        assert ai['creative_owner_id'] != account_id
        assert ai['creative_owner_id'] == creative_video.workspace_owner_id(account_id)
    status = alice.get('/api/creative/video/status').json()
    assert {'id':'4:5','width':1080,'height':1350} in status['aspect_ratios']
    assert status['available'] and status['max_files'] == 10 and status['max_total_bytes'] == 30 * 1024**2
    for data in ({'aspect_ratio':'21:9'}, {'motion':'fake_ai'}, {'transition':'magic'}, {'fit':'unknown'},
                 {'seconds_per_photo':'nan'}, {'seconds_per_photo':'inf'}, {'seconds_per_photo':'7'}):
        r = submit(alice, **data)
        assert r.status_code == 422, r.text
    r = alice.post(BASE, files={'files':('looks-fine.png', b'not actually a photo', 'image/png')})
    assert r.status_code == 422
    r = alice.post(BASE, files=[('files',(f'{i}.png', png((1,2,3)), 'image/png')) for i in range(11)])
    assert r.status_code == 422
    r = alice.post(BASE, files={'files':('oversize.png', png((1,2,3), size=(4097,2)), 'image/png')})
    assert r.status_code == 422
    multi = io.BytesIO()
    Image.new('RGB',(16,16)).save(multi, format='WEBP', save_all=True,
        append_images=[Image.new('RGB',(16,16),(255,255,255))], duration=100, loop=0)
    assert alice.post(BASE, files={'files':('animated.webp', multi.getvalue(), 'image/webp')}).status_code == 422
    # Lower caps for tests so a real multipart upload exercises each check without large fixture files.
    monkeypatch.setattr(creative_video,'MAX_FILE_BYTES',30)
    assert alice.post(BASE, files={'files':('large.png', png((0,0,0)), 'image/png')}).status_code == 413
    monkeypatch.setattr(creative_video,'MAX_FILE_BYTES',8*1024**2)
    monkeypatch.setattr(creative_video,'MAX_TOTAL_BYTES', len(png((1,2,3),True))+1)
    assert submit(alice).status_code == 413
    assert alice.get(BASE).json() == {'projects':[]}
    monkeypatch.setattr(creative_video, 'MAX_REQUEST_BYTES', 300)
    assert submit(alice).status_code == 413
    assert alice.get(BASE).json() == {'projects':[]}


@pytest.mark.parametrize('ratio,fit,motion,transition,dimensions,expected', [
    ('9:16','cover','zoom_in','crossfade',(1080,1920),2.7),
    ('1:1','contain','pan_left','cut',(1080,1080),3.0),
    ('4:5','contain','pan_right','crossfade',(1080,1350),2.7),
    ('16:9','cover','zoom_out','crossfade',(1920,1080),2.7),
])
def test_real_export_and_isolation(env, ratio, fit, motion, transition, dimensions, expected):
    alice, account = register('first@example.com')
    bob, _ = register('second@example.com')
    submitted = submit(alice, aspect_ratio=ratio, fit=fit, motion=motion, transition=transition)
    assert submitted.status_code == 202, submitted.text
    job_id = submitted.json()['id']
    url = f'{BASE}/{job_id}'
    assert bob.get(url).status_code == 404
    assert bob.get(f'{url}/media').status_code == 404
    assert bob.post(f'{url}/open-in-editor').status_code == 404
    assert bob.delete(url).status_code == 404
    result = await_job(alice, job_id)
    assert result['progress_pct'] == 100
    assert (result['width'], result['height']) == dimensions
    assert abs(result['duration_s']-expected) < 0.07
    assert alice.get(BASE).json()['projects'][0]['id'] == job_id
    assert bob.get(BASE).json()['projects'] == []
    r = alice.get(result['output_url'])
    assert r.status_code == 200 and r.headers['content-type'] == 'video/mp4'
    assert r.headers['cache-control'] == 'private, no-store'
    assert 'attachment' in alice.get(result['output_url']+'&download=1').headers['content-disposition']
    assert alice.get(result['poster_url']).headers['content-type'] == 'image/jpeg'
    output = env/'creative-video'/job_id/'output.mp4'
    probe = media_env.probe_media(output)
    assert probe['video_codec'] == 'h264' and probe['fps'] == 30 and probe['has_audio'] is False
    assert (probe['width'],probe['height']) == dimensions
    assert abs(probe['duration']-expected) < 0.07
    subprocess.run([media_env.ffmpeg_bin(),'-v','error','-threads','1','-i',str(output),'-f','null','NUL' if __import__('os').name=='nt' else '/dev/null'],
                   check=True,timeout=60)
    # First/last scenes preserve the uploaded page order; image motion is real.
    a,b = frame(output,0.12), frame(output,expected-0.18)
    pix_a,pix_b = a.getpixel((120,80)), b.getpixel((120,80))
    assert pix_a[0] > pix_a[2]+70 and pix_b[2] > pix_b[0]+70, (pix_a,pix_b)
    assert ImageChops.difference(a, frame(output,0.95)).getbbox() is not None
    if transition == 'crossfade':
        mid = frame(output,1.35).getpixel((120,80))
        assert mid[0]>50 and mid[2]>50, mid

    handoff = alice.post(f'{url}/open-in-editor')
    assert handoff.status_code == 200, handoff.text
    reusable = alice.post(f'{url}/open-in-editor').json()
    assert reusable['reused'] and reusable['project_id'] == handoff.json()['project_id']
    pid = reusable['project_id']
    assert alice.get(f'/projects/{pid}').json()['status'] == 'complete'
    clips = alice.get(f'/projects/{pid}/clips').json()
    assert len(clips) == 1
    assert clips[0]['scoring_mode'] == 'creative_photo_video'
    assert clips[0]['score_label'] == 'Not scored' and clips[0]['score_is_estimate'] is False
    assert all(field not in clips[0] for field in ('score', 'rank', 'subscores', 'hook_window'))
    assert bob.get(f'/projects/{pid}').status_code == 404
    assert (env/pid/'source.mp4').is_file()
    assert (env/pid/'clip-1.mp4').is_file()
    assert alice.get('/auth/me').json()['used'] == account['used']
    assert alice.delete(url).status_code == 200
    assert alice.get(url).status_code == 404
    assert (env/pid/'source.mp4').is_file()  # Independent saved editor project is preserved.


def test_direct_upload_and_watermark_editor_source(env, monkeypatch):
    monkeypatch.setenv('CLIPPER_WATERMARK','1')
    alice,_ = register('mark@example.com')
    token = alice.post('/auth/upload-token').json()['token']
    token_client = TestClient(api.app)
    headers={'X-Clipper-Upload-Token':token}
    r=token_client.post(BASE, headers=headers,
        files={'files':('page.png',png((30,150,180),True),'image/png')},
        data={'aspect_ratio':'1:1','motion':'none','fit':'cover','transition':'cut','seconds_per_photo':'1'})
    assert r.status_code == 202, r.text
    jid=r.json()['id']
    assert token_client.post(f'{BASE}/{jid}/open-in-editor',headers=headers).status_code==403
    result=await_job(alice,jid)
    folder=env/'creative-video'/jid
    assert (folder/'clean.mp4').read_bytes() != (folder/'output.mp4').read_bytes()
    pid=alice.post(f'{BASE}/{jid}/open-in-editor').json()['project_id']
    assert (env/pid/'source.mp4').read_bytes() == (folder/'clean.mp4').read_bytes()
    assert (env/pid/'clip-1.mp4').read_bytes() == (folder/'output.mp4').read_bytes()


def test_single_active_and_restart_recovery(env, monkeypatch):
    alice,_=register('queue@example.com')
    monkeypatch.setattr(creative_video._POOL,'submit',lambda *args,**kw: None)
    a=submit(alice)
    assert a.status_code == 202
    jid=a.json()['id']
    assert alice.get(f'{BASE}/{jid}').json()['status']=='queued'
    assert submit(alice).status_code==429
    assert alice.get(f'{BASE}/{jid}/media').status_code==409
    assert alice.delete(f'{BASE}/{jid}').status_code==409
    creative_video._RECOVERED_DBS.discard(str((env/'jobs.db').resolve()))
    result=alice.get(f'{BASE}/{jid}').json()
    assert result['status']=='failed' and 'restart' in result['error']
    assert alice.delete(f'{BASE}/{jid}').status_code==200


def test_owner_purge_and_retention(env, monkeypatch):
    alice,_ = register('expiry-a@example.com')
    bob,_ = register('expiry-b@example.com')
    monkeypatch.setattr(creative_video._POOL, 'submit', lambda *args, **kw: None)
    a = submit(alice).json()['id']
    b = submit(bob).json()['id']
    body = {'password': 'PhotoTesterPass123!'}
    # Do not let deletion race an active writer.
    r = alice.request('DELETE', '/api/account', json=body)
    assert r.status_code == 409 and 'export' in r.json()['detail']
    assert (env/'creative-video'/a).exists()
    assert (env/'creative-video'/b).exists()
    with sqlite3.connect(env/'jobs.db') as c:
        c.execute("UPDATE creative_photo_jobs SET status='failed' WHERE id=?", (a,))
        c.execute("UPDATE creative_photo_jobs SET status='failed',updated_at=? WHERE id=?", (time.time()-91*86400,b))
    # Retention affects only expired finished projects, not fresh or another owner.
    assert creative_video.cleanup_expired(env/'jobs.db',env,default_days=90)==1
    assert (env/'creative-video'/a).exists() and not (env/'creative-video'/b).exists()
    new_b=submit(bob).json()['id']
    assert (env/'creative-video'/new_b).exists()
    # Isolated synthetic account deletion; never call a social/cloud service in this test.
    monkeypatch.setattr(api.social,'forget_owner',lambda *args,**kw: None)
    monkeypatch.setattr(api.storage,'delete_user_objects',lambda *args,**kw: None)
    r=alice.request('DELETE','/api/account',json=body)
    assert r.status_code==200,r.text
    assert not (env/'creative-video'/a).exists()
    assert (env/'creative-video'/new_b).exists()
    assert bob.get(BASE).json()['projects'][0]['id']==new_b
    assert alice.get(BASE).status_code==401


def test_chunked_body_cap_without_content_length(monkeypatch):
    import asyncio
    monkeypatch.setattr(creative_video,'MAX_REQUEST_BYTES',8)
    calls=[]
    async def fake_app(scope,receive,send):
        calls.append('inner')
    async def run():
        packets=iter([
            {'type':'http.request','body':b'12345','more_body':True},
            {'type':'http.request','body':b'67890','more_body':False},
        ])
        outputs=[]
        async def receive():
            return next(packets)
        async def send(value):
            outputs.append(value)
        await creative_video.UploadBodyLimit(fake_app)(
            {'type':'http','method':'POST','path':BASE,'headers':[]},
            receive,send)
        return outputs
    outputs=asyncio.run(run())
    assert outputs[0]['status']==413
    assert not calls


def test_ten_scene_crossfade(env):
    alice,_=register('ten-pages@example.com')
    uploads=[('files',(f'page-{i}.png',png(((i*25)%255,100,(255-i*23)%255),True),'image/png'))
             for i in range(10)]
    r=alice.post(BASE,files=uploads,data={
        'aspect_ratio':'9:16','motion':'pan_right','transition':'crossfade',
        'fit':'contain','seconds_per_photo':'1'})
    assert r.status_code==202,r.text
    result=await_job(alice,r.json()['id'],timeout=120)
    assert result['image_count']==10
    assert abs(result['duration_s']-7.3)<0.07
    assert (result['width'],result['height'])==(1080,1920)
    output=env/'creative-video'/result['id']/'output.mp4'
    subprocess.run([media_env.ffmpeg_bin(),'-v','error','-threads','1','-i',str(output),'-f','null','NUL' if __import__('os').name=='nt' else '/dev/null'],
                   check=True,timeout=60)
