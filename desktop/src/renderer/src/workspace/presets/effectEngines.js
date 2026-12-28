// Parameterized Canvas 2D engines for expanded visual-effect presets.
import { EFFECT_BY_ID } from './effects.js';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function presetOf(effect) {
  const preset = EFFECT_BY_ID[effect];
  return preset?.engine ? preset : null;
}

export function prepareExtraEffect(effect, s, filters, t, h, strength = 70, speed = 1) {
  const preset = presetOf(effect);
  if (!preset) return false;
  const f = Math.max(0, Math.min(1, Number(strength ?? 70) / 100));
  if (f <= 0.001) return true;
  const sp = Math.max(0.25, Math.min(3, Number(speed || 1)));
  const ts = t * sp;
  const p = preset.params || {};
  const amount = (p.amount ?? 1) * f;

  switch (preset.engine) {
    case 'shake':
      s.x += Math.sin(ts * 90) * 1.6 * amount;
      s.y += Math.sin(ts * 143) * 2.1 * amount;
      s.scale *= 1 + 0.1 * amount;
      break;
    case 'handheld':
      s.x += (Math.sin(ts * 2.3) * 0.9 + Math.sin(ts * 5.7) * 0.45) * amount;
      s.y += (Math.cos(ts * 1.9) * 0.9 + Math.sin(ts * 4.3) * 0.4) * amount;
      s.rotate += Math.sin(ts * 1.7) * 1.4 * amount;
      s.scale *= 1 + 0.06 * amount;
      break;
    case 'pulse':
      s.scale *= 1 + Math.abs(Math.sin(ts * 6)) * 0.18 * amount;
      break;
    case 'beat': {
      const beat = Math.pow(Math.abs(Math.sin(ts * Math.PI * 2.1)), 3);
      s.scale *= 1 + beat * 0.16 * amount;
      s.y -= beat * 2.2 * amount;
      break;
    }
    case 'kenburns':
      s.scale *= 1 + (0.04 + 0.16 * ((ts * 0.12) % 1)) * amount;
      s.x += Math.sin(ts * 0.35) * 4.5 * amount;
      break;
    case 'zoompunch': {
      const z = Math.exp(-((ts * 1.8) % 1) * 5.5);
      s.scale *= 1 + z * 0.24 * amount;
      break;
    }
    case 'blur':
      s.blur += h * 0.018 * amount;
      break;
    case 'dream':
      filters.push('saturate(' + (100 + f * 35 * (p.amount ?? 1)) + '%) brightness(' + (100 + f * 17) + '%)');
      break;
    case 'mono':
      filters.push('grayscale(' + amount + ')');
      break;
    case 'invert':
      filters.push('invert(' + amount + ')');
      break;
    case 'flash':
      filters.push('brightness(' + (1 + amount * 1.1 * (1 + Math.sin(7 * ts))) + ')');
      break;
    case 'strobe': {
      const on = Math.sin(ts * 28) > 0.35 ? 1 : 0;
      filters.push('brightness(' + (1 + on * amount * 1.45) + ') contrast(' + (1 + on * amount * 0.35) + ')');
      break;
    }
    case 'exposure':
      filters.push('brightness(' + (1 + Math.sin(ts * 4.5) * 0.42 * amount) + ')');
      break;
    case 'huecycle':
      filters.push('hue-rotate(' + ((ts * 160 * amount) % 360).toFixed(1) + 'deg) saturate(' + (100 + 85 * amount) + '%)');
      break;
    case 'vhs':
      filters.push('contrast(' + (1 + 0.14 * amount) + ') saturate(' + (1 - 0.28 * amount) + ') sepia(' + (0.18 * amount) + ')');
      break;
    case 'sharpen':
      filters.push('contrast(' + (1 + 0.32 * amount) + ') saturate(' + (1 + 0.14 * amount) + ')');
      break;
    case 'poster':
      filters.push('contrast(' + (1 + 1.15 * amount) + ') saturate(' + (1 + 0.55 * amount) + ')');
      break;
    case 'duotone':
      filters.push('grayscale(' + f + ') contrast(' + (1 + 0.2 * f) + ')');
      break;
    case 'grade': {
      const parts = [];
      if (p.sepia) parts.push('sepia(' + (p.sepia * f).toFixed(3) + ')');
      if (p.contrast) parts.push('contrast(' + (1 + (p.contrast - 1) * f).toFixed(3) + ')');
      if (p.brightness) parts.push('brightness(' + (1 + (p.brightness - 1) * f).toFixed(3) + ')');
      if (p.saturate) parts.push('saturate(' + (1 + (p.saturate - 1) * f).toFixed(3) + ')');
      if (p.hue) parts.push('hue-rotate(' + (p.hue * f).toFixed(1) + 'deg)');
      if (parts.length) filters.push(parts.join(' '));
      break;
    }
    case 'gate':
      filters.push('sepia(' + (0.28 * amount) + ') contrast(' + (1 + 0.18 * amount) + ')');
      break;
    case 'dust':
      filters.push('sepia(' + (0.34 * amount) + ') contrast(' + (1 - 0.08 * amount) + ')');
      break;
    default:
      break;
  }
  return true;
}

