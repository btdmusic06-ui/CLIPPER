import { SAMPLE_RATE } from '../effects/sounds';
import { hash } from './look';
import type { Music } from './film';

interface Tune {
  bpm: number;
  /** Chords as notes above middle C, one bar each. */
  chords: readonly (readonly number[])[];
  /** Which chord note plays on each half beat; -1 rests. */
  line: readonly number[];
  bell: readonly number[];
  bass: boolean;
  beat: boolean;
}
const TUNES: Record<Exclude<Music, 'none'>, Tune> = {
  hopeful: { bpm: 84, chords: [[-12, 0, 4, 7, 11], [-15, -3, 0, 4, 7], [-19, -7, -3, 0, 4], [-17, -5, -1, 2, 7]], line: [0, 2, 3, 4, 3, 2, 4, 3], bell: [4, -1, -1, 2, -1, -1, 3, -1], bass: true, beat: false },
  tense: { bpm: 116, chords: [[-15, -3, 0, 4, 9], [-15, -3, 0, 5, 9], [-16, -4, 0, 3, 8], [-17, -5, -1, 2, 7]], line: [0, 1, 0, 2, 0, 1, 0, 3], bell: [-1], bass: true, beat: true },
  bright: { bpm: 104, chords: [[-12, 0, 4, 7, 12], [-7, 0, 5, 9, 12], [-15, -3, 0, 4, 9], [-5, -1, 2, 7, 11]], line: [1, 3, 2, 4, 1, 3, 2, 4], bell: [4, -1, 3, -1, -1, 2, -1, -1], bass: true, beat: true },
};
const hz = (note: number): number => 261.626 * 2 ** (note / 12);

/** A plucked string. */
function pluck(out: readonly [Float32Array, Float32Array], at: number, note: number, gain: number, soft: number, pan: number, seed: number): void {
  const period = SAMPLE_RATE / hz(note);
  const n = Math.max(2, Math.floor(period));
  const string = new Float32Array(n + 1);
  let low = 0;
  for (let i = 0; i <= n; i += 1) {
    low += (hash(i + seed) * 2 - 1 - low) * soft;
    string[i] = low;
  }
  const length = Math.min(Math.round(SAMPLE_RATE * 2.6), out[0].length - at);
  const rest = period - n;
  let pos = 0;
  for (let i = 0; i < length; i += 1) {
    const a = string[pos]!;
    const next = (pos + 1) % (n + 1);
    string[pos] = (a * (1 - rest * 0.5) + string[next]! * (1 + rest * 0.5)) * 0.4985;
    pos = next;
    const v = a * gain * Math.min(1, (length - i) / 4000);
    out[0][at + i]! += v * (1 - pan * 0.5);
    out[1][at + i]! += v * (1 + pan * 0.5);
  }
}

/** An original background tune, made note by note. */
export function makeMusic(kind: Music, seconds: number): { left: Float32Array; right: Float32Array } {
  const total = Math.ceil(seconds * SAMPLE_RATE);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  if (kind === 'none') return { left, right };
  const tune = TUNES[kind];
  const half = 30 / tune.bpm;
  const bar = half * 8;
  for (let b = 0; b * bar < seconds; b += 1) {
    const chord = tune.chords[b % tune.chords.length]!;
    const from = Math.round(b * bar * SAMPLE_RATE);
    // Warm held notes under everything.
    const span = Math.min(Math.round((bar + 0.7) * SAMPLE_RATE), total - from);
    for (const [k, note] of chord.slice(1, 4).entries()) {
      const f = (hz(note) * Math.PI * 2) / SAMPLE_RATE;
      for (let i = 0; i < span; i += 1) {
        const t = i / SAMPLE_RATE;
        const env = Math.min(1, t / 0.7) * Math.min(1, (span - i) / (SAMPLE_RATE * 0.7));
        const v = (Math.sin(f * i) + 0.35 * Math.sin(f * 2.003 * i + k) + 0.16 * Math.sin(f * 0.5 * i)) * env * 0.03;
        left[from + i]! += v * (1 + 0.3 * Math.sin(t * 0.7 + k));
        right[from + i]! += v * (1 - 0.3 * Math.sin(t * 0.7 + k));
      }
    }
    for (let s = 0; s < 8; s += 1) {
      const human = (hash(b * 8 + s) - 0.5) * 0.012;
      const at = Math.max(0, Math.round((b * bar + s * half + human) * SAMPLE_RATE));
      if (at >= total - 100) break;
      const pick = tune.line[s % tune.line.length]!;
      if (pick >= 0) pluck([left, right], at, chord[pick]!, 0.32 + 0.1 * hash(s + b), 0.42, hash(s * 3 + b) - 0.5, b * 97 + s);
      const bell = tune.bell[s % tune.bell.length]!;
      if (bell >= 0 && b % 2) {
        const f = (hz(chord[bell]! + 12) * Math.PI * 2) / SAMPLE_RATE;
        for (let i = 0; i < SAMPLE_RATE * 1.6 && at + i < total; i += 1) {
          const v = (Math.sin(f * i) + 0.3 * Math.sin(f * 2.76 * i)) * Math.exp(-i / (SAMPLE_RATE * 0.35)) * 0.035;
          left[at + i]! += v * 0.7;
          right[at + i]! += v;
        }
      }
      if (tune.bass && s % 4 === 0) pluck([left, right], at, chord[0]! - 0, 0.5, 0.16, 0, b * 5 + s);
      if (tune.beat && s % 2 === 0) {
        for (let i = 0; i < SAMPLE_RATE * 0.16 && at + i < total; i += 1) {
          const t = i / SAMPLE_RATE;
          const v = s % 4 === 0 ? Math.sin(2 * Math.PI * (52 * t + 3.2 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 22) * 0.24 : (hash(i + s) - 0.5) * Math.exp(-t * 60) * 0.09;
          left[at + i]! += v;
          right[at + i]! += v;
        }
      }
    }
  }
  return { left, right };
}
