"""CPU-only 2.5D stickman keyframes and puppet/parallax shot animation. $0, no API keys."""
from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFilter

from clipper import media_env
from clipper.generator.constants import FPS, HEIGHT, SHOT_DURATION_S, WIDTH
from clipper.generator.providers.base import ImageProvider, VideoProvider

POSES = {
    'shock': {'arm_l': -50, 'arm_r': 50, 'leg_l': -12, 'leg_r': 12, 'mouth': 'o', 'brow': 'up'},
    'determination': {'arm_l': -20, 'arm_r': 70, 'leg_l': -8, 'leg_r': 18, 'mouth': 'flat', 'brow': 'down'},
    'panic': {'arm_l': -80, 'arm_r': 80, 'leg_l': -22, 'leg_r': 22, 'mouth': 'o', 'brow': 'up'},
    'joy': {'arm_l': -40, 'arm_r': 40, 'leg_l': -10, 'leg_r': 10, 'mouth': 'smile', 'brow': 'up'},
}

LANE_BG = {
    'comedy': ((255, 214, 153), (120, 176, 122), (86, 140, 92)),
    'lessons': ((255, 228, 186), (168, 196, 150), (92, 132, 110)),
    'games': ((255, 206, 140), (232, 140, 92), (120, 78, 92)),
}


def _lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))  # type: ignore[return-value]


def _paint_background(lane: str, shot_index: int) -> Image.Image:
    top, mid, ground = LANE_BG.get(lane, LANE_BG['comedy'])
    img = Image.new('RGB', (WIDTH, HEIGHT), top)
    px = img.load()
    for y in range(HEIGHT):
        t = y / (HEIGHT - 1)
        color = _lerp(top, mid, min(1.0, t * 1.15)) if t < 0.72 else _lerp(mid, ground, (t - 0.72) / 0.28)
        for x in range(WIDTH):
            px[x, y] = color
    overlay = Image.new('RGBA', (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    # Soft painterly blobs for depth.
    blobs = [
        (180 + shot_index * 30, 420, 260, (255, 236, 196, 70)),
        (820, 520 + shot_index * 20, 300, (255, 255, 255, 40)),
        (540, 980, 380, (70, 110, 80, 50)),
    ]
    for x, y, r, fill in blobs:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=28))
    img = Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB')
    # Distant hills, already soft.
    hills = Image.new('RGBA', (WIDTH, HEIGHT), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hills)
    hd.ellipse((-80, 980, 620, 1380), fill=(76, 122, 84, 160))
    hd.ellipse((420, 1020, 1200, 1420), fill=(64, 108, 78, 150))
    hills = hills.filter(ImageFilter.GaussianBlur(radius=10))
    img = Image.alpha_composite(img.convert('RGBA'), hills).convert('RGB')
    return img.filter(ImageFilter.GaussianBlur(radius=1.2))


def _rotate(ox: float, oy: float, x: float, y: float, deg: float) -> tuple[float, float]:
    rad = math.radians(deg)
    dx, dy = x - ox, y - oy
    return ox + dx * math.cos(rad) - dy * math.sin(rad), oy + dx * math.sin(rad) + dy * math.cos(rad)


