"""Real media import, no invented speech/score, source-preserving recovery regression."""
from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import sqlite3
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import api, auth, ingestion, manual_import, media_env
from clipper.analysis import diarization

MODEL = (media_env.models_dir() / 'faster-whisper' / 'models--Systran--faster-whisper-small' / 'snapshots'
         / '536b0662742c02347bc0e980a01041f333bce120')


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
    monkeypatch.setenv('CLIPPER_WHISPER_DEVICE', 'cpu')
    monkeypatch.setenv('CLIPPER_WHISPER_BATCH', '0')
    monkeypatch.setenv('CLIPPER_NVENC', '0')
    monkeypatch.setenv('CLIPPER_FACE_CROP', '0')
    monkeypatch.setenv('CLIPPER_OLLAMA', '0')
    monkeypatch.setenv('CLIPPER_SEMANTIC', '0')
    monkeypatch.setenv('CLIPPER_WATERMARK', '0')
    monkeypatch.setenv('HF_HUB_OFFLINE', '1')
    monkeypatch.setenv('TRANSFORMERS_OFFLINE', '1')
    monkeypatch.setattr(api.api_keys, 'dispatch_event', lambda *args, **kw: None)
    monkeypatch.setattr(media_env, 'capabilities', lambda *a, **k: {
        'cuda': {'available': False}, 'opencv': {'available': False}, 'nvenc': {'available': False}})
    monkeypatch.setattr(diarization, 'diarize_speakers', lambda _: {'engine':'disabled-for-isolated-test','available':False})
    def source_evidence(source, clip):
        clip['source_has_captions'] = False
        return clip
    monkeypatch.setattr(api, 'inspect_source', source_evidence)
    auth.auth_rate_limiter.reset()
    return root


def register(email):
    client=TestClient(api.app)
    creds={'email':email,'password':'IsolatedManualEdit123!!','display_name':'Synthetic test'}
    r=client.post('/auth/register',json=creds)
    assert r.status_code==201,r.text
    r=client.post('/auth/login',json=creds)
    assert r.status_code==200,r.text
    with sqlite3.connect(api.db_path()) as c:
        aid=c.execute('SELECT id FROM accounts WHERE email=?',(email,)).fetchone()[0]
    return client,aid


def make_video(path, *, audio=None, duration=3.0):
    args=[media_env.ffmpeg_bin(),'-v','error','-y','-filter_threads','2',
          '-f','lavfi','-i',f'testsrc2=size=480x270:rate=30:duration={duration}']
    if audio == 'noise':
        # Non-musical generated pink noise, not a protected audio work.
        args+=['-f','lavfi','-i',f'anoisesrc=color=pink:amplitude=0.05:duration={duration}',
               '-c:a','aac','-b:a','96k']
    elif audio is not None:
        args+=['-i',str(audio),'-c:a','aac','-b:a','96k']
    else:
        args+=['-an']
    args+=['-t',str(duration),'-c:v','libx264','-preset','ultrafast','-threads','2','-pix_fmt','yuv420p',str(path)]
    subprocess.run(args,check=True,timeout=60)


def submit(client,path,**options):
    with path.open('rb') as f:
        r=client.post('/projects',files={'video':(path.name,f,'video/mp4')},data=options)
    return r


def wait(client,id,expected='complete',timeout=120):
    deadline=time.monotonic()+timeout
    last=None
    while time.monotonic()<deadline:
        r=client.get('/projects/'+id)
        assert r.status_code==200,r.text
        last=r.json()
        if last['status'] in ('complete','failed','canceled','needs_source'):
            assert last['status']==expected,last
            return last
        time.sleep(.15)
    raise AssertionError(last)


