"""Local-only browser companion security and real CPU edit tests (no external traffic)."""
from contextlib import closing
import subprocess
import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from clipper import api, auth, ingestion, media_env
from clipper.local_browser import LoopbackBrowserStudio

HOST='http://127.0.0.1:17845'
ORIGIN={'Origin':HOST,'Sec-Fetch-Site':'same-origin'}

@pytest.fixture
def local(tmp_path,monkeypatch):
    data=tmp_path/'data';data.mkdir()
    assets=tmp_path/'renderer';assets.mkdir()
    (assets/'local-browser.html').write_text('<html><title>Synthetic browser page</title></html>')
    (assets/'assets').mkdir()
    (assets/'assets'/'shell.js').write_text('/* synthetic static fixture */')
    (assets/'private.txt').write_text('never public')
    monkeypatch.setattr(api,'ROOT',data)
    monkeypatch.setenv('CLIPPER_DATA',str(data))
    monkeypatch.setenv('CLIPPER_FREE_MODE','1')
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT','0')
    monkeypatch.setenv('CLIPPER_COOKIE_SECURE','0')
    monkeypatch.setattr(api.pool,'submit',lambda f,*a,**k:f(*a,**k))
    monkeypatch.setattr(ingestion,'download_remote_media',lambda *a,**k:pytest.fail('network import disabled'))
    monkeypatch.setattr(ingestion,'transcribe_video',lambda *a,**k:pytest.fail('manual browser import must not load a model'))
    auth.auth_rate_limiter.reset()
    snapshot=list(api.app.router.routes)
    guarded=LoopbackBrowserStudio(api.app,assets,17845)
    def client(**kw):
        return TestClient(guarded,base_url=HOST,client=kw.pop('peer',('127.0.0.1',50001)),**kw)
    try: yield data,client
    finally:
        api.app.router.routes[:]=snapshot

def login(client,email):
    body={'email':email,'password':'DisposableBrowserPass123!'}
    assert client.post('/auth/register',json=body,headers=ORIGIN).status_code==201
    r=client.post('/auth/login',json=body,headers=ORIGIN)
    assert r.status_code==200,r.text
    assert 'HttpOnly' in r.headers['set-cookie'] and 'SameSite=Strict' in r.headers['set-cookie']
    return r.json()

def test_browser_guard_and_auth(local,monkeypatch):
    data,client=local
    c=client()
    assert c.get('/local-studio/',headers={'Host':'evil.example'}).status_code==403
    assert client(peer=('192.168.10.1',6001)).get('/local-studio/').status_code==403
    for headers in ({'Origin':'https://evil.example'},{'Origin':'null'},{'Origin':'http://127.0.0.1:9999'},
                    {'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-site'},{'X-Forwarded-For':'1.1.1.1'}):
        assert c.get('/projects',headers=headers).status_code==403
    assert c.get('/projects').status_code==401
    assert c.post('/auth/login',json={'email':'user@test.invalid','password':'wrong'}).status_code==403
    assert c.get('/projects',headers={'Authorization':'Bearer meaningless'}).status_code==403
    assert c.get('/projects',headers={'X-Clipper-Upload-Token':'irrelevant'}).status_code==403
    page=c.get('/local-studio/')
    assert page.status_code==200 and 'Synthetic browser page' in page.text
    assert "connect-src 'self'" in page.headers['Content-Security-Policy']
    assert page.headers['cache-control']=='private, no-store'
    assert c.get('/local-studio/assets/shell.js').status_code==200
    assert c.get('/local-studio/private.txt').status_code==404
    assert c.get('/local-studio/assets/%2e%2e/private.txt').status_code==404
    login(c,'first@example.invalid')
    token=c.cookies.get('clipper_session')
    assert token
    for method,route in [('GET','/api/native/ai-settings'),('POST','/auth/upload-token'),
          ('POST','/api/billing/checkout'),('POST','/projects/import-url'),('GET','/publishing'),
          ('POST','/mcp'),('POST','/api/keys'),('GET','/api/video-search'),
          ('GET','/api/native/cloud-ai/status'),('POST','/api/native/cloud-ai/keys'),
          ('GET','/%61pi/native/cloud-ai/status'),('POST','/api/native/cloud-ai%2fkeys'),
          ('GET','/api/native/cloud-ai/status/extra'),('GET','/local-studio/assets/%2e%2e/%2e%2e/api/native/cloud-ai/status')]:
        assert c.request(method,route,headers=ORIGIN).status_code==404,route
    # Native Electron can still use its existing API paths when it supplies
    # its protected custom-scheme origin; web scripts cannot set this origin.
    assert c.get('/projects',headers={'Origin':'app://clipper'}).status_code==200
    monkeypatch.setattr(media_env,'capabilities',lambda:pytest.fail('Browser must not probe unrelated AI models/providers'))
    monkeypatch.setattr(media_env,'find_binary',lambda name:name)
    monkeypatch.setattr(media_env,'_probe_opencv',lambda:{'available':True,'token':'secret'})
    monkeypatch.setattr(media_env,'_timeline_media_ready',lambda:True)
    from types import SimpleNamespace
    monkeypatch.setattr(subprocess,'run',lambda *a,**k:SimpleNamespace(stdout=' ass Render ASS subtitles'))
    feature=c.get('/api/capabilities',headers=ORIGIN)
    assert feature.status_code==200 and 'secret' not in feature.text
    assert feature.json()['features']['url_import'] is False
    assert feature.json()['features']['timeline_media'] is True
    assert c.post('/auth/logout',headers=ORIGIN).status_code==200
    assert c.get('/projects',headers={'Cookie':'clipper_session='+token}).status_code==401

