"""Keyframe anatomy QA, a 3-retry regeneration loop, and export-frame audit."""
from __future__ import annotations

import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image

from clipper import media_env
from clipper.generator.providers.base import QAVerdict, VLMQAProvider
from clipper.generator.timing import BEAT_WINDOWS, HEIGHT, SHOT_COUNT, WIDTH

Produce = Callable[[int, QAVerdict | None], Path]


class QARejected(RuntimeError):
    def __init__(self, verdict: QAVerdict, retries: int):
        self.verdict = verdict
        self.retries = retries
        super().__init__(f'visual QA failed after {retries} retries: {"; ".join(verdict.reasons)}')


@dataclass
class QAReport:
    passed: bool
    retries: int
    path: str
    verdict: QAVerdict
    history: list[dict[str, Any]] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            'passed': self.passed,
            'retries': self.retries,
            'path': self.path,
            'reasons': self.verdict.reasons,
            'arms': self.verdict.arms,
            'legs': self.verdict.legs,
            'safe_zone': self.verdict.safe_zone,
            'history': self.history,
        }


def corrective_negative(reasons: list[str]) -> str:
    base = 'exactly 2 arms, exactly 2 legs, no extra limbs, subject inside the middle safe zone'
    extra = ', '.join(reasons)
    return f'{base}, {extra}' if extra else base


def _meta_float(image: Image.Image, key: str) -> float | None:
    raw = (image.text or {}).get(key) if hasattr(image, 'text') else None
    if raw is None:
        info = image.info.get(key)
        raw = info
    if raw is None:
        return None
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def inspect_keyframe(path: str | Path) -> QAVerdict:
    """Reject extra limbs, blown safe zones, and blank or corrupt frames."""
    image = Image.open(path)
    reasons: list[str] = []
    if image.size != (WIDTH, HEIGHT):
        reasons.append(f'frame is {image.size[0]}x{image.size[1]}, expected {WIDTH}x{HEIGHT}')
    gray = np.asarray(image.convert('L'))
    if gray.size == 0 or float(gray.std()) < 8:
        reasons.append('frame looks blank or corrupt')
    arms = _meta_float(image, 'clipex_arms')
    legs = _meta_float(image, 'clipex_legs')
    arm_count = int(arms) if arms is not None else None
    leg_count = int(legs) if legs is not None else None
    if arm_count != 2 or leg_count != 2:
        reasons.append(f'anatomy is {arm_count} arms and {leg_count} legs; stickmen need exactly 2 and 2')
    top = _meta_float(image, 'clipex_subject_top_pct')
    bottom = _meta_float(image, 'clipex_subject_bottom_pct')
    center = _meta_float(image, 'clipex_subject_cx_pct')
    safe = True
    if top is None or top < 15:
        safe = False
        reasons.append('subject enters the top UI safe zone')
    if bottom is None or bottom > 78:
        safe = False
        reasons.append('subject enters the caption safe zone')
    if center is None or not (22.5 <= center <= 77.5):
        safe = False
        reasons.append('subject is outside the middle 55 percent')
    height = gray.shape[0]
    if height >= HEIGHT:
        top_dark = float((gray[: int(0.15 * height)] < 28).mean())
        mid_dark = float((gray[int(0.35 * height): int(0.72 * height)] < 28).mean())
        bottom_dark = float((gray[int(0.82 * height):] < 28).mean())
        if mid_dark < 0.0015:
            safe = False
            reasons.append('no stickman outline in the middle safe zone')
        if top_dark > mid_dark and top_dark > 0.01:
            safe = False
            reasons.append('dark drawing crowds the top UI safe zone')
        if bottom_dark > 0.02:
            safe = False
            reasons.append('dark drawing crowds the caption safe zone')
    return QAVerdict(
        passed=not reasons,
        reasons=reasons,
        arms=arm_count,
        legs=leg_count,
        safe_zone=safe and not reasons,
        details={'top_pct': top, 'bottom_pct': bottom, 'cx_pct': center},
    )


class HeuristicQAProvider(VLMQAProvider):
    """Free-tier stand-in for a vision model. Checks the puppet's own geometry."""

    name = 'heuristic'

    def inspect(self, image_path: str | Path, expectations: dict[str, Any] | None = None) -> QAVerdict:
        del expectations
        return inspect_keyframe(image_path)


def qa_with_retries(produce: Produce, inspect: Callable[[Path], QAVerdict] = inspect_keyframe, *, max_retries: int = 3) -> QAReport:
    """Regenerate a failed keyframe up to `max_retries` times after the first try."""
    previous: QAVerdict | None = None
    history: list[dict[str, Any]] = []
    path: Path | None = None
    for attempt in range(max_retries + 1):
        path = Path(produce(attempt, previous))
        verdict = inspect(path)
        history.append({'attempt': attempt, 'passed': verdict.passed, 'reasons': list(verdict.reasons)})
        if verdict.passed:
            return QAReport(True, attempt, str(path), verdict, history)
        previous = verdict
    assert path is not None and previous is not None
    raise QARejected(previous, max_retries)


def sample_times(per_shot: int = 2) -> list[float]:
    """One early frame and one later frame inside each spoken beat."""
    times: list[float] = []
    for start, _end in BEAT_WINDOWS:
        times.append(round(start + 0.3, 3))
        if per_shot > 1:
            times.append(round(start + 1.05, 3))
    return times


def sample_export_frames(mp4: str | Path, dest_dir: str | Path, *, per_shot: int = 2) -> list[Path]:
    """Grab 1–2 frames per shot from the finished master."""
    dest = Path(dest_dir)
    dest.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    ff = media_env.ffmpeg_bin()
    for index, moment in enumerate(sample_times(per_shot)[:SHOT_COUNT * per_shot]):
        out = dest / f'frame_{index:02d}.png'
        proc = subprocess.run(
            [ff, '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{moment:.3f}', '-i', str(mp4), '-frames:v', '1', str(out)],
            capture_output=True, text=True, timeout=60,
        )
        if proc.returncode != 0 or not out.is_file():
            raise RuntimeError(f'could not sample frame at {moment:.2f}s: {(proc.stderr or "")[-300:]}')
        paths.append(out)
    return paths


def audit_export_frames(paths: list[Path]) -> list[str]:
    """Flag corrupt frames and samples whose caption band has no readable type."""
    errors: list[str] = []
    for index, path in enumerate(paths):
        image = Image.open(path)
        if image.size != (WIDTH, HEIGHT):
            errors.append(f'{path.name} is {image.size[0]}x{image.size[1]}')
            continue
        gray = np.asarray(image.convert('L'))
        if float(gray.std()) < 8:
            errors.append(f'{path.name} looks blank or corrupt')
        # Early sample of each shot (even index) should be on a spoken word.
        if index % 2 == 0:
            band = gray[1380:1560, 140:940]
            bright = int((band > 220).sum())
            dark = int((band < 45).sum())
            if bright < 25 or dark < 25:
                errors.append(f'{path.name} captions are not readable')
    return errors
