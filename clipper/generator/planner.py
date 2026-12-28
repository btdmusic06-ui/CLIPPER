"""Turn a concept into a validated 4-shot storyboard.

The planner is deterministic and does not call a language model, so a Short
can be planned at no cost before any pixels are rendered.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from clipper.generator.timing import (
    BEAT_NAMES,
    BEAT_WINDOWS,
    MAX_BEAT_S,
    MAX_WORDS_PER_BEAT,
    SHOT_COUNT,
    TOTAL_DURATION_S,
    shot_bounds,
)
from clipper.generator.tts_edge import fit_line, speech_duration

PRESET_DIR = Path(__file__).resolve().parent / 'style_presets'
LANES = ('comedy', 'lessons', 'games')


def load_preset(preset_id: str = 'ricks_clips_stickman') -> dict[str, Any]:
    path = PRESET_DIR / f'{preset_id}.json'
    if not path.is_file():
        raise FileNotFoundError(f'unknown style preset: {preset_id}')
    data = json.loads(path.read_text(encoding='utf-8'))
    if data.get('id') != preset_id:
        raise ValueError(f'preset file {path.name} does not match id {preset_id}')
    anatomy = data.get('anatomy') or {}
    if int(anatomy.get('arms', 0)) != 2 or int(anatomy.get('legs', 0)) != 2:
        raise ValueError('stickman preset must lock exactly 2 arms and 2 legs')
    return data


def pick_cast(preset: dict[str, Any], title: str) -> list[dict[str, Any]]:
    """Host plus one locked supporting character, stable for a given title."""
    characters = list(preset['characters'])
    host = next(item for item in characters if item['id'] == 'host')
    others = [item for item in characters if item['id'] != 'host']
    choice = others[sum(ord(char) for char in title) % len(others)]
    return [host, choice]


def _clean(text: str) -> str:
    return ' '.join(str(text or '').split())


def split_premise(premise: str) -> tuple[str, str]:
    text = _clean(premise)
    if not text:
        return 'He tries the obvious plan.', 'Then the plan flips on him.'
    parts = [part.strip() for part in re.split(r'(?<=[.!?])\s+', text) if part.strip()]
    if len(parts) >= 2:
        return parts[0], ' '.join(parts[1:])
    words = text.split()
    if len(words) < 4:
        return text, 'Then everything flips at once.'
    mid = max(2, len(words) // 2)
    return ' '.join(words[:mid]), ' '.join(words[mid:])


def _spoken(text: str) -> tuple[str, float]:
    line, rate = fit_line(text)
    return line, round(speech_duration(line, rate), 4)


def _prompt(preset: dict[str, Any], shot_text: str, beat: str, setting: str, cast: list[dict[str, Any]]) -> str:
    wardrobe = ', '.join(f"{item['name']} in a {item['wardrobe']}" for item in cast)
    ref = preset.get('style_ref_path')
    ref_bit = f' Style reference image: {ref}.' if ref else ''
    return (
        f"Ricks Clips stickman short, {beat} shot. {setting} "
        f"Characters: {wardrobe}. Each character has exactly 2 arms and exactly 2 legs, "
        f"a round outlined head, a clothed pill body, stick limbs, and a ground shadow. "
        f"Warm painterly storybook background with gentle blur. Subject centered in the "
        f"middle 55 percent safe zone, top 15 percent clear, bottom 22 percent clear. "
        f"Action: {shot_text}.{ref_bit}"
    )


def plan_storyboard(concept: dict[str, Any]) -> dict[str, Any]:
    """Build a 4-shot storyboard. Raises ValueError when the concept is incomplete."""
    title = _clean(concept.get('title'))
    lane = _clean(concept.get('lane')).lower()
    hook = _clean(concept.get('hook'))
    takeaway = _clean(concept.get('takeaway'))
    if not title or not hook or not takeaway:
        raise ValueError('a storyboard needs a title, hook, and takeaway')
    if lane not in LANES:
        raise ValueError(f'lane must be one of {", ".join(LANES)}')
    preset_id = _clean(concept.get('style_preset') or 'ricks_clips_stickman')
    preset = load_preset(preset_id)
    setup, twist = split_premise(str(concept.get('premise') or ''))
    spoken_bits = [_spoken(hook), _spoken(setup), _spoken(twist), _spoken(takeaway)]
    cast = pick_cast(preset, title)
    setting = preset['background']['lanes'][lane]['setting']
    shots = []
    for index, beat in enumerate(BEAT_NAMES):
        text, estimate = spoken_bits[index]
        start, end = shot_bounds(index)
        motion = preset['motion'][beat]
        shots.append({
            'index': index,
            'beat': beat,
            'start': start,
            'end': end,
            'vo_window': list(BEAT_WINDOWS[index]),
            'vo_text': text,
            'word_count': len(text.split()),
            'estimated_duration_s': estimate,
            'visual_prompt': _prompt(preset, text, beat, setting, cast),
            'negative_prompt': preset['negative_prompt'],
            'camera': motion['camera'],
            'emotion': motion['emotion'],
            'sfx': motion['sfx'],
        })
    storyboard = {
        'version': 1,
        'title': title,
        'lane': lane,
        'style_preset': preset_id,
        'duration_s': TOTAL_DURATION_S,
        'shot_duration_s': round(TOTAL_DURATION_S / SHOT_COUNT, 4),
        'fps': preset['canvas']['fps'],
        'width': preset['canvas']['width'],
        'height': preset['canvas']['height'],
        'setting': setting,
        'style_ref_path': preset.get('style_ref_path'),
        'character_sheet': cast,
        'anatomy': {'arms': 2, 'legs': 2},
        'negative_prompt': preset['negative_prompt'],
        'shots': shots,
    }
    validate_storyboard(storyboard)
    return storyboard


def validate_storyboard(storyboard: dict[str, Any]) -> None:
    shots = storyboard.get('shots') or []
    if len(shots) != SHOT_COUNT:
        raise ValueError('storyboard must contain exactly 4 shots')
    if [shot['beat'] for shot in shots] != list(BEAT_NAMES):
        raise ValueError('shots must follow hook, setup, escalation, payoff')
    previous = 0.0
    settings = storyboard.get('setting')
    if not settings:
        raise ValueError('storyboard is missing a locked setting')
    for shot in shots:
        if shot['start'] < previous - 1e-6:
            raise ValueError('shot windows overlap or run backwards')
        previous = shot['end']
        words = str(shot['vo_text']).split()
        if not words or len(words) > MAX_WORDS_PER_BEAT:
            raise ValueError(f"beat {shot['beat']} must be 1 to {MAX_WORDS_PER_BEAT} words")
        if float(shot['estimated_duration_s']) > MAX_BEAT_S:
            raise ValueError(f"beat {shot['beat']} runs past {MAX_BEAT_S:.2f}s")
        prompt = shot['visual_prompt']
        if 'exactly 2 arms' not in prompt or 'exactly 2 legs' not in prompt:
            raise ValueError('visual prompt dropped the limb constraint')
        if settings not in prompt:
            raise ValueError('visual prompt dropped the locked setting')
        if storyboard['negative_prompt'] not in shot['negative_prompt']:
            raise ValueError('shot is missing the preset negative prompt')
    if abs(float(shots[-1]['end']) - TOTAL_DURATION_S) > 1e-6:
        raise ValueError('final shot must end at 20.13 seconds')
    ids = [item['id'] for item in storyboard.get('character_sheet') or []]
    if 'host' not in ids or len(ids) < 2:
        raise ValueError('character sheet must keep the host and one locked wardrobe')


def write_storyboard(concept: dict[str, Any], path: str | Path) -> dict[str, Any]:
    storyboard = plan_storyboard(concept)
    dest = Path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(storyboard, indent=2), encoding='utf-8')
    return storyboard
