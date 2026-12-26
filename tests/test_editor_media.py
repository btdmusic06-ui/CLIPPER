'''Actual owner-scoped import, playback, speed-retimed and mixed synthetic media export.'''
from __future__ import annotations

import hashlib
import json
import math
import subprocess
import uuid
from contextlib import closing
from pathlib import Path

import pytest
import numpy as np
from fastapi.testclient import TestClient
from pydantic import ValidationError

from clipper import accounts, auth, editor, editor_assets, media_env, watermark
from test_timeline_audio_regions import SOURCE, CUES, SETTINGS, calibration, rgb, decoded_audio, rms, expect_color


def run(*args):
    return subprocess.run([media_env.ffmpeg_bin(),'-v','error','-y','-threads','2',*map(str,args)],
                          check=True, capture_output=True, timeout=120)


def peak(samples, start, end):
    section=np.array(samples[round(start*48000):round(end*48000)], dtype=float)
    assert len(section)>2400
    signal=np.abs(np.fft.rfft(section*np.hanning(len(section))))
    return float(np.argmax(signal))*48000/len(section)


@pytest.fixture
def studio(tmp_path, monkeypatch):
    if not editor_assets.ready():
        pytest.skip('FFmpeg/FFprobe timeline media filters required')
    from clipper import api
    monkeypatch.setattr(api,'ROOT',tmp_path)
    monkeypatch.setattr(watermark,'enabled',lambda:False)
    for k,v in {'CLIPPER_DATA':str(tmp_path),'CLIPPER_AUTH_RATELIMIT':'0',
                'CLIPPER_ENFORCE_ENTITLEMENTS':'0','CLIPPER_COOKIE_SECURE':'0',
                'CLIPPER_REQUIRE_GATEWAY_HMAC':'0','CLIPPER_TIMELINE_MEDIA':'1',
                'CLIPPER_NVENC':'0','CUDA_VISIBLE_DEVICES':'-1','HF_HUB_OFFLINE':'1'}.items():
        monkeypatch.setenv(k,v)
    auth.auth_rate_limiter.reset()
    def register(which):
        client=TestClient(api.app)
        credentials={'email':f'editor-media-{which}@example.invalid','password':'Synthetic-test-password-2026'}
        assert client.post('/auth/register',json=credentials).status_code==201
        assert client.post('/auth/login',json=credentials).status_code==200
        with closing(accounts.connect(tmp_path/'jobs.db')) as c:
            owner=c.execute('SELECT id FROM accounts WHERE email=?',(credentials['email'],)).fetchone()['id']
        return client,owner
    client,owner=register('owner');other,other_id=register('other')
    pid=uuid.uuid4().hex;folder=tmp_path/pid;folder.mkdir()
    source=folder/'source.mp4';calibration(source)
    (folder/'manifest.json').write_text(json.dumps([SOURCE]),encoding='utf-8')
    other_pid=uuid.uuid4().hex;other_folder=tmp_path/other_pid;other_folder.mkdir()
    with closing(api.db()) as c,c:
        c.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)',(pid,'complete',None,owner))
        c.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)',(other_pid,'complete',None,other_id))
    # Pure synthetic color and calibration tones, not music or protected content.
    video=tmp_path/'extra.mp4'
    run('-f','lavfi','-i','color=yellow:s=320x180:r=30:d=3','-c:v','libx264','-threads','2',
        '-pix_fmt','yuv420p','-an',video)
    tone=tmp_path/'extra.wav'
    run('-f','lavfi','-i','sine=frequency=1733:sample_rate=48000:duration=2','-c:a','pcm_s16le',tone)
    return client,other,pid,other_pid,folder,source,video,tone


def upload(client,pid,path,kind):
    with path.open('rb') as f:
        return client.post(f'/projects/{pid}/editor-assets',data={'kind':kind},
                           files={'file':(path.name,f,'application/octet-stream')})


@pytest.mark.parametrize('bad', [
    {'start':0,'end':1,'speed':0}, {'start':0,'end':1,'speed':4},
    {'start':0,'end':1,'speed':float('nan')}, {'start':float('inf'),'end':1},
    {'start':0,'end':1,'asset_id':'../../file'}, {'start':0,'end':1,'audio_gain_db':100},
])
def test_bad_speed_and_asset_model(bad):
    with pytest.raises(ValidationError):
        editor.Timeline(segments=[bad])


