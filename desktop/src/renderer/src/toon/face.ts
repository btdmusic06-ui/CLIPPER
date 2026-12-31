import { clamp, mix } from './look';

/** Everything the face can do. Values blend, so expressions change smoothly. */
export interface Face {
  /** Eyelids: 0 closed, 1 normal, above 1 wide open. */
  open: number;
  pupil: number;
  /** Lids slant: positive is worried, negative is cross. */
  slant: number;
  /** Cheeks push the lower lids up into a smile. */
  squint: number;
  browY: number;
  browTilt: number;
  /** One brow higher than the other. */
  browSplit: number;
  mouthOpen: number;
  mouthWide: number;
  smile: number;
  round: number;
  blush: number;
  tears: number;
  sweat: number;
}
export const FACE: Face = { open: 1, pupil: 1, slant: 0, squint: 0, browY: 0, browTilt: 0, browSplit: 0, mouthOpen: 0, mouthWide: 0.5, smile: 0.35, round: 0, blush: 0.5, tears: 0, sweat: 0 };
export const FACE_KEYS = Object.keys(FACE) as Array<keyof Face>;

export const MOODS = {
  calm: {},
  happy: { squint: 0.35, browY: 0.35, smile: 0.9, mouthWide: 0.75, blush: 0.9 },
  joy: { open: 0, squint: 1, browY: 0.7, smile: 1, mouthOpen: 0.7, mouthWide: 0.9, blush: 1 },
  smug: { open: 0.55, browY: -0.1, browTilt: -0.25, browSplit: 0.8, smile: 0.7, mouthWide: 0.55 },
  worried: { open: 1.1, pupil: 0.85, slant: 0.5, browY: 0.45, browTilt: 0.8, smile: -0.5, mouthWide: 0.4, sweat: 0.8, blush: 0.2 },
  scared: { open: 1.4, pupil: 0.45, slant: 0.2, browY: 1, browTilt: 0.9, smile: -0.5, mouthOpen: 0.95, mouthWide: 0.75, blush: 0, sweat: 1 },
  shock: { open: 1.45, pupil: 0.4, browY: 1.1, smile: 0, mouthOpen: 0.55, mouthWide: 0.25, round: 1, blush: 0.1 },
  sad: { open: 0.72, pupil: 1.1, slant: 0.7, browY: 0.15, browTilt: 1, smile: -0.8, mouthWide: 0.4, blush: 0.3, tears: 0.7 },
  awe: { open: 1.25, pupil: 1.35, browY: 0.85, browTilt: 0.35, smile: 0.35, mouthOpen: 0.35, mouthWide: 0.35, round: 0.5, blush: 0.8 },
  determined: { open: 0.85, slant: -0.6, browY: -0.45, browTilt: -0.8, smile: 0.1, mouthWide: 0.6 },
  angry: { open: 0.9, pupil: 0.8, slant: -0.9, browY: -0.6, browTilt: -1, smile: -0.7, mouthWide: 0.7, blush: 0.8 },
  thinking: { open: 0.9, browY: 0.3, browSplit: 1, smile: -0.1, mouthWide: 0.25 },
} satisfies Record<string, Partial<Face>>;
export type Mood = keyof typeof MOODS;

export const FACE_SIZE = 1024;
const INK = '#1d1520';

