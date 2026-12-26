"""Regression coverage for subtitle layers. Real renders use only isolated data and local CPU."""
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from clipper.advanced import captions
from clipper.branding import Brand, branded_captions
from clipper.caption_policy import policy_fields, preserve_source
from clipper.editor import Edit, Timeline, prepare, timeline_spec


def test_caption_policy_is_non_destructive_and_reversible():
    words = [{'start': 0, 'end': 3, 'text': 'Original transcript'}]
    original = dict(start=0, end=3, words=words, caption_mode='auto', source_has_captions=True)
    spec = prepare(original, Edit(start=0, end=3, words=['Edited transcript']))
    assert preserve_source(spec) and 'Dialogue: 0' not in captions(spec)
    assert 'My title' in branded_captions(spec, Brand(hook_text='My title'))
    assert spec['words'][0]['text'] == 'Edited transcript'
    assert original['words'] == words
    spec = prepare(original, Edit(start=0, end=3, caption_mode='generate'))
    assert 'Original transcript' in captions(spec)
    for mode, should_hide in [('source', True), ('generate', False), ('auto', True)]:
        ts = timeline_spec(original, Timeline(segments=[dict(start=0,end=1),dict(start=1,end=2)], caption_mode=mode))
        assert preserve_source(ts) is should_hide
        assert all(preserve_source(part) is should_hide for part in ts['parts'])
    assert not preserve_source(policy_fields({}))
    assert not preserve_source(dict(caption_mode='auto', source_has_captions=False))


def test_legacy_evidence_cache_is_bounded_and_never_ocr_on_list(tmp_path, monkeypatch):
    from collections import OrderedDict
    from clipper import caption_policy as policy
    source = tmp_path / 'old-source.mp4'
    source.write_bytes(b'old source')
    monkeypatch.setattr(policy, '_EVIDENCE', OrderedDict())
    monkeypatch.setattr(policy, '_EVIDENCE_MAX', 2)
    calls = []
    def detector(*args):
        calls.append(args)
        return True
    monkeypatch.setattr(policy, 'detect_source_captions', detector)
    original = dict(start=1.0, end=4.0, words=[dict(start=1.0, end=3.0, text='same words')])
    preview = original.copy()
    policy.cached_source(source, preview)
    assert 'source_has_captions' not in preview and not calls
    policy.inspect_source(source, original.copy())
    policy.cached_source(source, preview)
    assert preview['source_has_captions'] is True and len(calls)==1
    policy.inspect_source(source, original.copy())
    assert len(calls)==1
    changed = dict(original, words=[dict(start=1.0, end=3.0, text='other words')])
    policy.inspect_source(source, changed)
    assert len(calls)==2
    source.write_bytes(b'new source, other bytes')
    policy.inspect_source(source, original.copy())
    assert len(calls)==3
    assert len(policy._EVIDENCE)==2
    assert all('same words' not in repr(k) and 'other words' not in repr(k) for k in policy._EVIDENCE)


@pytest.fixture
def isolated_studio(monkeypatch, tmp_path):
    # No real model/service, customer account, paid API, publishing worker or DB.
    monkeypatch.setenv('CLIPPER_HOME', str(tmp_path))
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    monkeypatch.setenv('CLIPPER_FACE_CROP', '0')
    monkeypatch.setenv('CLIPPER_OLLAMA', '0')
    monkeypatch.setenv('CLIPPER_NVENC', '0')
    from clipper import api, media_env
    from clipper.analysis import diarization
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setattr(media_env, 'capabilities', lambda **kw: {'opencv': {'available': False}})
    monkeypatch.setattr(diarization, 'diarize_speakers', lambda source: {'available': False})
    client = TestClient(api.app)  # Deliberately do not run the scheduler startup lifecycle.
    creds = dict(email='caption-layer@example.test', password='isolated-only-not-a-real-password')
    assert client.post('/auth/register', json=creds).status_code == 201
    assert client.post('/auth/login', json=creds).status_code == 200
    yield client, tmp_path
    client.close()


def _upload(studio, source, words, mode='auto'):
    client, root = studio
    with source.open('rb') as video:
        response = client.post('/projects', files={'video': ('source.mp4', video, 'video/mp4')},
                               data={'transcript': json.dumps(words), 'caption_mode': mode})
    assert response.status_code == 202, response.text
    project = response.json()['id']
    for _ in range(600):
        status = client.get('/projects/' + project).json()
        if status['status'] in {'failed','complete'}:
            break
        time.sleep(0.25)
    assert status['status'] == 'complete', status
    base = f'/projects/{project}/clips'
    clip = client.get(base).json()[0]
    assert client.get(base + '/1/captions.srt').status_code == 200
    assert '-->' in client.get(base + '/1/captions.vtt').text
    response = client.get(base + '/1/download')
    assert response.status_code == 200 and b'ftyp' in response.content[:40]
    return root / project, base, clip


def _frame(path, at):
    import cv2
    cap = cv2.VideoCapture(str(path))
    try:
        cap.set(cv2.CAP_PROP_POS_MSEC, at*1000)
        ok, data = cap.read()
        assert ok
        return cv2.resize(data,(540,960),interpolation=cv2.INTER_AREA)
    finally:
        cap.release()


