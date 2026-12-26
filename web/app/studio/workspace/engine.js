import { clamp, local, finish, length, sequence, frameAt, lane, adjustFilter, phase } from './model';
import { gradePixels, needsPixels } from './grade';
const caches = new Map(),
  rendered = new Map(),
  scratch = new Map();
let invalidator = () => {};
export const onReady = (cb) => {
  invalidator = cb;
};
export function clearFrames() {
  for (const image of caches.values()) image.onload = null;
  caches.clear();
  rendered.clear();
  scratch.clear();
}
export async function prepareImage(url) {
  imageFor(url);
  await caches.get(url).decode();
}
export function imageFor(url) {
  if (!url) return null;
  let img = caches.get(url);
  if (!img) {
    img = new Image();
    img.onload = () => invalidator();
    img.src = url;
    caches.set(url, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}
export function buffer(name, w, h) {
  let cv = scratch.get(name);
  if (!cv) {
    cv = document.createElement('canvas');
    scratch.set(name, cv);
  }
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  return cv;
}
function drawCover(ctx, img, w, h, fit) {
  const W = img.videoWidth || img.naturalWidth || img.width,
    H = img.videoHeight || img.naturalHeight || img.height;
  const factor = fit ? Math.min(w / W, h / H) : Math.max(w / W, h / H);
  if (W && H) ctx.drawImage(img, (-W * factor) / 2, (-H * factor) / 2, W * factor, H * factor);
}
const blend = (a, b, u) => a + (b - a) * u;
function animate(c, t) {
  const u = phase(c.points, local(c, t)),
    life = length(c);
  let { scale, x, y, rotate } = c,
    opacity = c.opacity / 100,
    blur = 0;
  if (c.frames?.length) {
    const from = c.frames.filter((k) => k.t <= u).at(-1) || c.frames[0],
      to = c.frames.find((k) => k.t >= u) || c.frames.at(-1),
      v = clamp((u - from.t) / (to.t - from.t || 1), 0, 1);
    scale = blend(from.scale, to.scale, v);
    x = blend(from.x, to.x, v);
    y = blend(from.y, to.y, v);
    rotate = blend(from.rotate, to.rotate, v);
  }
  switch (c.motion) {
    case 'Push in':
      scale *= 1 + u * 0.14;
      break;
    case 'Pull out':
      scale *= 1 + (1 - u) * 0.14;
      break;
    case 'Pan left':
    case 'Pan right':
      scale *= 1.22;
      x += (c.motion === 'Pan left' ? 1 : -1) * (0.5 - u) * 20;
      break;
    case 'Drift up':
      scale *= 1.16;
      y += (0.5 - u) * 14;
      break;
    case 'Pulse':
      scale *= 1 + 0.04 * (1 - Math.cos(4 * Math.PI * u));
      break;
    case 'Sway':
      scale *= 1.13;
      rotate += Math.sin(Math.PI * 2 * u) * 3;
      break;
  }
  for (const [which, remain] of [
    [c.enter, t - c.start],
    [c.exit, finish(c) - t],
  ]) {
    const s = clamp(remain / Math.min(life * 0.49, c.animLength || 0.5), 0, 1);
    if (s >= 1 || which === 'None') continue;
    opacity *= s;
    if (which === 'Pop') scale *= 0.55 + 0.45 * s + 0.22 * Math.sin(Math.PI * s);
    if (which === 'Zoom') scale *= 1 + (1 - s) * 0.4;
    if (which === 'Rise') y += (1 - s) * 15;
    if (which === 'Slide') x -= (1 - s) * 30;
    if (which === 'Spin') rotate += 90 * (1 - s);
    if (which === 'Blur') blur += 10 * (1 - s);
  }
  return { x, y, scale, rotate, opacity, blur };
}
function setTransform(ctx, w, h, anim) {
  ctx.translate(w * (0.5 + anim.x / 100), h * (0.5 + anim.y / 100));
  ctx.rotate((anim.rotate * Math.PI) / 180);
  ctx.scale(anim.scale / 100, anim.scale / 100);
  ctx.globalAlpha *= anim.opacity;
}
export function placement(c, t) {
  return animate(c, t);
}
function gradeSource(img, c) {
  if (!needsPixels(c.grade) || !img) return img;
  const key = img.videoWidth ? null : img.src + JSON.stringify(c.grade);
  if (!img.videoWidth && rendered.has(key)) return rendered.get(key);
  const W = img.videoWidth || img.width,
    H = img.videoHeight || img.height,
    k = Math.min(1, (img.videoWidth ? 800 : 1600) / Math.max(W, H));
  const width = Math.max(1, Math.round(k * W)),
    height = Math.max(1, Math.round(k * H));
  const cv = img.videoWidth ? buffer('grade', width, height) : document.createElement('canvas');
  if (!img.videoWidth) {
    cv.width = width;
    cv.height = height;
  }
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, cv.width, cv.height);
  gradePixels(g, cv.width, cv.height, c.grade);
  if (!img.videoWidth) {
    if (rendered.size >= 4) rendered.delete(rendered.keys().next().value);
    rendered.set(key, cv);
  }
  return cv;
}
function maskLayer(ctx, w, h, g) {
  if (!g || g.mask === 'None') return;
  const shape = buffer('mask', w, h),
    mg = shape.getContext('2d');
  mg.clearRect(0, 0, w, h);
  mg.save();
  mg.beginPath();
  mg.filter = g.feather ? 'blur(' + Math.round((g.feather * h) / 500) + 'px)' : 'none';
  const s = (g.maskSize || 76) / 100;
  if (g.mask === 'Circle') mg.arc(w / 2, h / 2, (Math.min(w, h) * s) / 2, 0, Math.PI * 2);
  if (g.mask === 'Rectangle') mg.rect((w * (1 - s)) / 2, (h * (1 - s)) / 2, w * s, h * s);
  if (g.mask === 'Horizontal') mg.rect(-w * 0.5, (h * (1 - s)) / 2, w * 2, h * s);
  if (g.mask === 'Vertical') mg.rect((w * (1 - s)) / 2, -h * 0.5, w * s, h * 2);
  if (g.mask === 'Split') mg.rect(-w, -h, w * (1 + s), 3 * h);
  mg.fill();
  mg.restore();
  ctx.save();
  ctx.globalCompositeOperation = g.invert ? 'destination-out' : 'destination-in';
  ctx.drawImage(shape, 0, 0);
  ctx.restore();
}
function drawVisual(cv, c, t, assets, players) {
  const ctx = cv.getContext('2d'),
    w = cv.width,
    h = cv.height;
  ctx.clearRect(0, 0, w, h);
  const a = assets[c.asset],
    player = players.get(c.id);
  if (!a) return false;
  // A poster or a previous decoder frame could belong to a discarded section.
  const src = a.kind === 'video' ? (player?.ready ? player.el : null) : imageFor(a.src);
  if (!src) return false;
  const source = gradeSource(src, c),
    s = animate(c, t),
    f = c.strength / 100 || 0;
  ctx.save();
  const filters = [adjustFilter(c)].filter((x) => x !== 'none');
  if (c.effect === 'Shake') {
    s.x += Math.sin(t * 90) * 1.5 * f;
    s.y += Math.sin(t * 143) * 2 * f;
    s.scale *= 1.1;
  }
  if (c.effect === 'Pulse') s.scale *= 1 + Math.abs(Math.sin(t * 6)) * 0.18 * f;
  if (c.effect === 'Blur') s.blur += h * 0.018 * f;
  if (c.effect === 'Dream') filters.push('saturate(' + (100 + f * 35) + '%) brightness(' + (100 + f * 17) + '%)');
  if (c.effect === 'B&W') filters.push('grayscale(' + f + ')');
  if (c.effect === 'Invert') filters.push('invert(' + f + ')');
  if (c.effect === 'Flash') filters.push('brightness(' + (1 + f * 1.1 * (1 + Math.sin(7 * t))) + ')');
  if (c.effect === 'VHS') filters.push('contrast(1.13) saturate(.72) sepia(.18)');
  if (s.blur) filters.push('blur(' + s.blur + 'px)');
  ctx.filter = filters.join(' ') || 'none';
  setTransform(ctx, w, h, s);
  if (c.flip) ctx.scale(-1, 1);
  if (c.kind === 'overlay') {
    const W = src.videoWidth || src.width,
      H = src.videoHeight || src.height,
      k = Math.min(w / W, h / H);
    ctx.drawImage(source, (-W * k) / 2, (-H * k) / 2, W * k, H * k);
  } else drawCover(ctx, source, w, h, c.fit);
  ctx.restore();
  if (c.effect === 'Vignette') {
    const vignette = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    vignette.addColorStop(0.28, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,' + f + ')');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }
  if (['Dream', 'Soft glow'].includes(c.effect)) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = f * 0.7;
    ctx.filter = 'blur(' + h / 40 + 'px)';
    ctx.drawImage(cv, 0, 0);
    ctx.restore();
  }
  if (['VHS', 'Chromatic'].includes(c.effect)) {
    ctx.save();
    ctx.globalAlpha = f * 0.45;
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'hue-rotate(95deg)';
    ctx.drawImage(cv, (c.effect === 'VHS' ? Math.sin(t * 20) : 1) * w * 0.015, 0);
    ctx.restore();
  }
  if (c.effect === 'Pixelate') {
    const small = buffer(
      'small',
      Math.max(1, Math.round(w / (1 + f * 38))),
      Math.max(1, Math.round(h / (1 + f * 38))),
    );
    const mini = small.getContext('2d');
    mini.clearRect(0, 0, small.width, small.height);
    mini.drawImage(cv, 0, 0, small.width, small.height);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, w, h);
    ctx.restore();
  }
  maskLayer(ctx, w, h, c.grade);
  return true;
}
function transition(ctx, a, b, style, p) {
  const w = a.width,
    h = a.height,
    q = p * p * (3 - 2 * p);
  ctx.save();
  const place = (image, x = 0, y = 0, scale = 1) =>
    ctx.drawImage(image, x + (w * (1 - scale)) / 2, y + (h * (1 - scale)) / 2, w * scale, h * scale);
  if (style === 'Push') {
    place(a, -q * w);
    place(b, w * (1 - q));
  } else if (['Slide left', 'Slide up'].includes(style)) {
    place(a);
    place(b, style === 'Slide left' ? w * (1 - q) : 0, style === 'Slide up' ? h * (1 - q) : 0);
  } else if (['Circle', 'Wipe'].includes(style)) {
    place(a);
    ctx.beginPath();
    if (style === 'Circle') ctx.arc(w / 2, h / 2, (q * Math.hypot(w, h)) / 2, 0, Math.PI * 2);
    else ctx.rect(0, 0, w * q, h);
    ctx.clip();
    place(b);
  } else if (['Fade black', 'Fade white', 'Flash', 'Light leak'].includes(style)) {
    place(q < 0.5 ? a : b);
    ctx.globalAlpha = Math.sin(q * Math.PI);
    ctx.fillStyle = style === 'Fade black' ? 'black' : style === 'Light leak' ? '#ff8b38' : 'white';
    ctx.fillRect(0, 0, w, h);
  } else {
    const z = style === 'Zoom' ? 1.5 : style === 'Focus' ? 0.4 : 0;
    if (['Blur', 'Focus'].includes(style)) ctx.filter = 'blur(' + (Math.sin(q * Math.PI) * h) / 25 + 'px)';
    const dx = ['Glitch', 'Shake'].includes(style) ? Math.sin(42 * p) * w * 0.08 : 0;
    if (style === 'Glitch') ctx.filter = 'hue-rotate(' + Math.sin(32 * p) * 120 + 'deg)';
    place(a, dx, 0, 1 + z * q);
    ctx.globalAlpha = q;
    place(b, -dx, 0, 1 + z * (1 - q));
  }
  ctx.restore();
}
function drawLabel(ctx, c, t, icons) {
  const { width: w, height: h } = ctx.canvas,
    s = animate(c, t),
    style = c.style,
    unit = Math.min(w, h * 1.5);
  ctx.save();
  setTransform(ctx, w, h, s);
  if (s.blur) ctx.filter = 'blur(' + s.blur + 'px)';
  if (c.kind === 'sticker') {
    const img = icons[c.icon];
    if (img?.complete && img.naturalWidth)
      ctx.drawImage(img, -unit * 0.09, -unit * 0.09, unit * 0.18, unit * 0.18);
    ctx.restore();
    return;
  }
  const main = style === 'Cinematic',
    condensed = style === 'Bold',
    small = ['Subtitle', 'Karaoke'].includes(style);
  const fontSize = unit * (main ? 0.133 : small ? 0.052 : condensed ? 0.092 : 0.074) * (c.size / 100);
  const gap = c.tracking || (main ? 0.12 : condensed ? -0.04 : 0);
  const face = style === 'Editorial' ? 'Georgia,serif' : c.font + ', Inter, sans-serif';
  const text = main || condensed ? c.text.toUpperCase() : c.text;
  const lines = text.split('\n'),
    trans = c.translation;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font =
    (style === 'Editorial' ? 'italic 500 ' : String(main ? 860 : c.weight) + ' ') + fontSize + 'px ' + face;
  ctx.letterSpacing = gap * fontSize + 'px';
  const widths = lines.map((line) => ctx.measureText(line).width),
    max = Math.max(...widths, 1);
  const k = Math.min(1, (w * 0.86) / max);
  ctx.scale(k, k);
  ctx.fillStyle = c.color;
  if (c.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.52)';
    ctx.shadowBlur = 0.12 * fontSize;
    ctx.shadowOffsetY = fontSize * 0.05;
  }
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * fontSize * 1.1;
    const x = ((c.align === 'left' ? -1 : c.align === 'right' ? 1 : 0) * (max - widths[i])) / 2;
    if (style === 'Highlight' || style === 'Subtitle') {
      ctx.save();
      ctx.fillStyle = style === 'Highlight' ? '#ffed68' : '#000b';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.beginPath();
      ctx.roundRect(
        x - widths[i] / 2 - fontSize * 0.25,
        y - fontSize * 0.68,
        widths[i] + fontSize * 0.5,
        fontSize * 1.36,
        fontSize * 0.15,
      );
      ctx.fill();
      ctx.restore();
      if (style === 'Highlight') {
        ctx.fillStyle = '#141419';
        ctx.shadowColor = 'transparent';
      }
    }
    if (style === 'Karaoke') {
      const words = line.split(' '),
        j = Math.min(words.length - 1, Math.floor(local(c, t) * words.length));
      let cursor = -widths[i] / 2;
      for (const [idx, word] of words.entries()) {
        const width = ctx.measureText(word).width;
        ctx.fillStyle = j === idx ? '#ffea54' : c.color;
        ctx.fillText(word, cursor + width / 2, y);
        cursor += width + ctx.measureText(' ').width;
      }
    } else if (style === 'Outline') {
      ctx.strokeStyle = c.color;
      ctx.lineWidth = fontSize * 0.034;
      ctx.strokeText(line, x, y);
    } else ctx.fillText(line, x, y);
    if (c.emoji && icons[c.emoji]?.naturalWidth)
      ctx.drawImage(icons[c.emoji], widths[i] / 2 + fontSize * 0.2, y - fontSize * 0.5, fontSize, fontSize);
  });
  if (c.sub || trans) {
    ctx.fillStyle = c.color;
    ctx.font = '650 ' + fontSize * (trans ? 0.77 : 0.22) + 'px Inter, sans-serif';
    ctx.letterSpacing = fontSize * (trans ? 0 : 0.104) + 'px';
    ctx.fillText(trans || c.sub, 0, fontSize * (trans ? 1.13 : 0.76), (w * 0.88) / k);
  }
  ctx.restore();
}
export function render(canvas, p, assets, t, players, icons) {
  const ctx = canvas.getContext('2d', { alpha: false }),
    w = canvas.width,
    h = canvas.height;
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, w, h);
  const seq = sequence(p),
    c = frameAt(seq, t);
  let ready = true;
  if (c && !p.hidden.video) {
    const a = buffer('current', w, h),
      b = buffer('next', w, h),
      after = seq[c.index + 1];
    ready = drawVisual(a, c, t, assets, players);
    const len = after ? Math.min(c.transLength, length(c) * 0.48, length(after) * 0.48) : 0;
    if (c.transition !== 'None' && after && len > 0 && finish(c) - t < len) {
      ready = drawVisual(b, after, after.start, assets, players) && ready;
      transition(ctx, a, b, c.transition, clamp(1 - (finish(c) - t) / len, 0, 1));
    } else ctx.drawImage(a, 0, 0);
  }
  for (const c of p.layers) {
    if (p.hidden[lane(c)] || t < c.start || t >= finish(c) || c.kind === 'audio') continue;
    if (c.kind === 'overlay') {
      const ov = buffer('overlay', w, h);
      ready = drawVisual(ov, c, t, assets, players) && ready;
      ctx.drawImage(ov, 0, 0);
    } else drawLabel(ctx, c, t, icons);
  }
  return ready;
}