def assert_manual(client, root, id, duration, *, has_audio, reason):
    info=wait(client,id)
    assert info['meta']['manual_import']['reason']==reason
    assert info['meta']['manual_import']['limited'] is False
    assert abs(info['meta']['manual_import']['editable_duration_s']-duration)<.3
    assert info['meta']['transcription']['word_count']==0 and info['meta']['transcription']['speech_detected'] is False
    clips=client.get('/projects/'+id+'/clips').json()
    assert len(clips)==1
    clip=clips[0]
    assert clip['words']==[] and clip['scoring_mode']=='manual_import'
    assert 'score' not in clip and 'rank' not in clip and 'subscores' not in clip
    assert clip['start']==0 and abs(clip['end']-duration)<.3
    assert clip['recommended_ratio']=='16:9'
    assert client.get('/projects/'+id+'/transcript').json()['words']==[]
    assert client.get('/projects/'+id+'/clips/1/download').status_code==200
    output=root/id/'clip-1.mp4'
    probe=media_env.probe_media(output)
    assert probe['video_codec']=='h264' and probe['valid'] and probe['has_audio']==has_audio
    assert abs(probe['duration']-duration)<.3 and probe['width']>probe['height']
    subprocess.run([media_env.ffmpeg_bin(),'-v','error','-threads','1','-i',str(output),'-f','null',
                    'NUL' if os.name=='nt' else '/dev/null'],check=True,timeout=60)
    # Save/render valid input from the actual Editor entry point; no invented captions.
    edited=client.post(f'/projects/{id}/clips/1/edits',json={
        'start':0,'end':clip['end'],'ratio':'16:9','resolution':'720p','reframe':{'mode':'fit'},
        'encoder':'libx264','caption_cues':[]})
    assert edited.status_code==200,edited.text
    assert client.get(edited.json()['download']).status_code==200
    out=root/id/f"edit-{edited.json()['revision']}.mp4"
    out_probe=media_env.probe_media(out)
    assert out_probe['valid'] and out_probe['has_audio']==has_audio
    assert (out_probe['width'],out_probe['height'])==(1280,720)
    assert abs(out_probe['duration']-duration)<.3
    return info,clip,output


def never(*a,**kw):
    raise AssertionError('Speech scoring/transcription must not run for manual fallback')


def use_cached_whisper(monkeypatch):
    if not (MODEL / 'model.bin').is_file():
        pytest.skip('Exact offline Whisper model is not available on this test machine')
    from faster_whisper import WhisperModel
    model=WhisperModel(str(MODEL),device='cpu',compute_type='int8',
                       cpu_threads=2,num_workers=1,local_files_only=True)
    monkeypatch.setattr(ingestion,'_get_whisper_model',lambda *a,**kw:model)


def test_no_audio_import_uses_actual_editor_and_never_calls_speech(env,monkeypatch,tmp_path):
    monkeypatch.setattr(ingestion,'transcribe_video',never)
    monkeypatch.setattr(api,'candidates',never)
    monkeypatch.setattr(api,'rank',never)
    monkeypatch.setattr(diarization,'diarize_speakers',never)
    source=tmp_path/'silent.mp4';make_video(source)
    alice,_=register('silent@example.com')
    bob,_=register('silent-other@example.com')
    result=submit(alice,source,auto_edit='true')
    assert result.status_code==202,result.text
    id=result.json()['id']
    info,clip,out=assert_manual(alice,env,id,3,has_audio=False,reason='no_audio')
    assert info['meta']['manual_import']['auto_edit_skipped']
    assert hashlib.sha256(source.read_bytes()).digest()==hashlib.sha256((env/id/'source.mp4').read_bytes()).digest()
    assert bob.get('/projects/'+id).status_code==404
    assert bob.get('/projects/'+id+'/clips/1/download').status_code==404


def test_speechless_audio_real_cached_whisper_and_audio_preserved(env,monkeypatch,tmp_path):
    use_cached_whisper(monkeypatch)
    monkeypatch.setattr(api,'candidates',never)
    monkeypatch.setattr(api,'rank',never)
    monkeypatch.setattr(diarization,'diarize_speakers',never)
    source=tmp_path/'speechless-noise.mp4';make_video(source,audio='noise',duration=4)
    alice,_=register('noise@example.com')
    r=submit(alice,source)
    assert r.status_code==202,r.text
    id=r.json()['id']
    info,clip,preview=assert_manual(alice,env,id,4,has_audio=True,reason='no_speech')
    assert info['meta']['transcription']['engine']=='faster-whisper'
    def packet_hash(p):
        return subprocess.check_output([media_env.ffmpeg_bin(),'-v','error','-i',str(p),
            '-map','0:a:0','-c:a','copy','-f','hash','-hash','sha256','pipe:1'],timeout=30)
    assert packet_hash(source)==packet_hash(preview)


