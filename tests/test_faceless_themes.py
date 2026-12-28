"""Theme selection stays concrete through planning and local worker admission."""
import json
from pathlib import Path

import pytest

from clipper import faceless as f
from clipper.faceless_themes import ADDITIONAL_THEMES


def test_theme_catalog_published_and_distinct(monkeypatch, tmp_path):
    monkeypatch.setattr(f.faceless_desk, 'voices', lambda: [])
    monkeypatch.setattr(f.media_env, 'capabilities', lambda: {})
    monkeypatch.setattr(f, '_resolve_worker_python', lambda: None)
    monkeypatch.setattr(f, '_resolve_hf_home', lambda: tmp_path)
    monkeypatch.setattr(f.faceless_desk, 'picture_status', lambda *_: {'available': False})
    monkeypatch.setattr(f.faceless_kokoro, 'status', lambda: {})
    monkeypatch.setattr(f.render_engines, 'probe_render_engines', lambda: {'engines': {}})
    monkeypatch.setattr(f.render_engines, 'list_render_templates', lambda: [])
    monkeypatch.setattr(f.render_engines, 'sanitize_render_engines_for_public', lambda x: x)
    options = f.get_options()
    assert len(f.THEMES) == len(options['themes']) == 15
    assert len({t['id'] for t in f.THEMES}) == 15
    assert len({t['visual_style'] for t in f.THEMES}) == 15
    assert len({(tuple(t['orb_a']), tuple(t['orb_b'])) for t in f.THEMES}) == 15
    assert set(f._THEME_MAP) == {t['id'] for t in options['themes']}
    for theme in options['themes']:
        assert set(theme) == {'id', 'label', 'description', 'accent_hex', 'orb_a', 'orb_b'}
        assert theme['accent_hex'] in f.HIGHLIGHT_COLORS
        for color in ('orb_a', 'orb_b'):
            assert len(theme[color]) == 3 and all(0 <= channel <= 255 for channel in theme[color])


@pytest.mark.parametrize('theme', ADDITIONAL_THEMES, ids=lambda t: t['id'])
@pytest.mark.parametrize('mode', ['ai_scenes', 'ai_motion'])
def test_local_worker_handoff_preserves_theme(tmp_path, monkeypatch, theme, mode):
    # No actual model process. Exercise real enqueue, planning, worker config and
    # final metadata writing using an isolated transport/result fixture.
    model = tmp_path / 'local_model'
    model.mkdir()
    runtime = tmp_path / 'python.exe'
    runtime.write_bytes(b'fixture')
    monkeypatch.setattr(f, '_resolve_worker_python', lambda: runtime)
    monkeypatch.setattr(f, '_resolve_hf_home', lambda: model)
    monkeypatch.setattr(f.faceless_desk, 'sdxl_snapshot', lambda _: model)
    monkeypatch.setattr(f.faceless_desk, 'ltx_snapshot', lambda _: model)
    monkeypatch.setattr(f.faceless_desk, 'voices', lambda: [])
    monkeypatch.setattr(f, 'trusted_python', lambda _: runtime)
    monkeypatch.setattr(f, 'worker_env', lambda **_: {})
    monkeypatch.setattr(f.media_env, 'ffmpeg_bin', lambda: 'fixture-ffmpeg')
    monkeypatch.setattr(f.media_env, 'capabilities', lambda: {})
    monkeypatch.setattr(f.media_env, 'probe_media', lambda _: {'width': 1080, 'height': 1920, 'duration': 3.0, 'has_audio': False})
    monkeypatch.setattr(f, '_synthesize_voiceover', lambda *_: (None, [], 2.65, 'fixture'))
    monkeypatch.setattr(f, '_build_readability_gradient', lambda *_: tmp_path / 'grad.png')
    monkeypatch.setattr(f, '_save_poster_from_scene', lambda *_: None)
    def clip(_ff, _src, output, *_args, **_kwargs):
        output.write_bytes(b'fixture clip')
    monkeypatch.setattr(f, '_render_ken_burns_clip', clip)
    monkeypatch.setattr(f, '_normalize_motion_clip', clip)
    def compose(_ff, _clips, _w, _h, _voice, _ambient, _ass, _grad, output, _root, **kwargs):
        output.write_bytes(b'fixture output')
        return 'fixture'
    monkeypatch.setattr(f, '_compose_faceless_video', compose)
    monkeypatch.setattr(f, '_ollama_enrich_scene_prompts', lambda *_a, **_k: pytest.fail('explicit storyboard must not invoke model'))

    configs = []
    class Worker:
        def __init__(self, command, **kwargs):
            cfg = json.loads(Path(command[-1]).read_text(encoding='utf-8'))
            configs.append(cfg)
            assert cfg['local_files_only'] is True
            files = []
            ext = '.png' if mode == 'ai_scenes' else '.mp4'
            for i, scene in enumerate(cfg['scenes']):
                # The chosen medium must lead: SDXL token windows may truncate later terms.
                assert scene['prompt'].startswith(theme['visual_style'])
                assert 'paper boat' in scene['prompt']
                assert 'soft afternoon' in scene['prompt']
                dest = Path(cfg['out_dir']) / f'scene_{i:03d}{ext}'
                dest.write_bytes(b'fixture visual')
                files.append(str(dest))
            self.stdout = [json.dumps({'type': 'done', 'files': files})]
        def __enter__(self):
            return self
        def __exit__(self, *_args):
            pass
        def wait(self, **kwargs):
            return 0
    monkeypatch.setattr(f.subprocess, 'Popen', Worker)

    db = tmp_path / 'jobs.db'
    job = f.create_job(db, tmp_path, 'owner-fixture', theme=theme['id'],
                       script='Style: soft afternoon\nNarration: A paper boat floats downstream.',
                       scene_visuals=['a paper boat on the water'], visual_mode=mode,
                       captions_enabled=False, run_async=False)
    assert job['status'] == 'complete', job.get('error')
    assert job['theme'] == theme['id']
    assert f.get_job(db, job['id'], 'owner-fixture')['theme'] == theme['id']
    assert f.get_job(db, job['id'], 'other-fixture') is None
    meta = json.loads((tmp_path / 'faceless' / job['id'] / 'meta.json').read_text(encoding='utf-8'))
    assert meta['theme'] == theme['id']
    assert meta['style_prompt'].startswith(theme['visual_style'])
    assert meta['scenes'] == configs[0]['scenes']
    assert meta['has_audio'] is False
    assert job['ambient_music'] is False


def test_theme_reaches_unguided_scene_even_with_long_visual_description(monkeypatch):
    theme = f._THEME_MAP['comic_stickman']
    parsed = f.parse_faceless_input('A boat floats.', theme_id=theme['id'])
    monkeypatch.setattr(f, '_ollama_enrich_scene_prompts', lambda *_a, **_k: ['a boat ' + 'long description ' * 60])
    scenes = f.plan_visual_scenes('A boat floats.', [], 4, parsed['style_prompt'], [])
    assert scenes[0]['prompt'].startswith(theme['visual_style'])
    assert 'a boat' in scenes[0]['prompt']
