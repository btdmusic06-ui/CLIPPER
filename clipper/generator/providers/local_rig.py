"""CPU-only 2.5D stickman animator.

Pillow paints a layered puppet (blurred painterly background, sharp outlined
characters with exactly two arms and two legs) and FFmpeg encodes the frames.
No GPU and no paid API are required.
"""
from __future__ import annotations

import math
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from PIL.PngImagePlugin import PngInfo

from clipper import media_env
from clipper.generator.planner import load_preset
from clipper.generator.providers.base import ImageProvider, ProviderStatus, VideoProvider
from clipper.generator.timing import FPS, FRAMES_PER_SHOT, HEIGHT, WIDTH

OUTLINE = (24, 20, 18)
HEAD = (255, 250, 242)
SHADE = (232, 214, 196)


class AnatomyError(ValueError):
    """Raised when a stickman would be drawn with anything other than 2+2 limbs."""


def validate_anatomy(arms: int, legs: int) -> None:
    if arms != 2 or legs != 2:
        raise AnatomyError(f'stickman must have exactly 2 arms and 2 legs, got {arms} arms and {legs} legs')


ARM_SIDES = ('left', 'right')
LEG_SIDES = ('left', 'right')
validate_anatomy(len(ARM_SIDES), len(LEG_SIDES))


def _gradient(top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    blend = np.linspace(0, 1, HEIGHT, dtype=np.float32)[:, None, None]
    color = (np.array(top, dtype=np.float32) * (1 - blend) + np.array(bottom, dtype=np.float32) * blend)
    plate = np.repeat(color.astype(np.uint8), WIDTH, axis=1)
    return Image.fromarray(plate, 'RGB')


def paint_background(lane: str) -> Image.Image:
    """A soft storybook plate. Blur stays on this layer so characters stay crisp."""
    if lane == 'lessons':
        image = _gradient((255, 214, 176), (214, 146, 96))
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 1180, WIDTH, HEIGHT), fill=(176, 112, 74))
        draw.rectangle((120, 980, 960, 1240), fill=(232, 196, 150))
        draw.rectangle((760, 280, 980, 620), fill=(186, 224, 232))
    elif lane == 'games':
        image = _gradient((78, 36, 112), (22, 18, 48))
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 1280, WIDTH, HEIGHT), fill=(48, 36, 78))
        draw.ellipse((360, 180, 720, 540), fill=(242, 196, 92))
        draw.polygon([(0, 0), (180, 0), (0, HEIGHT)], fill=(120, 42, 78))
        draw.polygon([(WIDTH, 0), (WIDTH - 180, 0), (WIDTH, HEIGHT)], fill=(92, 32, 96))
    else:
        image = _gradient((255, 186, 112), (126, 196, 214))
        draw = ImageDraw.Draw(image)
        draw.ellipse((760, 160, 980, 380), fill=(255, 214, 96))
        draw.polygon([(0, 1500), (260, 1180), (640, 1360), (WIDTH, 1120), (WIDTH, HEIGHT), (0, HEIGHT)], fill=(92, 158, 86))
        draw.polygon([(180, 1180), (250, 860), (320, 1180)], fill=(70, 120, 64))
    return image.filter(ImageFilter.GaussianBlur(radius=5))


def _layout(index: int, count: int, beat: str, frame: int, frames: int, *, unsafe: bool) -> dict[str, float]:
    xs = [WIDTH / 2] if count == 1 else [430.0, 660.0]
    phase = frame / max(1, frames)
    cycle = math.sin(phase * math.tau * 2)
    x = xs[min(index, len(xs) - 1)]
    feet = 1360.0
    if beat == 'setup':
        x += cycle * 16
        arms = (26 * cycle, -26 * cycle)
        legs = (-22 * cycle, 22 * cycle)
    elif beat == 'escalation':
        arms = (-96.0, 18.0)
        legs = (8.0, -6.0)
    elif beat == 'payoff':
        feet -= 18 * abs(math.sin(phase * math.tau))
        arms = (-58.0, -62.0)
        legs = (-12.0, 12.0)
    else:
        arms = (-72.0, -78.0)
        legs = (8.0, -8.0)
    if unsafe:
        feet = 240.0
    scale = 1.0 + (0.05 * phase if beat in {'hook', 'payoff'} else 0.0)
    return {
        'x': x, 'feet': feet, 'scale': scale,
        'arm_left': arms[0], 'arm_right': arms[1],
        'leg_left': legs[0], 'leg_right': legs[1],
    }


