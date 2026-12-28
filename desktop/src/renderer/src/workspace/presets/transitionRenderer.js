// Deterministic Canvas 2D renderer for clip-to-clip transitions.
import { renderExtraTransition } from './transitionEngines.js';

export function renderTransition(ctx, a, b, style, p, bufferFn) {
  const w = a.width;
  const h = a.height;
  const q = p * p * (3 - 2 * p);
  ctx.save();
  if (renderExtraTransition(ctx, a, b, style, p, bufferFn)) {
    ctx.restore();
    return;
  }
  const place = (image, x = 0, y = 0, scale = 1) =>
    ctx.drawImage(image, x + (w * (1 - scale)) / 2, y + (h * (1 - scale)) / 2, w * scale, h * scale);

  switch (style) {
    // --- Push directions ---
    case 'Push':
      place(a, -q * w, 0);
      place(b, w * (1 - q), 0);
      break;
    case 'Push right':
      place(a, q * w, 0);
      place(b, -w * (1 - q), 0);
      break;
    case 'Push up':
      place(a, 0, -q * h);
      place(b, 0, h * (1 - q));
      break;
    case 'Push down':
      place(a, 0, q * h);
      place(b, 0, -h * (1 - q));
      break;

    // --- Slide directions ---
    case 'Slide left':
      place(a);
      place(b, w * (1 - q), 0);
      break;
    case 'Slide right':
      place(a);
      place(b, -w * (1 - q), 0);
      break;
    case 'Slide up':
      place(a);
      place(b, 0, h * (1 - q));
      break;
    case 'Slide down':
      place(a);
      place(b, 0, -h * (1 - q));
      break;

    // --- Wipes & Shapes ---
    case 'Wipe':
      place(a);
      ctx.beginPath();
      ctx.rect(0, 0, w * q, h);
      ctx.clip();
      place(b);
      break;
    case 'Wipe right':
      place(a);
      ctx.beginPath();
      ctx.rect(w * (1 - q), 0, w * q, h);
      ctx.clip();
      place(b);
      break;
    case 'Wipe up':
      place(a);
      ctx.beginPath();
      ctx.rect(0, h * (1 - q), w, h * q);
      ctx.clip();
      place(b);
      break;
    case 'Wipe down':
      place(a);
      ctx.beginPath();
      ctx.rect(0, 0, w, h * q);
      ctx.clip();
      place(b);
      break;
    case 'Diagonal Wipe': {
      place(a);
      const d = (w + h) * q;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(d, 0);
      ctx.lineTo(0, d);
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }
    case 'Barn Door H':
      place(a);
      ctx.beginPath();
      ctx.rect((w * (1 - q)) / 2, 0, w * q, h);
      ctx.clip();
      place(b);
      break;
    case 'Barn Door V':
      place(a);
      ctx.beginPath();
      ctx.rect(0, (h * (1 - q)) / 2, w, h * q);
      ctx.clip();
      place(b);
      break;
    case 'Split Open': {
      place(b);
      const half = w / 2;
      const shift = half * q;
      ctx.drawImage(a, 0, 0, half, h, -shift, 0, half, h);
      ctx.drawImage(a, half, 0, half, h, half + shift, 0, half, h);
      break;
    }
    case 'Circle':
      place(a);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, (q * Math.hypot(w, h)) / 2, 0, Math.PI * 2);
      ctx.clip();
      place(b);
      break;
    case 'Iris Close':
      place(b);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, ((1 - q) * Math.hypot(w, h)) / 2, 0, Math.PI * 2);
      ctx.clip();
      place(a);
      break;
    case 'Diamond Wipe': {
      place(a);
      const r = (Math.max(w, h) * 1.15) * q;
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
    case 'Clock Sweep': {
      place(a);
      const rad = Math.hypot(w, h);
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.arc(w / 2, h / 2, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * q);
      ctx.closePath();
      ctx.clip();
      place(b);
      break;
    }

    // --- Fades & Light ---
    case 'Fade black':
    case 'Fade white':
    case 'Flash':
    case 'Light leak':
    case 'Dip Sepia': {
      place(q < 0.5 ? a : b);
      ctx.globalAlpha = Math.sin(q * Math.PI);
      ctx.fillStyle =
        style === 'Fade black'
          ? '#000000'
          : style === 'Light leak'
            ? '#ff8b38'
            : style === 'Dip Sepia'
              ? '#5c3d22'
              : '#ffffff';
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'Additive Burn': {
      place(a);
      ctx.globalAlpha = q;
      place(b);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.sin(q * Math.PI) * 0.9;
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, '#fff4cc');
      g.addColorStop(0.5, '#ff7b29');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'Lens Flash': {
      place(q < 0.5 ? a : b);
      const peak = Math.sin(q * Math.PI);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = peak;
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.4, '#8be9fd');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'Neon Flash': {
      place(q < 0.5 ? a : b);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.sin(q * Math.PI) * 0.85;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#00f5ff');
      g.addColorStop(1, '#ff2a9d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'Luma Fade': {
      ctx.filter = 'brightness(' + (1 - 0.35 * q) + ') contrast(' + (1 + 0.4 * q) + ')';
      place(a);
      ctx.filter = 'brightness(' + (0.65 + 0.35 * q) + ')';
      ctx.globalAlpha = q;
      place(b);
      break;
    }

    // --- Zoom & Spin ---
    case 'Zoom out':
      place(a, 0, 0, 1 - 0.45 * q);
      ctx.globalAlpha = q;
      place(b, 0, 0, 1.55 - 0.55 * q);
      break;
    case 'Zoom punch': {
      const sA = 1 + q * q * 1.1;
      const sB = 1.6 - q * 0.6;
      ctx.filter = 'blur(' + Math.round(Math.sin(q * Math.PI) * h * 0.015) + 'px)';
      place(a, 0, 0, sA);
      ctx.globalAlpha = q;
      place(b, 0, 0, sB);
      break;
    }
    case 'Spin':
    case 'Swirl': {
      const turns = style === 'Swirl' ? Math.PI : Math.PI * 0.5;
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
    case 'Flip H': {
      const firstHalf = q < 0.5;
      const sx = Math.max(0.02, Math.abs(Math.cos(q * Math.PI)));
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.scale(sx, 1 - Math.sin(q * Math.PI) * 0.08);
      ctx.drawImage(firstHalf ? a : b, -w / 2, -h / 2, w, h);
      break;
    }

    // --- Glitch & Retro ---
    case 'RGB Split Cut': {
      const peak = Math.sin(q * Math.PI);
      const shift = w * 0.05 * peak;
      const src = q < 0.5 ? a : b;
      place(src);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.55 * peak;
      ctx.filter = 'hue-rotate(110deg)';
      place(src, shift, 0);
      ctx.filter = 'hue-rotate(-110deg)';
      place(src, -shift, 0);
      break;
    }
    case 'Pixelate': {
      const peak = Math.sin(q * Math.PI);
      const factor = Math.max(1, Math.round(1 + peak * 36));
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

    // --- Blur & Wave ---
    case 'Whip Blur': {
      const peak = Math.sin(q * Math.PI);
      ctx.filter = 'blur(' + Math.round(peak * h * 0.032) + 'px)';
      place(a, -q * w, 0);
      place(b, w * (1 - q), 0);
      break;
    }
    case 'Ripple Wave': {
      const peak = Math.sin(q * Math.PI);
      const slices = 24;
      const sh = h / slices;
      for (let i = 0; i < slices; i++) {
        const dx = Math.sin(i * 0.65 + p * 12) * w * 0.045 * peak;
        ctx.globalAlpha = 1 - q;
        ctx.drawImage(a, 0, i * sh, w, sh, dx, i * sh, w, sh);
        ctx.globalAlpha = q;
        ctx.drawImage(b, 0, i * sh, w, sh, -dx, i * sh, w, sh);
      }
      break;
    }

    // --- Default / Legacy (Dissolve, Zoom, Focus, Blur, Glitch, Shake) ---
    default: {
      const z = style === 'Zoom' ? 1.5 : style === 'Focus' ? 0.4 : 0;
      if (['Blur', 'Focus'].includes(style)) ctx.filter = 'blur(' + (Math.sin(q * Math.PI) * h) / 25 + 'px)';
      const dx = ['Glitch', 'Shake'].includes(style) ? Math.sin(42 * p) * w * 0.08 : 0;
      if (style === 'Glitch') ctx.filter = 'hue-rotate(' + Math.sin(32 * p) * 120 + 'deg)';
      place(a, dx, 0, 1 + z * q);
      ctx.globalAlpha = q;
      place(b, -dx, 0, 1 + z * (1 - q));
      break;
    }
  }

  ctx.restore();
}
