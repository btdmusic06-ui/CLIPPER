// Deterministic Canvas 2D renderer for visual effects with intensity & speed support.
import { prepareExtraEffect, applyExtraEffectOverlay } from './effectEngines.js';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Compute pre-draw transform adjustments and CSS filter additions for an effect.
 */
export function prepareEffect(effect, s, filters, t, h, strength = 70, speed = 1) {
  if (!effect || effect === 'None') return;
  if (prepareExtraEffect(effect, s, filters, t, h, strength, speed)) return;
  const f = Math.max(0, Math.min(1, Number(strength ?? 70) / 100));
  if (f <= 0.001) return;
  const sp = Math.max(0.25, Math.min(3, Number(speed || 1)));
  const ts = t * sp;

  switch (effect) {
    case 'Shake':
      s.x += Math.sin(ts * 90) * 1.6 * f;
      s.y += Math.sin(ts * 143) * 2.1 * f;
      s.scale *= 1 + 0.1 * f;
      break;
    case 'Handheld':
      s.x += (Math.sin(ts * 2.3) * 0.9 + Math.sin(ts * 5.7) * 0.45) * f;
      s.y += (Math.cos(ts * 1.9) * 0.9 + Math.sin(ts * 4.3) * 0.4) * f;
      s.rotate += Math.sin(ts * 1.7) * 1.4 * f;
      s.scale *= 1 + 0.06 * f;
      break;
    case 'Pulse':
      s.scale *= 1 + Math.abs(Math.sin(ts * 6)) * 0.18 * f;
      break;
    case 'Beat Bounce': {
      const beat = Math.pow(Math.abs(Math.sin(ts * Math.PI * 2.1)), 3);
      s.scale *= 1 + beat * 0.16 * f;
      s.y -= beat * 2.2 * f;
      break;
    }
    case 'Ken Burns':
      s.scale *= 1 + (0.04 + 0.16 * ((ts * 0.12) % 1)) * f;
      s.x += Math.sin(ts * 0.35) * 4.5 * f;
      break;
    case 'Zoom Punch': {
      const z = Math.exp(-((ts * 1.8) % 1) * 5.5);
      s.scale *= 1 + z * 0.24 * f;
      break;
    }
    case 'Blur':
      s.blur += h * 0.018 * f;
      break;
    case 'Dream':
      filters.push('saturate(' + (100 + f * 35) + '%) brightness(' + (100 + f * 17) + '%)');
      break;
    case 'B&W':
      filters.push('grayscale(' + f + ')');
      break;
    case 'Invert':
      filters.push('invert(' + f + ')');
      break;
    case 'Flash':
      filters.push('brightness(' + (1 + f * 1.1 * (1 + Math.sin(7 * ts))) + ')');
      break;
    case 'Strobe': {
      const on = Math.sin(ts * 28) > 0.35 ? 1 : 0;
      filters.push('brightness(' + (1 + on * f * 1.45) + ') contrast(' + (1 + on * f * 0.35) + ')');
      break;
    }
    case 'Exposure Pulse':
      filters.push('brightness(' + (1 + Math.sin(ts * 4.5) * 0.42 * f) + ')');
      break;
    case 'Color Flash':
      filters.push('hue-rotate(' + ((ts * 160 * f) % 360).toFixed(1) + 'deg) saturate(' + (100 + 85 * f) + '%)');
      break;
    case 'VHS':
      filters.push('contrast(' + (1 + 0.14 * f) + ') saturate(' + (1 - 0.28 * f) + ') sepia(' + (0.18 * f) + ')');
      break;
    case 'Film Flicker': {
      const flick = 1 + (hash(Math.floor(ts * 24)) - 0.5) * 0.26 * f;
      filters.push('brightness(' + flick.toFixed(3) + ') sepia(' + (0.16 * f) + ')');
      break;
    }
    case 'Sepia Pulse': {
      const spv = (0.35 + 0.65 * Math.abs(Math.sin(ts * 2.5))) * f;
      filters.push('sepia(' + spv.toFixed(3) + ') contrast(' + (1 + 0.08 * f) + ')');
      break;
    }
    case 'Sharpen':
      filters.push('contrast(' + (1 + 0.32 * f) + ') saturate(' + (1 + 0.14 * f) + ')');
      break;
    case 'Posterize':
      filters.push('contrast(' + (1 + 1.15 * f) + ') saturate(' + (1 + 0.55 * f) + ')');
      break;
    case 'Solarize':
      filters.push('invert(' + (0.78 * f) + ') hue-rotate(' + (155 * f) + 'deg) contrast(' + (1 + 0.35 * f) + ')');
      break;
    case 'Duotone Cyan':
      filters.push('grayscale(' + f + ') contrast(' + (1 + 0.2 * f) + ')');
      break;
    case 'Duotone Sunset':
      filters.push('grayscale(' + f + ') contrast(' + (1 + 0.22 * f) + ')');
      break;
    case 'Super 8 Gate':
      filters.push('sepia(' + (0.28 * f) + ') contrast(' + (1 + 0.18 * f) + ')');
      break;
    case 'Vintage Dust':
      filters.push('sepia(' + (0.34 * f) + ') contrast(' + (1 - 0.08 * f) + ')');
      break;
    default:
      break;
  }
}

