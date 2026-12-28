"""Wire a concept into one finished Stickman Short on the free tier."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from clipper.generator import compositor, planner, qa_gate
from clipper.generator.providers.base import ProviderUnavailable
from clipper.generator.providers.cloud_fal import FalProvider
from clipper.generator.providers.cloud_revana import RevanaProvider
from clipper.generator.providers.local_comfy import LocalComfyProvider
from clipper.generator.providers.local_rig import LocalRigProvider
from clipper.generator.timing import FPS, FRAMES_PER_SHOT


def choose_provider(mode: str = 'auto'):
    """Pick a visual backend. `auto` never selects a paid cloud provider."""
    selected = (mode or 'auto').strip().lower().replace('-', '_')
    if selected in {'cpu', 'local_rig', 'puppet', 'free', 'local'}:
        return LocalRigProvider()
    if selected in {'comfy', 'local_comfy'}:
        provider = LocalComfyProvider()
        if not provider.status().available:
            raise ProviderUnavailable(provider.status().reason)
        return provider
    if selected in {'fal', 'cloud_fal'}:
        provider = FalProvider()
        if not provider.status().available:
            raise ProviderUnavailable(provider.status().reason)
        return provider
    if selected in {'revana', 'budget_cloud', 'cinematic_cloud', 'cloud_revana'}:
        tier = 'cinematic_cloud' if selected == 'cinematic_cloud' else 'budget_cloud'
        provider = RevanaProvider(tier=tier)
        if not provider.status().available:
            raise ProviderUnavailable(provider.status().reason)
        return provider
    comfy = LocalComfyProvider()
    if comfy.status().available:
        return comfy
    return LocalRigProvider()


def generate_stickman_short(
    concept: dict[str, Any],
    output_dir: str | Path,
    *,
    provider_mode: str = 'cpu',
    offline_tts: bool = True,
) -> dict[str, Any]:
    """Plan, draw, speak, and master one Short. Default mode is the CPU puppet."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    storyboard = planner.write_storyboard(concept, output_dir / 'storyboard.json')
    provider = choose_provider(provider_mode)
    clips: list[Path] = []
    reports = []
    for shot in storyboard['shots']:
        key_path = output_dir / f"keyframe_{shot['index']}.png"
        clip_path = output_dir / f"shot_{shot['index']}.mp4"

        def produce(attempt: int, previous, shot=shot, key_path=key_path):
            negative = shot['negative_prompt']
            if previous is not None and not previous.passed:
                negative = f'{negative}, {qa_gate.corrective_negative(previous.reasons)}'
            metadata = {
                'lane': storyboard['lane'],
                'beat': shot['beat'],
                'emotion': shot['emotion'],
                'characters': storyboard['character_sheet'],
                'attempt': attempt,
            }
            return provider.generate_keyframe(
                shot['visual_prompt'], key_path,
                negative_prompt=negative, seed=1000 + shot['index'] * 17 + attempt,
                metadata=metadata,
            )

        report = qa_gate.qa_with_retries(produce, qa_gate.inspect_keyframe, max_retries=3)
        provider.animate(
            report.path, clip_path,
            duration_s=FRAMES_PER_SHOT / FPS,
            motion=shot['camera'],
            prompt=shot['visual_prompt'],
            seed=1000 + shot['index'],
            metadata={
                'lane': storyboard['lane'],
                'beat': shot['beat'],
                'emotion': shot['emotion'],
                'characters': storyboard['character_sheet'],
            },
        )
        clips.append(clip_path)
        reports.append(report.as_dict())
    master = compositor.render_foundation(
        {'lane': storyboard['lane'], 'beats': [shot['vo_text'] for shot in storyboard['shots']]},
        output_dir, clips, offline_tts=offline_tts,
    )
    frames = qa_gate.sample_export_frames(master, output_dir / 'qa_frames')
    frame_errors = qa_gate.audit_export_frames(frames)
    if frame_errors:
        raise RuntimeError('exported frames failed QA: ' + '; '.join(frame_errors))
    probe = compositor.probe_export(master)
    result = {
        'mp4_path': str(master),
        'storyboard_path': str(output_dir / 'storyboard.json'),
        'provider': provider.name,
        'qa_report': reports,
        'frame_audit': frame_errors,
        'probe': probe,
    }
    (output_dir / 'render_report.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    return result
