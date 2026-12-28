"""Gaming highlights: synthetic geometry and diagnostic-tone fixtures only."""
import json
import io
import subprocess
import sys
import types
import wave
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from fastapi.testclient import TestClient

from clipper import accounts, gaming_highlights as g, media_env

NONCE = 'a' * 64
HEADERS = {'Origin': 'app://clipper', 'X-CLIPEX-Native-AI-Token': NONCE}
PATH = '/api/native/gaming-projects'
pytestmark = pytest.mark.skipif(not media_env.find_binary('ffmpeg') or not media_env.find_binary('ffprobe'), reason='local FFmpeg required')


def _video(folder: Path, *, sound=True, active=True):
    """Original synthetic frame regions + non-musical sine bursts, no external assets."""
    folder.mkdir(exist_ok=True)
    raw = folder / 'frames.rgb'
    width, height, fps, seconds = 160, 90, 4, 105
    with raw.open('wb') as f:
        for i in range(fps * seconds):
            t = i / fps
            frame = np.full((height, width, 3), (35, 40, 45), np.uint8)
            # Static webcam background shows a visible independent top-left panel.
            frame[:27, :48] = (120, 45, 70)
            if 90 <= t < 96:
                # A webcam-only change must not count as gameplay.
                frame[:27, :48] = (220,220,220) if i % 4 < 2 else (10,10,10)
            if active and (18 <= t < 27 or 62 <= t < 71):
                # Bright moving game region outside the facecam; large real luma changes.
                x = 56 + (i // 2 % 4) * 22
                frame[31:88, x:x+40] = (230, 220, 180)
            f.write(frame.tobytes())
    args = [media_env.ffmpeg_bin(), '-v','error','-y','-threads','1',
            '-f','rawvideo','-pix_fmt','rgb24','-s',f'{width}x{height}','-r',str(fps),'-i',str(raw)]
    if sound:
        wav = folder / 'diagnostic.wav'
        t = np.arange(seconds * g.SAMPLE_RATE) / g.SAMPLE_RATE
        # A loud isolated nonmusical alert on static frames at 44s; no false highlight.
        envelope = np.where((t >= 44) & (t < 45), .7, np.where((t>=20)&(t<23), .22, 0.))
        with wave.open(str(wav),'wb') as a:
            a.setnchannels(1);a.setsampwidth(2);a.setframerate(g.SAMPLE_RATE)
            a.writeframes((np.sin(2*np.pi*617*t)*envelope*32767).astype('<i2').tobytes())
        args += ['-i',str(wav),'-c:a','aac','-b:a','96k']
    else:
        args += ['-an']
    output = folder / 'video.mp4'
    subprocess.run(args + ['-c:v','libx264','-preset','ultrafast','-threads','1','-pix_fmt','yuv420p',str(output)],check=True,capture_output=True,timeout=60)
    return output


@pytest.fixture(scope='module')
def media(tmp_path_factory):
    base=tmp_path_factory.mktemp('gaming-fixtures')
    return _video(base/'active'), _video(base/'silent',sound=False), _video(base/'static',active=False)


def test_real_activity_with_audio_alert_and_webcam_false_positive(media):
    source, _, _ = media
    opts=g.GamingOptions(facecam='top-left',seconds=15)
    probe=g.probe(source)
    rows=g.scan(source,probe,opts)
    picks=g.select(rows,duration=probe['duration'],options=opts)
    assert len(picks)==2,picks
    assert all(15<=p['end']-p['start']<=60 and 'score' not in p for p in picks)
    assert any(18<=p['activity']['peak_time']<27 for p in picks)
    assert any(62<=p['activity']['peak_time']<71 for p in picks)
    assert not any(p['start']<=44<p['end'] or p['start']<=93<p['end'] for p in picks)
    assert max(r['facecam_motion'] for r in rows[90:96])>.2
    assert max(r['game_motion'] for r in rows[91:95])<.003
    assert rows[44]['rms']>.3
    assert rows[44]['peak']>.5
    assert max(p['start'] for p in picks)>=min(p['end'] for p in picks)


def test_real_silent_and_static(media):
    _, silent, static = media
    opts=g.GamingOptions(facecam='top-left',seconds=15)
    info=g.probe(silent)
    silent_rows=g.scan(silent,info,opts)
    assert not info['has_audio'] and len(g.select(silent_rows,duration=info['duration'],options=opts))==2
    assert all(r['rms']==r['peak']==0 for r in silent_rows)
    info=g.probe(static)
    rows=g.scan(static,info,opts)
    assert not g.select(rows,duration=info['duration'],options=opts)


def test_pause_safe_bounds_and_optional_labels(monkeypatch,media):
    rows=[dict(time=i,game_motion=.12 if i in (38,39,40,41) else 0.,facecam_motion=0.,rms=0.,peak=0.) for i in range(90)]
    options=g.GamingOptions(seconds=30)
    word_timings=[{'start':25,'end':27.1,'text':'one'},{'start':28.1,'end':29,'text':'two'},
                  {'start':56,'end':58,'text':'three'},{'start':59,'end':60,'text':'four'}]
    raw=g.select(rows,duration=90,options=options)
    snapped=g.select(rows,duration=90,options=options,words=word_timings)
    assert raw and snapped and raw[0]['start'] != snapped[0]['start']
    assert snapped[0]['start'] in g._pause_points(word_timings,90)
    assert 15<=snapped[0]['end']-snapped[0]['start']<=60
    assert not g.select(rows[:10],duration=10,options=options)
    bad=[{'label':'Explosion','start':0,'end':.98,'score':float('nan'),'source':'yamnet-local'},
         {'label':'made-up','start':1,'end':2,'score':.99,'source':'yamnet-local'},
         {'label':'Laughter','start':1,'end':2,'score':.99,'source':'other'},
         {'label':'Applause','start':1,'end':2,'score':.8,'source':'yamnet-local'}]
    assert [x['label'] for x in g._validated_events(bad,0,10)]==['Applause']
    # Adapter contract only, not a purported real laugh or game event.
    fake=types.ModuleType('clipper.analysis.audio_events')
    calls=[]
    def mock_adapter(pcm,sample_rate,offset):
        calls.append((len(pcm),sample_rate,offset))
        assert pcm.dtype==np.float32 and len(pcm)<=60*16000 and sample_rate==16000
        return [{'label':'Cheering','start':offset+20,'end':offset+21,'score':.8,'source':'yamnet-local'}]
    fake.analyze_pcm=mock_adapter
    fake.probe_audio_events=lambda:{'available':True}
    monkeypatch.setitem(sys.modules,'clipper.analysis.audio_events',fake)
    monkeypatch.setenv('CLIPEX_LOCAL_AUDIO_EVENTS','1')
    probe=g.probe(media[0]); meta={}
    disabled=g.scan(media[0],probe,g.GamingOptions(facecam='top-left',seconds=15),metadata=meta)
    assert meta['audio_events']=='off' and not calls
    enabled=g.scan(media[0],probe,g.GamingOptions(facecam='top-left',seconds=15,audio_events=True),metadata=meta)
    assert len(calls)==2 and meta['audio_events']=='completed'
    a=g.select(disabled,duration=probe['duration'],options=g.GamingOptions(facecam='top-left',seconds=15))
    b=g.select(enabled,duration=probe['duration'],options=g.GamingOptions(facecam='top-left',seconds=15,audio_events=True))
    assert [(p['start'],p['end'],p['activity_score']) for p in a]==[(p['start'],p['end'],p['activity_score']) for p in b]
    assert any(p['activity']['audio_events'] for p in b)


def test_native_entry_preview_owner_and_zero_ai(media, tmp_path, monkeypatch):
    from clipper import api
    monkeypatch.setattr(api,'ROOT',tmp_path)
    monkeypatch.setattr(api,'_NATIVE_CLOUD_TOKEN',NONCE)
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS','1')
    monkeypatch.setenv('CLIPPER_FREE_MODE','1')
    monkeypatch.delenv('CLIPPER_REQUIRE_GATEWAY_HMAC',raising=False)
    monkeypatch.delenv('CLIPEX_LOCAL_AUDIO_EVENTS',raising=False)
    monkeypatch.setattr(api.pool,'submit',lambda fn,*args:fn(*args))
    def never(*args,**kwargs): pytest.fail('Gaming upload must not contact a model, remote URL or webhook')
    monkeypatch.setattr(api.ingestion,'transcribe_video',never)
    monkeypatch.setattr(api.ingestion,'download_remote_media',never)
    monkeypatch.setattr(api,'pick_moments',never)
    monkeypatch.setattr(api.vision,'analyze_video_tracking',never)
    monkeypatch.setattr(api.api_keys,'dispatch_event',never)
    aid=accounts.register(tmp_path/'jobs.db','gaming-a@example.test','fixture-password-only-A!')
    bid=accounts.register(tmp_path/'jobs.db','gaming-b@example.test','fixture-password-only-B!')
    def client(owner=None):
        c=TestClient(api.app,base_url='http://127.0.0.1:8000',client=('127.0.0.1',24000))
        if owner:c.cookies.set(api.COOKIE,accounts.create_session(tmp_path/'jobs.db',owner))
        return c
    me=client(aid); other=client(bid)
    def submit(c,source=media[0],headers=HEADERS,opts=None,extra=None):
        return c.post(PATH,files={'video':('recording.mp4',source.read_bytes(),'video/mp4')},
                      data={'options':json.dumps(opts or {'facecam':'top-left','seconds':15}),**(extra or {})},headers=headers)
    preflight=me.options(PATH,headers={'Origin':'app://clipper','Access-Control-Request-Method':'POST',
        'Access-Control-Request-Headers':'cache-control,content-type,pragma,x-clipex-native-ai-token'})
    # TestClient cookie jar is included by default; real credentialless CORS request is tested separately below.
    assert preflight.status_code==403
    assert client().options(PATH,headers={'Origin':'app://clipper','Access-Control-Request-Method':'POST',
        'Access-Control-Request-Headers':'cache-control,content-type,pragma,x-clipex-native-ai-token'}).status_code==200
    assert submit(client()).status_code==401
    assert submit(me,headers={'Origin':'app://clipper'}).status_code==403
    assert submit(me,headers={**HEADERS,'X-Forwarded-For':'203.0.113.1'}).status_code==403
    assert submit(me,opts={'facecam':'../x','seconds':15}).status_code==422
    assert submit(me,extra={'url':'https://example.invalid/never-fetch'}).status_code==422
    source=media[0]
    result=submit(me,source)
    assert result.status_code==202,result.text
    data=result.json(); assert data['billed_minutes']==0
    pid=data['id']
    p=me.get('/projects/'+pid).json()
    assert p['status']=='complete',p
    assert p['meta']['gaming_highlights']['suggestions']==2
    clips=me.get('/projects/'+pid+'/clips').json()
    assert len(clips)==2 and all('score' not in c and c['activity_score']>0 and not c['words'] for c in clips)
    assert (tmp_path/pid/'source.mp4').read_bytes()==source.read_bytes()
    for i,c in enumerate(clips,1):
        output=tmp_path/pid/f'clip-{i}.mp4'
        info=g.probe(output)
        assert info['video_codec']=='h264' and info['has_audio'] and info['width']==160 and info['height']==90
        assert abs(info['duration']-(c['end']-c['start']))<=.4
        assert me.get(f'/projects/{pid}/clips/{i}/download').status_code==200
        assert other.get(f'/projects/{pid}/clips/{i}/download').status_code==404
    assert other.get('/projects/'+pid).status_code==404
    assert not list(tmp_path.glob('.local-upload-*'))

    # Cross-feature regression: the *same* admitted gaming upload and existing
    # suggested source-clock clip must open the private manual layout tool,
    # then save a real portrait revision without another import or an AI score.
    layout={'facecam':{'x':0.0,'y':0.0,'w':.30,'h':.30},
            'gameplay':{'x':.34,'y':.32,'w':.64,'h':.66},'facecam_share':.35}
    saved_manifest=(tmp_path/pid/'manifest.json').read_bytes()
    c=clips[0]
    start=max(float(c['start']),min(float(c['activity']['peak_time']),float(c['end'])-1.0))
    end=start+1.0
    offset=start-float(c['start'])+.20
    clip_base=f'/projects/{pid}/clips/1'
    local={'Origin':'app://clipper'}
    raw=me.get(clip_base+'/gaming-frame',params={'offset':offset},headers=local)
    preview=me.get(clip_base+'/gaming-frame',params={'offset':offset,'layout':json.dumps(layout)},headers=local)
    assert raw.status_code==preview.status_code==200,(raw.status_code,preview.status_code)
    assert 'no-store' in raw.headers['cache-control'] and 'no-store' in preview.headers['cache-control']
    assert Image.open(io.BytesIO(raw.content)).size==(960,540)
    portrait=Image.open(io.BytesIO(preview.content)).convert('RGB')
    assert portrait.size==(360,640)
    assert portrait.getpixel((180,112))[0]>90
    assert other.get(clip_base+'/gaming-frame',headers=local).status_code==404
    assert client().get(clip_base+'/gaming-frame',headers=local).status_code==401
    body={'start':start,'end':end,'ratio':'9:16','resolution':'1080p','encoder':'libx264',
          'caption_mode':c['caption_mode'],'reframe':{'mode':'gaming_split','gaming':layout}}
    result=me.post(clip_base+'/edits',json=body,headers=local)
    assert result.status_code==200,result.text
    edit=result.json()
    saved=tmp_path/pid/f"edit-{edit['revision']}.mp4"
    assert me.get(edit['download']).content==saved.read_bytes()
    assert other.get(edit['download']).status_code==404
    final=media_env.probe_media(saved,local_only=True)
    assert (final['width'],final['height'])==(1080,1920) and final['video_codec']=='h264' and final['has_audio']
    assert abs(final['duration']-1)<.27
    stored=json.loads(saved.with_suffix('.json').read_text())
    assert stored['reframe']['gaming']==layout and stored['start']==start and stored['end']==end
    # Rendering can populate only the bounded source-caption evidence cache.
    # The persistent suggested clips and their actual activity scores stay put.
    after_clips=me.get('/projects/'+pid+'/clips').json()
    assert (tmp_path/pid/'manifest.json').read_bytes()==saved_manifest
    assert [{k:v for k,v in item.items() if k!='source_has_captions'} for item in after_clips]==[
        {k:v for k,v in item.items() if k!='source_has_captions'} for item in clips]
    assert (tmp_path/pid/'source.mp4').read_bytes()==source.read_bytes()
    (tmp_path/'integrated-layout-preview.png').write_bytes(preview.content)
    (tmp_path/'integrated-gaming-proof.json').write_text(json.dumps({
        'project_id':pid,'suggested_clip':c,'layout':layout,'trim':[start,end],
        'revision':edit['revision'],'probe':final,'mp4':str(saved),
        'preview':str(tmp_path/'integrated-layout-preview.png'),
    },indent=2),encoding='utf-8')
    static=submit(me,media[2])
    assert static.status_code==202,static.text
    pid2=static.json()['id']
    meta=me.get('/projects/'+pid2).json()['meta']['gaming_highlights']
    assert meta['suggestions']==0
    fallback=me.get('/projects/'+pid2+'/clips').json()
    assert len(fallback)==1 and 'activity_score' not in fallback[0] and 'manual review' in fallback[0]['title']


def test_local_source_container_and_cancel(media,tmp_path):
    fake=tmp_path/'notvideo.mp4';fake.write_text('#EXTM3U\nhttps://example.invalid/never')
    with pytest.raises(g.GamingError):
        g.probe(fake)
    info=g.probe(media[0])
    with pytest.raises(g.GamingCancelled):
        g.scan(media[0],info,g.GamingOptions(),canceled=lambda:True)
