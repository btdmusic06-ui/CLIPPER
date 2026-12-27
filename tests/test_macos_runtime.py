"""Platform-policy and native bootstrap regressions, runnable on Windows/Linux/Mac.

Mocked Darwin branches verify behavior, not native macOS execution. Actual
FFmpeg/creative/API tests and the --portable preflight run separately.
"""
from __future__ import annotations

import io
import subprocess
from pathlib import Path

import pytest
from fastapi import HTTPException

from clipper import (cutout, desktop_serve, faceless, ingestion, macos_preflight,
                     macos_speech, media_env, platform_runtime, telemetry,
                     video_gen, video_tools)


def test_mac_runtime_platform_support():
    p = platform_runtime.mac_local_support
    assert p(system='darwin', machine='arm64', version='14.0').supported
    assert p(system='darwin', machine='aarch64', version='26.2.1').supported
    assert not p(system='darwin', machine='arm64', version='13.6').supported
    assert not p(system='darwin', machine='arm64', version='').supported
    intel = p(system='darwin', machine='x86_64', version='26.2.1')
    assert not intel.supported and 'online' in intel.reason
    assert not p(system='linux', machine='arm64', version='14.0').supported


def test_mac_desktop_writable_paths_and_cpu_local_only(tmp_path, monkeypatch):
    import os
    from unittest.mock import patch
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setattr(platform_runtime, 'mac_local_support', lambda: platform_runtime.MacLocalSupport(True, 'arm64', '14.0'))
    # configure_macos_desktop writes the actual process env; patch.dict restores
    # the complete snapshot even if an assertion fails, avoiding test pollution.
    with patch.dict(os.environ):
        for key in ('CLIPPER_HOME', 'CLIPPER_DATA', 'CLIPPER_MODELS', 'HF_HOME', 'CLIPPER_DESKTOP_HOME'):
            os.environ.pop(key, None)
        expected = tmp_path / 'Library' / 'Application Support' / 'CLIPPER'
        values = platform_runtime.mac_desktop_defaults(tmp_path)
        assert Path(values['CLIPPER_DATA']) == expected/'data'
        assert Path(values['CLIPPER_HOME']) == expected/'engine'
        assert Path(values['CLIPPER_MODELS']) == expected/'engine'/'models'
        data = tmp_path/'Synthetic home with spaces'/'data'
        os.environ.update(CLIPPER_DATA=str(data),CLIPPER_NVENC='1',CLIPPER_WHISPER_DEVICE='cuda',
                          OLLAMA_HOST='https://not-called.example.invalid')
        platform_runtime.configure_macos_desktop()
        assert Path(os.environ['CLIPPER_DATA']) == data
        assert Path(os.environ['CLIPPER_HOME']) == data.parent/'engine'
        assert Path(os.environ['CLIPPER_MODELS']) == data.parent/'engine'/'models'
        assert os.environ['CLIPPER_NVENC'] == '0'
        assert os.environ['CLIPPER_WHISPER_DEVICE'] == 'cpu'
        assert os.environ['CLIPPER_WHISPER_BATCH'] == '0'
        assert all(os.environ[k]=='http://127.0.0.1:11434' for k in ('CLIPPER_OLLAMA_URL','OLLAMA_HOST','OLLAMA_URL'))


def test_intel_preflight_and_startup_stop_before_imports(monkeypatch):
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setattr(platform_runtime, 'mac_local_support', lambda: platform_runtime.MacLocalSupport(False,'x86_64','14.0','Open CLIPEX online.'))
    monkeypatch.setattr(macos_preflight.importlib, 'import_module', lambda *_: pytest.fail('must not import unsupported runtime'))
    status = macos_preflight.check_runtime()
    assert status['ready'] is False and not status['checks'] and 'online' in status['reason']
    with pytest.raises(RuntimeError, match='online'):
        platform_runtime.configure_macos_desktop()


def test_mac_never_probes_or_uses_cuda_nvenc(monkeypatch):
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setenv('CLIPPER_NVENC', '1')
    monkeypatch.setattr(media_env.shutil, 'which', lambda *_: pytest.fail('CUDA discovery not allowed on macOS'))
    monkeypatch.setattr(media_env.subprocess,'run',lambda *_a,**_k: pytest.fail('CUDA probe not allowed on macOS'))
    assert not media_env._probe_cuda_and_gpu()['available']
    assert not telemetry._gpu_metrics()['available']
    assert not media_env.nvenc_available()
    assert not media_env.should_use_gpu(True)
    assert 'libx264' in media_env.video_encoder_args(True)
    assert 'h264_nvenc' not in media_env.video_encoder_args(True)


def test_mac_whisper_cpu_even_with_stale_cuda_capability(tmp_path, monkeypatch):
    pytest.importorskip('faster_whisper')
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setattr(media_env, 'configure_cuda_dlls', lambda: [])
    monkeypatch.setattr(media_env, 'configure_model_cache_env', lambda: tmp_path)
    monkeypatch.setattr(media_env, 'capabilities', lambda: {'cuda':{'available':True}})
    calls=[]
    def run(path,size,device,compute,language):
        calls.append((device,compute));return [{'text':'synthetic','start':0,'end':1}],{'device':device}
    monkeypatch.setattr(ingestion, '_run_whisper', run)
    words,meta=ingestion.transcribe_video(str(tmp_path/'fixture.mp4'), device='cuda')
    assert words and meta['device']=='cpu' and calls==[('cpu','int8')]


