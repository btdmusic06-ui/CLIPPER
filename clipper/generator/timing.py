"""Locked timing for a 4-shot vertical Short.

Four shots fill 20.13 seconds. At 30 fps that is 604 frames (20.1333s), which
probes as 20.13s when rounded to a hundredth of a second. Spoken beats sit
inside the shot windows and must stay at or under 4.80 seconds.
"""
from __future__ import annotations

TOTAL_DURATION_S = 20.13
SHOT_COUNT = 4
FPS = 30
WIDTH = 1080
HEIGHT = 1920
FRAMES_PER_SHOT = 151
TOTAL_FRAMES = FRAMES_PER_SHOT * SHOT_COUNT
# 604 / 30 seconds. Nominal storyboard shots still divide 20.13 into four equal parts.
MEDIA_DURATION_S = TOTAL_FRAMES / FPS
SHOT_DURATION_S = TOTAL_DURATION_S / SHOT_COUNT
NOMINAL_SHOT_S = 5.04
MAX_BEAT_S = 4.80
# Stay under every beat window, including the last window which closes at 19.95s.
FIT_TARGET_S = 4.70
SAMPLE_RATE = 48000
MAX_WORDS_PER_BEAT = 13

# Absolute voice windows on the 20.13s timeline.
BEAT_WINDOWS: tuple[tuple[float, float], ...] = (
    (0.22, 4.85),
    (5.26, 9.85),
    (10.30, 14.85),
    (15.35, 19.95),
)

BEAT_NAMES: tuple[str, ...] = ('hook', 'setup', 'escalation', 'payoff')


def shot_bounds(index: int) -> tuple[float, float]:
    """Return the inclusive-exclusive storyboard window for one shot."""
    start = round(index * SHOT_DURATION_S, 4)
    if index >= SHOT_COUNT - 1:
        return start, TOTAL_DURATION_S
    return start, round((index + 1) * SHOT_DURATION_S, 4)


def beat_fits(duration_s: float, limit: float = MAX_BEAT_S) -> bool:
    """True when a voiceover beat does not overflow its shot."""
    return float(duration_s) <= limit + 1e-6
