"""Phase 2: planner, providers, QA gate, and a CPU-only Stickman Short with zero paid keys."""
from __future__ import annotations

import json
from pathlib import Path

from clipper.generator.pipeline import generate_short
from clipper.generator.planner import list_presets, plan_storyboard, validate_storyboard
from clipper.generator.providers.base import hardware_profile
from clipper.generator.providers.registry import describe_providers, resolve_providers
from clipper.generator.qa_gate import heuristic_inspect


def test_preset_and_planner_four_beat_arc():
    presets = list_presets()
    assert any(p['id'] == 'ricks_clips_stickman' for p in presets)
    board = plan_storyboard(
        title='Stickman vs. One Tiny Mosquito',
        lane='comedy',
        hook='Camping in the woods is super peaceful until one tiny mosquito buzzes by.',
        premise='The stickman swings a pan and misses every time.',
        takeaway='The tiniest bug always wins the camping trip.',
    )
    assert validate_storyboard(board)['ok'] is True
    assert [s['beat'] for s in board['shots']] == ['hook', 'setup', 'escalation', 'payoff']
    assert all(len(s['voiceover'].split()) <= 16 for s in board['shots'])
    assert board['shots'][0]['reveal_allowed'] is False
    assert board['shots'][3]['reveal_allowed'] is True
    assert '2 arms and 2 legs' in board['style_lock']


def test_cpu_providers_need_no_paid_keys(monkeypatch):
    for key in ('FAL_KEY', 'REPLICATE_API_TOKEN', 'KLING_API_KEY', 'GOOGLE_API_KEY', 'RUNWAY_API_KEY'):
        monkeypatch.delenv(key, raising=False)
    info = describe_providers()
    assert info['paid_keys_required'] is False
    resolved = resolve_providers('local_rig')
    assert resolved['image'].name == 'local_rig'
    assert resolved['video'].paid is False
    profile = hardware_profile()
    assert profile['cpu_fallback'] == 'local_rig'


def test_keyframe_anatomy_sidecar(tmp_path: Path):
    resolved = resolve_providers('local_rig')
    dest = tmp_path / 'shot.png'
    shot = {'index': 1, 'emotion': 'shock', 'wardrobe': 'orange hoodie', 'lane': 'comedy', 'beat': 'hook'}
    resolved['image'].generate_keyframe('prompt', dest, shot=shot, preset={}, seed=1)
    report = heuristic_inspect(dest, shot=shot, preset={})
    assert report['ok'] is True
    anatomy = json.loads(dest.with_suffix('.anatomy.json').read_text())
    assert anatomy['arms'] == 2 and anatomy['legs'] == 2


def test_generate_stickman_short_cpu_only(tmp_path: Path, monkeypatch):
    for key in ('FAL_KEY', 'REPLICATE_API_TOKEN', 'KLING_API_KEY', 'GOOGLE_API_KEY', 'RUNWAY_API_KEY', 'CLIPPER_COMFYUI_URL'):
        monkeypatch.delenv(key, raising=False)
    result = generate_short(
        tmp_path / 'short',
        prompt='Camping is peaceful until one tiny mosquito buzzes by. The tiniest bug always wins.',
        title='Stickman vs. One Tiny Mosquito',
        lane='comedy',
        provider_mode='local_rig',
        qa_strict=True,
    )
    mp4 = Path(result['mp4_path'])
    assert mp4.is_file()
    probe = result['probe']
    assert probe['width'] == 1080 and probe['height'] == 1920
    assert abs(probe['duration'] - 20.13) < 0.15
    assert probe['vcodec'] == 'h264' and probe['acodec'] == 'aac'
    assert result['captions']['skipped_words'] == 0
    assert result['captions']['overlapping_intervals'] == 0
    assert result['post_qa']['ok'] is True
    assert len(result['keyframes']) == 4
    for key in result['keyframes']:
        anatomy = json.loads(Path(key['path']).with_suffix('.anatomy.json').read_text())
        assert anatomy['arms'] == 2 and anatomy['legs'] == 2
    assert result['providers']['image'] == 'local_rig'
