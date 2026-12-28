// Parameterized Canvas 2D engines for expanded clip-to-clip transitions.
import { TRANSITION_BY_ID } from './transitions.js';

export function renderExtraTransition(ctx, a, b, style, p, bufferFn) {
  const preset = TRANSITION_BY_ID[style];
  if (!preset?.engine) return false;
  const w = a.width;
  const h = a.height;
  const q = p * p * (3 - 2 * p);
  const params = preset.params || {};
  const place = (image, x = 0, y = 0, scale = 1) =>
    ctx.drawImage(image, x + (w * (1 - scale)) / 2, y + (h * (1 - scale)) / 2, w * scale, h * scale);

  switch (preset.engine) {
    case 'dissolve':
      place(a);
      ctx.globalAlpha = q;
      place(b);
      break;
    case 'luma':
      ctx.filter = 'brightness(' + (1 - 0.35 * q) + ') contrast(' + (1 + 0.4 * q) + ')';
      place(a);
      ctx.filter = 'brightness(' + (0.65 + 0.35 * q) + ')';
      ctx.globalAlpha = q;
      place(b);
      break;
    case 'dip':
    case 'flashcolor':
    case 'leak': {
      place(q < 0.5 ? a : b);
      ctx.globalAlpha = Math.sin(q * Math.PI);
      ctx.fillStyle = params.color || '#ffffff';
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'slide':
      place(a);
      place(b, (params.dx || 0) * w * (1 - q), (params.dy || 0) * h * (1 - q));
      break;
    case 'push': {
      const dx = params.dx || 1;
      const dy = params.dy || 0;
      place(a, -dx * q * w, -dy * q * h);
      place(b, dx * w * (1 - q), dy * h * (1 - q));
      break;
    }
    case 'diag': {
      place(a);
      const d = (w + h) * q;
      ctx.beginPath();
      if ((params.dir || 1) > 0) {
        ctx.moveTo(w, 0);
        ctx.lineTo(w - d, 0);
        ctx.lineTo(w, d);
      } else {
        ctx.moveTo(0, h);
        ctx.lineTo(d, h);
        ctx.lineTo(0, h - d);
      }
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }
    case 'corner': {
      place(a);
      ctx.beginPath();
      ctx.rect(0, 0, w * q, h * q);
      ctx.clip();
      place(b);
      break;
    }
    case 'iris':
      if (params.open === false) {
        place(b);
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, ((1 - q) * Math.hypot(w, h)) / 2, 0, Math.PI * 2);
        ctx.clip();
        place(a);
      } else {
        place(a);
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, (q * Math.hypot(w, h)) / 2, 0, Math.PI * 2);
        ctx.clip();
        place(b);
      }
      break;
    case 'box': {
      place(a);
      const rw = w * q;
      const rh = h * q;
      ctx.beginPath();
      ctx.rect((w - rw) / 2, (h - rh) / 2, rw, rh);
      ctx.clip();
      place(b);
      break;
    }
    case 'star': {
      place(a);
      const r = (Math.max(w, h) * 0.72) * q;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r : r * 0.42;
        const ang = (i * Math.PI) / 5 - Math.PI / 2;
        const x = w / 2 + Math.cos(ang) * rad;
        const y = h / 2 + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }
    case 'blinds': {
      place(a);
      const n = 8;
      ctx.beginPath();
      if (params.axis === 'v') {
        const bw = w / n;
        for (let i = 0; i < n; i++) ctx.rect(i * bw, 0, bw * q, h);
      } else {
        const bh = h / n;
        for (let i = 0; i < n; i++) ctx.rect(0, i * bh, w, bh * q);
      }
      ctx.clip();
      place(b);
      break;
    }
    case 'splitv': {
      place(b);
      const half = h / 2;
      const shift = half * q;
      ctx.drawImage(a, 0, 0, w, half, 0, -shift, w, half);
      ctx.drawImage(a, 0, half, w, half, 0, half + shift, w, half);
      break;
    }
    case 'zoom': {
      if (params.mode === 'out') {
        place(a, 0, 0, 1 - 0.45 * q);
        ctx.globalAlpha = q;
        place(b, 0, 0, 1.55 - 0.55 * q);
      } else {
        place(a, 0, 0, 1 + 0.35 * q);
        ctx.globalAlpha = q;
        place(b, 0, 0, 1.35 - 0.35 * q);
      }
      break;
    }
    case 'spin': {
      const turns = (params.turns ?? 0.5) * Math.PI;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(q * turns);
      ctx.scale(1 + q * 0.4, 1 + q * 0.4);
      ctx.drawImage(a, -w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = q;
      ctx.translate(w / 2, h / 2);
      ctx.rotate((q - 1) * turns);
      ctx.scale(1.4 - q * 0.4, 1.4 - q * 0.4);
      ctx.drawImage(b, -w / 2, -h / 2, w, h);
      ctx.restore();
      break;
    }
    case 'flipv': {
      const firstHalf = q < 0.5;
      const sy = Math.max(0.02, Math.abs(Math.cos(q * Math.PI)));
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.scale(1 - Math.sin(q * Math.PI) * 0.08, sy);
      ctx.drawImage(firstHalf ? a : b, -w / 2, -h / 2, w, h);
      break;
    }
    case 'roll': {
      const dir = params.dir || 1;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(q * dir * Math.PI * 0.5);
      ctx.drawImage(a, -w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = q;
      ctx.translate(w / 2, h / 2);
      ctx.rotate((q - 1) * dir * Math.PI * 0.5);
      ctx.drawImage(b, -w / 2, -h / 2, w, h);
      ctx.restore();
      break;
    }
    case 'glitchv':
    case 'vhs':
    case 'scan': {
      const peak = Math.sin(q * Math.PI);
      const src = q < 0.5 ? a : b;
      place(src);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.5 * peak;
      ctx.filter = 'hue-rotate(110deg)';
      place(src, 0, h * 0.04 * peak);
      if (preset.engine !== 'glitchv') {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.12 * peak).toFixed(3) + ')';
        ctx.fillRect(0, ((p * 3) % 1) * h, w, h * 0.04);
      }
      break;
    }
    case 'pixel':
    case 'mosaic': {
      const peak = Math.sin(q * Math.PI);
      const factor = Math.max(1, Math.round(1 + peak * 36 * (params.amount ?? 1)));
      const src = q < 0.5 ? a : b;
      if (bufferFn && factor > 1) {
        const small = bufferFn('tr-pix', Math.max(1, Math.round(w / factor)), Math.max(1, Math.round(h / factor)));
        const sg = small.getContext('2d');
        sg.clearRect(0, 0, small.width, small.height);
        sg.drawImage(src, 0, 0, small.width, small.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small, 0, 0, w, h);
      } else {
        place(src);
      }
      break;
    }
    case 'shake': {
      const dx = Math.sin(42 * p) * w * 0.08 * (params.amount ?? 1);
      place(a, dx, 0);
      ctx.globalAlpha = q;
      place(b, -dx, 0);
      break;
    }
    case 'blur':
    case 'focus': {
      ctx.filter = 'blur(' + (Math.sin(q * Math.PI) * h * 0.03 * (params.amount ?? 1)) + 'px)';
      place(a);
      ctx.globalAlpha = q;
      place(b);
      break;
    }
    case 'whip': {
      const peak = Math.sin(q * Math.PI);
      ctx.filter = 'blur(' + Math.round(peak * h * 0.032) + 'px)';
      if (params.axis === 'y') {
        place(a, 0, -q * h);
        place(b, 0, h * (1 - q));
      } else {
        place(a, -q * w, 0);
        place(b, w * (1 - q), 0);
      }
      break;
    }
    case 'wave': {
      const peak = Math.sin(q * Math.PI);
      const slices = 24;
      const sh = h / slices;
      for (let i = 0; i < slices; i++) {
        const dx = Math.sin(i * 0.65 + p * 12) * w * 0.045 * peak * (params.amount ?? 1);
        ctx.globalAlpha = 1 - q;
        ctx.drawImage(a, 0, i * sh, w, sh, dx, i * sh, w, sh);
        ctx.globalAlpha = q;
        ctx.drawImage(b, 0, i * sh, w, sh, -dx, i * sh, w, sh);
      }
      break;
    }
    case 'checker': {
      place(a);
      const n = 6;
      const cw = w / n;
      const ch = h / n;
      ctx.beginPath();
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if ((x + y) % 2 === 0 || q > 0.5) ctx.rect(x * cw, y * ch, cw * Math.min(1, q * 1.4), ch * Math.min(1, q * 1.4));
        }
      }
      ctx.clip();
      place(b);
      break;
    }
    case 'door': {
      place(b);
      const dir = params.dir || 1;
      const shift = (w / 2) * q;
      if (dir < 0) ctx.drawImage(a, 0, 0, w / 2, h, -shift, 0, w / 2, h);
      else ctx.drawImage(a, w / 2, 0, w / 2, h, w / 2 + shift, 0, w / 2, h);
      break;
    }
    case 'clock': {
      place(a);
      const rad = Math.hypot(w, h);
      const dir = params.dir || 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.arc(w / 2, h / 2, rad, -Math.PI / 2, -Math.PI / 2 + dir * Math.PI * 2 * q, dir < 0);
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }
    case 'diamond': {
      place(a);
      const r = Math.max(w, h) * 1.15 * q;
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2 - r);
      ctx.lineTo(w / 2 + r, h / 2);
      ctx.lineTo(w / 2, h / 2 + r);
      ctx.lineTo(w / 2 - r, h / 2);
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }
    default:
      place(a);
      ctx.globalAlpha = q;
      place(b);
      break;
  }
  return true;
}