def test_real_speech_path_still_scores_and_renders(env,monkeypatch,tmp_path):
    use_cached_whisper(monkeypatch)
    if os.name!='nt':
        pytest.skip('Windows offline voice for fixture not available')
    wav=tmp_path/'spoken.wav'
    env0=dict(os.environ,TEST_SPEECH_PATH=str(wav))
    ps="""Add-Type -AssemblyName System.Speech; $s=[System.Speech.Synthesis.SpeechSynthesizer]::new();
    $s.SelectVoice('Microsoft Zira Desktop'); $s.SetOutputToWaveFile($env:TEST_SPEECH_PATH);
    $s.Speak('The blue train arrives at seven. Please bring the little red bag tomorrow.'); $s.Dispose()"""
    subprocess.run([r'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe','-NoProfile','-NonInteractive','-Command',ps],
                   env=env0,check=True,timeout=50,capture_output=True)
    import wave
    with wave.open(str(wav),'rb') as f:
        duration=f.getnframes()/f.getframerate()
    source=tmp_path/'spoken.mp4';make_video(source,audio=wav,duration=duration+0.2)
    alice,_=register('spoken@example.com')
    result=submit(alice,source)
    assert result.status_code==202,result.text
    id=result.json()['id']
    info=wait(alice,id)
    assert 'manual_import' not in info['meta']
    clips=alice.get('/projects/'+id+'/clips').json()
    assert clips and clips[0]['score'] is not None and clips[0]['words']
    transcript=alice.get('/projects/'+id+'/transcript').json()
    words=' '.join(w['text'].strip() for w in transcript['words']).lower()
    assert 'blue train' in words and 'red bag' in words,words
    assert (env/id/'clip-1.mp4').is_file()


def seed_failed(root, source, owner, id, error):
    folder=root/id
    folder.mkdir()
    shutil.copy2(source,folder/'source.mp4')
    (folder/'request.json').write_text(json.dumps({
        'words':None,'query':'','language':None,'target_length':'auto',
        'source_meta':{},'auto_edit':False,'source_url':None,'caption_mode':'auto'}))
    with api.db() as c:
        c.execute('INSERT INTO jobs(id,status,error,owner,team_id) VALUES(?,?,?,?,NULL)',(id,'failed',error,owner))
    api.queue_worker.enqueue_job(api.db_path(),owner=owner,project_id=id,job_type='clip_project',
                                 plan='free',gpu_required=False,payload={},job_id=id)
    api.queue_worker.mark_failed(api.db_path(),id,error)
    return folder


def test_existing_failure_recovery_no_new_charge_or_inference(env,monkeypatch,tmp_path):
    monkeypatch.setattr(ingestion,'transcribe_video',never)
    monkeypatch.setattr(api,'candidates',never)
    source=tmp_path/'legacy.mp4';make_video(source,audio='noise',duration=3)
    alice,owner=register('legacy@example.com')
    bob,_=register('legacy-other@example.com')
    id='a'*32
    folder=seed_failed(env,source,owner,id,manual_import.OLD_NO_SPEECH_ERROR)
    sha=hashlib.sha256((folder/'source.mp4').read_bytes()).digest()
    before=alice.get('/auth/me').json()['used']
    info=alice.get('/projects/'+id).json()
    assert info['manual_recovery_available'] is True and info['job_id']==id
    assert bob.get('/projects/'+id).status_code==404
    assert bob.post('/api/jobs/'+id+'/retry').status_code==403
    # Two owner clicks racing on the same saved failure must dispatch only once.
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier, Lock
    barrier, lock = Barrier(2), Lock()
    dispatches = []
    pool_submit = api.pool.submit
    def recorded_submit(fn, *args, **kwargs):
        if fn is api.process and args and args[0] == id:
            with lock:
                dispatches.append(id)
        return pool_submit(fn, *args, **kwargs)
    monkeypatch.setattr(api.pool, 'submit', recorded_submit)
    def retry():
        barrier.wait(timeout=10)
        return alice.post('/api/jobs/'+id+'/retry')
    with ThreadPoolExecutor(max_workers=2) as retries:
        responses = [retries.submit(retry),retries.submit(retry)]
        responses = [f.result(timeout=30) for f in responses]
    assert all(r.status_code == 200 for r in responses), [r.status_code for r in responses]
    assert dispatches == [id]
    info,clip,preview=assert_manual(alice,env,id,3,has_audio=True,reason='no_speech')
    assert info['meta']['manual_import']['recovered_existing_source']
    assert alice.get('/auth/me').json()['used']==before
    assert hashlib.sha256((folder/'source.mp4').read_bytes()).digest()==sha
    assert json.loads((folder/'request.json').read_text())['manual_no_speech_recovery']
    # Retry a completed job cannot rerender or charge.
    assert alice.post('/api/jobs/'+id+'/retry').status_code==200
    assert alice.get('/auth/me').json()['used']==before


def test_invalid_audio_media_remains_error_and_not_recoverable(env,monkeypatch,tmp_path):
    alice,owner=register('invalid@example.com')
    bad=tmp_path/'bad.mp4';bad.write_bytes(b'not a video')
    r=submit(alice,bad)
    assert r.status_code==422
    assert 'valid video' in r.json()['detail'].lower()
    assert alice.get('/auth/me').json()['used']==0
    id='b'*32
    seed_failed(env,bad,owner,id,manual_import.OLD_NO_SPEECH_ERROR)
    assert not alice.get('/projects/'+id).json().get('manual_recovery_available')