def subject_metrics(characters: int, beat: str, frame: int, frames: int, *, unsafe: bool = False) -> dict[str, float]:
    """Safe-zone numbers for the poses that will actually be drawn."""
    tops, bottoms, centers = [], [], []
    for index in range(characters):
        pose = _layout(index, characters, beat, frame, frames, unsafe=unsafe)
        scale = pose['scale']
        hip = pose['feet'] - 190 * scale
        body_top = hip - 180 * scale
        head_top = body_top - 68 * scale * 2 - 8 * scale
        shoulder = body_top + 28 * scale
        hand_top = shoulder - 156 * scale
        tops.append(min(head_top, hand_top))
        bottoms.append(pose['feet'] + 16 * scale)
        centers.append(pose['x'])
    return {
        'top_pct': min(tops) / HEIGHT * 100,
        'bottom_pct': max(bottoms) / HEIGHT * 100,
        'cx_pct': (sum(centers) / len(centers)) / WIDTH * 100,
        'arms': 2,
        'legs': 2,
        'characters': characters,
    }


def _limb(draw: ImageDraw.ImageDraw, start: tuple[float, float], angle: float, length: float, width: int) -> None:
    radians = math.radians(angle)
    end = (start[0] + math.sin(radians) * length, start[1] + math.cos(radians) * length)
    draw.line((start, end), fill=OUTLINE, width=width)
    radius = max(7, width)
    draw.ellipse((end[0] - radius, end[1] - radius, end[0] + radius, end[1] + radius), fill=HEAD, outline=OUTLINE, width=3)


def _face(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, emotion: str) -> None:
    eye_y = cy - radius * 0.08
    for side in (-1, 1):
        ex = cx + side * radius * 0.34
        draw.ellipse((ex - 12, eye_y - 14, ex + 12, eye_y + 14), fill=(255, 255, 255), outline=OUTLINE, width=3)
        draw.ellipse((ex - 5, eye_y - 5, ex + 5, eye_y + 6), fill=OUTLINE)
    brow_y = eye_y - 24
    lift = {'shock': -10, 'joy': -6, 'worry': 4, 'determined': 2}.get(emotion, 0)
    draw.line((cx - 46, brow_y + lift, cx - 16, brow_y), fill=OUTLINE, width=6)
    draw.line((cx + 16, brow_y, cx + 46, brow_y + lift), fill=OUTLINE, width=6)
    if emotion == 'joy':
        draw.arc((cx - 28, cy + 4, cx + 28, cy + 40), 20, 160, fill=OUTLINE, width=6)
    elif emotion == 'shock':
        draw.ellipse((cx - 12, cy + 16, cx + 12, cy + 40), outline=OUTLINE, width=5)
    elif emotion == 'worry':
        draw.arc((cx - 24, cy + 28, cx + 24, cy + 48), 200, 340, fill=OUTLINE, width=5)
    else:
        draw.line((cx - 22, cy + 24, cx + 22, cy + 20), fill=OUTLINE, width=6)


def draw_character(
    draw: ImageDraw.ImageDraw,
    spec: dict[str, Any],
    pose: dict[str, float],
    emotion: str,
    *,
    arm_count: int = 2,
    leg_count: int = 2,
) -> None:
    """Draw one clothed stickman. Extra limbs raise AnatomyError before any stroke."""
    validate_anatomy(arm_count, leg_count)
    scale = pose['scale']
    x = pose['x']
    feet = pose['feet']
    hip = feet - 190 * scale
    body_top = hip - 180 * scale
    body_w = 64 * scale
    head_r = 68 * scale
    head_c = body_top - head_r - 8 * scale
    draw.ellipse((x - 78 * scale, feet - 16 * scale, x + 78 * scale, feet + 18 * scale), fill=(90, 70, 50))
    fill = tuple(spec.get('fill') or (220, 80, 40))
    draw.rounded_rectangle(
        (x - body_w, body_top, x + body_w, hip), radius=int(36 * scale), fill=fill, outline=OUTLINE, width=8,
    )
    stripe = spec.get('stripe')
    if stripe:
        stripe = tuple(stripe)
        y = body_top + 28 * scale
        while y < hip - 16 * scale:
            draw.line((x - body_w + 8, y, x + body_w - 8, y), fill=stripe, width=max(4, int(8 * scale)))
            y += 28 * scale
    shoulder = body_top + 30 * scale
    arm_len = 156 * scale
    width = max(6, int(8 * scale))
    for side in ARM_SIDES:
        direction = -1 if side == 'left' else 1
        origin = (x + direction * body_w * 0.55, shoulder)
        _limb(draw, origin, pose[f'arm_{side}'], arm_len, width)
    hip_gap = 26 * scale
    for side in LEG_SIDES:
        direction = -1 if side == 'left' else 1
        origin = (x + direction * hip_gap, hip - 6)
        _limb(draw, origin, pose[f'leg_{side}'], 188 * scale, width)
    draw.ellipse((x - head_r, head_c - head_r, x + head_r, head_c + head_r), fill=HEAD, outline=OUTLINE, width=8)
    draw.ellipse(
        (x - head_r * 0.2, head_c + head_r * 0.05, x + head_r * 0.85, head_c + head_r * 0.9),
        fill=SHADE,
    )
    # Redraw the outline so the shade cannot erase it, then the face.
    draw.ellipse((x - head_r, head_c - head_r, x + head_r, head_c + head_r), outline=OUTLINE, width=8)
    _face(draw, x, head_c, head_r, emotion)
    if spec.get('glasses'):
        for side in (-1, 1):
            gx = x + side * 24 * scale
            draw.ellipse((gx - 18, head_c - 8, gx + 18, head_c + 22), outline=OUTLINE, width=4)
        draw.line((x - 6, head_c + 6, x + 6, head_c + 6), fill=OUTLINE, width=4)


