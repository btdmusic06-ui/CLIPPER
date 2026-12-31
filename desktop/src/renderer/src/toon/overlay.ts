import type * as T from 'three';
import { clamp, spring } from './look';
import { moment, type Film, type FilmScene, type Timing } from './film';

const FONT = 'CLIPEX Display';
let loading: Promise<void> | null = null;
/** Loads the title font once. Drawing waits for it so text never changes mid-film. */
export function loadFont(url = new URL('./Archivo-Variable.woff2', import.meta.url).href): Promise<void> {
  loading ??= (async () => {
    const face = new FontFace(FONT, `url(${url})`, { weight: '100 900', stretch: '62% 125%' });
    await face.load();
    document.fonts.add(face);
  })().catch((error: unknown) => {
    loading = null;
    throw new Error(`The title font could not be loaded. ${error instanceof Error ? error.message : ''}`.trim());
  });
  return loading;
}
const font = (size: number, weight = 900): string => `${weight} ${size}px "${FONT}", "Arial Black", sans-serif`;
type Paint = CanvasRenderingContext2D & { fontStretch?: string; letterSpacing?: string };
const INK = '#1a1019';

function setFont(g: Paint, size: number, weight = 900, wide = true): void {
  g.font = font(size, weight);
  if ('fontStretch' in g) g.fontStretch = wide ? 'expanded' : 'normal';
  if ('letterSpacing' in g) g.letterSpacing = `${-size * 0.018}px`;
}

