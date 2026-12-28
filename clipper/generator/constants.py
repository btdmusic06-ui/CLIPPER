"""Shared timing, framing, and voice defaults for the generation engine."""
from __future__ import annotations

PRESET_ID = 'ricks_clips_stickman'
WIDTH = 1080
HEIGHT = 1920
FPS = 30
SHOT_COUNT = 4
# Spec: 4 shots × ~5.04s. Exact master length is 20.13s so 20.13 / 4.
TOTAL_DURATION_S = 20.13
SHOT_DURATION_S = TOTAL_DURATION_S / SHOT_COUNT  # 5.0325
VO_MAX_S = 4.80
VO_TARGET_S = 4.70
CAPTION_MARGIN_V = 420
AUDIO_RATE = 48000
AUDIO_CHANNELS = 2
AAC_BITRATE = '192k'
VIDEO_CRF = 19
DEFAULT_VOICE = 'en-US-GuyNeural'
DEFAULT_RATE = '+4%'
DEFAULT_PITCH = '+3Hz'
MAX_RATE = '+8%'
LANES = ('comedy', 'lessons', 'games')

# Spoken windows inside each shot (seconds on the master timeline).
VO_WINDOWS: tuple[tuple[float, float], ...] = (
    (0.22, 4.85),
    (5.26, 9.85),
    (10.30, 14.85),
    (15.35, 19.95),
)

BEATS = ('hook', 'setup', 'escalation', 'payoff')
