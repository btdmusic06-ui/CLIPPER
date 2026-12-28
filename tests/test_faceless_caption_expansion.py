"""Faceless caption expansion: synthetic offline media, no user files/provider requests."""
from io import BytesIO
import hashlib
from pathlib import Path
import subprocess

from PIL import Image, ImageChops
from fastapi.testclient import TestClient

from clipper import api, branding, faceless, faceless_captions as cp, media_env


def _events(text):
    return [line.split(',', 9) for line in text.splitlines() if line.startswith('Dialogue:')]


def _tick(time):
    h, m, s = time.split(':')
    return round((int(h)*3600 + int(m)*60 + float(s))*100)


def test_catalog_preserves_all_and_jobs_store_selected_style_and_off(tmp_path, monkeypatch):
    assert set(branding.CAPTION_PRESETS) | {'documentary-subtitles', 'none'} <= set(faceless.CAPTION_STYLES)
    assert len(cp.PRESETS) == 12 and len(set(faceless.CAPTION_STYLES)) == len(faceless.CAPTION_STYLES)
    assert set(item['id'] for item in cp.details(faceless.CAPTION_STYLES)) == set(faceless.CAPTION_STYLES) - {'none'}
    assert len(faceless.HIGHLIGHT_COLORS) >= 9
    monkeypatch.setattr(faceless, '_render_job', lambda *_: None)
    monkeypatch.setattr(faceless.faceless_desk, 'voices', lambda: [])
    db = tmp_path / 'jobs.sqlite'
    for style in cp.PRESETS:
        job = faceless.create_job(db, tmp_path, 'fixture-owner', script='A neutral synthetic caption example.',
                                  caption_style=style, highlight_color='#4ADE80', run_async=False)
        assert job['caption_style'] == style and job['captions_enabled'] is True
        assert job['highlight_color'] == '#4ADE80'
    off = faceless.create_job(db, tmp_path, 'fixture-owner', script='A neutral synthetic caption example.',
                              caption_style='comic-outline', captions_enabled=False, run_async=False)
    assert off['caption_style']=='none' and off['captions_enabled'] is False
    assert faceless.normalize_caption_style('not-a-style') == 'karaoke'


def test_real_ass_presets_have_no_overlapping_cues_or_markup_injection():
    words = [
        {'text': 'First', 'start': 0.1, 'end': .4},
        {'text': r'{\pos(10,20)}', 'start': .3, 'end': .8},
        {'text': 'next', 'start': 1.0, 'end': 1.4},
        {'text': 'line!', 'start': 1.7, 'end': 2.7},
        {'text': 'bad', 'start': 3, 'end': 2}, {'text':'bad', 'start': float('nan'), 'end':4},
        {'text': 'late', 'start': 6, 'end': 7},
    ]
    for ratio, (width, height) in faceless.ASPECT_RATIOS.items():
        signatures = set()
        for style in cp.PRESETS:
            text = faceless._build_ass_captions(words, 2.8, width, height, style, '#FACC15')
            assert f'PlayResX: {width}' in text and f'PlayResY: {height}' in text
            assert r'{\pos(10,20)}' not in text and 'bad' not in text and 'late' not in text
            events = _events(text)
            assert events and all(_tick(e[1]) < _tick(e[2]) <= 280 for e in events)
            assert all(_tick(a[2]) <= _tick(b[1]) for a,b in zip(events, events[1:]))
            signatures.add(hashlib.sha256(text.encode()).hexdigest())
        assert len(signatures) == len(cp.PRESETS)


