// Procedural Canvas overlays: gradients, grids, leaks, burns, bokeh, grain, frames, cards.
import { OVERLAY_BY_ID } from './overlays.js';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function drawOverlayPreset(ctx, w, h, id, t = 0) {
  const preset = OVERLAY_BY_ID[id];
  if (!preset) return false;
  const p = preset.params || {};
  const amount = p.amount ?? 0.7;
  const ts = t * (p.speed ?? 1);
  ctx.save();
  switch (preset.engine) {
    case 'gradient': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, p.a || '#111827');
      g.addColorStop(1, p.b || '#38bdf8');
      ctx.globalAlpha = amount;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'grid': {
      ctx.strokeStyle = p.b || '#94a3b8';
      ctx.globalAlpha = 0.35 * amount;
      ctx.lineWidth = Math.max(1, w * 0.002);
      const step = Math.max(18, Math.round(Math.min(w, h) / 12));
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      break;
    }
    case 'leak': {
      ctx.globalCompositeOperation = 'screen';
      const x = w * (0.2 + 0.4 * Math.sin(ts));
      const y = h * (0.25 + 0.2 * Math.cos(ts * 0.8));
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.6);
      g.addColorStop(0, p.a || '#fb923c');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = amount;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'burn': {
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createLinearGradient(0, h, w, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.45 + 0.1 * Math.sin(ts), p.a || '#f97316');
      g.addColorStop(1, p.b || '#facc15');
      ctx.globalAlpha = 0.55 * amount;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'bokeh': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 16; i++) {
        const bx = ((hash(i * 11.3) + ts * 0.03) % 1) * w;
        const by = ((hash(i * 23.7) + ts * 0.02) % 1) * h;
        const br = Math.min(w, h) * (0.03 + hash(i) * 0.05);
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, p.b || '#ffe599');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.28 * amount;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'dust':
    case 'grain':
    case 'noise': {
      const seed = Math.floor(ts * 18);
      const count = preset.engine === 'dust' ? 50 : 220;
      for (let i = 0; i < count; i++) {
        const x = hash(seed * 17 + i * 3.1) * w;
        const y = hash(seed * 13 + i * 7.7) * h;
        ctx.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,' + (0.18 * amount).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.2 * amount).toFixed(3) + ')';
        ctx.fillRect(x, y, 1.6, 1.6);
      }
      break;
    }
    case 'frame': {
      const pad = Math.min(w, h) * 0.06;
      ctx.strokeStyle = p.a || '#f8fafc';
      ctx.lineWidth = Math.max(3, Math.min(w, h) * 0.012);
      ctx.globalAlpha = amount;
      ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      break;
    }
    case 'card': {
      ctx.fillStyle = p.c || '#0f172a';
      ctx.globalAlpha = 0.72 * amount;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.a || '#ffffff';
      ctx.font = '800 ' + Math.round(Math.min(w, h) * 0.12) + 'px Archivo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.label || 'START', w / 2, h / 2);
      break;
    }
    case 'rays': {
      ctx.globalCompositeOperation = 'screen';
      ctx.translate(w / 2, h / 2);
      ctx.rotate(ts * 0.2);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.fillStyle = p.b || '#fde68a';
        ctx.globalAlpha = 0.08 * amount;
        ctx.fillRect(0, -h, w * 0.04, h * 2);
      }
      break;
    }
    case 'scan': {
      ctx.fillStyle = 'rgba(0,0,0,' + (0.22 * amount).toFixed(3) + ')';
      const step = Math.max(3, Math.round(h / 140));
      for (let y = 0; y < h; y += step * 2) ctx.fillRect(0, y, w, step);
      break;
    }
    case 'orbs': {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 7; i++) {
        const x = w * (0.15 + 0.7 * hash(i + 2));
        const y = h * (0.2 + 0.6 * hash(i + 8)) + Math.sin(ts + i) * 12;
        const r = Math.min(w, h) * 0.12;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, p.b || '#67e8f9');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.35 * amount;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'stripes': {
      ctx.globalAlpha = 0.18 * amount;
      ctx.fillStyle = p.a || '#ffffff';
      for (let x = -h; x < w; x += 28) {
        ctx.save();
        ctx.translate(x, 0);
        ctx.rotate(-0.4);
        ctx.fillRect(0, -h, 10, h * 3);
        ctx.restore();
      }
      break;
    }
    case 'vignette': {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.hypot(w, h) / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,' + (0.85 * amount).toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    default:
      ctx.restore();
      return false;
  }
  ctx.restore();
  return true;
}

export function overlayThumbUrl(id) {
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  cv.width = 160;
  cv.height = 90;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, 160, 90);
  drawOverlayPreset(ctx, 160, 90, id, 0.4);
  return cv.toDataURL('image/png');
}
