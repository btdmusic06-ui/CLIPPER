"""Concept → locked 4-shot storyboard JSON."""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path
from typing import Any

from clipper.generator.constants import BEATS, LANES, PRESET_ID, SHOT_DURATION_S, TOTAL_DURATION_S, VO_WINDOWS
from clipper.generator.providers.tts_edge import tighten_line

PRESET_DIR = Path(__file__).parent / 'style_presets'


def load_preset(preset_id: str = PRESET_ID) -> dict[str, Any]:
    path = PRESET_DIR / f'{preset_id}.json'
    if not path.is_file():
        raise FileNotFoundError(f'Unknown style preset: {preset_id}')
    return json.loads(path.read_text(encoding='utf-8'))


def list_presets() -> list[dict[str, Any]]:
    items = []
    for path in sorted(PRESET_DIR.glob('*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        items.append({'id': data.get('id', path.stem), 'label': data.get('label', path.stem), 'lanes': data.get('lanes', list(LANES))})
    return items


def _clean(text: str, fallback: str) -> str:
    value = re.sub(r'\s+', ' ', (text or '').strip())
    return value or fallback


def _beat_line(text: str, limit: int = 13) -> str:
    words = tighten_line(text).split()
    if len(words) > limit:
        words = words[:limit]
    line = ' '.join(words).strip()
    if line and line[-1] not in '.!?':
        line += '.'
    return line


def _split_prompt(prompt: str) -> tuple[str, str]:
    parts = re.split(r'(?<=[.!?])\s+', (prompt or '').strip())
    parts = [p for p in parts if p]
    if not parts:
        return 'A stickman faces a tiny surprise.', 'The smallest problem changes the whole day.'
    if len(parts) == 1:
        return parts[0], parts[0]
    return parts[0], ' '.join(parts[1:])


def plan_storyboard(
    *,
    title: str = '',
    lane: str = 'comedy',
    hook: str = '',
    premise: str = '',
    takeaway: str = '',
    prompt: str = '',
    style_preset: str = PRESET_ID,
    target_duration_s: float = TOTAL_DURATION_S,
    storyboard_id: str | None = None,
) -> dict[str, Any]:
    preset = load_preset(style_preset)
    lane = lane if lane in LANES else 'comedy'
    if prompt and not (hook or premise):
        hook, premise = _split_prompt(prompt)
    hook = _clean(hook, 'A quiet moment is about to go sideways.')
    premise = _clean(premise, hook)
    takeaway = _clean(takeaway, 'The smallest twist wins the day.')
    title = _clean(title, hook[:64])

    wardrobe = preset['character_sheet']['wardrobe_tokens']
    setting = preset['setting_lock']
    style_lock = (
        f"{preset['style_ref_prompt']}. {preset['character_sheet']['head']}. "
        f"{preset['character_sheet']['limbs']}. {setting}."
    )

    vo = [
        _beat_line(hook),
        _beat_line(premise if premise != hook else f'The stickman tries a simple plan to fix it.'),
        _beat_line(f'The problem grows and the plan falls apart fast.'),
        _beat_line(takeaway),
    ]
    # Keep lines distinct and short.
    if vo[1] == vo[0]:
        vo[1] = _beat_line('He tries one careful move and it does not work.')
    visuals = [
        f"{style_lock} Shot 1 hook: {wardrobe['hero']} looks surprised in a readable vertical frame. Action matches: {vo[0]}",
        f"{style_lock} Shot 2 setup: {wardrobe['hero']} attempts the plan. Friend in {wardrobe['friend']} may appear. Action matches: {vo[1]}",
        f"{style_lock} Shot 3 escalation: chaos rises, still no payoff reveal. Action matches: {vo[2]}",
        f"{style_lock} Shot 4 payoff: the takeaway is visible. Action matches: {vo[3]}",
    ]
    emotions = ('shock', 'determination', 'panic', 'joy')
    shots = []
    for i, beat in enumerate(BEATS):
        start = i * SHOT_DURATION_S
        shots.append({
            'index': i + 1,
            'beat': beat,
            'start_s': round(start, 4),
            'duration_s': SHOT_DURATION_S,
            'vo_window': {'start': VO_WINDOWS[i][0], 'end': VO_WINDOWS[i][1]},
            'voiceover': vo[i],
            'visual_prompt': visuals[i],
            'negative_prompt': preset['negative_prompt'],
            'camera': preset['camera'][beat],
            'emotion': emotions[i],
            'wardrobe': wardrobe['hero'],
            'reveal_allowed': beat == 'payoff',
        })

    board = {
        'id': storyboard_id or uuid.uuid4().hex,
        'title': title,
        'lane': lane,
        'hook': hook,
        'premise': premise,
        'takeaway': takeaway,
        'style_preset': style_preset,
        'target_duration_s': float(target_duration_s or TOTAL_DURATION_S),
        'character_sheet': preset['character_sheet'],
        'setting': setting,
        'style_lock': style_lock,
        'shots': shots,
        'qa': {
            'shot_count': 4,
            'max_vo_words': 13,
            'beats': list(BEATS),
        },
    }
    validate_storyboard(board)
    return board


def validate_storyboard(board: dict[str, Any]) -> dict[str, Any]:
    shots = board.get('shots') or []
    if len(shots) != 4:
        raise ValueError('Storyboard must contain exactly 4 shots')
    beats = [s.get('beat') for s in shots]
    if beats != list(BEATS):
        raise ValueError('Storyboard must follow Hook → Setup → Escalation → Payoff')
    for shot in shots:
        words = str(shot.get('voiceover') or '').split()
        if not words:
            raise ValueError(f"Shot {shot.get('index')} is missing a voiceover line")
        if len(words) > 16:
            raise ValueError(f"Shot {shot.get('index')} voiceover is too long for a 5s window")
        if shot.get('beat') != 'payoff' and shot.get('reveal_allowed'):
            raise ValueError('Premature reveal is not allowed before the payoff shot')
    return {'ok': True, 'shot_count': 4}


def save_storyboard(board: dict[str, Any], dest: Path) -> Path:
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(board, indent=2), encoding='utf-8')
    return dest


def load_storyboard(path: Path) -> dict[str, Any]:
    board = json.loads(Path(path).read_text(encoding='utf-8'))
    validate_storyboard(board)
    return board
