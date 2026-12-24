// Coordinates are in wordmark units. Keep the beam source aligned with the dot on the i.
const letters = [
  'M82 -23 L54 -18 C58 -47 31 -48 31 -12 C31 21 41 33 51 24 Q57 19 55 6 L84 3 C89 61 5 70 1 1 C-5 -53 21 -83 55 -72 Q84 -63 82 -23 Z',
  'M96 -72 L129 -75 C109 -23 116 25 133 36 L114 56 C83 34 81 -18 96 -72 Z',
  'M135 -32 L165 -35 Q161 7 172 40 L142 46 Q133 20 135 -32 Z',
  'M176 -30 l26 -4 1 8 c16 -21 51 -10 49 25 c-1 35 -25 49 -46 41 q1 21 11 31 l-29 10 q-14 -21 -12 -111 Z '
    + 'M204 4 c0 22 20 17 20 -4 c0 -19 -20 -15 -20 4 Z',
  'M337 9 L286 15 C289 25 303 28 323 19 L334 38 C302 58 258 44 258 5 C258 -28 283 -42 305 -38 C329 -34 340 -14 337 9 Z '
    + 'M286 -2 L311 -5 C309 -20 288 -20 286 -2 Z',
  'M340 -31 L370 -36 L382 -14 L396 -36 L424 -31 L398 4 L428 40 L396 46 L381 22 L364 46 L335 40 L365 4 Z',
];

const dotX = 149;
const dotY = -58;
const lime = '#9bff24';
const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}

export const HOLD_FRAME = 6.4;
export const INTRO_SECONDS = 7.35;

export function createClippaMotion(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const word = new Path2D(letters.join(' '));
  const light = document.createElement('canvas');
  light.width = 400;
  light.height = 240;
  const layer = light.getContext('2d');
  if (!layer) return null;

  return (time: number) => {
    const scale = canvas.width / 800;
    ctx.setTransform(scale, 0, 0, scale, 191 * scale, 240 * scale);
    ctx.clearRect(-191, -240, 800, 480);
    ctx.strokeStyle = 'rgba(177,223,148,0.32)';
    ctx.lineWidth = 0.95;
    ctx.stroke(word);

    layer.setTransform(0.5, 0, 0, 0.5, 95.5, 120);
    layer.clearRect(-191, -240, 800, 480);
    const glow = (x: number, y: number, r: number, power: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(211,255,86,' + power + ')');
      g.addColorStop(0.24, 'rgba(157,255,29,' + power * 0.48 + ')');
      g.addColorStop(1, 'rgba(113,225,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };

    const fill = ease((time - 5.57) / 0.38);
    const beam = ease((time - 2.26) / 0.46) * (1 - fill);
    const flash = Math.exp(-(((time - 5.79) / 0.24) ** 2));
    if (beam > 0) {
      const angle = 2.9 - 0.26 * ease((time - 2.8) / 0.73)
        - 2.4 * ease((time - 3.5) / 1.33) + 1.32 * ease((time - 4.93) / 0.76);
      const cone = ctx.createConicGradient(angle - Math.PI, dotX, dotY);
      for (const [offset, alpha] of [[-0.13,0],[-0.08,0.14],[-0.064,0.91],
        [-0.037,1],[0.037,1],[0.064,0.91],[0.08,0.14],[0.13,0]] as const) {
        cone.addColorStop(0.5 + offset, 'rgba(156,255,32,' + alpha * beam + ')');
      }
      ctx.fillStyle = layer.fillStyle = cone;
      ctx.fill(word, 'evenodd');
      layer.fill(word, 'evenodd');
      ctx.save();
      ctx.translate(dotX, dotY);
      ctx.rotate(angle);
      const fog = ctx.createLinearGradient(0, 0, 341, 0);
      fog.addColorStop(0, 'rgba(202,255,61,0.65)');
      fog.addColorStop(0.32, 'rgba(158,255,15,0.16)');
      fog.addColorStop(1, 'rgba(140,255,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = fog;
      for (let i = 0; i < 32; i++) {
        const halfWidth = 0.22 + i * 0.012;
        ctx.globalAlpha = beam * (1 + 0.32 * Math.sin(i * 3)) / 32;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 360, -halfWidth, halfWidth);
        ctx.fill();
      }
      ctx.restore();
    }
    if (fill > 0) {
      ctx.fillStyle = layer.fillStyle = lime;
      ctx.globalAlpha = layer.globalAlpha = fill;
      ctx.fill(word, 'evenodd');
      layer.fill(word, 'evenodd');
      ctx.globalAlpha = layer.globalAlpha = 1;
    }

    // Opposing light trails followed by the falling dot and its rebound.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [start, direction, y] of [[0.08, 1, -24], [0.87, -1, 25], [1.73, 0, 0]] as const) {
      const u = (time - start) / (direction ? 0.61 : 0.36);
      if (u <= 0 || u >= 1) continue;
      const x = direction ? 209 + direction * (u - 0.5) * 750 : dotX;
      const top = direction ? y : -240 + 200 * u;
      const length = Math.sin(Math.PI * u) * (direction ? 136 : 74);
      ctx.save();
      ctx.translate(x, top);
      ctx.rotate(direction === 0 ? Math.PI / 2 : direction < 0 ? Math.PI : 0);
      ctx.lineCap = 'round';
      ctx.lineWidth = direction ? 10 : 16;
      ctx.shadowColor = lime;
      ctx.shadowBlur = 21 * scale;
      ctx.strokeStyle = lime;
      ctx.beginPath();
      ctx.moveTo(-length, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.restore();
      glow(x, top, 73, 0.57);
    }
    if (time >= 2.06) {
      const u = clamp((time - 2.06) / 0.42);
      const y = dotY + 18 * (1 - u) ** 2 - 9 * Math.sin(Math.PI * u);
      const squash = 5 * Math.exp(-u * 6) * Math.sin(12 * u);
      glow(dotX, y, 100 + 48 * flash, 0.22 * (1 - fill) + 0.4 * beam + 0.6 * flash);
      ctx.fillStyle = lime;
      ctx.beginPath();
      ctx.ellipse(dotX, y, 18 + squash, 18 - squash, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (beam + flash > 0.001) {
      ctx.globalAlpha = Math.min(1, 0.73 * beam + flash);
      ctx.filter = 'blur(' + 22 * scale + 'px)';
      ctx.drawImage(light, -191, -240, 800, 480);
    }
    ctx.restore();

    if (time > 5.72) {
      const caption = 'AI Video Studio';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px Arial, sans-serif';
      const spacing = 4;
      let x = 209 - (ctx.measureText(caption).width + spacing * (caption.length - 1)) / 2;
      for (let j = 0; j < caption.length; j++) {
        const u = ease((time - 5.72 - j * 0.024) / 0.24);
        ctx.globalAlpha = u;
        ctx.fillText(caption.charAt(j), x, 123 + 8 * (1 - u));
        x += ctx.measureText(caption.charAt(j)).width + spacing;
      }
      ctx.globalAlpha = 1;
    }
  };
}