def test_mac_heavy_video_workers_fail_before_job_or_network(tmp_path, monkeypatch):
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setenv('CLIPPER_MODELS',str(tmp_path/'models'))
    bogus=tmp_path/'not to run';bogus.write_text('fixture')
    monkeypatch.setenv('CLIPPER_VIDEOGEN_PYTHON',str(bogus))
    monkeypatch.setattr(video_gen,'_PROBE_CACHE',None)
    monkeypatch.setattr(video_gen,'_PROBE_CACHE_AT',0.0)
    monkeypatch.setattr(video_gen,'_probe_worker_env',lambda *_:pytest.fail('must not probe CUDA worker'))
    monkeypatch.setattr(video_gen,'is_model_cached',lambda *_:pytest.fail('must not inspect CUDA model cache'))
    assert video_gen.worker_python() is None and faceless._resolve_worker_python() is None
    status=video_gen.probe_video_gen(refresh=True)
    assert not status['ready'] and not status['available'] and 'macOS' in status['reason']
    with pytest.raises(HTTPException) as e:
        video_gen.create_job(tmp_path/'db',tmp_path,'synthetic',mode='text_to_video',prompt='A synthetic test',require_ready=False)
    assert e.value.status_code==503
    monkeypatch.setattr(media_env,'capabilities',lambda:{'nvenc':{'available':False}})
    monkeypatch.setattr(faceless.render_engines,'probe_render_engines',lambda **_: {'engines':{}})
    fo=faceless.get_options();assert not fo['available'] and not any(m['available'] for m in fo['visual_modes'])
    with pytest.raises(ValueError,match='macOS'):
        faceless.create_job(tmp_path/'db',tmp_path,'synthetic',script='A synthetic test')
    assert not (tmp_path/'db').exists()


def test_missing_native_background_runtime_does_not_download(tmp_path, monkeypatch):
    monkeypatch.setattr(platform_runtime, 'is_macos', lambda: True)
    monkeypatch.setattr(cutout, 'runtime_available', lambda: False)
    monkeypatch.setattr(cutout, 'model_path', lambda: tmp_path/'not-downloaded.onnx')
    monkeypatch.setattr(cutout, '_download', lambda: pytest.fail('no model download'))
    status=cutout.prepare();assert not status['available'] and not status['ready'] and not status['downloading']
    monkeypatch.setattr(media_env, 'find_binary', lambda name:name)
    with pytest.raises(RuntimeError,match='ONNX CPU'):
        video_tools.create_job('synthetic','remove_background',{},'fixture.mp4',io.BytesIO(b''))


def test_native_speech_selects_language_and_never_uses_user_text_as_option(tmp_path,monkeypatch):
    voices=macos_speech.parse_voices('Alex                 en_US # Demo\nMonica               es_ES # Demo\n-unsafe              en_US # skip\n')
    assert voices==[('Alex','en-us'),('Monica','es-es')]
    assert macos_speech.choose_voice(voices,'es')=='Monica'
    with pytest.raises(RuntimeError,match='No installed'):
        macos_speech.choose_voice(voices,'fr')
    with pytest.raises(ValueError):
        macos_speech.choose_voice(voices,'-f.env')
    monkeypatch.setattr(macos_speech,'executable',lambda:'/usr/bin/say')
    monkeypatch.setattr(macos_speech,'installed_voices',lambda:voices)
    monkeypatch.setattr(media_env,'find_binary',lambda name:'ffmpeg')
    calls=[];text='-f harmless synthetic phrase'
    def run(args,**kw):
        calls.append(args)
        if args[0]=='/usr/bin/say':
            assert text not in args and Path(args[args.index('-f')+1]).read_text('utf-8')==text
            Path(args[args.index('-o')+1]).write_bytes(b'aiFF-fixture')
        else:Path(args[-1]).write_bytes(b'WAV-fixture')
        return subprocess.CompletedProcess(args,0)
    monkeypatch.setattr(macos_speech.subprocess,'run',run)
    out=tmp_path/'Application Support'/'speech.wav'
    assert macos_speech.synthesize(text,out,language='es')=='Monica'
    assert output_valid(out) and len(calls)==2


def output_valid(path:Path)->bool:
    return path.is_file() and path.stat().st_size>0


def test_real_cpu_dub_caption_render_in_path_with_spaces_and_apostrophe(tmp_path, monkeypatch):
    # A small synthetic color video and plain calibration tone. No provider,
    # speech model, copyrighted media, or actual user files are used.
    import math
    import struct
    import wave
    from clipper import dubbing
    exe=media_env.find_binary('ffmpeg')
    fp=media_env.find_binary('ffprobe')
    if not exe or not fp:
        pytest.skip('local FFmpeg/ffprobe unavailable')
    root=tmp_path/"Synthetic Owner's Library"/'Application Support'
    root.mkdir(parents=True)
    source=root/'source.mp4'
    subprocess.run([exe,'-nostdin','-v','error','-y','-f','lavfi','-i','color=c=gray:s=192x108:r=10:d=2',
                    '-c:v','libx264','-threads','1','-pix_fmt','yuv420p',str(source)],check=True,timeout=30)
    def speech(_text,path,**_kwargs):
        with wave.open(str(path),'wb') as w:
            w.setnchannels(1);w.setsampwidth(2);w.setframerate(48000)
            w.writeframes(b''.join(struct.pack('<h', int(1800*math.sin(2*math.pi*400*i/48000))) for i in range(48000)))
        return {'engine':'synthetic-tone','voice':'fixture','audio_stats':{'mean_volume_db':-28.0}}
    monkeypatch.setattr(dubbing,'synthesize_speech',speech)
    monkeypatch.setenv('CLIPPER_WATERMARK','0')
    item=dubbing.dub_clip('synthetic',root,source,{'start':0,'end':2,'words':[]},1,target_language='en',
                         translated_text='Synthetic local test',burn_captions=True)
    rendered=root/'dubs'/f"{item['id']}.mp4"
    info=media_env.probe_media(rendered)
    assert info['valid'] and info['video_codec']=='h264' and info['has_audio']