def test_actual_media_api_sequence_roundtrip(studio, monkeypatch):
    client,other,pid,other_pid,folder,source,video,tone=studio
    # In this isolated synthetic test only, retain enough stderr for diagnosing a failed FFmpeg stage.
    original_run=subprocess.run
    def debug_run(*args,**kwargs):
        result=original_run(*args,**kwargs)
        if result.returncode and isinstance(result.stderr,(str,bytes)):
            print('SYNTHETIC FFmpeg error:',result.stderr[-2200:])
        return result
    monkeypatch.setattr(subprocess,'run',debug_run)
    base=f'/projects/{pid}/editor-assets';route=f'/projects/{pid}/clips/1/timeline'
    original_hash=hashlib.sha256(source.read_bytes()).hexdigest()
    before=client.get('/auth/me').json()['used']
    assert client.get(base).json()=={'assets':[]}
    assert other.get(base).status_code==404
    assert upload(other,pid,video,'video').status_code==404
    assert upload(client,pid,video,'audio').status_code==422
    invalid=client.post(base,data={'kind':'video'},files={'file':('fake.mp4',b'#EXTM3U\nhttp://example.invalid/x','video/mp4')})
    assert invalid.status_code==422
    v=upload(client,pid,video,'video');assert v.status_code==201,v.text
    a=upload(client,pid,tone,'audio');assert a.status_code==201,a.text
    v,a=v.json(),a.json()
    assert v['duration']==pytest.approx(3,abs=.1) and v['has_audio'] is False
    assert a['duration']==pytest.approx(2,abs=.1) and a['has_audio'] is True
    assert client.get(base).json()['assets'] and len(client.get(base).json()['assets'])==2
    for asset in (v,a):
        assert client.get(asset['preview_url'],headers={'Range':'bytes=0-31'}).status_code==206
        assert other.get(asset['preview_url']).status_code==404
        assert other.get(f'/projects/{other_pid}/editor-assets/{asset["id"]}/media').status_code==404
        assert 'source_path' not in asset and 'preview_path' not in asset
    hashes={x['id']:hashlib.sha256(editor_assets.get_asset(folder,x['id'])['source_path'].read_bytes()).hexdigest() for x in (v,a)}
    segments=[
        {'start':.6,'end':1.6,'speed':.5},
        {'asset_id':v['id'],'start':.3,'end':2.3,'speed':2},
        {'start':4.15,'end':5.15,'speed':2,'audio_gain_db':-6},
    ]
    tracks=[{'asset_id':a['id'],'start':.2,'end':.8,'timeline_start':2.2,'gain_db':-6}]
    regions=[{'start':.7,'end':1.5},{'start':4.2,'end':5.15}]
    body=dict(**SETTINGS,segments=segments,audio_tracks=tracks,
              audio={'source_regions':regions},caption_cues=CUES)
    assert other.post(route,json=body).status_code==404
    duplicate_ref={**body,'segments':[{'asset_id':uuid.uuid4().hex,'start':0,'end':1}]}
    assert client.post(route,json=duplicate_ref).status_code==404
    wrong_kind={**body,'segments':[{'asset_id':a['id'],'start':0,'end':1}]}
    assert client.post(route,json=wrong_kind).status_code==422
    assert client.post(route,json={**body,'transition':'fade'}).status_code==422
    assert client.post(route,json={**body,'audio':{'remove_silence':True}}).status_code==422
    assert client.post(route,json={**body,'audio_tracks':[{**tracks[0],'timeline_start':3.3}]}).status_code==422
    assert client.post(route,json={**body,'segments':[{'asset_id':v['id'],'start':1,'end':4}]}).status_code==422
    assert client.get(f'/projects/{pid}/revisions').json()==[]
    assert client.post(f'/projects/{pid}/clips/1/export-xml',json={'segments':segments}).status_code==422
    r=client.post(route,json=body);assert r.status_code==200,r.text
    out=folder/f'edit-{r.json()["revision"]}.mp4'
    assert r.json()['duration']==pytest.approx(3.5,abs=.06)
    assert media_env.probe_media(out)['duration']==pytest.approx(3.5,abs=.10)
    expect_color(rgb(out,.7),0)
    yellow=rgb(out,2.4);assert yellow[0]>160 and yellow[1]>160 and yellow[2]<80,yellow
    expect_color(rgb(out,3.2),2)
    samples=decoded_audio(out)
    assert peak(samples,.55,1.3)==pytest.approx(997,abs=14)
    assert peak(samples,2.3,2.7)==pytest.approx(1733,abs=15)
    assert peak(samples,3.10,3.40)==pytest.approx(997,abs=15)
    assert rms(samples,2.04,2.12)<rms(samples,.55,1.3)*.10
    assert rms(samples,3.12,3.4)/rms(samples,.55,1.3)==pytest.approx(.5,abs=.15)
    original_audio=decoded_audio(tone)
    assert rms(samples,2.3,2.7)/rms(original_audio,.4,.7)==pytest.approx(.5,abs=.16)
    spec=client.get(f'/projects/{pid}/revisions').json()[0]['spec']
    assert spec['timeline_media']
    cues=spec['caption_output'];assert [x['text'] for x in cues]==['RED','GREEN','BLUE']
    assert (cues[0]['start'],cues[0]['end'])==pytest.approx((.6,1.4),abs=.05)
    assert (cues[1]['start'],cues[1]['end'])==pytest.approx((3,3.075),abs=.05)
    assert (cues[2]['start'],cues[2]['end'])==pytest.approx((3.375,3.5),abs=.05)
    draft=spec['editor_draft'];assert draft['segments'][1]['asset_id']==v['id']
    assert draft['segments'][0]['speed']==.5 and draft['audio_tracks'][0]['asset_id']==a['id']
    assert draft['audio']['source_regions']==regions and 'source_path' not in json.dumps(spec)
    # Reopen saved draft and render once more in changed order, reusing immutable uploads.
    draft['segments']=[{'asset_id':v['id'],'start':0,'end':1,'speed':1},
                       {'asset_id':v['id'],'start':1,'end':2,'speed':1}]
    draft['audio_tracks']=[{**tracks[0],'timeline_start':.3},
                           {**tracks[0],'start':.9,'end':1.2,'timeline_start':1.3,'speed':.5}]
    r2=client.post(route,json=draft);assert r2.status_code==200,r2.text
    out2=folder/f'edit-{r2.json()["revision"]}.mp4';assert r2.json()['duration']==pytest.approx(2,abs=.07)
    spec2=client.get(f'/projects/{pid}/revisions').json()[0]['spec'];assert spec2['caption_output']==[]
    sm=decoded_audio(out2);assert peak(sm,.42,.78)==pytest.approx(1733,abs=15)
    assert peak(sm,1.42,1.8)==pytest.approx(1733,abs=15)
    assert rms(sm,.03,.18)<rms(sm,.42,.78)*.1
    assert hashlib.sha256(source.read_bytes()).hexdigest()==original_hash
    for asset in (v,a):
        assert hashlib.sha256(editor_assets.get_asset(folder,asset['id'])['source_path'].read_bytes()).hexdigest()==hashes[asset['id']]
    assert client.get('/auth/me').json()['used']==before
    assert len(client.get(f'/projects/{pid}/revisions').json())==2
    assert not list(folder.glob('.edit-*.tmp.*'))


