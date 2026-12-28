"""Original synthetic local-media proof: no downloads, models or personal files."""
import hashlib
import io
import json
import subprocess
import uuid
from contextlib import closing

import numpy as np
import pytest
from PIL import Image, ImageDraw
from fastapi.testclient import TestClient
from pydantic import ValidationError

from clipper import accounts, api, auth, editor, gaming_split, media_env, vision
from clipper.local_browser import LoopbackBrowserStudio


LAYOUT = {
    'facecam': {'x': .05, 'y': .10, 'w': .30, 'h': .40},
    'gameplay': {'x': .45, 'y': .20, 'w': .50, 'h': .60},
    'facecam_share': .35,
}


def test_only_finite_disjoint_normalized_rectangles_and_portrait():
    a = gaming_split.GamingSplit(**LAYOUT)
    expected, split = vision.build_reframe_filter(480, 270, 1080, 1920, {'mode':'gaming_split','gaming':LAYOUT})
    assert split and expected == gaming_split.filter_graph(a,1080,1920)
    assert 'vstack=inputs=2' in expected and 'scale=1080:672:' in expected and 'scale=1080:1248:' in expected
    for changes in (
        {'facecam_share':.9}, {'facecam_share':float('nan')},
        {'facecam':{**LAYOUT['facecam'],'x':-.1}},
        {'gameplay':{**LAYOUT['gameplay'],'w':.9}},
        {'facecam':LAYOUT['gameplay']},
        {'facecam':{**LAYOUT['facecam'],'x':'0;evil'}},
        {'facecam':{**LAYOUT['facecam'],'w':.01}},
        {'facecam':{**LAYOUT['facecam'],'path':'other.mp4'}},
    ):
        with pytest.raises(ValidationError):
            gaming_split.GamingSplit(**{**LAYOUT,**changes})
    with pytest.raises(ValidationError):
        vision.ReframeOptions(mode='gaming_split')
    with pytest.raises(ValidationError):
        vision.ReframeOptions(mode='gaming_split',require_detected=True,gaming=a)
    with pytest.raises(ValueError):
        vision.build_reframe_filter(480,270,1920,1080,{'mode':'gaming_split','gaming':LAYOUT})
    # Backwards compatibility: default and automatic portrait modes remain.
    assert not vision.build_reframe_filter(480,270,1080,1920,{'mode':'manual'})[1]


def test_preview_global_slot_and_per_owner_limit(monkeypatch):
    monkeypatch.setattr(gaming_split,'_FRAME_HITS',{})
    monkeypatch.setattr(gaming_split,'_FRAME_LIMIT',2)
    with gaming_split.preview_slot('one'):
        with pytest.raises(gaming_split.PreviewBusy):
            with gaming_split.preview_slot('two'):
                pytest.fail('A second decoder must not start')
    with gaming_split.preview_slot('one'):
        pass
    with pytest.raises(gaming_split.PreviewBusy) as err:
        with gaming_split.preview_slot('one'):
            pytest.fail('Per-owner limit bypass')
    assert err.value.retry_after > 0
    with gaming_split.preview_slot('two'):
        pass


