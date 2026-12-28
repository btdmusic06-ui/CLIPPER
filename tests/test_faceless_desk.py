"""Offline workspace tests. All media and input accounts are synthetic."""
import io
import json
from pathlib import Path
from unittest.mock import patch

import pytest
from PIL import Image

from clipper import faceless as f, faceless_desk as d, script_writer


def pixels(fmt='PNG', color=(51,60,172), dims=(50,90)):
    output=io.BytesIO()
    Image.new('RGB',dims,color).save(output,format=fmt)
    return output.getvalue()


def test_picture_readiness_and_no_download(tmp_path):
    with patch('subprocess.run',side_effect=AssertionError('No GPU calls during readiness/blocked generation')):
        assert not d.picture_status(tmp_path/'absent',tmp_path)['available']
        worker=tmp_path/'python';worker.touch()
        assert 'not cached' in d.picture_status(worker,tmp_path)['reason']
        with pytest.raises(RuntimeError,match='not cached'):
            d.render_picture(worker,tmp_path,tmp_path,'Quiet desk at dusk','9:16')


def test_picture_contract_returns_actual_png_and_cleans_scratch(tmp_path,monkeypatch):
    worker=tmp_path/'python';worker.touch()
    root=tmp_path/'hf'/'hub'/'models--stabilityai--sdxl-turbo'/'snapshots'/'test'
    for name in ['unet','vae','text_encoder','text_encoder_2','tokenizer','tokenizer_2','scheduler']:
        (root/name).mkdir(parents=True)
    for name in ['unet','vae','text_encoder','text_encoder_2']:
        (root/name/'test.fp16.safetensors').write_bytes(b'test-only')
    (root/'model_index.json').write_text(json.dumps({
        '_class_name': 'StableDiffusionXLPipeline',
        **{key: [library, sorted(classes)[0]] for key, (library, classes) in d._MODEL_COMPONENTS['sdxl'].items()}
    }), encoding='utf-8')
    assert d.picture_status(worker,tmp_path/'hf')['available']
    def renderer(argv,**kw):
        cfg=json.loads(Path(argv[-1]).read_text())
        assert cfg['local_files_only'] and kw['env']['HF_HUB_OFFLINE']=='1' and '-I' in argv
        assert cfg['scenes'][0]['prompt']=='An amber window'
        Path(cfg['out_dir'],'scene_000.png').write_bytes(pixels(dims=d.PICTURE_DIMS[cfg['aspect_ratio']]))
        return type('R',(),{'returncode':0})()
    monkeypatch.setattr('subprocess.run',renderer)
    raw=d.render_picture(worker,tmp_path/'hf',tmp_path,'An amber window','16:9')
    assert Image.open(io.BytesIO(raw)).size==(1024,576)
    assert not list(tmp_path.glob('picture-*'))


def test_imported_formats_and_local_voice(tmp_path):
    assert Image.open(io.BytesIO(d.normalized_still(pixels()))).format=='JPEG'
    with pytest.raises(ValueError):d.normalized_still(b'not an image')
    with pytest.raises(ValueError):d.normalized_still(pixels('GIF'))
    with pytest.raises(ValueError):d.normalized_still(bytes(6*1024**2+1))
    with patch.object(f,'_synthesize_edge_tts',side_effect=AssertionError('No remote voice')):
        path,words,duration,label=f._synthesize_voiceover('Hands fold a bright paper bird.',tmp_path,'local:captions')
        assert path.is_file() and words[-1]['end']==pytest.approx(duration) and label=='captions only'


def test_writer_uses_desired_shots_and_never_uses_nonlocal_server(monkeypatch):
    assert 'Exact structure (6 scenes)' in script_writer.prompt_for('why shadows move',30,scene_count=6)
    monkeypatch.setenv('CLIPPER_OLLAMA_URL','https://invalid.example')
    with patch('http.client.HTTPConnection',side_effect=AssertionError('No outgoing request')):
        assert d.local_writer('Private local script',2) is None
        with pytest.raises(script_writer.NoModel):script_writer.ask_model('Private local script',30)