def test_media_limits_and_feature_disabled(studio, monkeypatch):
    client,other,pid,other_pid,folder,source,video,tone=studio
    monkeypatch.setattr(editor_assets,'MAX_VIDEO_BYTES',10)
    assert upload(client,pid,video,'video').status_code==413
    assert client.get(f'/projects/{pid}/editor-assets').json()=={'assets':[]}
    monkeypatch.setenv('CLIPPER_TIMELINE_MEDIA','0')
    assert upload(client,pid,tone,'audio').status_code==503
    response=client.post(f'/projects/{pid}/clips/1/timeline',json={'segments':[{'start':1,'end':2,'speed':2}]})
    assert response.status_code==503


def test_imported_video_voice_speed_gain_mute_and_marked_render(studio, monkeypatch):
    client,other,pid,other_pid,folder,source,video,tone=studio
    # Another original synthetic sound-tone calibration; it is not musical content.
    spoken_sim=folder.parent/'video-with-test-tone.mp4'
    run('-f','lavfi','-i','color=cyan:s=320x180:r=30:d=2',
        '-f','lavfi','-i','sine=frequency=733:sample_rate=48000:duration=2',
        '-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-c:a','aac','-ac','2','-shortest',spoken_sim)
    r=upload(client,pid,spoken_sim,'video');assert r.status_code==201,r.text
    asset=r.json();assert asset['has_audio']
    monkeypatch.setattr(watermark,'enabled',lambda:True)
    route=f'/projects/{pid}/clips/1/timeline'
    body=dict(**SETTINGS,segments=[
         {'asset_id':asset['id'],'start':.1,'end':.9,'speed':.5,'audio_gain_db':-6},
         {'asset_id':asset['id'],'start':.9,'end':1.9,'speed':2,'audio_muted':True},
    ])
    r=client.post(route,json=body);assert r.status_code==200,r.text
    out=folder/f'edit-{r.json()["revision"]}.mp4'
    assert r.json()['duration']==pytest.approx(2.1,abs=.06)
    samples=decoded_audio(out)
    assert peak(samples,.3,1.3)==pytest.approx(733,abs=14)
    base=rms(decoded_audio(spoken_sim),.2,.7)
    assert rms(samples,.3,1.3)/base==pytest.approx(.5,abs=.17)
    assert rms(samples,1.75,2.0)<base*.025
    spec=client.get(f'/projects/{pid}/revisions').json()[0]['spec']
    assert spec['caption_output']==[]
    # A real visible CLIPEX mark alters the otherwise uniform upper-left cyan patch.
    frame=subprocess.check_output([media_env.ffmpeg_bin(),'-v','error','-ss','0.5','-i',str(out),
                                  '-vf','crop=200:100:20:20','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'])
    pixels=np.frombuffer(frame,dtype=np.uint8).reshape((-1,3)).astype(int)
    median=np.median(pixels,axis=0)
    assert np.count_nonzero(np.max(np.abs(pixels-median),axis=1)>30)>120