def draw_stickman_scene(
    dest: Path,
    *,
    lane: str = 'comedy',
    shot_index: int = 1,
    emotion: str = 'shock',
    wardrobe: str = 'orange hoodie',
) -> dict[str, Any]:
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    pose = POSES.get(emotion, POSES['shock'])
    bg = _paint_background(lane, shot_index)
    canvas = bg.convert('RGBA')
    draw = ImageDraw.Draw(canvas)

    cx, feet_y = WIDTH // 2, 1380
    # Ground shadow.
    draw.ellipse((cx - 150, feet_y - 18, cx + 150, feet_y + 28), fill=(40, 36, 30, 90))

    shirt = (232, 122, 48, 255) if 'orange' in wardrobe else (48, 150, 150, 255)
    outline = (28, 24, 22, 255)
    limb = (22, 20, 18, 255)

    hip = (cx, 1120)
    neck = (cx, 860)
    head_c = (cx, 700)
    head_r = 150

    def limb_line(origin, length, angle, width=14):
        ex, ey = _rotate(origin[0], origin[1], origin[0], origin[1] + length, angle)
        draw.line([origin, (ex, ey)], fill=limb, width=width)
        draw.ellipse((ex - 12, ey - 12, ex + 12, ey + 12), fill=limb)
        return ex, ey

    # Strictly 2 legs.
    limb_line(hip, 250, pose['leg_l'], 16)
    limb_line(hip, 250, pose['leg_r'], 16)
    # Torso pill.
    draw.rounded_rectangle((cx - 78, 860, cx + 78, 1140), radius=70, fill=shirt, outline=outline, width=10)
    # Strictly 2 arms.
    shoulder_l = (cx - 70, 920)
    shoulder_r = (cx + 70, 920)
    limb_line(shoulder_l, 210, pose['arm_l'] - 90, 14)
    limb_line(shoulder_r, 210, 90 - pose['arm_r'], 14)
    # Head.
    draw.ellipse((head_c[0] - head_r, head_c[1] - head_r, head_c[0] + head_r, head_c[1] + head_r), fill=(248, 244, 236, 255), outline=outline, width=12)
    # Eyes / brows / mouth.
    eye_y = head_c[1] - 18
    for ex in (head_c[0] - 48, head_c[0] + 48):
        draw.ellipse((ex - 22, eye_y - 28, ex + 22, eye_y + 28), fill=(255, 255, 255, 255), outline=outline, width=6)
        draw.ellipse((ex - 10, eye_y - 10, ex + 10, eye_y + 14), fill=(28, 24, 22, 255))
    brow_dy = -18 if pose['brow'] == 'up' else 8
    draw.arc((head_c[0] - 78, eye_y - 58 + brow_dy, head_c[0] - 18, eye_y - 18 + brow_dy), 200, 340, fill=outline, width=8)
    draw.arc((head_c[0] + 18, eye_y - 58 + brow_dy, head_c[0] + 78, eye_y - 18 + brow_dy), 200, 340, fill=outline, width=8)
    mouth_y = head_c[1] + 58
    if pose['mouth'] == 'o':
        draw.ellipse((head_c[0] - 22, mouth_y - 18, head_c[0] + 22, mouth_y + 26), outline=outline, width=8)
    elif pose['mouth'] == 'smile':
        draw.arc((head_c[0] - 40, mouth_y - 20, head_c[0] + 40, mouth_y + 30), 20, 160, fill=outline, width=8)
    else:
        draw.line((head_c[0] - 28, mouth_y, head_c[0] + 28, mouth_y), fill=outline, width=8)

    rgb = canvas.convert('RGB')
    rgb.save(dest, 'PNG')
    anatomy = {
        'arms': 2,
        'legs': 2,
        'characters': 1,
        'wardrobe': wardrobe,
        'emotion': emotion,
        'safe_zone': {'top_clear_pct': 15, 'bottom_clear_pct': 22, 'subject_middle_pct': 55},
        'provider': 'local_rig',
        'width': WIDTH,
        'height': HEIGHT,
    }
    dest.with_suffix('.anatomy.json').write_text(json.dumps(anatomy, indent=2), encoding='utf-8')
    return {'path': str(dest), 'anatomy': anatomy, 'provider': 'local_rig'}


class LocalRigImageProvider(ImageProvider):
    name = 'local_rig'
    paid = False

    def available(self) -> dict[str, Any]:
        return {'available': True, 'paid': False, 'mode': 'cpu', 'provider': self.name}

    def generate_keyframe(self, prompt: str, dest: Path, *, shot: dict[str, Any], preset: dict[str, Any], seed: int = 0) -> dict[str, Any]:
        lane = shot.get('lane') or 'comedy'
        return draw_stickman_scene(
            dest,
            lane=lane,
            shot_index=int(shot.get('index') or 1),
            emotion=str(shot.get('emotion') or 'shock'),
            wardrobe=str(shot.get('wardrobe') or 'orange hoodie'),
        )


class LocalRigVideoProvider(VideoProvider):
    name = 'local_rig'
    paid = False

    def available(self) -> dict[str, Any]:
        return {'available': True, 'paid': False, 'mode': 'cpu', 'provider': self.name}

    def animate_shot(self, keyframe: Path, dest: Path, *, shot: dict[str, Any], duration_s: float, preset: dict[str, Any]) -> dict[str, Any]:
        dest = Path(dest)
        dest.parent.mkdir(parents=True, exist_ok=True)
        duration_s = float(duration_s or SHOT_DURATION_S)
        frames = max(1, int(round(duration_s * FPS)))
        camera = str(shot.get('camera') or 'slow push-in')
        # 2.5D Ken Burns / puppet camera over the locked keyframe.
        if 'pan' in camera:
            zoom = "zoom='min(zoom+0.0006,1.08)'"
            x = "x='iw/2-(iw/zoom/2)+on*0.15'"
        elif 'pull' in camera:
            zoom = "zoom='if(eq(on,1),1.10,max(zoom-0.0007,1.0))'"
            x = "x='iw/2-(iw/zoom/2)'"
        elif 'drift' in camera:
            zoom = "zoom='min(zoom+0.0008,1.10)'"
            x = "x='iw/2-(iw/zoom/2)+sin(on/12)*8'"
        else:
            zoom = "zoom='min(zoom+0.0009,1.12)'"
            x = "x='iw/2-(iw/zoom/2)'"
        vf = (
            f"scale={WIDTH}:{HEIGHT},zoompan={zoom}:{x}:y='ih/2-(ih/zoom/2)':d={frames}:s={WIDTH}x{HEIGHT}:fps={FPS},"
            f"trim=duration={duration_s:.4f},setpts=PTS-STARTPTS,setsar=1"
        )
        ff = media_env.ffmpeg_bin()
        subprocess.run(
            [
                ff, '-v', 'error', '-y', '-loop', '1', '-i', str(keyframe),
                '-vf', vf, '-t', f'{duration_s:.4f}',
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
                str(dest),
            ],
            check=True, timeout=180,
        )
        return {'path': str(dest), 'provider': self.name, 'duration_s': duration_s, 'frames': frames}