/**
 * Apply post-draw optical, retro, particle, and frame effects onto the clip buffer canvas.
 */
export function applyEffectOverlay(cv, effect, t, strength = 70, speed = 1, bufferFn) {
  if (!effect || effect === 'None') return;
  if (applyExtraEffectOverlay(cv, effect, t, strength, speed, bufferFn)) return;
  const f = Math.max(0, Math.min(1, Number(strength ?? 70) / 100));
  if (f <= 0.001) return;
  const sp = Math.max(0.25, Math.min(3, Number(speed || 1)));
  const ts = t * sp;
  const ctx = cv.getContext('2d');
  const w = cv.width;
  const h = cv.height;

  switch (effect) {
    case 'Vignette': {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.15, w / 2, h / 2, Math.hypot(w, h) / 2);
      grad.addColorStop(0.28, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,' + (f * 0.92).toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      break;
    }

    case 'Dream':
    case 'Soft glow':
    case 'Bloom': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = f * (effect === 'Bloom' ? 0.8 : 0.68);
      ctx.filter = 'blur(' + Math.max(2, Math.round(h / (effect === 'Bloom' ? 28 : 40))) + 'px)' + (effect === 'Bloom' ? ' brightness(1.22)' : '');
      ctx.drawImage(copy, 0, 0);
      ctx.restore();
      break;
    }

    case 'Tilt Shift': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.save();
      cg.filter = 'blur(' + Math.max(2, Math.round(h * 0.015 * f)) + 'px)';
      cg.drawImage(cv, 0, 0);
      cg.restore();
      // Draw blurred top and bottom bands
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h * 0.28);
      ctx.rect(0, h * 0.72, w, h * 0.28);
      ctx.clip();
      ctx.globalAlpha = Math.min(1, f * 1.1);
      ctx.drawImage(copy, 0, 0);
      ctx.restore();
      break;
    }

    case 'Radial Blur': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      ctx.save();
      for (let i = 1; i <= 4; i++) {
        const sc = 1 + i * 0.022 * f;
        ctx.globalAlpha = 0.22 * f;
        ctx.drawImage(copy, (w * (1 - sc)) / 2, (h * (1 - sc)) / 2, w * sc, h * sc);
      }
      ctx.restore();
      break;
    }

    case 'Chromatic':
    case 'VHS':
    case 'Prism Split': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const shift = w * (effect === 'Prism Split' ? 0.022 : 0.014) * f;
      const dx = effect === 'VHS' ? Math.sin(ts * 20) * shift : shift;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = f * 0.45;
      ctx.filter = 'hue-rotate(95deg)';
      ctx.drawImage(copy, dx, 0);
      if (effect === 'Prism Split') {
        ctx.filter = 'hue-rotate(-110deg)';
        ctx.drawImage(copy, -dx, dx * 0.35);
      }
      ctx.restore();
      if (effect === 'VHS') {
        // Horizontal VHS tracking bars + faint scanlines
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.09 * f).toFixed(3) + ')';
        const bandY = ((ts * 0.35) % 1) * h;
        ctx.fillRect(0, bandY, w, h * 0.035);
        ctx.fillStyle = 'rgba(0,0,0,' + (0.14 * f).toFixed(3) + ')';
        const step = Math.max(3, Math.round(h / 180));
        for (let y = 0; y < h; y += step * 2) ctx.fillRect(0, y, w, step * 0.5);
        ctx.restore();
      }
      break;
    }

    case 'CRT Scanlines': {
      ctx.save();
      const step = Math.max(3, Math.round(h / 160));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.34 * f).toFixed(3) + ')';
      for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, Math.max(1, step * 0.42));
      const scanY = ((ts * 0.25) % 1) * h;
      const grad = ctx.createLinearGradient(0, scanY - h * 0.06, 0, scanY + h * 0.06);
      grad.addColorStop(0, 'rgba(120,255,230,0)');
      grad.addColorStop(0.5, 'rgba(120,255,230,' + (0.14 * f).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(120,255,230,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, scanY - h * 0.06, w, h * 0.12);
      ctx.restore();
      break;
    }

    case 'Film Grain': {
      ctx.save();
      const frameSeed = Math.floor(ts * 24);
      const count = Math.min(900, Math.round(280 + 480 * f));
      const dot = Math.max(1.5, Math.min(w, h) * 0.0024);
      for (let i = 0; i < count; i++) {
        const x = hash(frameSeed * 997 + i * 3.1) * w;
        const y = hash(frameSeed * 991 + i * 7.3) * h;
        const bright = hash(frameSeed * 131 + i) > 0.5;
        ctx.fillStyle = bright
          ? 'rgba(255,255,255,' + (0.16 * f).toFixed(3) + ')'
          : 'rgba(0,0,0,' + (0.18 * f).toFixed(3) + ')';
        ctx.fillRect(x, y, dot, dot);
      }
      ctx.restore();
      break;
    }

    case 'Vintage Dust': {
      ctx.save();
      const frameSeed = Math.floor(ts * 18);
      // Vertical hairline scratches
      ctx.strokeStyle = 'rgba(255,244,214,' + (0.28 * f).toFixed(3) + ')';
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
      // Specks
      for (let i = 0; i < 42; i++) {
        const x = hash(frameSeed * 71 + i * 5.3) * w;
        const y = hash(frameSeed * 89 + i * 9.7) * h;
        const r = Math.max(1, hash(i * 13) * w * 0.0035);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,245,220,' + (0.38 * f).toFixed(3) + ')' : 'rgba(20,14,10,' + (0.3 * f).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'Halftone': {
      ctx.save();
      const step = Math.max(6, Math.round(Math.min(w, h) / 68));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.32 * f).toFixed(3) + ')';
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

    case 'Duotone Cyan':
    case 'Duotone Sunset': {
      const grad = ctx.createLinearGradient(0, h, w, 0);
      if (effect === 'Duotone Cyan') {
        grad.addColorStop(0, '#09203f');
        grad.addColorStop(1, '#38ef7d');
      } else {
        grad.addColorStop(0, '#2b1055');
        grad.addColorStop(1, '#ff7b54');
      }
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.85 * f;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }

    case 'Pixelate': {
      const small = bufferFn(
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
      break;
    }

    case 'Light Leak': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const x1 = w * (0.15 + 0.35 * Math.sin(ts * 1.1));
      const y1 = h * (0.2 + 0.25 * Math.cos(ts * 0.9));
      const g1 = ctx.createRadialGradient(x1, y1, 0, x1, y1, Math.max(w, h) * 0.65);
      g1.addColorStop(0, 'rgba(255,140,42,' + (0.65 * f).toFixed(3) + ')');
      g1.addColorStop(0.45, 'rgba(255,60,110,' + (0.3 * f).toFixed(3) + ')');
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }

    case 'Lens Flare': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const cx = w * (0.5 + 0.28 * Math.cos(ts * 0.8));
      const cy = h * (0.32 + 0.12 * Math.sin(ts * 0.7));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.42);
      g.addColorStop(0, 'rgba(255,255,245,' + (0.85 * f).toFixed(3) + ')');
      g.addColorStop(0.25, 'rgba(110,210,255,' + (0.38 * f).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Anamorphic horizontal streak
      const streak = ctx.createLinearGradient(0, cy, w, cy);
      streak.addColorStop(0, 'rgba(0,0,0,0)');
      streak.addColorStop(0.5, 'rgba(135,220,255,' + (0.45 * f).toFixed(3) + ')');
      streak.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = streak;
      ctx.fillRect(0, cy - h * 0.012, w, h * 0.024);
      ctx.restore();
      break;
    }

    case 'Bokeh': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const colors = ['#ffe599', '#70e4ff', '#ff85d0', '#a8ff99'];
      for (let i = 0; i < 18; i++) {
        const bx = ((hash(i * 11.3) + ts * 0.03 * (0.5 + hash(i))) % 1.2 - 0.1) * w;
        const by = ((hash(i * 23.7) - ts * 0.04 * (0.4 + hash(i + 5)) + 10) % 1.2 - 0.1) * h;
        const br = Math.min(w, h) * (0.028 + hash(i * 7) * 0.055);
        const gr = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        gr.addColorStop(0, colors[i % colors.length]);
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

    case 'Rain': {
      ctx.save();
      ctx.strokeStyle = 'rgba(205,235,255,' + (0.52 * f).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.2, Math.min(w, h) * 0.0022);
      for (let i = 0; i < 65; i++) {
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

    case 'Snow': {
      ctx.save();
      for (let i = 0; i < 55; i++) {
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

    case 'Confetti': {
      ctx.save();
      const palette = ['#ff4d6d', '#ffd166', '#06d6a0', '#38bdf8', '#a855f7'];
      for (let i = 0; i < 48; i++) {
        const cx = ((hash(i * 19.1) + Math.sin(ts * 2 + i) * 0.05 + 1) % 1) * w;
        const cy = ((hash(i * 37.3) + ts * (0.28 + hash(i) * 0.25)) % 1.1 - 0.05) * h;
        const sz = Math.min(w, h) * (0.01 + hash(i * 9) * 0.012);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ts * 4 * (hash(i) > 0.5 ? 1 : -1) + i);
        ctx.globalAlpha = 0.85 * f;
        ctx.fillStyle = palette[i % palette.length];
        ctx.fillRect(-sz / 2, -sz * 0.3, sz, sz * 0.6);
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    case 'Sparkles': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 24; i++) {
        const twinkle = Math.max(0, Math.sin(ts * (3.5 + hash(i) * 3) + i * 2.1));
        if (twinkle < 0.15) continue;
        const sx = hash(i * 41.3) * w;
        const sy = hash(i * 59.7) * h;
        const sr = Math.min(w, h) * (0.012 + hash(i * 7) * 0.016) * twinkle;
        ctx.fillStyle = 'rgba(255,248,200,' + (twinkle * 0.9 * f).toFixed(3) + ')';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? sr : sr * 0.22;
          const a = (k * Math.PI) / 4;
          const px = sx + Math.cos(a) * rad;
          const py = sy + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'Embers': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 36; i++) {
        const ex = ((hash(i * 13.1) + Math.sin(ts * 2.4 + i) * 0.06 + 1) % 1) * w;
        const ey = (1.05 - ((hash(i * 27.9) + ts * (0.22 + hash(i) * 0.25)) % 1.1)) * h;
        const er = Math.min(w, h) * (0.004 + hash(i * 3) * 0.008);
        const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * 2.2);
        g.addColorStop(0, 'rgba(255,230,120,' + (0.95 * f).toFixed(3) + ')');
        g.addColorStop(0.5, 'rgba(255,95,25,' + (0.65 * f).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ex, ey, er * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'Cinema Bars': {
      const barH = Math.round(h * 0.13 * f);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
      break;
    }

    case 'Mirror X': {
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

    case 'Kaleidoscope': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const hw = w / 2;
      const hh = h / 2;
      ctx.save();
      ctx.globalAlpha = f;
      // Top-right mirrored X
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      // Bottom-left mirrored Y
      ctx.save();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      // Bottom-right mirrored XY
      ctx.save();
      ctx.translate(w, h);
      ctx.scale(-1, -1);
      ctx.drawImage(copy, 0, 0, hw, hh, 0, 0, hw, hh);
      ctx.restore();
      ctx.restore();
      break;
    }

    case 'Split Echo': {
      const copy = bufferFn('fx-copy', w, h);
      const cg = copy.getContext('2d');
      cg.clearRect(0, 0, w, h);
      cg.drawImage(cv, 0, 0);
      const offset = w * 0.06 * f * Math.sin(ts * 2.5);
      ctx.save();
      ctx.globalAlpha = 0.35 * f;
      ctx.drawImage(copy, -offset, 0);
      ctx.drawImage(copy, offset, 0);
      ctx.restore();
      break;
    }

    case 'Camcorder HUD':
    case 'Camera Frame': {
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
      if (effect === 'Camcorder HUD') {
        const fs = Math.max(12, Math.round(Math.min(w, h) * 0.036));
        ctx.font = '700 ' + fs + 'px Consolas, monospace';
        ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * f).toFixed(3) + ')';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        if (Math.floor(ts * 2) % 2 === 0) {
          ctx.fillStyle = 'rgba(239,68,68,' + (0.95 * f).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(pad + fs * 0.5, pad + fs * 0.8, fs * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * f).toFixed(3) + ')';
        ctx.fillText('REC', pad + fs * 1.15, pad + fs * 0.8);
        const mm = String(Math.floor(t / 60)).padStart(2, '0');
        const ss = String(Math.floor(t % 60)).padStart(2, '0');
        const ff = String(Math.floor((t * 30) % 30)).padStart(2, '0');
        ctx.textAlign = 'right';
        ctx.fillText('00:' + mm + ':' + ss + ':' + ff, w - pad - fs * 0.3, h - pad - fs * 0.7);
      }
      ctx.restore();
      break;
    }

    case 'Super 8 Gate': {
      ctx.save();
      const border = Math.round(Math.min(w, h) * 0.045 * f);
      ctx.fillStyle = '#080706';
      ctx.fillRect(0, 0, w, border);
      ctx.fillRect(0, h - border, w, border);
      ctx.fillRect(0, 0, border * 1.6, h);
      ctx.fillRect(w - border * 1.6, 0, border * 1.6, h);
      // Sprocket cutout on left
      ctx.fillStyle = 'rgba(255,245,220,0.85)';
      ctx.fillRect(border * 0.25, h * 0.42, border * 0.9, h * 0.16);
      ctx.restore();
      break;
    }

    default:
      break;
  }
}
