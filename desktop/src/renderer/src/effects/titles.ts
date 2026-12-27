import { clamp, num, str, type Params } from './types';

type Ctx2D = CanvasRenderingContext2D;

interface Scene {
  c: Ctx2D;
  w: number;
  h: number;
  /** Size unit: 1% of the frame's shorter side, times the size setting. */
  u: number;
  t: number;
  duration: number;
  line1: string;
  line2: string;
  main: string;
  accent: string;
  font: string;
  /** 0-1 progress of the entrance, delayed; it plays backwards at the end. */
  show: (delay?: number, length?: number) => number;
}

const easeOut = (x: number): number => 1 - (1 - clamp(x)) ** 4;
const easeBack = (x: number): number => {
  const v = clamp(x) - 1;
  return v <= -1 ? 0 : 1 + 2.4 * v ** 3 + 1.4 * v ** 2;
};
const setFont = (s: Scene, size: number, weight = 700): void => {
  s.c.font = `${weight} ${size}px "${s.font}", "Segoe UI", sans-serif`;
};

/** Black or white, whichever reads better on the color. */
export function inkOn(hex: string): string {
  const value = parseInt(hex.replace('#', ''), 16) || 0;
  const y = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return y > 150 ? '#101114' : '#ffffff';
}

/** Largest size up to `size` that keeps the text within `width`. */
function fit(s: Scene, text: string, size: number, width: number, weight = 700): number {
  setFont(s, size, weight);
  const actual = s.c.measureText(text).width;
  const next = actual > width ? (size * width) / actual : size;
  setFont(s, next, weight);
  return next;
}