def test_authenticated_routes_and_imported_job(tmp_path,monkeypatch):
    from clipper import api
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api,'ROOT',tmp_path)
    client=TestClient(api.app)
    assert client.get('/api/faceless/picture/status').status_code==401
    assert client.post('/api/faceless/picture',json={'prompt':'A lamp','shape':'1:1'}).status_code==401
    overrides=api.app.dependency_overrides
    monkeypatch.setitem(overrides,api.current_account,lambda:{'id':'synthetic-owner'})
    monkeypatch.setattr(f,'_resolve_worker_python',lambda:None)
    assert not client.get('/api/faceless/picture/status').json()['available']
    assert client.post('/api/faceless/picture',json={'prompt':'A honey bee','shape':'1:1'}).status_code==503
    # Hold the queued job for inspection; do not invoke hosts, models or real user files.
    monkeypatch.setattr(f._POOL,'submit',lambda *args,**kwargs:None)
    story={'hook':'A tiny butterfly','script':'Then the wind lifts its paper wings.','visual_mode':'owned_stills',
           'scene_visuals':['The wall','The bird','The wind'],'voice':'local:captions','engine':'ffmpeg'}
    files=[('photos',('test.png',pixels(), 'image/png')) for _ in range(3)]
    result=client.post('/api/faceless/imported-jobs',data={'story':json.dumps(story)},files=files)
    assert result.status_code==202, result.text
    job=result.json(); assert job['visual_mode']=='owned_stills' and job['ambient_music'] is False
    assert len(list((tmp_path/'faceless'/job['id']/'imported-stills').glob('*.jpg')))==3
    assert client.post('/api/faceless/imported-jobs',data={'story':json.dumps(story)},files=files[:1]).status_code==422
    assert client.post('/api/faceless/jobs',json=story).status_code==422

@pytest.mark.skipif(not f.media_env.find_binary('ffmpeg') or not f.media_env.find_binary('ffprobe'),reason='FFmpeg/FFprobe not installed')
def test_real_local_montage_export(tmp_path,monkeypatch):
    # Exercise the real GPU-independent compositor and only synthetic source images.
    # No model loads, model downloads, user files, or outside providers are needed.
    monkeypatch.setattr(f.media_env,'capabilities',lambda:{'nvenc':{'available':False}})
    monkeypatch.setattr(f,'_run_visual_worker',lambda *a,**k:pytest.fail('Imported images must not invoke AI'))
    monkeypatch.setattr(f,'_ollama_enrich_scene_prompts',lambda *a,**k:pytest.fail('No scene writer on imported plans'))
    monkeypatch.setattr(d,'voices',lambda:[])
    colors=[(220,20,20),(20,220,20),(20,20,220)]
    job=f.create_job(tmp_path/'jobs.db',tmp_path,'local-fixture',
           script='The red light shines. A green leaf lifts. The blue sky opens.',
           scene_visuals=['Red light','Green leaf','Blue sky'],voice='local:captions',
           aspect_ratio='9:16',visual_mode='owned_stills',imported_images=[d.normalized_still(pixels(color=c)) for c in colors],run_async=False)
    assert job['status']=='complete',job.get('error')
    media=f.resolve_job_media(tmp_path/'jobs.db',tmp_path,job['id'],'local-fixture',kind='video')
    result=f.media_env.probe_media(media)
    assert result['width']==1080 and result['height']==1920
    assert result['video_codec']=='h264' and result['audio_codec']=='aac' and result['duration']>3
    # Pixel checks on three actual exported frames prove the user's three sources were used in order.
    times=[0.35,result['duration']*.50,result['duration']*.83]
    for i,offset in enumerate(times):
        import subprocess
        rgb=subprocess.check_output([f.media_env.ffmpeg_bin(),'-v','error','-ss',str(offset),'-i',str(media),
                                     '-frames:v','1','-vf','crop=120:120:480:600,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'])
        assert len(rgb)==3 and rgb[i] > max(rgb[(i+1)%3],rgb[(i+2)%3])+35, (i,offset,list(rgb))
