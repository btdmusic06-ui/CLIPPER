#!/usr/bin/env python3
"""Render CLIPPER-branded hero frames and application stills for the Movento landing."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "media"
FRAMES = Path("/tmp/clipper-hero-frames")
W, H = 1920, 1080
FPS = 24
N = 145

INK = (247, 247, 248)
MUTED = (176, 176, 184)
LIME = (190, 242, 80)
BG = (0, 0, 0)

FONT_REG = "/usr/share/fonts/truetype/macos/Inter-Regular.ttf"
FONT_MED = "/usr/share/fonts/truetype/macos/Inter-Medium.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ease(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def glow(base: Image.Image, box, color, radius: int = 40) -> None:
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle(box, radius=28, fill=(*color, 70))
    base.alpha_composite(layer.filter(ImageFilter.GaussianBlur(radius)))


def draw_bust(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float, t: float) -> None:
    sway = int(10 * math.sin(t * math.pi * 2))
    cx += sway
    head_w = int(78 * scale)
    head_h = int(96 * scale)
    # Hair
    draw.ellipse((cx - head_w - 8, cy - head_h - 18, cx + head_w + 8, cy + 10), fill=(28, 24, 22))
    # Face with simple shading
    draw.ellipse((cx - head_w, cy - head_h, cx + head_w, cy + head_h), fill=(214, 176, 148))
    draw.ellipse((cx - head_w + 10, cy - head_h + 8, cx + 8, cy + head_h - 18), fill=(232, 198, 170))
    # Eyes / brow suggestion
    eye_y = cy - int(12 * scale)
    draw.ellipse((cx - int(28 * scale), eye_y, cx - int(12 * scale), eye_y + int(10 * scale)), fill=(42, 32, 28))
    draw.ellipse((cx + int(12 * scale), eye_y, cx + int(28 * scale), eye_y + int(10 * scale)), fill=(42, 32, 28))
    draw.arc((cx - int(16 * scale), cy + int(18 * scale), cx + int(16 * scale), cy + int(38 * scale)), 20, 160, fill=(150, 96, 84), width=3)
    # Neck and shoulders
    neck_w = int(28 * scale)
    draw.rectangle((cx - neck_w, cy + head_h - 8, cx + neck_w, cy + head_h + int(36 * scale)), fill=(196, 156, 130))
    shoulder_y = cy + head_h + int(28 * scale)
    draw.pieslice(
        (cx - int(150 * scale), shoulder_y, cx + int(150 * scale), shoulder_y + int(220 * scale)),
        200,
        340,
        fill=(36, 42, 58),
    )
    draw.polygon(
        [
            (cx - int(150 * scale), shoulder_y + int(70 * scale)),
            (cx + int(150 * scale), shoulder_y + int(70 * scale)),
            (cx + int(170 * scale), shoulder_y + int(240 * scale)),
            (cx - int(170 * scale), shoulder_y + int(240 * scale)),
        ],
        fill=(36, 42, 58),
    )


def waveform(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, t: float) -> None:
    bars = 28
    gap = 4
    bw = max(2, (w - gap * (bars - 1)) // bars)
    for i in range(bars):
        phase = t * 10.0 + i * 0.33
        amp = 0.22 + 0.78 * abs(math.sin(phase) * math.cos(phase * 0.5 + 0.8))
        bh = int(h * amp)
        bx = x + i * (bw + gap)
        draw.rounded_rectangle((bx, y + h - bh, bx + bw, y + h), radius=3, fill=LIME)


def captions(draw: ImageDraw.ImageDraw, box, words: list[str], active: int) -> None:
    x0, y0, x1, y1 = box
    draw.rounded_rectangle(box, radius=16, fill=(8, 8, 10))
    size = 22
    f = font(FONT_BOLD, size)
    gap = 10
    sizes = [draw.textbbox((0, 0), word, font=f)[2] for word in words]
    total = sum(sizes) + gap * (len(words) - 1)
    inner = (x1 - x0) - 24
    if total > inner and total:
        scale = inner / total
        size = max(14, int(size * scale))
        f = font(FONT_BOLD, size)
        sizes = [draw.textbbox((0, 0), word, font=f)[2] for word in words]
        total = sum(sizes) + gap * (len(words) - 1)
    x = x0 + max(12, ((x1 - x0) - total) // 2)
    y = y0 + 12
    for i, word in enumerate(words):
        draw.text((x, y), word, font=f, fill=LIME if i == active else INK)
        x += sizes[i] + gap


def render_frame(index: int) -> Image.Image:
    t = index / max(1, N - 1)
    img = Image.new("RGBA", (W, H), (*BG, 255))
    draw = ImageDraw.Draw(img)

    # Soft key light behind the vertical clip, kept off the left headline zone.
    light = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(light)
    ld.ellipse((980, 40, 1860, 980), fill=(40, 48, 28, 90))
    img.alpha_composite(light.filter(ImageFilter.GaussianBlur(70)))

    crop = ease((t - 0.08) / 0.62)
    vw = int(lerp(560, 390, crop))
    vh = int(vw * 16 / 9)
    vx = int(lerp(1080, 1240, crop))
    vy = int(lerp(70, 48, crop))
    glow(img, (vx - 8, vy - 8, vx + vw + 8, vy + vh + 8), LIME, 36)

    panel = Image.new("RGBA", (vw, vh), (12, 12, 14, 255))
    pd = ImageDraw.Draw(panel)
    for y in range(vh):
        shade = 14 + int(22 * (y / vh))
        pd.line((0, y, vw, y), fill=(shade, shade, shade + 3, 255))
    # Studio rim
    pd.ellipse((int(vw * 0.18), int(vh * 0.08), int(vw * 0.82), int(vh * 0.62)), fill=(48, 42, 38, 255))
    draw_bust(pd, vw // 2, int(vh * 0.34), 1.15 if vw < 460 else 1.35, t)
    img.paste(panel, (vx, vy), panel)

    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((vx, vy, vx + vw, vy + vh), radius=36, outline=(255, 255, 255), width=3)
    # Tracking reticle follows the bust
    rx = vx + vw // 2 + int(10 * math.sin(t * math.pi * 2))
    ry = vy + int(vh * 0.34)
    rw, rh = int(vw * 0.42), int(vh * 0.28)
    draw.rounded_rectangle((rx - rw // 2, ry - rh // 2, rx + rw // 2, ry + rh // 2), radius=18, outline=LIME, width=4)
    draw.text((vx + 22, vy + 22), "9:16  ACTIVE SPEAKER", font=font(FONT_MED, 18), fill=LIME)

    words = ["Find", "the", "moment"]
    active = min(len(words) - 1, int(ease(t) * (len(words) - 0.01)))
    captions(draw, (vx + 18, vy + vh - 72, vx + vw - 18, vy + vh - 16), words, active)
    waveform(draw, vx + 28, vy + vh - 150, vw - 56, 58, t)

    steps = ["Import", "Score", "Caption", "Reframe", "Export"]
    step_i = min(len(steps) - 1, int(t * len(steps)))
    x = 640
    y = 920
    draw = ImageDraw.Draw(img)
    for i, label in enumerate(steps):
        color = LIME if i <= step_i else (120, 120, 128)
        tw = draw.textbbox((0, 0), label, font=font(FONT_MED, 18))[2]
        if x + tw + 28 > vx - 24:
            x = 640
            y += 48
        draw.rounded_rectangle((x, y, x + tw + 28, y + 40), radius=999, outline=color, width=2)
        draw.text((x + 14, y + 8), label, font=font(FONT_MED, 18), fill=color)
        x += tw + 42
    return img.convert("RGB")


def scene_still(kind: str, path: Path, foreground: bool) -> None:
    img = Image.new("RGB", (W, H), (8, 8, 10))
    draw = ImageDraw.Draw(img)
    accents = {
        "import": (120, 170, 255),
        "caption": (230, 186, 84),
        "reframe": LIME,
        "editor": (196, 164, 255),
        "export": (236, 236, 240),
    }
    accent = accents[kind]
    draw.ellipse((700, -80, 1700, 900), fill=(22, 24, 28))

    if kind == "import":
        draw.rounded_rectangle((360, 260, 1560, 820), radius=36, outline=accent, width=3)
        draw.text((440, 340), "Import a local file or a public URL", font=font(FONT_MED, 44), fill=INK)
        draw.rounded_rectangle((440, 470, 1480, 570), radius=999, outline=(80, 80, 88), width=2)
        draw.text((480, 500), "Drop a video link or upload a file", font=font(FONT_REG, 28), fill=MUTED)
        draw.rounded_rectangle((440, 620, 700, 710), radius=999, fill=INK)
        draw.text((500, 644), "Get clips", font=font(FONT_BOLD, 30), fill=(10, 10, 11))
    elif kind == "caption":
        panel = Image.new("RGB", (520, 860), (14, 14, 16))
        pd = ImageDraw.Draw(panel)
        draw_bust(pd, 260, 280, 1.4, 0.35)
        img.paste(panel, (700, 110))
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle((700, 110, 1220, 970), radius=36, outline=accent, width=3)
        captions(draw, (740, 860, 1180, 940), ["Word", "timed", "captions"], 1)
    elif kind == "reframe":
        left = Image.new("RGB", (760, 520), (14, 14, 16))
        ld = ImageDraw.Draw(left)
        draw_bust(ld, 380, 180, 1.2, 0.2)
        img.paste(left, (180, 280))
        right = Image.new("RGB", (420, 760), (14, 14, 16))
        rd = ImageDraw.Draw(right)
        draw_bust(rd, 210, 250, 1.25, 0.55)
        img.paste(right, (1240, 160))
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle((180, 280, 940, 800), radius=28, outline=(220, 220, 226), width=2)
        draw.rounded_rectangle((1240, 160, 1660, 920), radius=32, outline=accent, width=3)
        draw.text((1240, 110), "Active speaker", font=font(FONT_MED, 28), fill=accent)
    elif kind == "editor":
        draw.rounded_rectangle((90, 150, 540, 940), radius=24, outline=(70, 70, 78), width=2)
        draw.rounded_rectangle((580, 150, 1280, 940), radius=24, outline=accent, width=2)
        draw.rounded_rectangle((1320, 150, 1830, 940), radius=24, outline=(70, 70, 78), width=2)
        draw.text((130, 190), "Transcript", font=font(FONT_MED, 28), fill=INK)
        draw.text((620, 190), "Preview", font=font(FONT_MED, 28), fill=INK)
        draw.text((1360, 190), "Tools", font=font(FONT_MED, 28), fill=INK)
        for i, line in enumerate(["Find the moment", "that lands", "on the speaker"]):
            draw.text((130, 300 + i * 64), line, font=font(FONT_REG, 26), fill=accent if i == 1 else MUTED)
        preview = Image.new("RGB", (420, 620), (12, 12, 14))
        pd = ImageDraw.Draw(preview)
        draw_bust(pd, 210, 210, 1.2, 0.3)
        img.paste(preview, (720, 270))
        draw = ImageDraw.Draw(img)
        draw.text((1360, 300), "9:16   1:1   16:9", font=font(FONT_MED, 24), fill=MUTED)
        draw.text((1360, 360), "Tracking on", font=font(FONT_MED, 24), fill=accent)
    else:
        draw.rounded_rectangle((300, 220, 1620, 860), radius=36, outline=accent, width=2)
        for i, label in enumerate(["clip-01.mp4", "clip-02.mp4", "batch.zip", "timeline.fcpxml"]):
            y = 300 + i * 120
            draw.rounded_rectangle((380, y, 1540, y + 90), radius=18, outline=(70, 70, 78), width=2)
            draw.text((420, y + 26), label, font=font(FONT_MED, 32), fill=INK)
            draw.text((1320, y + 30), "Ready", font=font(FONT_MED, 26), fill=LIME)

    if not foreground:
        img = img.filter(ImageFilter.GaussianBlur(22))
        shade = Image.new("RGB", img.size, (6, 6, 8))
        img = Image.blend(img, shade, 0.35)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, quality=90)


def main() -> None:
    FRAMES.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for i in range(N):
        frame = render_frame(i)
        frame.save(FRAMES / f"frame_{i:04d}.png")
        if i == 0:
            frame.save(OUT / "clipper-hero-poster.jpg", quality=92)
    kinds = ["import", "caption", "reframe", "editor", "export"]
    for i, kind in enumerate(kinds):
        scene_still(kind, OUT / f"scene-{i}-bg.jpg", foreground=False)
        scene_still(kind, OUT / f"scene-{i}-fg.jpg", foreground=True)
        thumb = Image.open(OUT / f"scene-{i}-fg.jpg").resize((640, 360), Image.Resampling.LANCZOS)
        thumb.save(OUT / f"scene-{i}-thumb.jpg", quality=88)
    print(f"wrote {N} frames and scene stills")


if __name__ == "__main__":
    main()
