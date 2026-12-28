"""Synthetic nonmusical audio fixtures for local soundtrack import and export."""
import io
import json
import wave
import subprocess
from contextlib import closing
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from fastapi.testclient import TestClient

from clipper import accounts,faceless as f,faceless_desk,faceless_soundtrack as m,media_env

FIXTURE_NONCE='a'*64

pytestmark=pytest.mark.skipif(not media_env.find_binary('ffmpeg') or not media_env.find_binary('ffprobe'),reason='FFmpeg required')


def wav_fixture(freq=1370,seconds=2.4,amplitude=.25,narration=False):
    # Diagnostic non-musical sine, not a song, melody, loop or soundtrack asset.
    t=np.arange(int(seconds*48000),dtype=np.float64)/48000
    signal=np.sin(2*np.pi*freq*t)*amplitude
    if narration: signal *= ((t<1.1)|((t>=2.7)&(t<3.6)))
    output=io.BytesIO()
    with wave.open(output,'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(48000)
        w.writeframes((signal*32767).astype('<i2').tobytes())
    return output.getvalue()


def pixels():
    out=io.BytesIO();Image.new('RGB',(480,480),(35,90,160)).save(out,'PNG')
    return out.getvalue()


class FixtureUpload:
    filename='fixture.wav'
    content_type='audio/wav'
    def __init__(self,data):self.file=io.BytesIO(data);self.size=len(data)


@pytest.fixture()
def env(tmp_path,monkeypatch):
    from clipper import api
    monkeypatch.setattr(api,'ROOT',tmp_path)
    monkeypatch.setattr(api,'_NATIVE_CLOUD_TOKEN',FIXTURE_NONCE)
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','1')
    monkeypatch.delenv('CLIPPER_REQUIRE_GATEWAY_HMAC',raising=False)
    monkeypatch.setattr(f.media_env,'capabilities',lambda:{'nvenc':{'available':False}})
    monkeypatch.setattr(faceless_desk,'voices',lambda:[{'id':'windows:fixture'}])
    monkeypatch.setattr(f,'_run_visual_worker',lambda *a,**k:pytest.fail('No AI model on imported-photo route'))
    monkeypatch.setattr(f,'_ollama_enrich_scene_prompts',lambda *a,**k:pytest.fail('No remote or local model needed'))
    monkeypatch.setattr(f,'_generate_ambient_bed',lambda *a,**k:pytest.fail('Do not generate music'))
    monkeypatch.setattr(f._POOL,'submit',lambda fn,*args:fn(*args))
    pwd='Synthetic-fixture-only-password!'
    a=accounts.register(tmp_path/'jobs.db','sound-a@example.test',pwd)
    b=accounts.register(tmp_path/'jobs.db','sound-b@example.test',pwd)
    def client(owner=None):
        c=TestClient(api.app,base_url='http://127.0.0.1:8000',client=('127.0.0.1',24000))
        if owner:c.cookies.set(api.COOKIE,accounts.create_session(tmp_path/'jobs.db',owner))
        return c
    return api,client,a,b,tmp_path


def request(client,**kwargs):
    story={'hook':'A test frame','script':'This is a local synthetic video fixture with timing.',
           'visual_mode':'owned_stills','scene_visuals':['Solid blue'],'voice':'local:captions',
           'engine':'ffmpeg','aspect_ratio':'1:1','captions_enabled':False,
           'soundtrack_rights':True,'soundtrack_volume':40,'soundtrack_ducking':True}
    story.update(kwargs.pop('story',{}))
    track=kwargs.pop('track',('test.wav',wav_fixture(),'audio/wav'))
    headers={'Origin':'app://clipper','X-CLIPEX-Native-AI-Token':FIXTURE_NONCE,**kwargs.pop('headers',{})}
    return client.post('/api/native/faceless/soundtrack-jobs',data={'story':json.dumps(story)},
               files=[('soundtrack',track),('photos',('test.png',pixels(),'image/png'))],
               headers=headers,**kwargs)


def audio_samples(path):
    raw=subprocess.check_output([media_env.ffmpeg_bin(),'-v','error','-threads','1','-i',str(path),
                         '-map','0:a:0','-ar','48000','-ac','1','-f','f32le','-'])
    return np.frombuffer(raw,dtype='<f4')


def magnitude(samples,start,end,freq):
    s=samples[int(start*48000):int(end*48000)]
    t=np.arange(len(s))/48000
    return abs(np.sum(s*np.exp(-2j*np.pi*freq*t)))*2/max(1,len(s))


def test_endpoint_real_local_render_and_owner_isolation(env):
    api,client,a,b,root=env
    assert request(client()).status_code==401
    assert request(client(a),headers={'X-Forwarded-For':'203.0.113.1'}).status_code==403
    assert request(client(a),headers={'X-CLIPEX-Native-AI-Token':''}).status_code==403
    assert request(client(a),headers={'X-CLIPEX-Native-AI-Token':'b'*64}).status_code==403
    assert request(client(a),headers={'Origin':'http://127.0.0.1:8000'}).status_code==403
    assert request(client(a),headers={'Origin':'https://example.invalid'}).status_code==403
    assert client(a).post('/api/native/faceless/soundtrack-jobs').status_code==403
    assert request(client(a),story={'soundtrack_rights':False}).status_code==422
    assert request(client(a),story={'soundtrack_url':'https://example.test/no-fetch'}).status_code==422
    assert request(client(a),track=('bad.mp3',b'not an audio stream','audio/mpeg')).status_code==422
    assert request(client(a),track=('bad.wav',wav_fixture(),'video/mp4')).status_code==422
    assert request(client(a),track=('bad.txt',wav_fixture(),'audio/wav')).status_code==422
    me=client(a);other=client(b)
    result=request(me)
    assert result.status_code==202,result.text
    job=result.json();assert job['status']=='complete',job.get('error')
    assert job['soundtrack_imported'] is True and job['soundtrack_volume']==40 and job['ambient_music'] is False
    media=f.resolve_job_media(root/'jobs.db',root,job['id'],a)
    assert media is not None
    info=media_env.probe_media(media)
    assert info['width']==info['height']==1080 and info['video_codec']=='h264' and info['audio_codec']=='aac'
    assert info['duration']>3.0
    decoded=audio_samples(media)
    assert magnitude(decoded,.2,.9,1370)>.02
    assert magnitude(decoded,2.7,min(3.2,len(decoded)/48000),1370)<.005
    assert np.max(np.abs(decoded))<=1.0
    assert other.get('/api/faceless/jobs/'+job['id']).status_code==404
    assert other.get('/api/faceless/jobs/'+job['id']+'/media').status_code==404
    assert other.delete('/api/faceless/jobs/'+job['id']).status_code==404
    assert me.get('/api/faceless/jobs/'+job['id']+'/media?download=1').status_code==200
    assert not list((root/'faceless-soundtrack-stage').glob('request-*'))
    assert not (root/'faceless'/job['id']/'soundtrack.wav').exists()
    assert me.delete('/api/faceless/jobs/'+job['id']).status_code==200
    assert not (root/'faceless'/job['id']).exists()


def test_mix_duck_preserves_duration_and_short_track_ends(tmp_path,monkeypatch):
    monkeypatch.setattr(f.media_env,'capabilities',lambda:{'nvenc':{'available':False}})
    monkeypatch.setattr(faceless_desk,'voices',lambda:[{'id':'windows:fixture'}])
    monkeypatch.setattr(f,'_generate_ambient_bed',lambda *a,**k:pytest.fail('No generated bed'))
    monkeypatch.setattr(f,'_ollama_enrich_scene_prompts',lambda *a,**k:pytest.fail('No model'))
    def narration(text,folder,voice):
        path=folder/'narration.wav';path.write_bytes(wav_fixture(710,4,.32,True))
        return path,[{'word':'fixture','start':0,'end':4}],4,'synthetic diagnostic'
    monkeypatch.setattr(f,'_synthesize_voiceover',narration)
    normalized_image=faceless_desk.normalized_still(pixels())
    def render(item=None,duck=False,volume=55):
        result=f.create_job(tmp_path/'j.db',tmp_path,'local-fixture',
           script='A synthetic audio test with a solid blue image.',scene_visuals=['Blue'],
           voice='windows:fixture',captions_enabled=False,visual_mode='owned_stills',
           aspect_ratio='1:1',imported_images=[normalized_image],run_async=False,
           soundtrack=item,soundtrack_volume=volume,soundtrack_ducking=duck)
        assert result['status']=='complete',result.get('error')
        path=f.resolve_job_media(tmp_path/'j.db',tmp_path,result['id'],'local-fixture')
        return result,path,audio_samples(path)
    base,_,dry=render()
    with m.scratch(tmp_path) as stage:
        item=m.normalize(FixtureUpload(wav_fixture()),stage)
        assert item.duration==pytest.approx(2.4,abs=.02)
        noduck,_,flat=render(item,False)
        duck,_,mixed=render(item,True)
    with m.scratch(tmp_path) as stage:
        long=m.normalize(FixtureUpload(wav_fixture(seconds=7)),stage)
        longer,_,long_audio=render(long,False)
        muted,_,muted_audio=render(long,False,0)
    assert abs(base['duration_s']-longer['duration_s'])<.08
    assert magnitude(long_audio,2.95,3.35,1370)>.04
    assert abs(base['duration_s']-muted['duration_s'])<.08
    assert magnitude(muted_audio,.3,.85,1370)<.003
    assert abs(base['duration_s']-noduck['duration_s'])<.08
    assert abs(base['duration_s']-duck['duration_s'])<.08
    assert magnitude(dry,.3,.85,1370)<.003
    assert magnitude(flat,.3,.85,1370)>.04
    assert magnitude(mixed,.3,.85,1370)<magnitude(flat,.3,.85,1370)*.65
    assert magnitude(mixed,1.65,2.05,1370)>magnitude(mixed,.3,.85,1370)*1.5
    assert magnitude(mixed,.3,.85,710)> .20
    assert magnitude(mixed,2.95,3.35,1370)<.005
    assert np.max(np.abs(mixed))<=1
    assert not list((tmp_path/'faceless').glob('*/soundtrack.wav'))


def test_rejected_imports_cleanup_and_active_delete_guard(env,monkeypatch):
    api,client,a,b,root=env
    me=client(a)
    too_big=client(a).post('/api/native/faceless/soundtrack-jobs',
       headers={'Origin':'app://clipper','X-CLIPEX-Native-AI-Token':FIXTURE_NONCE,'Content-Length':str(m.MAX_TOTAL_BYTES+1)})
    assert too_big.status_code==413
    with m.scratch(root) as stage:
        with pytest.raises(m.ImportRejected):
            m.normalize(FixtureUpload(b'invalid'),stage)
        assert not list(stage.glob('source*'))
    monkeypatch.setattr(f._POOL,'submit',lambda *args:None)
    result=request(me)
    assert result.status_code==202,result.text
    job=result.json();assert job['status']=='queued'
    assert (root/'faceless'/job['id']/'soundtrack.wav').is_file()
    assert request(me).status_code==429
    assert me.delete('/api/faceless/jobs/'+job['id']).status_code==409
    f.recover_soundtrack_inputs(root/'jobs.db',root)
    assert me.get('/api/faceless/jobs/'+job['id']).json()['status']=='failed'
    assert not (root/'faceless'/job['id']/'soundtrack.wav').exists()
    assert me.delete('/api/faceless/jobs/'+job['id']).status_code==200

def test_lost_soundtrack_fails_before_voice_or_models(env,monkeypatch):
    api,client,a,b,root=env
    monkeypatch.setattr(f._POOL,'submit',lambda *args:None)
    r=request(client(a));assert r.status_code==202,r.text
    job=r.json()
    (root/'faceless'/job['id']/'soundtrack.wav').unlink()
    monkeypatch.setattr(f,'_synthesize_voiceover',lambda *a,**k:pytest.fail('Lost source must fail before narration'))
    f._render_job(root/'jobs.db',root,job['id'])
    bad=f.get_job(root/'jobs.db',job['id'],a)
    assert bad['status']=='failed' and 'soundtrack is unavailable' in bad['error']
    assert not bad['has_output']