def test_two_overlapping_audio_tracks_mix_and_failed_render_preserves_revision(studio, monkeypatch):
    from clipper import editor_media
    client,other,pid,other_pid,folder,source,video,tone=studio
    second=folder.parent/'second-test-tone.wav'
    run('-f','lavfi','-i','sine=frequency=2119:sample_rate=48000:duration=2','-c:a','pcm_s16le',second)
    a=upload(client,pid,tone,'audio');b=upload(client,pid,second,'audio')
    assert a.status_code==b.status_code==201
    tracks=[{'asset_id':a.json()['id'],'start':.2,'end':.9,'timeline_start':.3,'gain_db':-6,
             'fade_in_s':.1,'fade_out_s':.1},
            {'asset_id':b.json()['id'],'start':.3,'end':.8,'timeline_start':.5,'gain_db':-9}]
    route=f'/projects/{pid}/clips/1/timeline'
    body=dict(**SETTINGS,segments=[{'start':.6,'end':2.6}],audio_tracks=tracks)
    r=client.post(route,json=body);assert r.status_code==200,r.text
    out=folder/f'edit-{r.json()["revision"]}.mp4'
    samples=np.array(decoded_audio(out),dtype=float)
    def energy(start,end,hz):
        a=samples[round(start*48000):round(end*48000)]
        sp=np.abs(np.fft.rfft(a*np.hanning(len(a))))/len(a)
        bin_=round(hz*len(a)/48000)
        return float(np.max(sp[max(0,bin_-2):bin_+3]))
    for hz in (997,1733,2119):
        assert energy(.65,.87,hz)>100,(hz,energy(.65,.87,hz))
    assert energy(.04,.19,1733)<10 and energy(1.18,1.42,1733)<10
    assert energy(.31,.35,1733)<energy(.42,.47,1733)*.65  # short fade in
    assert energy(.95,.99,1733)<energy(.72,.80,1733)*.75  # fade out
    assert energy(.15,.26,2119)<10 and energy(1.18,1.4,2119)<10
    assert np.max(np.abs(samples))<32000
    digest=hashlib.sha256(out.read_bytes()).hexdigest()
    old=client.get(f'/projects/{pid}/revisions').json()
    def fail(*args,**kwargs):raise RuntimeError('synthetic forced mix failure')
    monkeypatch.setattr(editor_media,'_mix_audio',fail)
    assert client.post(route,json=body).status_code==500
    assert client.get(f'/projects/{pid}/revisions').json()==old
    assert hashlib.sha256(out.read_bytes()).hexdigest()==digest
    assert not list(folder.glob('.edit-*.tmp.*'))
    assert len(list(folder.glob('edit-*.mp4')))==1
