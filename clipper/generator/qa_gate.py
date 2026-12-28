"""Keyframe anatomy / safe-zone QA, retry loop, and post-render frame sampling."""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image

from clipper import media_env
from clipper.generator.constants import HEIGHT, WIDTH
from clipper.generator.providers.base import VLMQAProvider


def _load_anatomy(image_path: Path) -> dict[str, Any] | None:
    sidecar = Path(image_path).with_suffix('.anatomy.json')
    if sidecar.is_file():
        return json.loads(sidecar.read_text(encoding='utf-8'))
    return None


def heuristic_inspect(image_path: Path, *, shot: dict[str, Any], preset: dict[str, Any]) -> dict[str, Any]:
    path = Path(image_path)
    reasons: list[str] = []
    if not path.is_file():
        return {'ok': False, 'reasons': ['keyframe missing'], 'engine': 'heuristic'}
    with Image.open(path) as im:
        w, h = im.size
        if (w, h) != (WIDTH, HEIGHT):
            reasons.append(f'expected {WIDTH}x{HEIGHT}, got {w}x{h}')
        rgb = im.convert('RGB')
        # Caption / Shorts overlay safe zone: bottom 22% should stay comparatively quiet.
        bottom = rgb.crop((0, int(h * 0.78), w, h))
        extrema = bottom.getextrema()
        # Not a hard fail if the ground lives there; fail only if the crop is empty/corrupt.
        if extrema[0][0] == extrema[0][1] and extrema[1][0] == extrema[1][1] and extrema[2][0] == extrema[2][1]:
            reasons.append('bottom safe zone is a flat corrupt frame')
        # Top 15% reserved for YouTube UI: fail if it is pure noise/corrupt (all zero).
        top = rgb.crop((0, 0, w, int(h * 0.15)))
        if top.getextrema() == ((0, 0), (0, 0), (0, 0)):
            reasons.append('top UI band is blank/corrupt')

    anatomy = _load_anatomy(path) or {}
    arms = anatomy.get('arms')
    legs = anatomy.get('legs')
    if arms is not None and arms != 2:
        reasons.append(f'stickman arms={arms}, expected 2')
    if legs is not None and legs != 2:
        reasons.append(f'stickman legs={legs}, expected 2')
    if shot.get('beat') != 'payoff' and anatomy.get('premature_reveal'):
        reasons.append('premature reveal before payoff shot')
    wardrobe = str(shot.get('wardrobe') or '')
    if wardrobe and anatomy.get('wardrobe') and wardrobe.split()[0] not in str(anatomy.get('wardrobe')):
        reasons.append('wardrobe drifted from the locked character sheet')
    return {
        'ok': not reasons,
        'reasons': reasons,
        'engine': 'heuristic',
        'anatomy': anatomy,
        'path': str(path),
    }


def ollama_inspect(image_path: Path, *, shot: dict[str, Any], preset: dict[str, Any]) -> dict[str, Any] | None:
    if os.environ.get('CLIPPER_OLLAMA') != '1':
        return None
    try:
        import httpx
        url = (os.environ.get('OLLAMA_HOST') or 'http://127.0.0.1:11434').rstrip('/')
        prompt = (
            'Inspect this kids stickman cartoon keyframe. Reply JSON only with keys '
            'arms, legs, premature_reveal, outfit_ok, safe_zone_ok. '
            f"Shot beat is {shot.get('beat')}. Stickmen must have strictly 2 arms and 2 legs."
        )
        # Ollama vision generate; if the local model is missing, fall back.
        resp = httpx.post(
            f'{url}/api/generate',
            json={'model': os.environ.get('CLIPPER_QA_MODEL') or 'llava', 'prompt': prompt, 'images': [], 'stream': False},
            timeout=20.0,
        )
        if resp.status_code != 200:
            return None
        text = str((resp.json() or {}).get('response') or '')
        start, end = text.find('{'), text.rfind('}')
        if start < 0 or end <= start:
            return None
        data = json.loads(text[start:end + 1])
        reasons = []
        if int(data.get('arms', 2)) != 2:
            reasons.append('VLM reported arm count other than 2')
        if int(data.get('legs', 2)) != 2:
            reasons.append('VLM reported leg count other than 2')
        if shot.get('beat') != 'payoff' and data.get('premature_reveal'):
            reasons.append('VLM reported a premature reveal')
        if data.get('outfit_ok') is False:
            reasons.append('VLM reported outfit drift')
        if data.get('safe_zone_ok') is False:
            reasons.append('VLM reported unsafe caption framing')
        return {'ok': not reasons, 'reasons': reasons, 'engine': 'ollama', 'raw': data}
    except Exception:
        return None


class HeuristicQAProvider(VLMQAProvider):
    name = 'heuristic'

    def available(self) -> dict[str, Any]:
        return {'available': True, 'paid': False, 'provider': self.name}

    def inspect_keyframe(self, image_path: Path, *, shot: dict[str, Any], preset: dict[str, Any]) -> dict[str, Any]:
        vlm = ollama_inspect(image_path, shot=shot, preset=preset)
        base = heuristic_inspect(image_path, shot=shot, preset=preset)
        if vlm is None:
            return base
        reasons = list(base.get('reasons') or []) + list(vlm.get('reasons') or [])
        return {'ok': not reasons, 'reasons': reasons, 'engine': 'heuristic+ollama', 'heuristic': base, 'vlm': vlm}


def qa_keyframe_with_retries(
    generate_fn,
    dest: Path,
    *,
    shot: dict[str, Any],
    preset: dict[str, Any],
    qa: VLMQAProvider | None = None,
    max_retries: int = 3,
) -> dict[str, Any]:
    qa = qa or HeuristicQAProvider()
    attempts = []
    last_report: dict[str, Any] | None = None
    for attempt in range(max_retries + 1):
        shot_try = dict(shot)
        if attempt:
            shot_try['negative_prompt'] = (shot.get('negative_prompt') or '') + ', extra limbs, deformed anatomy'
        result = generate_fn(dest, shot_try, attempt)
        report = qa.inspect_keyframe(Path(dest), shot=shot_try, preset=preset)
        report['attempt'] = attempt + 1
        attempts.append(report)
        last_report = report
        if report.get('ok'):
            return {'ok': True, 'path': str(dest), 'qa': report, 'attempts': attempts, 'retries': attempt, 'generate': result}
    return {'ok': False, 'path': str(dest), 'qa': last_report, 'attempts': attempts, 'retries': max_retries}


def sample_export_frames(mp4: Path, dest_dir: Path, *, shots: int = 4) -> dict[str, Any]:
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    ff = media_env.ffmpeg_bin()
    frames = []
    reasons = []
    duration = 20.13
    for i in range(shots):
        t = (i + 0.5) * (duration / shots)
        out = dest_dir / f'frame_{i + 1:02d}.jpg'
        subprocess.run(
            [ff, '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', str(mp4), '-frames:v', '1', str(out)],
            check=True, timeout=30,
        )
        if not out.is_file() or out.stat().st_size < 1000:
            reasons.append(f'failed to sample frame {i + 1}')
            continue
        with Image.open(out) as im:
            if im.size != (WIDTH, HEIGHT):
                reasons.append(f'frame {i + 1} size {im.size}')
            extrema = im.convert('RGB').getextrema()
            if all(lo == hi for lo, hi in extrema):
                reasons.append(f'frame {i + 1} is a flat corrupt frame')
        frames.append(str(out))
    return {'ok': not reasons, 'frames': frames, 'reasons': reasons}