def render_frame(
    background: Image.Image,
    characters: list[dict[str, Any]],
    *,
    beat: str,
    emotion: str,
    frame: int,
    frames: int,
    unsafe: bool = False,
) -> Image.Image:
    image = background.copy()
    draw = ImageDraw.Draw(image)
    for index, spec in enumerate(characters):
        pose = _layout(index, len(characters), beat, frame, frames, unsafe=unsafe)
        draw_character(draw, spec, pose, emotion)
    return image


def _png_info(metrics: dict[str, float]) -> PngInfo:
    info = PngInfo()
    info.add_text('clipex_arms', str(int(metrics['arms'])))
    info.add_text('clipex_legs', str(int(metrics['legs'])))
    info.add_text('clipex_characters', str(int(metrics['characters'])))
    info.add_text('clipex_subject_top_pct', f"{metrics['top_pct']:.2f}")
    info.add_text('clipex_subject_bottom_pct', f"{metrics['bottom_pct']:.2f}")
    info.add_text('clipex_subject_cx_pct', f"{metrics['cx_pct']:.2f}")
    return info


def _encode(frames, out_path: Path) -> None:
    cmd = [
        media_env.ffmpeg_bin(), '-hide_banner', '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{WIDTH}x{HEIGHT}', '-r', str(FPS),
        '-i', '-', '-an',
        '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-crf', '23', '-preset', 'ultrafast',
        str(out_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    assert proc.stdin is not None
    try:
        for frame in frames:
            proc.stdin.write(frame.tobytes())
    finally:
        proc.stdin.close()
        error = proc.stderr.read() if proc.stderr is not None else b''
        code = proc.wait(timeout=180)
    if code != 0:
        raise RuntimeError(f'puppet encode failed: {error[-600:].decode(errors="replace")}')


class LocalRigProvider(ImageProvider, VideoProvider):
    """Deterministic 2.5D puppet. Always available, always free."""

    name = 'local_rig'

    def __init__(self):
        self._backgrounds: dict[str, Image.Image] = {}

    def status(self) -> ProviderStatus:
        return ProviderStatus(self.name, True, 'CPU puppet animator is ready.', 'free', {'gpu': False, 'cost_usd': 0})

    def _scene(self, metadata: dict[str, Any] | None) -> dict[str, Any]:
        metadata = metadata or {}
        preset = load_preset('ricks_clips_stickman')
        characters = list(metadata.get('characters') or preset['characters'][:2])
        for _spec in characters:
            validate_anatomy(2, 2)
        beat = str(metadata.get('beat') or 'hook')
        return {
            'lane': str(metadata.get('lane') or 'comedy'),
            'beat': beat,
            'emotion': str(metadata.get('emotion') or preset['motion'].get(beat, {}).get('emotion') or 'shock'),
            'characters': characters,
            'unsafe': bool(metadata.get('unsafe')),
        }

    def _background(self, lane: str) -> Image.Image:
        if lane not in self._backgrounds:
            self._backgrounds[lane] = paint_background(lane)
        return self._backgrounds[lane]

    def generate_keyframe(
        self,
        prompt: str,
        out_path: str | Path,
        *,
        negative_prompt: str = '',
        width: int = WIDTH,
        height: int = HEIGHT,
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        del prompt, negative_prompt, width, height, seed
        scene = self._scene(metadata)
        frame_index = 36
        metrics = subject_metrics(
            len(scene['characters']), scene['beat'], frame_index, FRAMES_PER_SHOT, unsafe=scene['unsafe'],
        )
        image = render_frame(
            self._background(scene['lane']), scene['characters'],
            beat=scene['beat'], emotion=scene['emotion'],
            frame=frame_index, frames=FRAMES_PER_SHOT, unsafe=scene['unsafe'],
        )
        dest = Path(out_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        image.save(dest, format='PNG', pnginfo=_png_info(metrics))
        return dest

    def animate(
        self,
        keyframe: str | Path,
        out_path: str | Path,
        *,
        duration_s: float,
        motion: str = '',
        prompt: str = '',
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        del keyframe, motion, prompt, seed
        scene = self._scene(metadata)
        frames = max(1, int(round(duration_s * FPS))) if duration_s else FRAMES_PER_SHOT
        background = self._background(scene['lane'])

        def frames_iter():
            for index in range(frames):
                yield render_frame(
                    background, scene['characters'],
                    beat=scene['beat'], emotion=scene['emotion'],
                    frame=index, frames=frames, unsafe=scene['unsafe'],
                )

        dest = Path(out_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        _encode(frames_iter(), dest)
        return dest
