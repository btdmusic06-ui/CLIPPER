// Canvas mask paths for clip framing. Unknown names fall back to a centered rectangle.
import { MASK_BY_ID } from './masks.js';

function star(mg, cx, cy, outer, inner, points) {
  mg.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) mg.moveTo(x, y);
    else mg.lineTo(x, y);
  }
  mg.closePath();
}

export function drawMaskPath(mg, w, h, name, sizePct = 76) {
  const preset = MASK_BY_ID[name];
  const shape = preset?.shape || (
    name === 'Circle' ? 'circle' :
    name === 'Rectangle' ? 'rect' :
    name === 'Horizontal' ? 'hbar' :
    name === 'Vertical' ? 'vbar' :
    name === 'Split' ? 'split' : 'rect'
  );
  const s = (sizePct || preset?.size || 76) / 100;
  const cx = w / 2;
  const cy = h / 2;
  mg.beginPath();
  if (shape === 'none') return false;
  if (shape === 'circle' || shape === 'softcircle' || shape === 'iris') {
    mg.arc(cx, cy, (Math.min(w, h) * s) / 2, 0, Math.PI * 2);
  } else if (shape === 'oval') {
    mg.ellipse(cx, cy, (w * s) / 2, (h * s) / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'rect' || shape === 'round' || shape === 'inset' || shape === 'double' || shape === 'badge' || shape === 'ticket') {
    const rw = w * s;
    const rh = h * s;
    mg.rect((w - rw) / 2, (h - rh) / 2, rw, rh);
  } else if (shape === 'hbar' || shape === 'wideband' || shape === 'letterbox') {
    mg.rect(-w * 0.5, (h * (1 - s)) / 2, w * 2, h * s);
  } else if (shape === 'vbar' || shape === 'tallband' || shape === 'pillar' || shape === 'social') {
    mg.rect((w * (1 - s)) / 2, -h * 0.5, w * s, h * 2);
  } else if (shape === 'split') {
    mg.rect(-w, -h, w * (1 + s), 3 * h);
  } else if (shape === 'splith') {
    mg.rect(-w, -h, 3 * w, h * (1 + s) * 0.5);
  } else if (shape === 'splitv') {
    mg.rect(-w, -h, w * (1 + s) * 0.5, 3 * h);
  } else if (shape === 'diamond') {
    const r = (Math.min(w, h) * s) / 2;
    mg.moveTo(cx, cy - r);
    mg.lineTo(cx + r, cy);
    mg.lineTo(cx, cy + r);
    mg.lineTo(cx - r, cy);
    mg.closePath();
  } else if (shape === 'triangle' || shape === 'arch') {
    const r = (Math.min(w, h) * s) / 2;
    mg.moveTo(cx, cy - r);
    mg.lineTo(cx + r, cy + r);
    mg.lineTo(cx - r, cy + r);
    mg.closePath();
  } else if (shape === 'hex') {
    const r = (Math.min(w, h) * s) / 2;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) mg.moveTo(x, y);
      else mg.lineTo(x, y);
    }
    mg.closePath();
  } else if (shape === 'star') {
    star(mg, cx, cy, (Math.min(w, h) * s) / 2, (Math.min(w, h) * s) / 4.4, 5);
  } else if (shape === 'heart') {
    const r = (Math.min(w, h) * s) / 3.2;
    mg.moveTo(cx, cy + r);
    mg.bezierCurveTo(cx + r * 1.6, cy - r * 0.2, cx + r * 0.7, cy - r * 1.4, cx, cy - r * 0.4);
    mg.bezierCurveTo(cx - r * 0.7, cy - r * 1.4, cx - r * 1.6, cy - r * 0.2, cx, cy + r);
  } else if (shape === 'film' || shape === 'polaroid') {
    mg.rect(w * 0.08, h * 0.1, w * 0.84, h * 0.72);
  } else if (shape === 'vignette') {
    mg.arc(cx, cy, Math.min(w, h) * 0.48 * s, 0, Math.PI * 2);
  } else if (shape === 'mirrorx' || shape === 'circleL') {
    mg.rect(0, 0, w * 0.5, h);
  } else if (shape === 'mirrory' || shape === 'circleR') {
    mg.rect(w * 0.5, 0, w * 0.5, h);
  } else if (shape === 'diag' || shape === 'slash') {
    mg.moveTo(0, 0);
    mg.lineTo(w, 0);
    mg.lineTo(0, h);
    mg.closePath();
  } else if (shape === 'blinds' || shape === 'checker') {
    const bands = 6;
    for (let i = 0; i < bands; i += 2) mg.rect(0, (h / bands) * i, w, h / bands);
  } else if (shape === 'cornerTL') {
    mg.rect(0, 0, w * s, h * s);
  } else if (shape === 'cornerBR') {
    mg.rect(w * (1 - s), h * (1 - s), w * s, h * s);
  } else if (shape === 'cross' || shape === 'plus') {
    mg.rect(w * 0.38, 0, w * 0.24, h);
    mg.rect(0, h * 0.38, w, h * 0.24);
  } else if (shape === 'ring') {
    mg.arc(cx, cy, (Math.min(w, h) * s) / 2, 0, Math.PI * 2);
    mg.arc(cx, cy, (Math.min(w, h) * s) / 3.2, 0, Math.PI * 2, true);
  } else if (shape === 'wave') {
    mg.moveTo(0, h * 0.35);
    for (let x = 0; x <= w; x += 12) mg.lineTo(x, h * 0.35 + Math.sin(x * 0.04) * h * 0.08);
    mg.lineTo(w, h);
    mg.lineTo(0, h);
    mg.closePath();
  } else {
    mg.rect((w * (1 - s)) / 2, (h * (1 - s)) / 2, w * s, h * s);
  }
  return true;
}
