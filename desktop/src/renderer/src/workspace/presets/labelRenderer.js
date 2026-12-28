// Unified crisp Canvas 2D label renderer for:
// - 56 Text Style presets
// - 32 Caption Style presets + 10 Caption Animation modes
// - 96 Vector Stickers (+ legacy Lucide sticker fallback)
// Scales mathematically with canvas dimensions so 2K & 4K exports are razor sharp.

import { local, clamp } from '../model.js';
import { TEXT_STYLE_BY_ID } from './textStyles.js';
import { CAPTION_STYLE_BY_ID } from './captionStyles.js';
import { STICKER_BY_ID, drawStickerVector } from './stickers.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function drawBackground(ctx, bg, rx, ry, rw, rh, fontSize) {
  if (!bg || !bg.color) return;
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  const radius = fontSize * (bg.radius ?? 0.15);

  if (bg.style === 'underline') {
    const barH = Math.max(2, fontSize * 0.14);
    ctx.fillStyle = bg.color;
    drawRoundedRect(ctx, rx, ry + rh - barH * 0.4, rw, barH, barH / 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (bg.style === 'ribbon') {
    ctx.fillStyle = bg.color;
    const cut = fontSize * 0.22;
    ctx.beginPath();
    ctx.moveTo(rx + cut, ry);
    ctx.lineTo(rx + rw, ry);
    ctx.lineTo(rx + rw - cut, ry + rh);
    ctx.lineTo(rx, ry + rh);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  if (bg.style === 'tape') {
    ctx.fillStyle = bg.color;
    ctx.rotate(-0.018);
    drawRoundedRect(ctx, rx, ry, rw, rh, radius);
    ctx.fill();
    ctx.restore();
    return;
  }

  drawRoundedRect(ctx, rx, ry, rw, rh, bg.style === 'pill' ? rh / 2 : radius);
  ctx.fillStyle = bg.color;
  ctx.fill();

  if (bg.style === 'lower-third' && bg.accent) {
    const barW = Math.max(3, fontSize * 0.16);
    ctx.fillStyle = bg.accent;
    drawRoundedRect(ctx, rx, ry, barW, rh, Math.min(radius, barW / 2));
    ctx.fill();
  }

  if (bg.border) {
    ctx.strokeStyle = bg.border;
    ctx.lineWidth = Math.max(1.5, fontSize * 0.045);
    drawRoundedRect(ctx, rx, ry, rw, rh, bg.style === 'pill' ? rh / 2 : radius);
    ctx.stroke();
  }
  ctx.restore();
}

function resolveFill(ctx, preset, userColor, y, fontSize) {
  if (preset?.gradient?.length >= 2) {
    const grad = ctx.createLinearGradient(0, y - fontSize * 0.55, 0, y + fontSize * 0.55);
    preset.gradient.forEach((col, i) => grad.addColorStop(i / (preset.gradient.length - 1), col));
    return grad;
  }
  return userColor || preset?.color || '#ffffff';
}

export function drawRichLabel(ctx, c, t, icons, animateFn, setTransformFn) {
  const { width: w, height: h } = ctx.canvas;
  const s = animateFn(c, t);
  const unit = Math.min(w, h * 1.5);

  ctx.save();
  setTransformFn(ctx, w, h, s);
  if (s.blur) ctx.filter = 'blur(' + s.blur + 'px)';

  // --- Vector Sticker or Legacy Lucide Sticker ---
  if (c.kind === 'sticker') {
    const stickerSize = unit * 0.2;
    if (STICKER_BY_ID[c.icon]) {
      drawStickerVector(ctx, c.icon, stickerSize, c.customColor ? c.color : undefined);
    } else {
      const img = icons[c.icon];
      if (img?.complete && img.naturalWidth) {
        ctx.drawImage(img, -unit * 0.09, -unit * 0.09, unit * 0.18, unit * 0.18);
      }
    }
    ctx.restore();
    return;
  }

  const preset =
    (c.kind === 'caption' ? CAPTION_STYLE_BY_ID[c.style] || TEXT_STYLE_BY_ID[c.style] : TEXT_STYLE_BY_ID[c.style] || CAPTION_STYLE_BY_ID[c.style]) ||
    TEXT_STYLE_BY_ID.Classic;

  const sizeFactor = preset.sizeFactor || 0.074;
  const fontSize = unit * sizeFactor * ((c.size || 100) / 100);
  const gap = c.tracking ?? preset.tracking ?? 0;
  const face = c.fontCustom ? c.font + ', Inter, sans-serif' : preset.font || c.font + ', Inter, sans-serif';
  const weight = c.weightCustom ? c.weight : preset.weight || c.weight || 800;
  const italic = preset.italic ? 'italic ' : '';

  const rawText = preset.uppercase ? (c.text || '').toUpperCase() : c.text || '';
  const u = local(c, t);
  const animMode = c.captionAnim || (c.kind === 'caption' ? preset.defaultAnim || 'None' : 'None');

  // Typewriter reveals characters progressively over the clip duration.
  const displayText =
    animMode === 'Typewriter'
      ? rawText.slice(0, Math.max(1, Math.ceil(rawText.length * clamp(u * 1.15, 0.05, 1))))
      : rawText;

  const lines = displayText.split('\n');
  const trans = c.translation;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = italic + String(weight) + ' ' + fontSize + 'px ' + face;
  if ('letterSpacing' in ctx) ctx.letterSpacing = gap * fontSize + 'px';

  const widths = lines.map((line) => ctx.measureText(line).width);
  const max = Math.max(...widths, 1);
  const k = Math.min(1, (w * 0.86) / max);
  ctx.scale(k, k);

  if (preset.skew) ctx.transform(1, 0, preset.skew, 1, 0, 0);

  const userBg = c.bgColor
    ? { style: preset.bg?.style || 'box', color: c.bgColor, border: preset.bg?.border, padX: 0.28, padY: 0.18, radius: 0.15 }
    : preset.bg;

  const strokeCfg =
    c.strokeWidth > 0
      ? { color: c.strokeColor || preset.stroke?.color || '#000000', width: c.strokeWidth / 100 }
      : preset.stroke;

  const baseColor = c.colorCustom ? c.color : preset.color || c.color || '#ffffff';
  const accentColor = c.accentColor || preset.accentColor || '#ffea54';
  const hasWordAnim =
    c.kind === 'caption' ||
    preset.karaoke ||
    preset.dualColor ||
    (animMode && animMode !== 'None' && animMode !== 'Typewriter');

  // Count total words across all lines for smooth active-word progression
  const allWords = lines.flatMap((line) => line.split(/\s+/).filter(Boolean));
  const totalWords = Math.max(1, allWords.length);
  const activeWordFloat = u * totalWords;
  const activeWordIdx = Math.min(totalWords - 1, Math.floor(activeWordFloat));
  const wordLocalProgress = clamp(activeWordFloat - activeWordIdx, 0, 1);

  let globalWordCursor = 0;

  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * fontSize * 1.18;
    const x = ((c.align === 'left' ? -1 : c.align === 'right' ? 1 : 0) * (max - widths[i])) / 2;

    if (userBg) {
      const padX = fontSize * (userBg.padX ?? 0.28);
      const padY = fontSize * (userBg.padY ?? 0.18);
      drawBackground(
        ctx,
        userBg,
        x - widths[i] / 2 - padX,
        y - fontSize * 0.56 - padY,
        widths[i] + padX * 2,
        fontSize * 1.12 + padY * 2,
        fontSize,
      );
    }

    const applyShadows = () => {
      if (preset.glow) {
        ctx.shadowColor = preset.glow.color;
        ctx.shadowBlur =
          fontSize * preset.glow.blur * (animMode === 'Glow Pulse' ? 0.75 + 0.55 * Math.sin(t * 8) : 1);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else if (c.shadow && preset.shadow) {
        ctx.shadowColor = preset.shadow.color;
        ctx.shadowBlur = fontSize * (preset.shadow.blur ?? 0.12);
        ctx.shadowOffsetX = fontSize * (preset.shadow.x ?? 0);
        ctx.shadowOffsetY = fontSize * (preset.shadow.y ?? 0.05);
      } else if (c.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.52)';
        ctx.shadowBlur = fontSize * 0.12;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = fontSize * 0.05;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
    };

    const drawStyledRun = (txt, runX, runY, fill, scaleFactor = 1, dy = 0, alpha = 1) => {
      ctx.save();
      ctx.translate(runX, runY + dy);
      if (scaleFactor !== 1) ctx.scale(scaleFactor, scaleFactor);
      ctx.globalAlpha *= alpha;

      // 3D extrusion layers
      if (preset.extrude) {
        ctx.fillStyle = preset.extrude.color;
        for (let d = preset.extrude.depth; d >= 1; d--) {
          const step = fontSize * 0.015 * d;
          ctx.fillText(txt, step, step);
        }
      }

      // Hard comic/viral offset shadow
      if (preset.hardShadow && c.shadow !== false) {
        ctx.fillStyle = preset.hardShadow.color;
        ctx.fillText(txt, fontSize * preset.hardShadow.x, fontSize * preset.hardShadow.y);
      }

      applyShadows();

      if (strokeCfg) {
        ctx.strokeStyle = strokeCfg.color;
        ctx.lineWidth = Math.max(1.5, fontSize * strokeCfg.width);
        ctx.lineJoin = 'round';
        ctx.strokeText(txt, 0, 0);
      }

      if (!preset.strokeOnly) {
        ctx.fillStyle = fill;
        ctx.fillText(txt, 0, 0);
      }
      ctx.restore();
    };

    if (hasWordAnim) {
      const words = line.split(/\s+/).filter(Boolean);
      const spaceW = ctx.measureText(' ').width;
      let cursor = x - widths[i] / 2;

      for (const word of words) {
        const wIdx = globalWordCursor++;
        const wordW = ctx.measureText(word).width;
        const center = cursor + wordW / 2;
        const isActive = wIdx === activeWordIdx;
        const isSpoken = wIdx <= activeWordIdx;

        let sc = 1;
        let dy = 0;
        let dx = 0;
        let alpha = 1;

        if (animMode === 'Word Pop' && isActive) {
          sc = 1 + 0.16 * Math.sin(Math.min(1, wordLocalProgress * 1.4) * Math.PI);
        } else if (animMode === 'Scale Punch' && isActive) {
          sc = 1 + 0.24 * Math.exp(-wordLocalProgress * 4.5);
        } else if (animMode === 'Bounce' && isActive) {
          dy = -fontSize * 0.22 * Math.sin(Math.min(1, wordLocalProgress * 1.35) * Math.PI);
        } else if (animMode === 'Slide Up') {
          if (wIdx > activeWordIdx) alpha = 0.25;
          else if (isActive) {
            const p = clamp(wordLocalProgress * 2.5, 0, 1);
            dy = fontSize * 0.28 * (1 - p);
            alpha = 0.3 + 0.7 * p;
          }
        } else if (animMode === 'Fade Word') {
          alpha = wIdx < activeWordIdx ? 1 : isActive ? 0.35 + 0.65 * clamp(wordLocalProgress * 2.2, 0, 1) : 0.35;
        } else if (animMode === 'Wave') {
          dy = Math.sin(t * 7 + wIdx * 0.9) * fontSize * 0.11;
        } else if (animMode === 'Shake Word' && isActive) {
          dx = Math.sin(t * 38) * fontSize * 0.06;
        } else if (animMode === 'Stamp' && isActive) {
          sc = 1.18 - 0.18 * Math.min(1, wordLocalProgress * 3);
        } else if (animMode === 'Elastic' && isActive) {
          sc = 1 + 0.22 * Math.sin(Math.min(1, wordLocalProgress * 1.6) * Math.PI);
        } else if (animMode === 'Cascade') {
          const delay = wIdx * 0.08;
          const p = clamp((u - delay) * 3, 0, 1);
          dy = fontSize * 0.3 * (1 - p);
          alpha = 0.2 + 0.8 * p;
        } else if (animMode === 'Pulse Word' && isActive) {
          sc = 1 + 0.1 * Math.sin(t * 10);
        }

        // Active word pill or underline
        if (isActive && preset.activeWordBg) {
          ctx.save();
          ctx.fillStyle = preset.activeWordBg;
          drawRoundedRect(
            ctx,
            center - wordW / 2 - fontSize * 0.16,
            y + dy - fontSize * 0.56,
            wordW + fontSize * 0.32,
            fontSize * 1.12,
            fontSize * 0.2,
          );
          ctx.fill();
          ctx.restore();
        }
        if (isActive && preset.activeUnderline) {
          ctx.save();
          ctx.fillStyle = preset.activeUnderline;
          const uh = Math.max(2, fontSize * 0.12);
          drawRoundedRect(ctx, center - wordW / 2, y + dy + fontSize * 0.44, wordW, uh, uh / 2);
          ctx.fill();
          ctx.restore();
        }

        let fill;
        if (animMode === 'Karaoke Sweep' || preset.karaoke) {
          fill = isSpoken ? accentColor : resolveFill(ctx, preset, baseColor, y, fontSize);
        } else if (preset.dualColor) {
          fill = isActive
            ? accentColor
            : wIdx % 2 === 1 && preset.secondaryColor
              ? preset.secondaryColor
              : resolveFill(ctx, preset, baseColor, y, fontSize);
        } else {
          fill = isActive && c.kind === 'caption' && preset.accentColor ? accentColor : resolveFill(ctx, preset, baseColor, y, fontSize);
        }

        drawStyledRun(word, center + dx, y, fill, sc, dy, alpha);
        cursor += wordW + spaceW;
      }
    } else {
      const fill = resolveFill(ctx, preset, baseColor, y, fontSize);
      drawStyledRun(line, x, y, fill);
    }

    if (c.emoji && icons[c.emoji]?.naturalWidth) {
      ctx.drawImage(icons[c.emoji], x + widths[i] / 2 + fontSize * 0.2, y - fontSize * 0.5, fontSize, fontSize);
    }
  });

  if (c.sub || trans) {
    ctx.fillStyle = baseColor;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = fontSize * 0.1;
    ctx.font = '650 ' + fontSize * (trans ? 0.77 : 0.24) + 'px Inter, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = fontSize * (trans ? 0 : 0.11) + 'px';
    ctx.fillText(trans || c.sub, 0, fontSize * (trans ? 1.15 : 0.8), (w * 0.88) / k);
  }

  ctx.restore();
}