def test_native_and_browser_preview_real_export_ownership_clock_and_audio(tmp_path, monkeypatch):
    ff = media_env.find_binary('ffmpeg')
    if not ff or not media_env.find_binary('ffprobe'):
        pytest.skip('local FFmpeg and ffprobe needed')
    monkeypatch.setattr(api,'ROOT',tmp_path)
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','1')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS','0')
    monkeypatch.setenv('CLIPPER_ALLOW_PUBLIC_SIGNUP','1')
    monkeypatch.setenv('CLIPPER_REQUIRE_GATEWAY_HMAC','0')
    monkeypatch.setattr(gaming_split,'_FRAME_HITS',{})
    monkeypatch.setattr(editor,'analyze_video_tracking',lambda *a,**k:pytest.fail('Manual gaming layout must not run a face detector'))
    monkeypatch.setattr(media_env,'capabilities',lambda *a,**k: {'opencv':{'available':False}})
    auth.auth_rate_limiter.reset()
    native_headers={'origin':'app://clipper'}
    def client(app=api.app, headers=native_headers, cookies=None):
        return TestClient(app,base_url='http://127.0.0.1:8123',client=('127.0.0.1',50000),headers=headers,cookies=cookies)
    def login(email):
        c=client()
        body={'email':email,'password':'SyntheticTest000!'}
        assert c.post('/auth/register',json=body).status_code==201
        assert c.post('/auth/login',json=body).status_code==200
        with closing(accounts.connect(tmp_path/'jobs.db')) as db:
            return c,db.execute('SELECT id FROM accounts WHERE email=?',(email,)).fetchone()['id']
    owner,owner_id=login('gaming-owner@example.com')
    other,_=login('gaming-other@example.com')
    pid=uuid.uuid4().hex; directory=tmp_path/pid; directory.mkdir()
    with closing(api.db()) as db,db:
        db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)',(pid,'complete',None,owner_id))
    # No protected media/audio: original synthetic color regions and pink noise.
    frame=Image.new('RGB',(480,270),(18,28,185))
    draw=ImageDraw.Draw(frame)
    draw.rectangle((24,27,167,134),fill=(220,25,25))
    draw.rectangle((216,54,455,215),fill=(20,195,40))
    draw.rectangle((24,27,38,134),fill=(240,205,20))
    draw.rectangle((432,54,455,215),fill=(15,210,220))
    outside=Image.new('RGB',frame.size,(220,20,220)).tobytes()
    # Clip is exactly .5..2.5; magenta frames exist only outside the authorized clip.
    data=b''.join(frame.tobytes() if 4<=i<20 else outside for i in range(24))
    src=directory/'source.mp4'
    subprocess.run([ff,'-v','error','-y','-threads','1','-f','rawvideo','-pix_fmt','rgb24','-s','480x270','-r','8','-i','pipe:0',
                    '-f','lavfi','-i','anoisesrc=color=pink:amplitude=0.2:r=48000:d=3:seed=9',
                    '-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-shortest',str(src)],
                   input=data,check=True,timeout=45)
    source_hash=hashlib.sha256(src.read_bytes()).digest()
    original={'start':.5,'end':2.5,'words':[{'text':'Fixture','start':1.0,'end':1.5}],
              'caption_mode':'generate','source_has_captions':False}
    manifest=directory/'manifest.json'
    manifest.write_text(json.dumps([original]))
    path=f'/projects/{pid}/clips/1/gaming-frame'
    post=f'/projects/{pid}/clips/1/edits'
    def read_image(response):
        assert response.status_code==200,response.text[:300] if response.headers.get('content-type','').startswith('application/json') else response.status_code
        assert 'no-store' in response.headers['cache-control']
        assert response.headers['content-type'].startswith('image/png')
        assert len(response.content)<gaming_split.MAX_PREVIEW_BYTES
        return Image.open(io.BytesIO(response.content)).convert('RGB')
    assert client().get(path).status_code==401
    assert other.get(path).status_code==404
    assert owner.get(path,headers={'origin':'https://external.invalid'}).status_code==403
    assert owner.get(path,headers={'x-forwarded-host':'external.invalid'}).status_code==403
    assert owner.post(path,json={}).status_code==405
    assert owner.get(path,params={'offset':2}).status_code==422
    # At .01 before clip end the next actual frame is outside the clip (magenta).
    # The endpoint must fail rather than rebase that unauthorized frame to zero.
    assert owner.get(path,params={'offset':1.99}).status_code==503
    assert owner.get(path,params={'offset':1.99,'layout':json.dumps(LAYOUT)}).status_code==503
    assert owner.get(path,params={'offset':-1}).status_code==422
    assert owner.get(path+'?offset=0&offset=1').status_code==422
    assert owner.get(path,params={'path':'unrelated.mp4'}).status_code==422
    assert owner.get(path,params={'layout':json.dumps({**LAYOUT,'facecam':LAYOUT['gameplay']})}).status_code==422
    assert owner.get(path,params={'layout':'x'*513}).status_code==422
    with gaming_split.preview_slot('in-flight'):
        assert owner.get(path).status_code==429
    raw_response=owner.get(path,params={'offset':.7})
    raw=read_image(raw_response)
    assert raw.width<=960 and raw.height<=960 and raw.width>raw.height
    assert raw.getpixel((raw.width*2//10,raw.height*3//10))[0]>150
    assert raw.getpixel((raw.width*7//10,raw.height*5//10))[1]>140
    proof_response=owner.get(path,params={'offset':.7,'layout':json.dumps(LAYOUT)})
    proof=read_image(proof_response)
    assert proof.size==(360,640)
    assert proof.getpixel((180,112))[0]>160
    assert proof.getpixel((180,432))[1]>140
    # Letterbox, not another crop or stretched picture.
    assert max(proof.getpixel((180,240)))<25
    (tmp_path/'raw-proof.png').write_bytes(raw_response.content)
    (tmp_path/'layout-proof.png').write_bytes(proof_response.content)
    alternate=read_image(owner.get(path,params={'offset':.7,'layout':json.dumps({**LAYOUT,'facecam_share':.55})}))
    assert alternate.getpixel((180,176))[0]>160 and alternate.getpixel((180,496))[1]>140
    assert max(alternate.getpixel((180,340)))<25 and proof.getpixel((180,340))[1]>140
    # Browser runs through the actual restricted loopback middleware.
    static=tmp_path/'browser';static.mkdir();(static/'local-browser.html').write_text('<html>fixture</html>')
    browser=client(LoopbackBrowserStudio(api.app,static,8123),headers={'sec-fetch-site':'same-origin'},cookies=owner.cookies)
    assert read_image(browser.get(path,params={'offset':.7,'layout':json.dumps(LAYOUT)})).tobytes()==proof.tobytes()
    assert browser.get(path,headers={'origin':'https://external.invalid'}).status_code==403
    assert browser.get(path,headers={'sec-fetch-site':'cross-site'}).status_code==403
    assert browser.get(path,headers={'host':'outside.invalid'}).status_code==403
    # Export validates and serializes the exact same independent regions.
    body={'start':1.0,'end':2.0,'ratio':'9:16','resolution':'1080p','caption_mode':'generate',
          'encoder':'libx264','reframe':{'mode':'gaming_split','gaming':LAYOUT}}
    assert other.post(post,json=body).status_code==404
    assert owner.post(post,json={**body,'ratio':'16:9'}).status_code==422
    assert owner.post(post,json={**body,'audio':{}}).status_code==422
    assert owner.post(post,json=body,headers={'origin':'https://external.invalid'}).status_code==403
    response=owner.post(post,json=body)
    assert response.status_code==200,response.text
    result=response.json(); saved=directory/f"edit-{result['revision']}.mp4"
    assert owner.get(result['download']).content==saved.read_bytes()
    assert other.get(result['download']).status_code==404
    assert client().get(result['download']).status_code==401
    stored=json.loads(saved.with_suffix('.json').read_text())
    assert stored['reframe']['gaming']==LAYOUT
    assert stored['editor_draft']['reframe']['gaming']==LAYOUT
    assert stored['caption_mode']=='generate'
    assert any('Fixture' in seg['text'] for seg in stored['caption_output'])
    assert 'Fixture' in owner.get(f"/projects/{pid}/edits/{result['revision']}/captions.srt").text
    probe=media_env.probe_media(saved)
    assert (probe['width'],probe['height'])==(1080,1920) and probe['video_codec']=='h264'
    assert probe['has_audio'] and probe['duration']==pytest.approx(1.0,abs=.13)
    # Decode the exported frame at .2 (original clip time 1.2) and compare
    # actual region/letterbox positions to the real FFmpeg preview.
    png=subprocess.check_output([ff,'-v','error','-ss','0.2','-i',str(saved),'-frames:v','1',
          '-vf','scale=360:640:flags=lanczos','-c:v','png','-f','image2pipe','pipe:1'],timeout=25)
    (tmp_path/'export-frame.png').write_bytes(png)
    actual=Image.open(io.BytesIO(png)).convert('RGB')
    for xy in ((180,112),(180,432),(180,240),(180,300),(80,112),(320,432)):
        a=np.array(actual.getpixel(xy),dtype=float); b=np.array(proof.getpixel(xy),dtype=float)
        assert np.max(np.abs(a-b))<25,(xy,a,b)
    # Preserve the non-musical original audio instead of adding or substituting a track.
    def pcm(file,start):
        return np.frombuffer(subprocess.check_output([ff,'-v','error','-ss',str(start),'-i',str(file),'-t','1',
            '-map','0:a:0','-ac','1','-ar','16000','-c:a','pcm_f32le','-f','f32le','pipe:1'],timeout=20),dtype='<f4')
    source_audio, rendered_audio=pcm(src,1),pcm(saved,0)
    assert np.std(rendered_audio)>.005 and len(rendered_audio)>14000
    match=max(float(np.corrcoef(source_audio[500:14000],rendered_audio[500+offset:14000+offset])[0,1])
              for offset in range(-96,97))
    assert match>.75,match
    # A non-frame-aligned export near the authorized end must also exclude the
    # next magenta source frame instead of advancing the source clock.
    near=browser.post(post,json={**body,'start':1.9,'end':2.49},headers={'origin':'http://127.0.0.1:8123'})
    assert near.status_code==200,near.text
    near_file=directory/f"edit-{near.json()['revision']}.mp4"
    near_pixels=subprocess.check_output([ff,'-v','error','-i',str(near_file),'-vf','crop=30:30:520:270,scale=1:1',
                          '-pix_fmt','rgb24','-f','rawvideo','-'],timeout=20)
    assert len(near_pixels)>=3 and len(near_pixels)%3==0
    assert all(near_pixels[i]>150 and near_pixels[i+2]<60 for i in range(0,len(near_pixels),3))
    assert hashlib.sha256(src.read_bytes()).digest()==source_hash and json.loads(manifest.read_text())==[original]
    (tmp_path/'gaming-proof.json').write_text(json.dumps({'layout':LAYOUT,'preview':str(tmp_path/'layout-proof.png'),
        'frame':str(tmp_path/'export-frame.png'),'raw':str(tmp_path/'raw-proof.png'),'mp4':str(saved),
        'probe':probe,'audio_correlation':match,'sha256':hashlib.sha256(saved.read_bytes()).hexdigest()},indent=2))
    # Once the account logs out, the old same URL cannot access source or saved video.
    assert owner.post('/auth/logout').status_code==200
    assert owner.get(path).status_code==401
    assert owner.get(result['download']).status_code==401