function wrap(s: Scene, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && s.c.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function clipped(s: Scene, x: number, y: number, w: number, h: number, draw: () => void): void {
  s.c.save();
  s.c.beginPath();
  s.c.rect(x, y, w, h);
  s.c.clip();
  draw();
  s.c.restore();
}

function box(s: Scene, x: number, y: number, w: number, h: number, r: number, color: string): void {
  if (w <= 0 || h <= 0) return;
  s.c.fillStyle = color;
  s.c.beginPath();
  s.c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  s.c.fill();
}

/** Left and bottom margins for corner titles, clear of the edges that apps cover. */
const corner = (s: Scene): { x: number; y: number; width: number } => ({ x: s.w * 0.07, y: s.h * (s.h > s.w ? 0.74 : 0.86), width: s.w * 0.86 });

const PROGRAMS: Record<string, (s: Scene) => void> = {
  'name-bar': (s) => {
    const { x, y, width } = corner(s);
    const size = fit(s, s.line1, 7 * s.u, width - 4 * s.u);
    const bar = easeOut(s.show(0, 0.45));
    box(s, x, y - size * 1.05 - (4.6 * s.u * bar) / 2 + 2.6 * s.u, 0.8 * s.u, (size + 4.6 * s.u) * bar, 0, s.accent);
    s.c.textBaseline = 'alphabetic';
    clipped(s, x + 2.4 * s.u, y - size * 1.2, width, size * 1.55, () => {
      setFont(s, size);
      s.c.fillStyle = s.main;
      s.c.fillText(s.line1, x + 2.4 * s.u, y + size * 1.5 * (1 - easeOut(s.show(0.12, 0.55))));
    });
    clipped(s, x + 2.4 * s.u, y + 0.9 * s.u, width, 5 * s.u, () => {
      setFont(s, 3.4 * s.u, 500);
      s.c.fillStyle = s.accent;
      s.c.fillText(s.line2, x + 2.4 * s.u, y + 4.4 * s.u - 5 * s.u * (1 - easeOut(s.show(0.24, 0.55))));
    });
  },
  'name-blocks': (s) => {
    const { x, y, width } = corner(s);
    const size = fit(s, s.line1, 6 * s.u, width - 5 * s.u);
    const w1 = s.c.measureText(s.line1).width + 4 * s.u;
    const p1 = easeOut(s.show(0, 0.5));
    clipped(s, x, y - size * 1.5, w1 * p1, size * 1.6, () => {
      box(s, x, y - size * 1.5, w1, size * 1.6, 0, s.accent);
      s.c.fillStyle = inkOn(s.accent);
      s.c.textBaseline = 'middle';
      s.c.fillText(s.line1, x + 2 * s.u, y - size * 0.68);
    });
    const size2 = fit(s, s.line2, 3.4 * s.u, width - 5 * s.u, 600);
    const w2 = s.c.measureText(s.line2).width + 4 * s.u;
    const p2 = easeOut(s.show(0.16, 0.5));
    clipped(s, x, y + 0.1 * size, w2 * p2, size2 * 2, () => {
      box(s, x, y + 0.1 * size, w2, size2 * 2, 0, s.main);
      s.c.fillStyle = inkOn(s.main);
      s.c.textBaseline = 'middle';
      s.c.fillText(s.line2, x + 2 * s.u, y + 0.1 * size + size2 * 1.05);
    });
  },
  underline: (s) => {
    const size = fit(s, s.line1, 11 * s.u, s.w * 0.84);
    const width = s.c.measureText(s.line1).width;
    const y = s.h / 2;
    const p = easeOut(s.show(0, 0.6));
    box(s, s.w / 2 - (width / 2) * p, y + size * 0.24, width * p, 0.7 * s.u, 0, s.accent);
    s.c.textAlign = 'center';
    clipped(s, 0, y - size * 1.1, s.w, size * 1.32, () => {
      s.c.fillStyle = s.main;
      s.c.fillText(s.line1, s.w / 2, y + size * 1.3 * (1 - easeOut(s.show(0.2, 0.6))));
    });
    clipped(s, 0, y + size * 0.34, s.w, 8 * s.u, () => {
      setFont(s, 3.8 * s.u, 500);
      s.c.fillStyle = s.main;
      s.c.fillText(s.line2, s.w / 2, y + size * 0.34 + 5 * s.u - 7 * s.u * (1 - easeOut(s.show(0.32, 0.6))));
    });
  },
  'word-pop': (s) => {
    const words = `${s.line1} ${s.line2}`.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const each = (s.duration * 0.92) / words.length;
    const index = Math.min(words.length - 1, Math.floor(s.t / each));
    const word = words[index]!;
    const local = s.t - index * each;
    const size = fit(s, word, 18 * s.u, s.w * 0.82, 800);
    const scale = (0.55 + 0.45 * easeBack(local / 0.22)) * easeOut(s.show(0, 0.12));
    if (scale <= 0) return;
    s.c.save();
    s.c.translate(s.w / 2, s.h / 2);
    s.c.scale(scale, scale);
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    s.c.lineJoin = 'round';
    s.c.lineWidth = size * 0.16;
    s.c.strokeStyle = '#000000';
    s.c.strokeText(word, 0, 0);
    s.c.fillStyle = index % 2 ? s.accent : s.main;
    s.c.fillText(word, 0, 0);
    s.c.restore();
  },
  typewriter: (s) => {
    setFont(s, 7 * s.u, 600);
    const lines = wrap(s, s.line1, s.w * 0.8);
    const total = lines.join('').length;
    const typed = Math.floor(total * clamp(s.t / (s.duration * 0.55)));
    const top = s.h / 2 - ((lines.length - 1) * 9 * s.u) / 2;
    const x = (s.w - Math.max(0, ...lines.map((line) => s.c.measureText(line).width))) / 2;
    s.c.textBaseline = 'middle';
    s.c.globalAlpha = s.t > s.duration - 0.3 ? s.show(0, 0.3) : 1;
    let left = typed;
    let caret = { x, y: top };
    lines.forEach((line, i) => {
      if (left <= 0 && i > 0) return;
      const part = line.slice(0, Math.max(0, left));
      left -= line.length;
      s.c.fillStyle = s.main;
      s.c.fillText(part, x, top + i * 9 * s.u);
      caret = { x: x + s.c.measureText(part).width, y: top + i * 9 * s.u };
    });
    if (typed < total || s.t % 0.8 < 0.45) box(s, caret.x + 0.6 * s.u, caret.y - 3.6 * s.u, 0.7 * s.u, 7 * s.u, 0, s.accent);
  },
  'outline-fill': (s) => {
    const size = fit(s, s.line1, 17 * s.u, s.w * 0.86, 800);
    const width = s.c.measureText(s.line1).width;
    const x = (s.w - width) / 2;
    const y = s.h / 2;
    s.c.textBaseline = 'middle';
    s.c.lineJoin = 'round';
    s.c.lineWidth = Math.max(2, 0.8 * s.u);
    s.c.strokeStyle = s.main;
    s.c.globalAlpha = s.show(0, 0.3);
    s.c.strokeText(s.line1, x, y);
    // Some fonts draw letters from overlapping pieces. Clearing the inside leaves one clean outline.
    s.c.globalAlpha = 1;
    s.c.globalCompositeOperation = 'destination-out';
    s.c.fillText(s.line1, x, y);
    s.c.globalCompositeOperation = 'source-over';
    s.c.globalAlpha = s.show(0, 0.3);
    clipped(s, x - s.u, y - size, (width + 2 * s.u) * easeOut(s.show(0.25, 0.9)), size * 2, () => {
      s.c.fillStyle = s.accent;
      s.c.fillText(s.line1, x, y);
    });
  },
  split: (s) => {
    const size = fit(s, s.line1, 14 * s.u, s.w * 0.86, 800);
    const y = s.h / 2;
    const slide = (1 - easeOut(s.show(0, 0.6))) * s.w;
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    s.c.fillStyle = s.main;
    clipped(s, 0, y - size, s.w, size, () => s.c.fillText(s.line1, s.w / 2 - slide, y));
    s.c.fillStyle = s.accent;
    clipped(s, 0, y, s.w, size, () => s.c.fillText(s.line1, s.w / 2 + slide, y));
  },
  jitter: (s) => {
    const size = fit(s, s.line1, 14 * s.u, s.w * 0.84, 800);
    const step = Math.floor(s.t * 14);
    const burst = Math.max(s.t < 0.5 ? 1 : 0, s.t > s.duration - 0.35 ? 1 : 0, step % 17 < 2 ? 0.7 : 0);
    const jump = (n: number): number => (((Math.sin((step + 1) * 91.7 * n) * 9301) % 1) || 0) * burst;
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    s.c.globalAlpha = s.show(0, 0.08);
    const slices = 9;
    for (let i = 0; i < slices; i += 1) {
      const top = s.h / 2 - size + (i * size * 2) / slices;
      const dx = jump(i + 1.3) * 5 * s.u;
      clipped(s, 0, top, s.w, (size * 2) / slices + 0.5, () => {
        s.c.fillStyle = s.accent;
        s.c.fillText(s.line1, s.w / 2 + dx + 0.7 * s.u * (0.4 + burst), s.h / 2);
        s.c.fillStyle = s.main;
        s.c.fillText(s.line1, s.w / 2 + dx, s.h / 2);
      });
    }
  },
  callout: (s) => {
    const px = s.w * 0.3;
    const py = s.h * 0.58;
    const ex = px + 10 * s.u;
    const ey = py - 13 * s.u;
    const p = easeOut(s.show(0.1, 0.5));
    const ring = easeBack(s.show(0, 0.35));
    s.c.strokeStyle = s.accent;
    s.c.lineWidth = 0.6 * s.u;
    s.c.beginPath();
    s.c.arc(px, py, Math.max(0, 1.6 * s.u * ring), 0, Math.PI * 2);
    s.c.stroke();
    if (p > 0) {
      s.c.beginPath();
      s.c.moveTo(px + 1.2 * s.u, py - 1.5 * s.u);
      s.c.lineTo(px + 1.2 * s.u + (ex - px - 1.2 * s.u) * p, py - 1.5 * s.u + (ey - py + 1.5 * s.u) * p);
      s.c.stroke();
    }
    const size = fit(s, s.line1, 5.4 * s.u, s.w * 0.92 - ex);
    const width = Math.min(s.w * 0.95 - ex, Math.max(s.c.measureText(s.line1).width, 14 * s.u));
    box(s, ex, ey - 0.3 * s.u, width * easeOut(s.show(0.35, 0.5)), 0.6 * s.u, 0, s.accent);
    s.c.fillStyle = s.main;
    clipped(s, ex, ey - size * 1.5, s.w, size * 1.45, () => s.c.fillText(s.line1, ex, ey - size * 0.4 + size * 1.5 * (1 - easeOut(s.show(0.45, 0.5)))));
    fit(s, s.line2, 3.2 * s.u, s.w * 0.92 - ex, 500);
    s.c.globalAlpha = s.show(0.55, 0.4);
    s.c.fillText(s.line2, ex, ey + 4.4 * s.u);
  },
  chapter: (s) => {
    const p = easeOut(s.show(0, 0.6));
    const x = s.w * 0.1;
    const size2 = fit(s, s.line2, 26 * s.u, s.w * 0.5, 800);
    s.c.textBaseline = 'alphabetic';
    clipped(s, 0, 0, s.w, s.h / 2, () => {
      s.c.fillStyle = s.accent;
      s.c.fillText(s.line2, x, s.h / 2 - 2 * s.u + size2 * (1 - p));
    });
    box(s, x, s.h / 2, s.w * 0.8 * p, 0.4 * s.u, 0, s.main);
    const size = fit(s, s.line1, 8 * s.u, s.w * 0.8);
    clipped(s, 0, s.h / 2 + 0.6 * s.u, s.w, size * 1.7, () => {
      s.c.fillStyle = s.main;
      s.c.fillText(s.line1, x, s.h / 2 + size * 1.25 - size * 1.7 * (1 - easeOut(s.show(0.18, 0.6))));
    });
  },
  quote: (s) => {
    setFont(s, 7 * s.u, 600);
    const lines = wrap(s, s.line1, s.w * 0.74);
    const gap = 9 * s.u;
    const top = s.h / 2 - (lines.length * gap) / 2;
    const x = s.w * 0.13;
    setFont(s, 26 * s.u, 800);
    s.c.fillStyle = s.accent;
    s.c.globalAlpha = s.show(0, 0.4);
    s.c.fillText('“', x - 1.4 * s.u, top + 8 * s.u);
    s.c.globalAlpha = 1;
    setFont(s, 7 * s.u, 600);
    s.c.fillStyle = s.main;
    lines.forEach((line, i) => {
      const y = top + (i + 1) * gap;
      clipped(s, 0, y - 7 * s.u, s.w, gap, () => s.c.fillText(line, x, y + gap * (1 - easeOut(s.show(0.15 + i * 0.09, 0.55)))));
    });
    fit(s, s.line2, 3.6 * s.u, s.w * 0.74, 500);
    s.c.fillStyle = s.accent;
    s.c.globalAlpha = s.show(0.4 + lines.length * 0.09, 0.4);
    s.c.fillText(s.line2, x, top + (lines.length + 1) * gap);
  },
  notification: (s) => {
    const p = easeBack(s.show(0, 0.5));
    const w = Math.min(s.w * 0.86, 72 * s.u);
    const h = 15 * s.u;
    const x = (s.w - w) / 2;
    const y = s.h * 0.09 - (1 - p) * (h + s.h * 0.1 + 5 * s.u);
    s.c.shadowColor = 'rgba(0,0,0,.28)';
    s.c.shadowBlur = 3 * s.u;
    s.c.shadowOffsetY = s.u;
    box(s, x, y, w, h, 3.6 * s.u, s.main);
    s.c.shadowColor = 'transparent';
    box(s, x + 2.6 * s.u, y + 2.6 * s.u, 9.8 * s.u, 9.8 * s.u, 2.4 * s.u, s.accent);
    s.c.fillStyle = inkOn(s.accent);
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    setFont(s, 5.6 * s.u, 800);
    s.c.fillText((s.line1.trim()[0] ?? '').toUpperCase(), x + 7.5 * s.u, y + 7.8 * s.u);
    s.c.textAlign = 'left';
    s.c.fillStyle = inkOn(s.main);
    fit(s, s.line1, 3.9 * s.u, w - 19 * s.u);
    s.c.fillText(s.line1, x + 15 * s.u, y + 5.4 * s.u);
    fit(s, s.line2, 3.4 * s.u, w - 19 * s.u, 400);
    s.c.globalAlpha = 0.75;
    s.c.fillText(s.line2, x + 15 * s.u, y + 10 * s.u);
  },
  countdown: (s) => {
    const seconds = Math.max(1, Math.ceil(s.duration - 1e-6));
    const left = Math.max(1, Math.ceil(s.duration - s.t - 1e-6));
    const local = clamp(left - (s.duration - s.t));
    const r = 22 * s.u;
    s.c.lineWidth = 1.6 * s.u;
    s.c.strokeStyle = s.accent;
    s.c.beginPath();
    s.c.arc(s.w / 2, s.h / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(1 - local));
    s.c.stroke();
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    setFont(s, 26 * s.u * (1.18 - 0.18 * easeOut(local * 4)), 800);
    s.c.fillStyle = s.main;
    s.c.fillText(String(Math.min(left, seconds)), s.w / 2, s.h / 2 + 1.4 * s.u);
  },
  handle: (s) => {
    const y = s.h * (s.h > s.w ? 0.76 : 0.88);
    const size = fit(s, s.line1, 4.8 * s.u, s.w * 0.7, 650);
    const text = s.c.measureText(s.line1).width;
    const open = easeOut(s.show(0.22, 0.55));
    const h = 10 * s.u;
    const w = h + (text + 3.5 * s.u) * open;
    const grow = easeBack(s.show(0, 0.32));
    if (grow <= 0) return;
    const x = s.w / 2 - w / 2;
    s.c.translate(s.w / 2, y);
    s.c.scale(grow, grow);
    s.c.translate(-s.w / 2, -y);
    box(s, x, y - h / 2, w, h, h / 2, s.main);
    box(s, x + 1.2 * s.u, y - h / 2 + 1.2 * s.u, h - 2.4 * s.u, h - 2.4 * s.u, h, s.accent);
    s.c.textBaseline = 'middle';
    s.c.textAlign = 'center';
    s.c.fillStyle = inkOn(s.accent);
    setFont(s, 4.4 * s.u, 800);
    s.c.fillText(s.line2.slice(0, 2), x + h / 2, y + 0.3 * s.u);
    s.c.textAlign = 'left';
    clipped(s, x + h, y - h / 2, Math.max(0, w - h - 2 * s.u), h, () => {
      setFont(s, size, 650);
      s.c.fillStyle = inkOn(s.main);
      s.c.fillText(s.line1, x + h + 0.8 * s.u, y + 0.3 * s.u);
    });
  },
  counter: (s) => {
    const target = Number(s.line1.replace(/[^0-9.]/g, '')) || 0;
    const [, before = '', after = ''] = /^([^0-9]*)[0-9.,]*(.*)$/.exec(s.line1) ?? [];
    const decimals = (s.line1.split('.')[1]?.match(/^\d+/)?.[0] ?? '').length;
    const value = target * easeOut(s.t / (s.duration * 0.6));
    const format = (n: number): string => `${before}${n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${after}`;
    fit(s, format(target), 22 * s.u, s.w * 0.86, 800);
    s.c.textAlign = 'center';
    s.c.textBaseline = 'middle';
    s.c.globalAlpha = s.show(0, 0.25);
    s.c.fillStyle = s.main;
    s.c.fillText(format(value), s.w / 2, s.h / 2);
    fit(s, s.line2, 5 * s.u, s.w * 0.8, 600);
    s.c.globalAlpha = s.show(0.2, 0.35);
    s.c.fillStyle = s.accent;
    s.c.fillText(s.line2, s.w / 2, s.h / 2 + 16 * s.u);
  },
  progress: (s) => {
    const p = clamp(s.t / s.duration);
    const h = 1.6 * s.u;
    s.c.globalAlpha = 0.35;
    box(s, 0, s.h - h, s.w, h, 0, s.main);
    s.c.globalAlpha = 1;
    box(s, 0, s.h - h, s.w * p, h, 0, s.accent);
  },
  'editorial-strap': (s) => {
    const x=s.w*.07, w=s.w*.86, y=s.h*.73; const p=easeOut(s.show(0,.5));
    const a=fit(s,s.line1,7.4*s.u,w-6*s.u,800);
    clipped(s,x,y-a*1.3,w*p,a*1.9,()=>{
      box(s,x,y-a*1.3,w,a*1.9,.18*s.u,s.accent);
      s.c.fillStyle=s.main; s.c.textBaseline='middle'; s.c.fillText(s.line1,x+2.7*s.u,y-a*.35);
      box(s,x,y+a*.55,w,.22*s.u,0,s.main);
    });
    s.c.globalAlpha=easeOut(s.show(.2,.48)); fit(s,s.line2,3.2*s.u,w-3*s.u,600);
    s.c.fillStyle=s.main; s.c.textBaseline='top'; s.c.fillText(s.line2,x,y+a*.83);
  },
  'marker-highlight': (s) => {
    const y=s.h*.49, w=s.w*.84; const a=fit(s,s.line1,10*s.u,w-4*s.u,800);
    const length=s.c.measureText(s.line1).width+3.8*s.u; const p=easeOut(s.show(0,.5));
    s.c.save(); s.c.translate(s.w/2,y); s.c.rotate(-.045);
    clipped(s,-length/2,-a*.7,length*p,a*1.45,()=>{
      box(s,-length/2,-a*.7,length,a*1.45,a*.1,s.accent);
      s.c.fillStyle=s.main;s.c.textAlign='center';s.c.textBaseline='middle';s.c.fillText(s.line1,0,0);
    });s.c.restore();
    s.c.globalAlpha=easeOut(s.show(.24,.4)); fit(s,s.line2,4.2*s.u,w,600);
    s.c.fillStyle='#ffffff';s.c.strokeStyle='#000000';s.c.lineWidth=.25*s.u;s.c.textAlign='center';s.c.textBaseline='middle';
    s.c.strokeText(s.line2,s.w/2,y+a*1.22);s.c.fillText(s.line2,s.w/2,y+a*1.22);
  },
  'location-stamp': (s) => {
    const x=s.w*.085,y=s.h*.25,w=s.w*.83;
    const a=fit(s,s.line1,12*s.u,w,750), p=easeOut(s.show(.12,.45));
    s.c.globalAlpha=easeOut(s.show(0,.35));s.c.strokeStyle=s.accent;s.c.lineWidth=.38*s.u;
    s.c.beginPath();s.c.arc(x+1.6*s.u,y-a*.82,1.2*s.u,0,Math.PI*2);s.c.stroke();
    box(s,x+3.6*s.u,y-a*.82,w*.42*easeOut(s.show(0,.6)),.28*s.u,0,s.accent);
    s.c.globalAlpha=p;s.c.fillStyle=s.main;s.c.textBaseline='top';s.c.fillText(s.line1,x,y-a*.3+(1-p)*a*.6);
    s.c.globalAlpha=easeOut(s.show(.3,.48));fit(s,s.line2,3.6*s.u,w,500);s.c.fillStyle=s.accent;s.c.fillText(s.line2,x,y+a*.9);
  },
  'marquee-neon': (s) => {
    const w=s.w*.84,y=s.h*.48,a=fit(s,s.line1,10.6*s.u,w,800);
    const p=easeOut(s.show(.05,.4));s.c.globalAlpha=p;
    s.c.textAlign='center';s.c.textBaseline='middle';s.c.shadowColor=s.accent;s.c.shadowBlur=2.4*s.u*p;
    s.c.strokeStyle=s.accent;s.c.lineWidth=.37*s.u;s.c.strokeText(s.line1,s.w/2,y);
    s.c.fillStyle=s.main;s.c.fillText(s.line1,s.w/2,y);s.c.shadowBlur=0;
    s.c.globalAlpha=easeOut(s.show(.22,.5));fit(s,s.line2,3.7*s.u,w,600);
    s.c.fillStyle=s.accent;s.c.fillText(s.line2,s.w/2,y+a*1.05);
    box(s,s.w*.25,y+a*1.55,s.w*.5*easeOut(s.show(.2,.7)),.18*s.u,0,s.accent);
  },
  'news-bulletin': (s) => {
    const {x,y,width:w}=corner(s);const top=y-8.6*s.u;const p=easeOut(s.show(0,.82));
    const a=fit(s,s.line1,6.6*s.u,w-5.8*s.u,750);
    clipped(s,x,top-a*.9,w*p,a+12*s.u,()=>{
      box(s,x,top-a*.9,w,a+2.5*s.u,.25*s.u,s.main);
      box(s,x,top-a*.9,1.3*s.u,a+2.5*s.u,0,s.accent);
      s.c.fillStyle=inkOn(s.main);s.c.textBaseline='middle';s.c.fillText(s.line1,x+3*s.u,top-a*.34);
      const p2=easeOut(s.show(.28,.65));
      clipped(s,x,top+2.5*s.u,w*.72*p2,5.6*s.u,()=>{
        box(s,x,top+2.5*s.u,w*.72,5.6*s.u,0,s.accent);
        fit(s,s.line2,3.4*s.u,w*.7-4*s.u,650);s.c.fillStyle=inkOn(s.accent);s.c.fillText(s.line2,x+2.2*s.u,top+5.25*s.u);
      });
    });
  },
  'postcard-label': (s) => {
    const w=Math.min(s.w*.85,76*s.u),h=29*s.u,x=s.w/2,y=s.h*.54,p=easeOut(s.show(0,.55));
    s.c.save();s.c.translate(x,y+(1-p)*12*s.u);s.c.rotate(-.04*p);s.c.globalAlpha=p;
    box(s,-w/2,-h/2,w,h,1.5*s.u,s.accent);
    s.c.strokeStyle=s.main;s.c.lineWidth=.18*s.u;s.c.strokeRect(-w/2+1.4*s.u,-h/2+1.4*s.u,w-2.8*s.u,h-2.8*s.u);
    s.c.textAlign='center';s.c.textBaseline='middle';s.c.fillStyle=s.main;fit(s,s.line1,9*s.u,w-6*s.u,700);s.c.fillText(s.line1,0,-3*s.u);
    fit(s,s.line2,3.8*s.u,w-6*s.u,500);s.c.fillText(s.line2,0,7*s.u);s.c.restore();
  },
  'stacked-manifesto': (s) => {
    const w=s.w*.83, y=s.h*.47;
    const a=fit(s,s.line1,12*s.u,w,900),p=easeOut(s.show(.08,.5));
    s.c.textAlign='center';s.c.textBaseline='middle';
    clipped(s,0,y-a*.85,s.w,a*1.7,()=>{
      s.c.fillStyle=s.main;s.c.fillText(s.line1,s.w/2+(1-p)*s.w*.65,y);
    });
    const b=fit(s,s.line2,5.8*s.u,w-3*s.u,750);const tw=s.c.measureText(s.line2).width+3*s.u;
    const q=easeOut(s.show(.22,.5));clipped(s,s.w/2-tw/2,y+a*.88,tw*q,b*1.6,()=>{
      box(s,s.w/2-tw/2,y+a*.88,tw,b*1.6,0,s.accent);
      s.c.fillStyle=inkOn(s.accent);s.c.fillText(s.line2,s.w/2,y+a*.88+b*.82);
    });
  },
  'cinema-credit': (s) => {
    const w=s.w*.84,y=s.h*.49,a=fit(s,s.line1,10*s.u,w,500);
    const p=easeOut(s.show(.08,.7));s.c.globalAlpha=p;s.c.textAlign='center';s.c.textBaseline='middle';
    s.c.shadowColor='#080a10';s.c.shadowBlur=.55*s.u;s.c.fillStyle=s.main;s.c.fillText(s.line1,s.w/2,y+(1-p)*3*s.u);
    s.c.shadowBlur=0;const line=w*.27*easeOut(s.show(.21,.6));box(s,s.w/2-line/2,y+a*.76,line,.22*s.u,0,s.accent);
    s.c.globalAlpha=easeOut(s.show(.32,.65));fit(s,s.line2,3.2*s.u,w,500);s.c.fillStyle=s.accent;s.c.fillText(s.line2,s.w/2,y+a*1.12);
  },

};

export const TITLE_ENGINES = Object.keys(PROGRAMS);

export function drawTitle(canvas: HTMLCanvasElement, engine: string, params: Params, t: number): void {
  const program = PROGRAMS[engine];
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!program || !c) throw new Error(`Cannot draw title: ${engine}`);
  const duration = Math.max(0.5, num(params, 'duration', 4));
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  program({
    c,
    w: canvas.width,
    h: canvas.height,
    u: (Math.min(canvas.width, canvas.height) / 100) * num(params, 'scale', 1),
    t,
    duration,
    line1: str(params, 'line1'),
    line2: str(params, 'line2'),
    main: str(params, 'color1', '#ffffff'),
    accent: str(params, 'color2', '#8c9eff'),
    font: str(params, 'font', 'Segoe UI'),
    show: (delay = 0, length = 0.5) => Math.min(clamp((t - delay) / length), clamp((duration - t) / Math.min(length, 0.35))),
  });
  c.restore();
}