def test_local_upload_and_real_edit_are_owner_scoped(local,tmp_path):
    data,client_maker=local
    ff=media_env.find_binary('ffmpeg')
    if not ff or not media_env.find_binary('ffprobe'):
        pytest.skip('local FFmpeg required')
    source=tmp_path/'synthetic.mp4'
    subprocess.run([ff,'-v','error','-y','-f','lavfi','-i','testsrc2=s=320x240:r=24:d=1.5',
                    '-f','lavfi','-i','anullsrc=r=16000:cl=mono','-c:v','libx264','-threads','2',
                    '-c:a','aac','-shortest',str(source)],check=True,timeout=45)
    c=client_maker();other=client_maker()
    login(c,'editor@example.invalid');login(other,'other@example.invalid')
    original=source.read_bytes()
    # URL is not accepted as a standalone source, and extra URL form data is
    # never passed into the authorized local-file-only purchase-free pipeline.
    assert c.post('/local-studio/upload',data={'url':'https://invalid.example/watch'},headers=ORIGIN).status_code==422
    r=c.post('/local-studio/upload',files={'video':('synthetic.mp4',original,'video/mp4')},
             data={'url':'https://invalid.example/watch','auto_edit':'true'},headers=ORIGIN)
    assert r.status_code==202,r.text
    pid=r.json()['id']
    assert c.get('/projects/'+pid).json()['status']=='complete'
    p=data/pid
    assert (p/'source.mp4').read_bytes()==original
    req=json.loads((p/'request.json').read_text())
    assert req['manual_import_only'] is True and not req['source_url'] and not req['auto_edit']
    clips=c.get('/projects/'+pid+'/clips').json()
    assert len(clips)==1 and clips[0]['words']==[] and clips[0]['caption_mode']=='source'
    clip=f'/projects/{pid}/clips/1'
    assert other.get(clip+'/download').status_code==404
    spec={'start':0,'end':1,'ratio':'9:16','resolution':'720p','fps':24,'encoder':'libx264','caption_mode':'source','reframe':{'mode':'fit'}}
    assert other.post(clip+'/edits',json=spec,headers=ORIGIN).status_code==404
    rev=c.post(clip+'/edits',json=spec,headers=ORIGIN)
    assert rev.status_code==200,rev.text
    url=rev.json()['download']; saved=p/('edit-'+rev.json()['revision']+'.mp4')
    assert c.get(url).content==saved.read_bytes()
    probe=media_env.probe_media(saved)
    assert probe['valid'] and (probe['width'],probe['height'])==(720,1280)
    media=c.get(url,headers={'Range':'bytes=0-63'})
    assert media.status_code==206 and 'no-store' in media.headers['cache-control']
    assert other.get(url).status_code==404
    assert c.post('/auth/logout',headers=ORIGIN).status_code==200
    assert c.get(url).status_code==401