/** Draws one face. `look` is where the pupils point, -1 to 1 each way. */
export function drawFace(g: CanvasRenderingContext2D, f: Face, look: readonly [number, number], blink: number, skin: string, cheek: string, clean = false): void {
  const c = FACE_SIZE / 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = skin;
  g.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  g.lineCap = g.lineJoin = 'round';

  for (const s of [-1, 1]) {
    const fill = g.createRadialGradient(c + s * 192, c + 104, 0, c + s * 192, c + 104, 62);
    fill.addColorStop(0, cheek);
    fill.addColorStop(1, `${cheek}00`);
    g.globalAlpha = clamp(f.blush) * 0.85;
    g.fillStyle = fill;
    g.fillRect(c + s * 192 - 64, c + 40, 128, 128);
    g.globalAlpha = 1;
  }

  const lid = f.open * (1 - blink);
  for (const s of [-1, 1]) {
    const x = c + s * 112;
    const y = c + 24;
    const big = mix(0.94, 1.1, clamp((f.open - 1) / 0.45));
    const w = 56 * big;
    const h = 72 * big;
    if (lid < 0.16) {
      // Closed: a happy arch or a resting curve.
      const arch = mix(16, -40, clamp(f.squint));
      g.strokeStyle = INK;
      g.lineWidth = 15;
      g.beginPath();
      g.moveTo(x - w * 0.92, y + 14);
      g.quadraticCurveTo(x, y + 14 + arch * 1.6, x + w * 0.92, y + 14);
      g.stroke();
    } else {
      const top = y - h + (1 - clamp(lid)) * h * 1.5;
      const tilt = f.slant * s * h * 0.38;
      const bottom = y + h - f.squint * h * 0.62;
      const outline = (): void => {
        g.beginPath();
        g.moveTo(x - w * 1.3, top - tilt);
        g.quadraticCurveTo(x, top - h * 0.12, x + w * 1.3, top + tilt);
        g.lineTo(x + w * 1.4, bottom + h * 0.25);
        g.quadraticCurveTo(x, bottom - f.squint * h * 0.45, x - w * 1.4, bottom + h * 0.25);
        g.closePath();
      };
      g.save();
      outline();
      g.clip();
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, 7);
      g.fillStyle = '#ffffff';
      g.fill();
      g.save();
      g.clip();
      const px = x + look[0] * w * 0.46;
      const py = y + 4 + look[1] * h * 0.42;
      const r = 35 * f.pupil * big;
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(px, py, r, r * 1.16, 0, 0, 7);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(px + r * 0.36, py - r * 0.45, r * 0.33, 0, 7);
      g.arc(px - r * 0.36, py + r * 0.42, r * 0.15, 0, 7);
      g.fill();
      g.fillStyle = 'rgba(70,40,80,.16)';
      g.fillRect(x - w, top - h * 0.1, w * 2, h * 0.34);
      g.restore();
      g.strokeStyle = INK;
      g.lineWidth = 11;
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, 7);
      g.stroke();
      g.restore();
      // The lid edge, only where it covers the eye.
      g.save();
      g.beginPath();
      g.ellipse(x, y, w + 5, h + 5, 0, 0, 7);
      g.clip();
      g.strokeStyle = INK;
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(x - w * 1.3, top - tilt);
      g.quadraticCurveTo(x, top - h * 0.12, x + w * 1.3, top + tilt);
      if (f.squint > 0.1) {
        g.moveTo(x + w * 1.4, bottom + h * 0.25);
        g.quadraticCurveTo(x, bottom - f.squint * h * 0.45, x - w * 1.4, bottom + h * 0.25);
      }
      g.stroke();
      g.restore();
    }

    const by = y - h - 20 - f.browY * 25 - (s > 0 ? f.browSplit * 26 : 0);
    const bt = f.browTilt * 24;
    g.strokeStyle = INK;
    g.lineWidth = 19;
    g.beginPath();
    g.moveTo(x - s * 46, by - bt);
    g.quadraticCurveTo(x, by - 15, x + s * 50, by + bt + 4);
    g.stroke();

    if (f.tears > 0.05 && !clean) {
      g.globalAlpha = clamp(f.tears);
      g.fillStyle = '#9fdcff';
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(x + s * 30, y + h * 0.86, 16, 20 * f.tears, 0, 0, 7);
      g.fill();
      g.stroke();
      g.globalAlpha = 1;
    }
  }

  const mw = mix(30, 104, clamp(f.mouthWide)) * mix(1, 0.62, clamp(f.round));
  const my = c + 158;
  const lift = f.smile * 30;
  const open = clamp(f.mouthOpen, 0, 1.2) * mix(96, 104, clamp(f.round));
  g.strokeStyle = INK;
  g.lineWidth = 13;
  if (open < 8) {
    g.beginPath();
    g.moveTo(c - mw, my - lift * 0.8);
    g.quadraticCurveTo(c, my + lift * 1.15, c + mw, my - lift * 0.8);
    g.stroke();
    if (f.smile > 0.6) {
      g.lineWidth = 9;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(c + s * (mw + 2), my - lift * 0.8, 13, s > 0 ? -1.2 : Math.PI - 0.6, s > 0 ? 0.6 : Math.PI + 1.2);
        g.stroke();
      }
    }
  } else {
    const shape = (): void => {
      const k = clamp(f.round);
      const topY = my - lift * 0.8;
      const upper = topY - mix(4, open * 0.42, k) + lift * 0.45 * (1 - k);
      const lower = topY + open * mix(1.5, 0.95, k) + lift * 0.4;
      g.beginPath();
      g.moveTo(c - mw, topY);
      g.bezierCurveTo(c - mw * mix(0.6, 1.05, k), upper, c + mw * mix(0.6, 1.05, k), upper, c + mw, topY);
      g.bezierCurveTo(c + mw * mix(0.95, 1.05, k), lower, c - mw * mix(0.95, 1.05, k), lower, c - mw, topY);
      g.closePath();
    };
    g.save();
    shape();
    g.fillStyle = '#5b1427';
    g.fill();
    g.clip();
    g.fillStyle = '#ef6f7d';
    g.beginPath();
    g.ellipse(c, my + open * 1.05, mw * 0.72, open * 0.5, 0, 0, 7);
    g.fill();
    if (f.round < 0.6) {
      g.fillStyle = '#fffdf6';
      g.fillRect(c - mw, my - lift * 0.8 - 30, mw * 2, 30 + Math.min(22, open * 0.3) + lift * 0.18);
    }
    g.restore();
    shape();
    g.stroke();
  }

  if (f.sweat > 0.3 && !clean) {
    g.globalAlpha = clamp((f.sweat - 0.3) * 1.6);
    g.fillStyle = '#a9e4ff';
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(c + 246, c - 96);
    g.bezierCurveTo(c + 276, c - 50, c + 262, c - 26, c + 244, c - 28);
    g.bezierCurveTo(c + 222, c - 30, c + 224, c - 60, c + 246, c - 96);
    g.fill();
    g.stroke();
    g.globalAlpha = 1;
  }
}