def test_preview_is_native_loopback_session_only_and_rejects_bad_options(tmp_path, monkeypatch):
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS', '1')
    monkeypatch.setattr(api, '_NATIVE_CLOUD_TOKEN', 'a'*64)
    monkeypatch.delenv('CLIPPER_REQUIRE_GATEWAY_HMAC',raising=False)
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setattr(api, 'db_path', lambda: tmp_path/'mock.sqlite')
    monkeypatch.setattr(api.accounts, 'session_account', lambda _db, session: {'id': 'fixture'} if session == 'fixture' else None)
    captured = []
    def fixture(text, width, height, root, ffmpeg):
        captured.append((text, width, height))
        return b'GIF89a'
    monkeypatch.setattr(cp, 'preview_gif', fixture)
    c = TestClient(api.app, base_url='http://127.0.0.1:17845', client=('127.0.0.1', 12345))
    path='/api/native/faceless-caption-preview'
    params={'style':'comic-outline','color':'#4ADE80','ratio':'9:16'}
    headers={'Origin':'app://clipper','X-CLIPEX-Native-AI-Token':'a'*64}
    cookies={api.COOKIE:'fixture'}
    assert c.get(path, params=params, headers=headers).status_code==401
    assert c.get(path, params=params, cookies=cookies).status_code==403
    assert c.get(path, params=params, headers={'Origin':'app://clipper'}, cookies=cookies).status_code==403
    assert c.get(path, params=params, headers={**headers,'X-CLIPEX-Native-AI-Token':'b'*64}, cookies=cookies).status_code==403
    assert c.get(path, params=params, headers={**headers,'Origin':'http://127.0.0.1:17845'}, cookies=cookies).status_code==403
    assert c.get(path, params=params, headers={**headers,'Origin':'https://example.invalid'}, cookies=cookies).status_code==403
    assert captured==[]
    assert c.get(path, params=params, headers={**headers, 'x-forwarded-for':'192.0.2.1'},cookies=cookies).status_code==403
    assert c.get(path, params={**params,'style':'none'},headers=headers,cookies=cookies).status_code==422
    assert c.get(path, params={**params,'color':'invalid'},headers=headers,cookies=cookies).status_code==422
    assert c.get(path, params={**params,'ratio':'2:1'},headers=headers,cookies=cookies).status_code==422
    assert not captured
    response=c.get(path, params=params, headers=headers,cookies=cookies)
    assert response.status_code==200 and response.headers['Content-Type']=='image/gif'
    assert 'no-store' in response.headers['Cache-Control']
    expected=faceless._build_ass_captions(cp.PREVIEW_WORDS, cp.PREVIEW_DURATION,1080,1920,'comic-outline','#4ADE80')
    assert captured==[(expected,1080,1920)]
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','0')
    assert c.get(path, params=params, headers=headers,cookies=cookies).status_code==404