def _delta(a,b):
    # Compare pixels in the actual subtitle band, not just ASS/config metadata.
    import numpy as np
    diff = np.abs(a[600:910].astype('int16') - b[600:910].astype('int16'))
    return float((diff.max(axis=2) > 45).mean())


@pytest.mark.skipif(not shutil.which('ffmpeg'),reason='FFmpeg needed for a real Studio render')
def test_real_studio_clean_and_preserve(isolated_studio):
    client, temp = isolated_studio
    source=temp/'clean.mp4'
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','lavfi','-i','color=c=black:s=432x768:r=10',
                    '-t','16','-threads','2','-pix_fmt','yuv420p',str(source)],check=True)
    words=[{'start':0,'end':8,'text':'Look at the blue river'}, {'start':8,'end':16,'text':'Watch the orange sunset'}]
    folder,base,c=_upload(isolated_studio,source,words)
    assert c['caption_mode']=='auto' and c['source_has_captions'] is False
    assert len(c['words'])==2
    orig=_frame(source,1)
    assert _delta(orig,_frame(folder/'clip-1.mp4',1))>0.005
    edit=client.post(base+'/1/edits',json={'start':0,'end':3,'caption_mode':'source'})
    assert edit.status_code==200,edit.text
    rev = edit.json()['revision']
    assert json.loads((folder/f'edit-{rev}.json').read_text())['caption_mode']=='source'
    assert _delta(orig,_frame(folder/f'edit-{rev}.mp4',1))<0.002


@pytest.mark.skipif(not os.environ.get('CLIPEX_CAPTION_REVIEW_PROJECT'),
                    reason='Optional local regression with an explicitly provided prior test project')
def test_confirmed_source_and_corrected_export(isolated_studio, monkeypatch):
    client,_ = isolated_studio
    original = Path(os.environ['CLIPEX_CAPTION_REVIEW_PROJECT'])
    source = original/'source.mp4'
    words = json.loads((original/'transcript.json').read_text(encoding='utf-8-sig'))['words']
    folder,base,c=_upload(isolated_studio,source,words)
    assert c['source_has_captions'] is True and c['caption_mode']=='auto'
    assert c['words'] and 'Dialogue: 0' not in (folder/'clip-1.ass').read_text()
    old_start = json.loads((original/'manifest.json').read_text(encoding='utf-8-sig'))[0]['start']
    differences=[]
    for t in (1.5,6.5,12):
        absolute=c['start']+t
        if not (old_start<=absolute) or absolute>=c['end']: continue
        reference=_frame(source,absolute)
        before=_delta(reference,_frame(original/'clip-1.mp4',absolute-old_start))
        after=_delta(reference,_frame(folder/'clip-1.mp4',t))
        print(f'subtitle ROI @ {absolute:.2f}s: old={before:.5f}; corrected={after:.5f}')
        differences.append((before,after))
    assert len(differences)==3 and all(after<before/2 for before,after in differences)
    # Simulate the prior installed app's existing project: no persisted
    # detection. GET must not OCR, even on repeated Studio opens.
    from collections import OrderedDict
    from clipper import caption_policy as policy
    monkeypatch.setattr(policy, '_EVIDENCE', OrderedDict())
    real_detector=policy.detect_source_captions
    ocr_calls=[]
    def count_ocr(*args):
        ocr_calls.append(args)
        return real_detector(*args)
    monkeypatch.setattr(policy, 'detect_source_captions', count_ocr)
    manifest=folder/'manifest.json'
    legacy=json.loads(manifest.read_text())
    for item in legacy:
        item.pop('source_has_captions', None)
        item.pop('caption_mode', None)
    manifest.write_text(json.dumps(legacy))
    for _ in range(3):
        assert 'source_has_captions' not in client.get(base).json()[0]
    assert not ocr_calls
    result=client.post(base+'/1/edits',json={'start':c['start'], 'end':c['start']+3})
    assert result.status_code==200,result.text
    assert result.json()['source_has_captions'] is True
    assert len(ocr_calls)==1
    for _ in range(3):
        assert client.get(base).json()[0]['source_has_captions'] is True
    assert len(ocr_calls)==1
    assert manifest.read_text()==json.dumps(legacy), 'do not rewrite original metadata'
    raw={'segments':[{'start':c['start'], 'end':c['start']+3}], 'caption_mode':'generate',
         'brand':{'style':'pop', 'accent':'#FF00FF', 'highlight':'#FF00FF'}}
    r=client.post(base+'/1/timeline',json=raw)
    assert r.status_code==200,r.text
    assert len(ocr_calls)==1, 'timeline rerender must reuse original source evidence'
    rev=r.json()['revision']
    styled=_frame(folder/f'edit-{rev}.mp4',1.5)
    src_frame=_frame(source,c['start']+1.5)
    restored=_delta(src_frame,styled)
    assert restored>differences[0][1]+0.004
    def magenta_count(frame):
        blue,green,red=frame[600:910].transpose(2,0,1)
        return int(((blue>175) & (red>175) & (green<95)).sum())
    assert magenta_count(styled)>magenta_count(src_frame)+100
    assert json.loads((folder/f'edit-{rev}.json').read_text())['brand']['style']=='pop'
    print('Selected Pop/magenta template: added',magenta_count(styled)-magenta_count(src_frame),'magenta pixels in subtitle band')