export interface Group {
  words: Timing['words'];
  start: number;
  end: number;
}
const CARD_WORDS = 4;
const CARD_LETTERS = 22;
/** The most even way to deal one phrase into cards, so no word is left on its own. */
function deal(phrase: Timing['words']): Array<Timing['words']> {
  const best: Array<{ cost: number; from: number }> = [{ cost: 0, from: 0 }];
  for (let to = 1; to <= phrase.length; to += 1) {
    best[to] = { cost: Infinity, from: to - 1 };
    for (let from = to - 1; from >= Math.max(0, to - CARD_WORDS); from -= 1) {
      const letters = phrase.slice(from, to).reduce((n, w) => n + w.text.length + 1, -1);
      if (letters > CARD_LETTERS && to - from > 1) break;
      const cost = best[from]!.cost + (CARD_LETTERS - letters) ** 2 + (to - from === 1 && letters < 12 ? 260 : 0);
      if (cost < best[to]!.cost) best[to] = { cost, from };
    }
  }
  const out: Array<Timing['words']> = [];
  for (let to = phrase.length; to > 0; to = best[to]!.from) out.unshift(phrase.slice(best[to]!.from, to));
  return out;
}
/** Splits a line into short caption cards that follow the way it is spoken. */
export function captionGroups(words: Timing['words'], seconds: number): Group[] {
  const groups: Group[] = [];
  let phrase: Timing['words'] = [];
  words.forEach((word, i) => {
    phrase.push(word);
    const next = words[i + 1];
    if (next && !/[.!?…]["”']?$/.test(word.text) && next.start - word.end <= 0.34 && !(/[,;:—]$/.test(word.text) && phrase.length >= 2)) return;
    for (const card of deal(phrase)) groups.push({ words: card, start: card[0]!.start - 0.05, end: 0 });
    phrase = [];
  });
  groups.forEach((g, i) => {
    const last = g.words[g.words.length - 1]!.end;
    g.end = Math.min(groups[i + 1]?.start ?? seconds, last + 0.55);
  });
  return groups;
}

function captions(g: Paint, film: Film, timing: Timing, t: number, w: number, h: number): void {
  const { style, color } = film.captions;
  if (style === 'none') return;
  const group = captionGroups(timing.words, timing.seconds).find((c) => t >= c.start && t < c.end);
  if (!group) return;
  const base = Math.min(w, h) * (w > h ? 0.068 : 0.083);
  let size = base;
  const clean = (text: string): string => text.replace(/[,;:.…—]+$/u, '').replace(/^["“]|["”]$/gu, '');
  const texts = group.words.map((word) => clean(word.text));
  const limit = w * (w > h ? 0.6 : 0.84);
  setFont(g, size, style === 'clean' ? 700 : 900);
  const space = (): number => size * 0.36;
  const measure = (from: number, to: number): number => texts.slice(from, to).reduce((n, text) => n + g.measureText(text).width, 0) + space() * (to - from - 1);
  // One line if it fits, otherwise the most even two.
  let split = texts.length;
  if (measure(0, texts.length) > limit * 0.86 && texts.length > 1) {
    let best = Infinity;
    for (let i = 1; i < texts.length; i += 1) {
      const widest = Math.max(measure(0, i), measure(i, texts.length));
      if (widest < best) {
        best = widest;
        split = i;
      }
    }
  }
  const lines: Array<[number, number]> = split < texts.length ? [[0, split], [split, texts.length]] : [[0, texts.length]];
  const widest = Math.max(...lines.map(([a, b]) => measure(a, b)));
  if (widest > limit) {
    size *= limit / widest;
    setFont(g, size, style === 'clean' ? 700 : 900);
  }
  const pop = 0.82 + 0.18 * spring(t - group.start, 17, 0.5);
  const y0 = h * (w > h ? 0.86 : 0.775) - (lines.length - 1) * size * 0.55;
  g.save();
  g.translate(w / 2, y0);
  g.scale(pop, pop);
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  lines.forEach(([a, b], row) => {
    const width = measure(a, b);
    let x = -width / 2;
    const y = row * size * 1.12;
    if (style === 'box') {
      g.fillStyle = 'rgba(18,12,20,.84)';
      g.beginPath();
      g.roundRect(x - size * 0.34, y - size * 0.66, width + size * 0.68, size * 1.26, size * 0.24);
      g.fill();
    }
    for (let i = a; i < b; i += 1) {
      const word = group.words[i]!;
      const active = t >= word.start - 0.04 && (i === group.words.length - 1 || t < group.words[i + 1]!.start - 0.04);
      const own = g.measureText(texts[i]!).width;
      const hit = active && style === 'pop' ? 1 + 0.13 * Math.max(0, 1 - (t - word.start) / 0.2) * clamp((t - word.start + 0.04) / 0.04) : 1;
      g.save();
      g.translate(x + own / 2, y - (active && style === 'pop' ? size * 0.03 : 0));
      g.scale(hit, hit);
      g.textAlign = 'center';
      if (style === 'clean') {
        g.shadowColor = 'rgba(10, 12, 18, 0.78)';
        g.shadowBlur = size * 0.24;
        g.shadowOffsetY = size * 0.05;
        g.strokeStyle = 'rgba(14, 16, 24, 0.72)';
        g.lineWidth = size * 0.085;
        g.strokeText(texts[i]!, 0, 0);
        g.fillStyle = active ? color : '#f8f6f0';
        g.fillText(texts[i]!, 0, 0);
        g.shadowColor = 'transparent';
        g.shadowBlur = 0;
      } else {
        if (style !== 'box') {
          g.strokeStyle = INK;
          g.lineWidth = size * 0.27;
          g.strokeText(texts[i]!, 0, size * 0.055);
          g.strokeText(texts[i]!, 0, 0);
        }
        g.fillStyle = active ? color : '#ffffff';
        g.fillText(texts[i]!, 0, 0);
      }
      g.restore();
      x += own + space();
    }
  });
  g.restore();
}

function title(g: Paint, film: Film, scene: FilmScene, timing: Timing, t: number, w: number, h: number): void {
  const spec = scene.title;
  if (!spec?.text.trim()) return;
  const start = moment(spec.at, timing, 0.15);
  const end = moment(spec.until, timing, timing.seconds + 1);
  if (t < start || t > end + 0.22) return;
  const look = scene.look ?? film.look;
  const editorial = look === 'cinema' || look === 'stickman';
  const rows = spec.text.toUpperCase().split('\n').slice(0, 3);
  let size = Math.min(w, h) * (editorial ? 0.112 : 0.152);
  setFont(g, size, editorial ? 800 : 900, !editorial);
  // A wide picture of a tall machine or an object has its free space at the side.
  const beside = w > h && (scene.place === 'engine' || !scene.cast.length);
  const limit = w * (beside ? 0.33 : w > h ? 0.62 : 0.86);
  const widest = Math.max(...rows.map((r) => g.measureText(r).width));
  if (widest > limit) size *= limit / widest;
  setFont(g, size, editorial ? 800 : 900, !editorial);
  const out = clamp((t - end) / 0.18);
  g.save();
  g.translate(w * (beside ? 0.2 : 0.5), h * (beside && (spec.y ?? 0.17) < 0.3 ? 0.27 : spec.y ?? 0.17));
  if (!editorial) g.rotate(-0.035);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  rows.forEach((row, i) => {
    const age = t - start - i * 0.09;
    if (age <= 0) return;
    const k = editorial ? clamp(age * 4.5) * (1 - out) : spring(age, 13, 0.5) * (1 - out);
    g.save();
    if (editorial) {
      g.globalAlpha = k;
      g.translate(0, i * size * 1.04 + (1 - k) * size * 0.18 - out * size * 0.2);
      g.shadowColor = 'rgba(8, 10, 16, 0.72)';
      g.shadowBlur = size * 0.35;
      g.shadowOffsetY = size * 0.07;
      const fill = g.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      const color = spec.color ?? '#f5c451';
      fill.addColorStop(0, '#fffdf7');
      fill.addColorStop(0.55, color);
      fill.addColorStop(1, color);
      g.fillStyle = fill;
      g.fillText(row, 0, 0);
      g.shadowColor = 'transparent';
    } else {
      g.translate((1 - Math.min(1, age * 6)) * (i % 2 ? 1 : -1) * w * 0.2, i * size * 0.98 - out * size * 0.4);
      g.scale(Math.max(0.001, k), Math.max(0.001, k * (1 + 0.1 * Math.exp(-age * 9))));
      g.strokeStyle = INK;
      g.lineWidth = size * 0.24;
      g.strokeText(row, size * 0.03, size * 0.085);
      g.strokeText(row, 0, 0);
      const fill = g.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      const color = spec.color ?? '#ffd23e';
      fill.addColorStop(0, '#ffffff');
      fill.addColorStop(0.2, color);
      fill.addColorStop(1, color);
      g.fillStyle = fill;
      g.fillText(row, 0, 0);
    }
    g.restore();
  });
  g.restore();
}

function labels(g: Paint, scene: FilmScene, timing: Timing, t: number, w: number, h: number, find: (name: string) => T.Vector3 | null, camera: T.PerspectiveCamera): void {
  const size = Math.min(w, h) * 0.041;
  for (const spec of scene.labels ?? []) {
    const start = moment(spec.at, timing, 0.3);
    const end = moment(spec.until, timing, timing.seconds + 1);
    if (t < start || t > end + 0.2) continue;
    const point = find(spec.on)?.clone().project(camera);
    if (!point || point.z > 1) continue;
    const k = spring(t - start, 12, 0.4) * (1 - clamp((t - end) / 0.18));
    if (k <= 0.01) continue;
    const x = (point.x * 0.5 + 0.5) * w;
    const y = (0.5 - point.y * 0.5) * h;
    const s = spec.side === 'left' ? -1 : 1;
    setFont(g, size, 750, false);
    const width = g.measureText(spec.text).width + size * 1.9;
    const ex = Math.min(w - width / 2 - size * 0.6, Math.max(width / 2 + size * 0.6, x + s * (w * 0.1 + width / 2)));
    const ey = Math.max(size * 2, y - h * 0.045);
    const lx = x + (ex - s * width * 0.5 - x) * Math.min(1, k);
    g.save();
    g.lineCap = 'round';
    for (const [color, wide] of [[INK, size * 0.24], ['#ffffff', size * 0.1]] as const) {
      g.strokeStyle = color;
      g.lineWidth = wide;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(lx, y + (ey - y) * Math.min(1, k));
      g.stroke();
    }
    g.fillStyle = spec.color ?? '#ffd23e';
    g.strokeStyle = INK;
    g.lineWidth = size * 0.13;
    g.beginPath();
    g.arc(x, y, size * 0.27, 0, 7);
    g.fill();
    g.stroke();
    g.translate(ex, ey);
    g.scale(k, k);
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(-width / 2, -size * 0.88, width, size * 1.76, size * 0.88);
    g.fill();
    g.fillStyle = spec.color ?? '#ffd23e';
    g.beginPath();
    g.arc(-width / 2 + size * 0.86, 0, size * 0.24, 0, 7);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(spec.text, -width / 2 + size * 1.34, size * 0.04);
    g.restore();
  }
}

/** Titles, labels and captions for one moment. Only time decides what is drawn. */
export function drawOverlay(g: CanvasRenderingContext2D, film: Film, scene: FilmScene, timing: Timing, t: number, w: number, h: number, find: (name: string) => T.Vector3 | null, camera: T.PerspectiveCamera): void {
  labels(g, scene, timing, t, w, h, find, camera);
  title(g, film, scene, timing, t, w, h);
  captions(g, film, timing, t, w, h);
}