def test_exact_native_faceless_preflight_is_credentialless_and_never_authenticates(tmp_path, monkeypatch):
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','1')
    monkeypatch.delenv('CLIPPER_REQUIRE_GATEWAY_HMAC',raising=False)
    monkeypatch.setattr(api,'_NATIVE_CLOUD_TOKEN','a'*64)
    monkeypatch.setattr(api,'ROOT',tmp_path)
    def never(*args,**kwargs):
        raise AssertionError('Preflight or unauthorized request must not read account, upload or render')
    monkeypatch.setattr(api.accounts,'session_account',never)
    monkeypatch.setattr(cp,'preview_gif',never)
    monkeypatch.setattr(api.faceless_soundtrack,'read_form',never)
    c=TestClient(api.app,base_url='http://127.0.0.1:17845',client=('127.0.0.1',12345))
    remote=TestClient(api.app,base_url='http://127.0.0.1:17845',client=('192.0.2.20',12345))
    for path,method in [('/api/native/faceless-caption-preview','GET'),('/api/native/faceless/soundtrack-jobs','POST')]:
        h={'Origin':'app://clipper','Access-Control-Request-Method':method,
           'Access-Control-Request-Headers':'cache-control, pragma, x-clipex-native-ai-token'+(', content-type' if method=='POST' else '')}
        r=c.options(path,headers=h)
        assert r.status_code==200,r.text
        assert r.text=='OK'
        assert r.headers.get('access-control-allow-origin')=='app://clipper'
        assert r.headers.get('access-control-allow-methods')==method
        assert 'x-clipex-native-ai-token' in r.headers.get('access-control-allow-headers','').lower()
        assert 'no-store' in r.headers.get('cache-control','')
        assert c.options(path).status_code==403
        assert c.options(path,headers={**h,'Origin':'http://127.0.0.1:17845'}).status_code==403
        assert c.options(path,headers={**h,'Origin':'https://example.invalid'}).status_code==403
        assert c.options(path,headers={**h,'Access-Control-Request-Method':'DELETE'}).status_code==403
        assert c.options(path,headers={**h,'Access-Control-Request-Headers':'pragma'}).status_code==403
        assert c.options(path,headers={**h,'Access-Control-Request-Headers':'x-clipex-native-ai-token, authorization'}).status_code==403
        assert c.options(path,headers={**h,'Access-Control-Request-Headers':'x-clipex-native-ai-token,x-clipex-native-ai-token'}).status_code==403
        assert c.options(path,headers={**h,'X-Forwarded-For':'192.0.2.1'}).status_code==403
        assert c.options(path,headers={**h,'Cookie':'irrelevant=fixture'}).status_code==403
        assert c.options(path,headers={**h,'X-CLIPEX-Native-AI-Token':'a'*64}).status_code==403
        assert c.request('OPTIONS',path,headers=h,content=b'x').status_code==403
        assert remote.options(path,headers=h).status_code==403
        # A successful negotiation cannot authorize the subsequent request.
        assert c.request(method,path,headers={'Origin':'app://clipper'},cookies={api.COOKIE:'fixture'}).status_code==403
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','0')
    assert c.options('/api/native/faceless-caption-preview',headers={
        'Origin':'app://clipper','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'x-clipex-native-ai-token'}).status_code==404


def test_actual_ffmpeg_h264_styles_decode_to_distinct_frames_and_gif(tmp_path):
    ff = media_env.ffmpeg_bin()
    width, height = 1080,1920
    hashes={}
    for style in cp.PRESETS:
        ass=faceless._build_ass_captions(cp.PREVIEW_WORDS,cp.PREVIEW_DURATION,width,height,style,'#FACC15')
        folder=tmp_path/style
        folder.mkdir()
        (folder/'sample.ass').write_text(ass,encoding='utf-8')
        # Actual libass burn and H.264 encode of neutral silent synthetic frames.
        base=[ff,'-nostdin','-v','error','-threads','1','-filter_threads','1']
        subprocess.run(base+['-f','lavfi','-i','color=c=0x202B3A:s=360x640:r=12:d=2.8',
                             '-vf','ass=sample.ass','-an','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',
                             'synthetic.mp4'],cwd=folder,check=True,timeout=20,capture_output=True)
        decoded=subprocess.run(base+['-i','synthetic.mp4','-vf',r'select=eq(n\,9)',
                                     '-frames:v','1','-f','image2pipe','-c:v','png','pipe:1'],
                               cwd=folder,check=True,timeout=10,capture_output=True).stdout
        pic=Image.open(BytesIO(decoded)).convert('RGB')
        bg=Image.new('RGB',pic.size,pic.getpixel((0,0)))
        diff=ImageChops.difference(pic,bg).convert('L').point(lambda p:255 if p>25 else 0)
        bounds=diff.getbbox()
        assert bounds and bounds[0]>=20 and bounds[2]<=340 and bounds[1]>=45 and bounds[3]<=595, (style,bounds)
        hashes[style]=hashlib.sha256(pic.tobytes()).hexdigest()
    assert len(set(hashes.values())) == len(cp.PRESETS), hashes
    # GIF is generated by exact same ASS with the same color and aspect.
    sample=faceless._build_ass_captions(cp.PREVIEW_WORDS,cp.PREVIEW_DURATION,width,height,'kinetic-stamp','#FACC15')
    gif=cp.preview_gif(sample,width,height,str(tmp_path),ff)
    with Image.open(BytesIO(gif)) as pic:
        assert pic.size==(360,640) and pic.n_frames>=10
        pic.seek(3); a=hashlib.sha256(pic.convert('RGB').tobytes()).digest()
        pic.seek(15); b=hashlib.sha256(pic.convert('RGB').tobytes()).digest()
        assert a != b
    (tmp_path/'caption-frame-hashes.txt').write_text('\n'.join(f'{k}: {v}' for k,v in hashes.items()),encoding='utf-8')
