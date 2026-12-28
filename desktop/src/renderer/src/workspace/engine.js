import { frameRecipe, gradeRecipe } from './effectRecipes.js';
import { clamp, local, finish, length, sequence, frameAt, lane, adjustFilter, phase } from './model.js';
import { gradePixels, needsPixels } from './grade.js';
import { drawFilterOverlay } from './presets/filters.js';
import { prepareEffect, applyEffectOverlay } from './presets/effectRenderer.js';
import { renderTransition } from './presets/transitionRenderer.js';
import { drawRichLabel } from './presets/labelRenderer.js';

const caches = new Map(),
  rendered = new Map(),
  scratch = new Map();
let invalidator = () => {};
export const onReady = (cb) => {
  invalidator = cb;
};
export function releaseScratch() {
  for (const cv of scratch.values()) {
    cv.width = 0;
    cv.height = 0;
  }
  scratch.clear();
}
export function clearFrames() {
  for (const image of caches.values()) image.onload = null;
  caches.clear();
  for (const cv of rendered.values()) {
    cv.width = 0;
    cv.height = 0;
  }
  rendered.clear();
  releaseScratch();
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
    case 'Drift down':
      scale *= 1.16;
      y += (u - 0.5) * 14;
      break;
    case 'Pulse':
      scale *= 1 + 0.04 * (1 - Math.cos(4 * Math.PI * u));
      break;
    case 'Sway':
      scale *= 1.13;
      rotate += Math.sin(Math.PI * 2 * u) * 3;
      break;
    case 'Orbit':
      scale *= 1.12;
      x += Math.cos(Math.PI * 2 * u) * 8;
      y += Math.sin(Math.PI * 2 * u) * 6;
      break;
    case 'Breath':
      scale *= 1 + 0.05 * Math.sin(Math.PI * u);
      break;
    case 'Handheld':
      scale *= 1.08;
      x += Math.sin(u * 18) * 1.6;
      y += Math.cos(u * 13) * 1.4;
      rotate += Math.sin(u * 9) * 1.2;
      break;
    case 'Snap zoom':
      scale *= 1 + Math.max(0, 1 - u * 3) * 0.18;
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
    if (which === 'Drop') y -= (1 - s) * 15;
    if (which === 'Slide') x -= (1 - s) * 30;
    if (which === 'Slide right') x += (1 - s) * 30;
    if (which === 'Spin') rotate += 90 * (1 - s);
    if (which === 'Flip') rotate += 180 * (1 - s);
    if (which === 'Wipe') x -= (1 - s) * 18;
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
function gradeSource(img, c, targetMax = 1280) {
  if (!needsPixels(c.grade) || !img) return img;
  const cap = img.videoWidth ? Math.min(2560, Math.max(800, targetMax)) : Math.min(3840, Math.max(1600, targetMax));
  const key = img.videoWidth ? null : img.src + '|' + cap + '|' + JSON.stringify(c.grade);
  if (!img.videoWidth && rendered.has(key)) return rendered.get(key);
  const W = img.videoWidth || img.width,
    H = img.videoHeight || img.height,
    k = Math.min(1, cap / Math.max(W, H));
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
    if (rendered.size >= 4) {
      const oldestKey = rendered.keys().next().value;
      const oldCv = rendered.get(oldestKey);
      if (oldCv) {
        oldCv.width = 0;
        oldCv.height = 0;
      }
      rendered.delete(oldestKey);
    }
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
  const source = gradeSource(src, c, Math.max(w, h)),
    s = animate(c, t);
  ctx.save();
  const filters = [adjustFilter(c)].filter((x) => x !== 'none');
  prepareEffect(c.effect, s, filters, t, h, c.strength ?? 70, c.effectSpeed ?? 1);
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
  drawFilterOverlay(ctx, w, h, c.filter, c.filterIntensity ?? 100);
  applyEffectOverlay(cv, c.effect, t, c.strength ?? 70, c.effectSpeed ?? 1, buffer);
  if (c.lookRecipe) gradeRecipe(ctx, c.lookRecipe);
  if (c.overlayRecipe) frameRecipe(ctx, c.overlayRecipe, 'overlays', ((t-c.start) / (c.overlayRecipe.params.duration || 1)) % 1);
  maskLayer(ctx, w, h, c.grade);
  return true;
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
      const progress=clamp(1 - (finish(c) - t) / len, 0, 1);
      if(c.transitionRecipe) { ctx.drawImage(progress<.5?a:b,0,0); frameRecipe(ctx,c.transitionRecipe,'transitions',progress); }
      else renderTransition(ctx,a,b,c.transition,progress,buffer);
    } else ctx.drawImage(a, 0, 0);
  }
  for (const c of p.layers) {
    if (p.hidden[lane(c)] || t < c.start || t >= finish(c) || c.kind === 'audio') continue;
    if (c.kind === 'overlay') {
      const ov = buffer('overlay', w, h);
      ready = drawVisual(ov, c, t, assets, players) && ready;
      ctx.drawImage(ov, 0, 0);
    } else if (c.titleRecipe) frameRecipe(ctx,c.titleRecipe,'titles',local(c,t));
    else drawRichLabel(ctx, c, t, icons, animate, setTransform);
  }
  return ready;
}