export function applyExtraEffectOverlay(cv, effect, t, strength = 70, speed = 1, bufferFn) {
  const preset = presetOf(effect);
  if (!preset) return false;
  const f = Math.max(0, Math.min(1, Number(strength ?? 70) / 100));
  if (f <= 0.001) return true;
  const sp = Math.max(0.25, Math.min(3, Number(speed || 1)));
  const ts = t * sp;
  const ctx = cv.getContext('2d');
  const w = cv.width;
  const h = cv.height;
  const p = preset.params || {};
  const amount = (p.amount ?? 1) * f;

  switch (preset.engine) {
    case 'vignette': {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.15, w / 2, h / 2, Math.hypot(w, h) / 2);
      grad.addColorStop(0.28, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,' + (amount * 0.92).toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'glow':
    case 'dream': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = f * (p.bloom ? 0.8 : 0.68);
      ctx.filter = 'blur(' + Math.max(2, Math.round(h / (p.bloom ? 28 : 40))) + 'px)' + (p.bloom ? ' brightness(1.22)' : '');
      ctx.drawImage(copy, 0, 0);
      ctx.restore();
      break;
    }
    case 'tilt': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.save();
      cg.filter = 'blur(' + Math.max(2, Math.round(h * 0.015 * amount)) + 'px)';
      cg.drawImage(cv, 0, 0);
      cg.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h * 0.28);
      ctx.rect(0, h * 0.72, w, h * 0.28);
      ctx.clip();
      ctx.globalAlpha = Math.min(1, amount * 1.1);
      ctx.drawImage(copy, 0, 0);
      ctx.restore();
      break;
    }
    case 'radial': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      for (let i = 1; i <= 4; i++) {
        const sc = 1 + i * 0.022 * amount;
        ctx.globalAlpha = 0.22 * amount;
        ctx.drawImage(copy, (w * (1 - sc)) / 2, (h * (1 - sc)) / 2, w * sc, h * sc);
      }
      ctx.restore();
      break;
    }
    case 'chromatic':
    case 'vhs': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const shift = w * (p.shift ?? (preset.engine === 'vhs' ? 0.014 : 0.018)) * f;
      const dx = preset.engine === 'vhs' ? Math.sin(ts * 20) * shift : shift;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = f * 0.45;
      ctx.filter = 'hue-rotate(95deg)';
      ctx.drawImage(copy, dx, 0);
      if (p.prism) {
        ctx.filter = 'hue-rotate(-110deg)';
        ctx.drawImage(copy, -dx, dx * 0.35);
      }
      ctx.restore();
      if (preset.engine === 'vhs') {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.09 * amount).toFixed(3) + ')';
        ctx.fillRect(0, ((ts * 0.35) % 1) * h, w, h * 0.035);
        ctx.fillStyle = 'rgba(0,0,0,' + (0.14 * amount).toFixed(3) + ')';
        const step = Math.max(3, Math.round(h / 180));
        for (let y = 0; y < h; y += step * 2) ctx.fillRect(0, y, w, step * 0.5);
        ctx.restore();
      }
      break;
    }
    case 'scanlines':
    case 'crt': {
      ctx.save();
      const density = p.density ?? p.amount ?? 1;
      const step = Math.max(3, Math.round(h / (160 * density)));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.34 * f).toFixed(3) + ')';
      for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, Math.max(1, step * 0.42));
      if (preset.engine === 'crt') {
        const scanY = ((ts * 0.25) % 1) * h;
        const grad = ctx.createLinearGradient(0, scanY - h * 0.06, 0, scanY + h * 0.06);
        grad.addColorStop(0, 'rgba(120,255,230,0)');
        grad.addColorStop(0.5, 'rgba(120,255,230,' + (0.14 * f).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(120,255,230,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, scanY - h * 0.06, w, h * 0.12);
      }
      ctx.restore();
      break;
    }
    case 'grain': {
      ctx.save();
      const frameSeed = Math.floor(ts * 24);
      const count = Math.min(1100, Math.round((280 + 480 * amount)));
      const dot = Math.max(1.5, Math.min(w, h) * 0.0024);
      for (let i = 0; i < count; i++) {
        const x = hash(frameSeed * 997 + i * 3.1) * w;
        const y = hash(frameSeed * 991 + i * 7.3) * h;
        ctx.fillStyle = hash(frameSeed * 131 + i) > 0.5
          ? 'rgba(255,255,255,' + (0.16 * f).toFixed(3) + ')'
          : 'rgba(0,0,0,' + (0.18 * f).toFixed(3) + ')';
        ctx.fillRect(x, y, dot, dot);
      }
      ctx.restore();
      break;
    }
    case 'dust': {
      ctx.save();
      const frameSeed = Math.floor(ts * 18);
      ctx.strokeStyle = 'rgba(255,244,214,' + (0.28 * amount).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1, w * 0.0014);
      for (let i = 0; i < 4; i++) {
        if (hash(frameSeed * 43 + i) > 0.55) {
          const sx = hash(frameSeed * 19 + i * 11) * w;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + (hash(i) - 0.5) * 8, h);
          ctx.stroke();
        }
      }
      ctx.restore();
      break;
    }
    case 'halftone': {
      ctx.save();
      const step = Math.max(6, Math.round(Math.min(w, h) / 68));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.32 * amount).toFixed(3) + ')';
      const r = step * 0.28 * f;
      for (let y = step / 2; y < h; y += step) {
        const off = (Math.floor(y / step) % 2) * (step / 2);
        for (let x = off; x < w; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }
    case 'duotone': {
      const grad = ctx.createLinearGradient(0, h, w, 0);
      grad.addColorStop(0, p.a || '#09203f');
      grad.addColorStop(1, p.b || '#38ef7d');
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.85 * f;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'pixelate': {
      const small = bufferFn(
        'small',
        Math.max(1, Math.round(w / (1 + amount * 38))),
        Math.max(1, Math.round(h / (1 + amount * 38))),
      );
      const mini = small.getContext('2d');
      mini.clearRect(0, 0, small.width, small.height);
      mini.drawImage(cv, 0, 0, small.width, small.height);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'leak': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const x1 = w * (0.15 + 0.35 * Math.sin(ts * 1.1));
      const y1 = h * (0.2 + 0.25 * Math.cos(ts * 0.9));
      const g1 = ctx.createRadialGradient(x1, y1, 0, x1, y1, Math.max(w, h) * 0.65);
      g1.addColorStop(0, (p.color || '#ff8b38') + 'cc');
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.7 * f;
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'flare': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const cx = w * (0.5 + 0.28 * Math.cos(ts * 0.8));
      const cy = h * (0.32 + 0.12 * Math.sin(ts * 0.7));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.42);
      g.addColorStop(0, 'rgba(255,255,245,' + (0.85 * amount).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'bokeh': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const tint = p.tint || '#ffe599';
      for (let i = 0; i < 18; i++) {
        const bx = ((hash(i * 11.3) + ts * 0.03 * (0.5 + hash(i))) % 1.2 - 0.1) * w;
        const by = ((hash(i * 23.7) - ts * 0.04 * (0.4 + hash(i + 5)) + 10) % 1.2 - 0.1) * h;
        const br = Math.min(w, h) * (0.028 + hash(i * 7) * 0.055);
        const gr = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        gr.addColorStop(0, tint);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = (0.2 + 0.25 * hash(i * 3)) * f;
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'rain': {
      ctx.save();
      ctx.strokeStyle = 'rgba(205,235,255,' + (0.52 * f).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.2, Math.min(w, h) * 0.0022);
      const n = Math.round(50 * (p.amount ?? 1));
      for (let i = 0; i < n; i++) {
        const rx = ((hash(i * 13.7) - ts * 0.18 + 10) % 1) * w;
        const ry = ((hash(i * 29.1) + ts * (0.9 + hash(i) * 0.7)) % 1.15 - 0.1) * h;
        const len = h * (0.035 + hash(i * 3) * 0.035);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - len * 0.22, ry + len);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'snow': {
      ctx.save();
      const n = Math.round(48 * (p.amount ?? 1));
      for (let i = 0; i < n; i++) {
        const sx = ((hash(i * 17.3) + Math.sin(ts * 1.4 + i) * 0.04 + 1) % 1) * w;
        const sy = ((hash(i * 31.7) + ts * (0.14 + hash(i) * 0.18)) % 1.08 - 0.04) * h;
        const sr = Math.min(w, h) * (0.003 + hash(i * 5) * 0.006);
        ctx.fillStyle = 'rgba(255,255,255,' + ((0.45 + 0.45 * hash(i * 2)) * f).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'sparkle': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 24; i++) {
        const twinkle = Math.max(0, Math.sin(ts * (3.5 + hash(i) * 3) + i * 2.1));
        if (twinkle < 0.15) continue;
        const sx = hash(i * 41.3) * w;
        const sy = hash(i * 59.7) * h;
        const sr = Math.min(w, h) * (0.012 + hash(i * 7) * 0.016) * twinkle;
        ctx.fillStyle = p.color || '#fff8c8';
        ctx.globalAlpha = twinkle * 0.9 * f;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'embers': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 36; i++) {
        const ex = ((hash(i * 13.1) + Math.sin(ts * 2.4 + i) * 0.06 + 1) % 1) * w;
        const ey = (1.05 - ((hash(i * 27.9) + ts * (0.22 + hash(i) * 0.25)) % 1.1)) * h;
        const er = Math.min(w, h) * (0.004 + hash(i * 3) * 0.008);
        ctx.fillStyle = p.color || '#ff7a1a';
        ctx.globalAlpha = 0.7 * f;
        ctx.beginPath();
        ctx.arc(ex, ey, er * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'confetti': {
      ctx.save();
      const palette = ['#ff4d6d', '#ffd166', '#06d6a0', '#38bdf8', '#a855f7'];
      for (let i = 0; i < 48; i++) {
        const cx = ((hash(i * 19.1) + Math.sin(ts * 2 + i) * 0.05 + 1) % 1) * w;
        const cy = ((hash(i * 37.3) + ts * (0.28 + hash(i) * 0.25)) % 1.1 - 0.05) * h;
        const sz = Math.min(w, h) * (0.01 + hash(i * 9) * 0.012);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ts * 4 + i);
        ctx.globalAlpha = 0.85 * amount;
        ctx.fillStyle = palette[i % palette.length];
        ctx.fillRect(-sz / 2, -sz * 0.3, sz, sz * 0.6);
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'letterbox': {
      const barH = Math.round(h * 0.13 * amount);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
      break;
    }
    case 'mirrorX': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(copy, 0, 0, w / 2, h, 0, 0, w / 2, h);
      ctx.restore();
      break;
    }
    case 'mirrorY': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(copy, 0, 0, w, h / 2, 0, 0, w, h / 2);
      ctx.restore();
      break;
    }
    case 'kaleido': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const hw = w / 2;
      const hh = h / 2;
      ctx.save();
      ctx.globalAlpha = f;
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      ctx.save();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      ctx.save();
      ctx.translate(w, h);
      ctx.scale(-1, -1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      ctx.restore();
      break;
    }
    case 'echo': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const offset = w * 0.06 * amount * Math.sin(ts * 2.5);
      ctx.save();
      ctx.globalAlpha = 0.35 * f;
      ctx.drawImage(copy, -offset, 0);
      ctx.drawImage(copy, offset, 0);
      ctx.restore();
      break;
    }
    case 'frame': {
      ctx.save();
      const pad = Math.min(w, h) * 0.055;
      const len = Math.min(w, h) * 0.07;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * f).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.004);
      for (const [x0, y0, sx, sy] of [
        [pad, pad, 1, 1],
        [w - pad, pad, -1, 1],
        [w - pad, h - pad, -1, -1],
        [pad, h - pad, 1, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x0, y0 + sy * len);
        ctx.lineTo(x0, y0);
        ctx.lineTo(x0 + sx * len, y0);
        ctx.stroke();
      }
      if (p.hud) {
        const fs = Math.max(12, Math.round(Math.min(w, h) * 0.036));
        ctx.font = '700 ' + fs + 'px Consolas, monospace';
        ctx.fillStyle = 'rgba(239,68,68,' + (0.95 * f).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(pad + fs * 0.5, pad + fs * 0.8, fs * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * f).toFixed(3) + ')';
        ctx.fillText('REC', pad + fs * 1.15, pad + fs * 0.8);
      }
      ctx.restore();
      break;
    }
    case 'gate': {
      ctx.save();
      const border = Math.round(Math.min(w, h) * 0.045 * amount);
      ctx.fillStyle = '#080706';
      ctx.fillRect(0, 0, w, border);
      ctx.fillRect(0, h - border, w, border);
      ctx.fillRect(0, 0, border * 1.6, h);
      ctx.fillRect(w - border * 1.6, 0, border * 1.6, h);
      ctx.restore();
      break;
    }
    default:
      break;
  }
  return true;
}
