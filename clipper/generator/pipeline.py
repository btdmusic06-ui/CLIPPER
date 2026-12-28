"""End-to-end Short generation: plan → TTS → keyframes/QA → animate → audio → composite."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Callable

from clipper.generator.audio_synth import render_lane_audio
from clipper.generator.captions_ass import write_ass
from clipper.generator.compositor import compose_short
from clipper.generator.constants import SHOT_DURATION_S, TOTAL_DURATION_S
from clipper.generator.planner import load_preset, load_storyboard, plan_storyboard, save_storyboard
from clipper.generator.providers.registry import resolve_providers
from clipper.generator.qa_gate import qa_keyframe_with_retries, sample_export_frames

ProgressFn = Callable[[dict[str, Any]], None]


def _progress(cb: ProgressFn | None, **payload: Any) -> None:
    if cb:
        cb(payload)


def generate_short(
    workdir: Path,
    *,
    storyboard: dict[str, Any] | None = None,
    storyboard_path: Path | None = None,
    prompt: str = '',
    title: str = '',
    lane: str = 'comedy',
    hook: str = '',
    premise: str = '',
    takeaway: str = '',
    style_preset: str = 'ricks_clips_stickman',
    provider_mode: str = 'auto',
    voice: str | None = None,
    qa_strict: bool = True,
    progress: ProgressFn | None = None,
) -> dict[str, Any]:
    workdir = Path(workdir)
    for name in ('keyframes', 'clips', 'audio', 'qa'):
        (workdir / name).mkdir(parents=True, exist_ok=True)

    if storyboard is None and storyboard_path:
        storyboard = load_storyboard(Path(storyboard_path))
    if storyboard is None:
        storyboard = plan_storyboard(
            title=title, lane=lane, hook=hook, premise=premise, takeaway=takeaway,
            prompt=prompt, style_preset=style_preset,
        )
    save_storyboard(storyboard, workdir / 'storyboard.json')
    preset = load_preset(storyboard.get('style_preset') or style_preset)
    providers = resolve_providers(provider_mode)
    tts = providers['tts']
    image = providers['image']
    video = providers['video']
    qa = providers['qa']

    _progress(progress, stage='tts', shot_index=0, message='Synthesizing voiceover beats')
    beats = []
    tts_kwargs = {}
    if voice:
        tts_kwargs['voice'] = voice
    for shot in storyboard['shots']:
        fitted = tts.synthesize(shot['voiceover'], workdir / 'audio' / f"beat_{shot['index']:02d}", **tts_kwargs)
        fitted['index'] = shot['index']
        beats.append(fitted)
        _progress(progress, stage='tts', shot_index=shot['index'], message=f"VO beat {shot['index']} fitted")

    keyframes = []
    qa_retries = 0
    for shot in storyboard['shots']:
        shot = dict(shot, lane=storyboard.get('lane') or lane)
        dest = workdir / 'keyframes' / f"shot_{shot['index']:02d}.png"

        def _gen(path: Path, shot_try: dict[str, Any], attempt: int, _shot=shot):
            return image.generate_keyframe(
                _shot['visual_prompt'], path, shot=shot_try, preset=preset, seed=1000 + _shot['index'] + attempt,
            )

        _progress(progress, stage='keyframes', shot_index=shot['index'], message=f"Generating keyframe {shot['index']}")
        gated = qa_keyframe_with_retries(_gen, dest, shot=shot, preset=preset, qa=qa, max_retries=3)
        qa_retries += int(gated.get('retries') or 0)
        if qa_strict and not gated.get('ok'):
            raise RuntimeError(f"Keyframe QA failed for shot {shot['index']}: {gated.get('qa')}")
        keyframes.append(gated)

    clips = []
    for shot, key in zip(storyboard['shots'], keyframes):
        dest = workdir / 'clips' / f"shot_{shot['index']:02d}.mp4"
        _progress(progress, stage='animate', shot_index=shot['index'], message=f"Animating shot {shot['index']}")
        clips.append(video.animate_shot(Path(key['path']), dest, shot=shot, duration_s=SHOT_DURATION_S, preset=preset))

    _progress(progress, stage='audio', message='Mastering lane music, SFX, and ducked voiceover')
    audio = render_lane_audio(workdir / 'audio', beats, lane=storyboard.get('lane') or lane, duration_s=TOTAL_DURATION_S)
    ass = write_ass(audio['words'], workdir / 'captions.ass')
    if not ass['report']['ok']:
        raise RuntimeError(f"Caption QA failed: {ass['report']}")

    _progress(progress, stage='composite', message='Compositing 1080x1920 Short')
    mp4 = workdir / 'short.mp4'
    composed = compose_short([Path(c['path']) for c in clips], Path(audio['master']), Path(ass['path']), mp4)

    _progress(progress, stage='post_qa', message='Sampling export frames')
    frames = sample_export_frames(mp4, workdir / 'qa')
    if qa_strict and not frames.get('ok'):
        raise RuntimeError(f'Post-render QA failed: {frames}')

    report = {
        'ok': True,
        'mp4_path': str(mp4),
        'storyboard_path': str(workdir / 'storyboard.json'),
        'storyboard_id': storyboard['id'],
        'title': storyboard.get('title'),
        'lane': storyboard.get('lane'),
        'style_preset': storyboard.get('style_preset'),
        'provider_mode': provider_mode,
        'providers': {'image': image.name, 'video': video.name, 'tts': tts.name, 'qa': qa.name},
        'qa_retries': qa_retries,
        'keyframes': [{'path': k['path'], 'qa': k.get('qa')} for k in keyframes],
        'captions': ass['report'],
        'audio': {'master': audio['master'], 'lane': audio['lane']},
        'probe': composed['probe'],
        'post_qa': frames,
        'words': audio['words'],
        'duration_s': composed['duration_s'],
    }
    (workdir / 'qa_report.json').write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
    _progress(progress, stage='done', message='Short ready', mp4_path=str(mp4))
    return report
