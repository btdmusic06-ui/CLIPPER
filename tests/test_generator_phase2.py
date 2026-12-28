"""Phase 2 tests: storyboard, providers, QA retries, and one CPU stickman Short."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from PIL import Image, ImageDraw
from PIL.PngImagePlugin import PngInfo

from clipper.generator import pipeline, planner, qa_gate, timing
from clipper.generator.providers.base import CostCapExceeded, ImageProvider, ProviderUnavailable
from clipper.generator.providers.cloud_fal import FalProvider
from clipper.generator.providers.cloud_revana import (
    FALLBACK_TIERS,
    HttpResult,
    RevanaProvider,
    snap_duration,
)
from clipper.generator.providers.local_comfy import LocalComfyProvider, select_pipeline
from clipper.generator.providers.local_rig import AnatomyError, LocalRigProvider, draw_character


CONCEPT = {
    'title': 'Stickman vs One Tiny Mosquito',
    'lane': 'comedy',
    'hook': 'Camping feels perfect until one tiny mosquito shows up.',
    'premise': 'He tries to swat it and misses. The mosquito slips into his ear and the campsite panics.',
    'takeaway': 'The tiniest bug always wins the trip.',
    'style_preset': 'ricks_clips_stickman',
}


def test_preset_locks_wardrobe_anatomy_and_safe_zones():
    preset = planner.load_preset('ricks_clips_stickman')
    assert preset['anatomy']['arms'] == 2 and preset['anatomy']['legs'] == 2
    assert '2 arms' in preset['anatomy']['hard_constraint']
    assert preset['safe_zones']['caption_margin_v'] == 420
    assert preset['safe_zones']['top_clear_pct'] == 15
    assert preset['safe_zones']['bottom_clear_pct'] == 22
    wardrobes = {item['wardrobe'] for item in preset['characters']}
    assert 'red-and-white striped host shirt' in wardrobes
    assert 'orange hoodie' in wardrobes
    assert 'teal hoodie' in wardrobes
    assert 'purple vest with glasses' in wardrobes
    assert 'painterly' in preset['background']['style']
    assert preset['voice']['voice'] == 'en-US-GuyNeural'
    assert preset['voice']['rate'] == '+4%'


def test_planner_builds_a_validated_four_shot_storyboard(tmp_path: Path):
    storyboard = planner.write_storyboard(CONCEPT, tmp_path / 'storyboard.json')
    assert storyboard['style_preset'] == 'ricks_clips_stickman'
    assert storyboard['duration_s'] == 20.13
    assert [shot['beat'] for shot in storyboard['shots']] == ['hook', 'setup', 'escalation', 'payoff']
    assert storyboard['shots'][-1]['end'] == 20.13
    assert storyboard['character_sheet'][0]['id'] == 'host'
    setting = storyboard['setting']
    for shot in storyboard['shots']:
        assert shot['word_count'] <= 13
        assert shot['estimated_duration_s'] <= timing.MAX_BEAT_S
        assert 'exactly 2 arms' in shot['visual_prompt']
        assert 'exactly 2 legs' in shot['visual_prompt']
        assert setting in shot['visual_prompt']
        assert 'striped host shirt' in shot['visual_prompt']
    saved = json.loads((tmp_path / 'storyboard.json').read_text(encoding='utf-8'))
    assert saved['title'] == CONCEPT['title']
    lessons = planner.plan_storyboard({**CONCEPT, 'lane': 'lessons', 'title': 'How To Share'})
    assert 'kitchen' in lessons['setting']
    assert lessons['setting'] != setting


def test_comfy_vram_tiers_select_wan_flux_or_cpu(monkeypatch):
    assert select_pipeline(None) == 'cpu'
    assert select_pipeline(4096) == 'insufficient'
    assert select_pipeline(6143) == 'insufficient'
    assert select_pipeline(6144) == 'flux-schnell+lightweight'
    assert select_pipeline(12287) == 'flux-schnell+lightweight'
    assert select_pipeline(12288) == 'wan2.1-i2v'
    monkeypatch.delenv('COMFYUI_URL', raising=False)
    monkeypatch.delenv('CLIPPER_COMFYUI_URL', raising=False)
    monkeypatch.delenv('CLIPPER_COMFY_WORKFLOW', raising=False)
    dark = LocalComfyProvider({'vram_total_mb': None, 'gpu_name': None, 'vram_free_mb': None})
    assert dark.status().available is False
    assert 'CPU' in dark.status().reason
    light = LocalComfyProvider({'vram_total_mb': 8192, 'gpu_name': 'Test', 'vram_free_mb': 7000})
    assert light.status().details['pipeline'] == 'flux-schnell+lightweight'
    assert light.status().available is False
    monkeypatch.setenv('COMFYUI_URL', 'http://127.0.0.1:8188')
    monkeypatch.setenv('CLIPPER_COMFY_WORKFLOW', 'workflow.json')
    wan = LocalComfyProvider({'vram_total_mb': 16384, 'gpu_name': 'Test', 'vram_free_mb': 12000})
    status = wan.status()
    assert status.available is True
    assert status.details['pipeline'] == 'wan2.1-i2v'
    assert status.tier == 'free'


def test_rig_refuses_extra_limbs_and_passes_a_real_keyframe(tmp_path: Path):
    with pytest.raises(AnatomyError):
        draw_character(ImageDraw.Draw(Image.new('RGB', (10, 10))), {'fill': [1, 2, 3]}, {'x': 1, 'feet': 1, 'scale': 1}, 'joy', arm_count=3)
    provider = LocalRigProvider()
    assert provider.status().available is True
    assert provider.status().details['cost_usd'] == 0
    path = provider.generate_keyframe('a sunny park', tmp_path / 'frame.png', metadata={
        'lane': 'comedy', 'beat': 'hook', 'emotion': 'shock',
        'characters': planner.load_preset()['characters'][:2],
    })
    verdict = qa_gate.inspect_keyframe(path)
    assert verdict.passed, verdict.reasons
    assert verdict.arms == 2 and verdict.legs == 2
    assert verdict.safe_zone is True
    unsafe = provider.generate_keyframe('too high', tmp_path / 'unsafe.png', metadata={'unsafe': True, 'beat': 'hook'})
    rejected = qa_gate.inspect_keyframe(unsafe)
    assert rejected.passed is False
    assert any('safe zone' in reason for reason in rejected.reasons)


def test_qa_retries_then_accepts_and_stops_at_three():
    good = _labeled_frame(arms=2, legs=2)
    calls = []

    def produce(attempt, previous):
        calls.append(None if previous is None else list(previous.reasons))
        if attempt < 2:
            return _labeled_frame(arms=3, legs=2, name=f'bad-{attempt}.png')
        return good

    report = qa_gate.qa_with_retries(produce, max_retries=3)
    assert report.passed is True
    assert report.retries == 2
    assert calls[0] is None
    assert calls[1] and 'arms' in calls[1][0]
    assert 'exactly 2 arms' in qa_gate.corrective_negative(calls[1])

    def always_bad(attempt, previous):
        del previous
        return _labeled_frame(arms=3, legs=2, name=f'never-{attempt}.png')

    with pytest.raises(qa_gate.QARejected) as caught:
        qa_gate.qa_with_retries(always_bad, max_retries=3)
    assert caught.value.retries == 3


def test_fal_stays_offline_without_a_key_and_sends_the_env_key(monkeypatch, tmp_path: Path):
    monkeypatch.delenv('FAL_KEY', raising=False)
    monkeypatch.delenv('FAL_API_KEY', raising=False)
    quiet = FalProvider(api_key='')
    assert quiet.status().available is False
    calls = []

    def transport(method, url, headers, body):
        calls.append((method, url, headers, body))
        if method == 'POST':
            return 200, json.dumps({'images': [{'url': 'https://cdn.example/frame.png'}]}).encode()
        return 200, b'png-bytes'

    with pytest.raises(ProviderUnavailable):
        quiet.generate_keyframe('park', tmp_path / 'nope.png')
    assert calls == []
    monkeypatch.setenv('FAL_KEY', 'fal-test-key')
    provider = FalProvider(transport=transport)
    assert 'fal-test-key' not in json.dumps(provider.status().as_dict())
    provider.generate_keyframe('park', tmp_path / 'frame.png')
    method, url, headers, body = calls[0]
    assert method == 'POST' and url == 'https://fal.run/fal-ai/flux/schnell'
    assert headers['Authorization'] == 'Key fal-test-key'
    assert json.loads(body)['prompt'] == 'park'
    assert calls[1][2] == {}


def test_revana_fallback_tiers_and_offline_without_a_key(monkeypatch):
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    source = Path('clipper/generator/providers/cloud_revana.py').read_text(encoding='utf-8')
    assert 'REVANA_API_KEY' in source
    assert 'rk_' not in source and 'sk-' not in source
    budget = FALLBACK_TIERS['budget_cloud']
    cinematic = FALLBACK_TIERS['cinematic_cloud']
    assert budget['image_models'] == ['nano-banana-2']
    assert budget['video_models'] == ['wan-3.0', 'veo-3.1-fast']
    assert cinematic['image_models'] == ['nano-banana-pro', 'gpt-image-2']
    assert cinematic['video_models'] == ['kling-4.0', 'seedance-2.5']
    assert snap_duration(5.03, 'wan-3.0') == 5
    assert snap_duration(5.03, 'veo-3.1-fast') == 6
    assert snap_duration(5.03, 'kling-4.0') == 5
    provider = RevanaProvider(api_key='')
    assert provider.status().available is False
    assert 'free local tier' in provider.status().reason
    assert provider.status().details['configured'] is False
    with pytest.raises(ProviderUnavailable):
        provider.quote_image('a park')


def test_revana_quote_submit_poll_and_cost_cap(monkeypatch, tmp_path: Path):
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    calls = []

    def transport(method, url, headers, body):
        calls.append({'method': method, 'url': url, 'headers': dict(headers), 'body': body})
        if url.endswith('/data/models.json'):
            assert 'Authorization' not in headers
            return HttpResult(503, b'{}')
        if url.endswith('/generations/quote'):
            payload = json.loads(body)
            if payload['input'].get('prompt', '').startswith('expensive'):
                return HttpResult(200, json.dumps({'quoted_usd': 4.0, 'reserved_usd': 5.0}).encode())
            return HttpResult(200, json.dumps({
                'quoted_usd': 0.03, 'reserved_usd': 0.04, 'estimated_seconds': 6, 'enough_credit': True,
            }).encode())
        if url.endswith('/generations'):
            return HttpResult(200, json.dumps({'id': 'gen_test', 'status': 'queued'}).encode())
        if url.endswith('/generations/gen_test'):
            return HttpResult(200, json.dumps({
                'id': 'gen_test', 'status': 'succeeded',
                'output': {'urls': ['https://api.revana.si/v1/generations/gen_test/content']},
                'cost_usd': 0.03,
            }).encode())
        if url.endswith('/content'):
            assert headers.get('Authorization') == 'Bearer revana-test-key'
            return HttpResult(200, b'\x89PNG\r\n\x1a\n')
        raise AssertionError(url)

    provider = RevanaProvider(api_key='revana-test-key', transport=transport)
    resolved = provider.client.resolve_tier('budget_cloud')
    assert resolved['source'] == 'fallback'
    assert resolved['image_id'] == 'nano-banana-2'
    assert resolved['video_id'] == 'wan-3.0'
    with pytest.raises(CostCapExceeded):
        provider.generate_keyframe('expensive explosion', tmp_path / 'nope.png')
    assert not any(call['url'].endswith('/generations') and call['method'] == 'POST' for call in calls)

    calls.clear()
    path = provider.generate_keyframe('sunny park stickman', tmp_path / 'frame.png', negative_prompt='extra legs')
    assert path.read_bytes().startswith(b'\x89PNG')
    quote = next(call for call in calls if call['url'].endswith('/quote'))
    submit = next(call for call in calls if call['url'].endswith('/generations') and call['method'] == 'POST')
    assert quote['headers']['Authorization'] == 'Bearer revana-test-key'
    assert 'Idempotency-Key' not in quote['headers']
    assert submit['headers']['Idempotency-Key']
    quoted = json.loads(quote['body'])
    submitted = json.loads(submit['body'])
    assert quoted['model'] == 'nano-banana-2'
    assert quoted['max_cost_usd'] == FALLBACK_TIERS['budget_cloud']['image_cap_usd']
    assert submitted['max_cost_usd'] == quoted['max_cost_usd']
    assert submitted['input']['aspect_ratio'] == '9:16'
    assert 'extra legs' in submitted['input']['prompt']
    assert 'revana-test-key' not in json.dumps(provider.status().as_dict())


def test_revana_live_catalog_prefers_a_listed_model():
    def transport(method, url, headers, body):
        del method, headers, body
        if url.endswith('models.json'):
            payload = {'models': [
                {'id': 'veo-3.1-fast', 'kind': 'video'},
                {'id': 'gpt-image-2', 'kind': 'image'},
            ]}
            return HttpResult(200, json.dumps(payload).encode())
        raise AssertionError(url)

    client_budget = RevanaProvider(api_key='revana-test-key', transport=transport).client
    budget = client_budget.resolve_tier('budget_cloud')
    assert budget['source'] == 'live'
    assert budget['video_id'] == 'veo-3.1-fast'
    assert budget['image_id'] == 'nano-banana-2'
    assert budget['image_source'] == 'fallback'
    cinematic = client_budget.resolve_tier('cinematic_cloud')
    assert cinematic['image_id'] == 'gpt-image-2'
    assert cinematic['video_id'] == 'kling-4.0'


def test_auto_mode_stays_on_the_free_puppet(monkeypatch):
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    monkeypatch.delenv('FAL_KEY', raising=False)
    monkeypatch.delenv('FAL_API_KEY', raising=False)
    monkeypatch.delenv('COMFYUI_URL', raising=False)
    monkeypatch.delenv('CLIPPER_COMFY_WORKFLOW', raising=False)
    provider = pipeline.choose_provider('auto')
    assert provider.name == 'local_rig'
    assert provider.status().tier == 'free'
    with pytest.raises(ProviderUnavailable):
        pipeline.choose_provider('revana')
    with pytest.raises(ProviderUnavailable):
        pipeline.choose_provider('fal')


def test_cpu_stickman_short_renders_without_paid_keys(monkeypatch, tmp_path: Path):
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    monkeypatch.delenv('FAL_KEY', raising=False)
    monkeypatch.delenv('FAL_API_KEY', raising=False)
    result = pipeline.generate_stickman_short(CONCEPT, tmp_path / 'short', provider_mode='cpu', offline_tts=True)
    probe = result['probe']
    assert result['provider'] == 'local_rig'
    assert probe['width'] == 1080 and probe['height'] == 1920
    assert abs(probe['duration'] - 20.13) < 0.02
    assert round(probe['duration'], 2) == 20.13
    assert probe['video_codec'] == 'h264' and probe['profile'] == 'High'
    assert probe['audio_codec'] == 'aac' and probe['sample_rate'] == 48000 and probe['channels'] == 2
    assert result['qa_report'] and all(row['passed'] and row['arms'] == 2 and row['legs'] == 2 for row in result['qa_report'])
    assert result['frame_audit'] == []
    storyboard = json.loads(Path(result['storyboard_path']).read_text(encoding='utf-8'))
    assert len(storyboard['shots']) == 4
    assert (tmp_path / 'short' / 'short.mp4').is_file()


def _labeled_frame(arms: int, legs: int, name: str = 'labeled.png') -> Path:
    folder = Path('/tmp/clipex-qa')
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    image = Image.new('RGB', (1080, 1920), (180, 150, 90))
    draw = ImageDraw.Draw(image)
    for y in range(0, 1920, 20):
        shade = 40 + (y // 20) % 180
        draw.rectangle((0, y, 1080, y + 20), fill=(shade, shade, shade))
    draw.ellipse((460, 760, 620, 920), outline=(20, 16, 14), width=8)
    draw.line((540, 920, 540, 1200), fill=(20, 16, 14), width=8)
    info = PngInfo()
    info.add_text('clipex_arms', str(arms))
    info.add_text('clipex_legs', str(legs))
    info.add_text('clipex_characters', '1')
    info.add_text('clipex_subject_top_pct', '42.00')
    info.add_text('clipex_subject_bottom_pct', '70.00')
    info.add_text('clipex_subject_cx_pct', '50.00')
    image.save(path, pnginfo=info)
    return path


def test_provider_contract_cannot_be_instantiated():
    with pytest.raises(TypeError):
        ImageProvider()