def test_asr_errors_are_not_mislabeled_as_speechless(env,monkeypatch,tmp_path):
    def model_error(*a,**kw):raise RuntimeError('Speech model unavailable for test')
    monkeypatch.setattr(ingestion,'transcribe_video',model_error)
    source=tmp_path/'model-error.mp4';make_video(source,audio='noise')
    alice,_=register('unavailable@example.com')
    r=submit(alice,source)
    assert r.status_code==202
    info=wait(alice,r.json()['id'],expected='failed')
    assert 'Speech model unavailable' in info['error']
    assert not info.get('manual_recovery_available')



def test_owned_direct_recording_link_runs_real_clipping(env,monkeypatch,tmp_path):
    """The ordinary authorized file-link entry point must produce actual playable highlights."""
    from test_ytdlp_finder import Response, transport
    use_cached_whisper(monkeypatch)
    if os.name!='nt':
        pytest.skip('Windows offline voice for fixture not available')
    wav=tmp_path/'direct-speech.wav'
    ps="""Add-Type -AssemblyName System.Speech; $s=[System.Speech.Synthesis.SpeechSynthesizer]::new();
    $s.SelectVoice('Microsoft Zira Desktop'); $s.SetOutputToWaveFile($env:TEST_SPEECH_PATH);
    $s.Speak('The blue train arrives at seven. Please bring the little red bag tomorrow.'); $s.Dispose()"""
    subprocess.run([r'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe','-NoProfile','-NonInteractive','-Command',ps],
                   env=dict(os.environ,TEST_SPEECH_PATH=str(wav)),check=True,timeout=50,capture_output=True)
    import wave
    with wave.open(str(wav),'rb') as f: duration=f.getnframes()/f.getframerate()
    source=tmp_path/'owned.mp4';make_video(source,audio=wav,duration=duration+.2)
    data=source.read_bytes();url='https://files.example.test/original.mp4'
    calls=transport(monkeypatch,{url:Response(data,**{'Content-Type':'video/mp4','Content-Length':str(len(data))})})
    alice,_=register('direct-original@example.com')
    caps=alice.get('/api/capabilities').json()['features']
    assert caps['source_import_max_seconds']==14400 and caps['extended_recordings_enabled'] is False
    r=alice.post('/projects/import-url',json={'url':url,'query':'red bag','language':'en'})
    assert r.status_code==202,r.text
    id=r.json()['id'];info=wait(alice,id)
    assert calls==[url] and (env/id/'source.mp4').read_bytes()==data
    transcript=alice.get('/projects/'+id+'/transcript').json()['words']
    words=' '.join(w['text'].strip() for w in transcript).lower()
    assert 'blue train' in words and 'red bag' in words,words
    clips=alice.get('/projects/'+id+'/clips').json()
    assert clips and clips[0]['score'] is not None and clips[0]['words']
    result=media_env.probe_media(env/id/'clip-1.mp4',local_only=True)
    assert result['valid'] and result['has_audio']
    assert abs(result['duration']-(clips[0]['end']-clips[0]['start']))<.35
    assert alice.get(f'/projects/{id}/clips/1/download').status_code==200
    assert alice.get('/auth/me').json()['used']==r.json()['billed_minutes']==1


def test_free_without_credits_real_manual_export(env,monkeypatch,tmp_path):
    monkeypatch.setenv('CLIPPER_FREE_MODE','1')
    monkeypatch.setattr(ingestion,'transcribe_video',never)
    source=tmp_path/'free-export.mp4';make_video(source)
    original=source.read_bytes()
    client,aid=register('free-export@example.invalid')
    with sqlite3.connect(api.db_path()) as c,c:
        c.execute("UPDATE accounts SET used=2000,extra_credits=13,usage_date='2026-01-01' WHERE id=?",(aid,))
    r=submit(client,source,auto_edit='true')
    assert r.status_code==202,r.text
    assert r.json()['billed_minutes']==0
    pid=r.json()['id']
    assert_manual(client,env,pid,3,has_audio=False,reason='no_audio')
    assert source.read_bytes()==original and (env/pid/'source.mp4').read_bytes()==original
    with sqlite3.connect(api.db_path()) as c:
        assert c.execute('SELECT used,extra_credits,usage_date FROM accounts WHERE id=?',(aid,)).fetchone()==(2000,13,'2026-01-01')
    assert api.billing.list_credit_transactions(api.db_path(),aid)==[]
    assert api.billing.list_usage_ledger(api.db_path(),aid)==[]