export interface Word {
  text: string;
  start: number;
  end: number;
}
interface Mouth {
  open: number;
  wide: number;
  round: number;
}
const REST: Mouth = { open: 0, wide: 0.45, round: 0 };
const SOUNDS: ReadonlyArray<readonly [RegExp, Mouth]> = [
  [/^(oo|ou|ow|ew|wh|w|u)/, { open: 0.38, wide: 0.25, round: 1 }],
  [/^(oa|o)/, { open: 0.62, wide: 0.32, round: 0.9 }],
  [/^(ee|ea|ie|i|y)/, { open: 0.32, wide: 0.85, round: 0 }],
  [/^(ai|ay|a)/, { open: 0.85, wide: 0.62, round: 0.1 }],
  [/^e/, { open: 0.5, wide: 0.7, round: 0 }],
  [/^(m|b|p)/, { open: 0, wide: 0.42, round: 0 }],
  [/^(ph|f|v)/, { open: 0.12, wide: 0.5, round: 0 }],
  [/^(th|l|n|d|t)/, { open: 0.26, wide: 0.52, round: 0 }],
  [/^(sh|ch|j|s|z|x|c)/, { open: 0.16, wide: 0.66, round: 0 }],
  [/^[a-z0-9]/, { open: 0.24, wide: 0.5, round: 0.15 }],
];
const cache = new Map<string, Mouth[]>();
export function mouthShapes(word: string): Mouth[] {
  let rest = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  const known = cache.get(rest);
  if (known) return known;
  const key = rest;
  const out: Mouth[] = [];
  // A silent e at the end has no shape of its own.
  if (rest.length > 3) rest = rest.replace(/e$/, '');
  while (rest) {
    const [pattern, mouth] = SOUNDS.find(([p]) => p.test(rest))!;
    out.push(mouth);
    rest = rest.slice(pattern.exec(rest)![0].length);
  }
  cache.set(key, out);
  return out;
}
/** The mouth at one moment of speech, or null between words. */
export function speechAt(words: readonly Word[], time: number): Mouth | null {
  const word = words.find((w) => time >= w.start - 0.04 && time < w.end + 0.05);
  if (!word) return null;
  const shapes = mouthShapes(word.text);
  if (!shapes.length) return null;
  const x = clamp((time - word.start) / Math.max(0.05, word.end - word.start)) * shapes.length - 0.5;
  const at = (i: number): Mouth => shapes[i] ?? REST;
  const i = Math.floor(x);
  const k = x - i;
  const a = at(i);
  const b = at(i + 1);
  return { open: mix(a.open, b.open, k), wide: mix(a.wide, b.wide, k), round: mix(a.round, b.round, k) };
}
