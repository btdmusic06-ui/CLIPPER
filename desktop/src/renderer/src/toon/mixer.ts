import { SAMPLE_RATE, makeSound } from '../effects/sounds';
import { moment, timeFilm, type Film, type Voice } from './film';
import { clamp } from './look';
import { TRAVEL } from './moves';
import { makeMusic } from './music';

export interface Mix {
  left: Float32Array;
  right: Float32Array;
}
interface Hit {
  at: number;
  engine: string;
  level: number;
  duration?: number;
  pitch?: number;
  tone?: number;
  pan?: number;
  /** Plays under the scene until this time. */
  loop?: number;
}
const CUTS: Record<string, Partial<Hit> & { engine: string }> = {
  whip: { engine: 'whoosh', level: 0.5, duration: 0.42 },
  zoom: { engine: 'whoosh', level: 0.55, duration: 0.5, pitch: 3 },
  flash: { engine: 'impact', level: 0.35, duration: 0.7 },
  iris: { engine: 'swish', level: 0.4, duration: 0.5 },
};

/** Every sound effect in a film, from what happens on screen. */
export function hits(film: Film, voices: Readonly<Record<string, Voice>>): Hit[] {
  const out: Hit[] = [];
  timeFilm(film, voices).forEach((timing, i) => {
    const scene = film.scenes[i]!;
    const at = (t: number): number => timing.start + t;
    const cut = CUTS[scene.cut ?? 'cut'];
    if (cut && i) out.push({ level: 0.4, ...cut, at: at(-0.2) });
    if (scene.place === 'canyon') out.push({ at: at(0), engine: 'wind', level: scene.light === 'night' ? 0.07 : 0.1, duration: 8, tone: 0.3, loop: at(timing.seconds) });
    if (scene.title?.text) out.push({ at: at(moment(scene.title.at, timing, 0.15)), engine: 'pop', level: 0.4, duration: 0.25, pitch: -4 });
    for (const label of scene.labels ?? []) out.push({ at: at(moment(label.at, timing, 0.3)), engine: 'click', level: 0.22, duration: 0.1, pitch: 4 });
    for (const e of scene.events ?? []) {
      const t = at(Math.max(0, moment(e.at, timing, 0)));
      if (e.type === 'crack') out.push({ at: t, engine: 'key', level: 0.7, duration: 0.2, pitch: -9, tone: 0.7 }, { at: t + 0.02, engine: 'impact', level: 0.3, duration: 0.35, pitch: 7, tone: 0.9 });
      if (e.type === 'collapse') {
        out.push({ at: t, engine: 'impact', level: 0.5, duration: 1.4, pitch: -5 });
        for (let k = 0; k * 0.115 < timing.seconds - 0.35; k += 1) out.push({ at: t + k * 0.115 + (k % 3) * 0.02, engine: k % 2 ? 'key' : 'impact', level: k % 2 ? 0.45 : 0.24, duration: 0.3, pitch: -8 + ((k * 5) % 11), tone: 0.8, pan: k % 2 ? 0.5 : -0.5 });
      }
      if (e.type === 'dropLantern') out.push({ at: t, engine: 'downer', level: 0.22, duration: 1.7, pitch: 5 }, { at: t, engine: 'ding', level: 0.16, duration: 0.6, pitch: 7 });
      if (e.type === 'visitor') out.push({ at: t, engine: 'chime', level: 0.26, duration: 1.2, pitch: 7 }, { at: t + 0.42, engine: 'chime', level: 0.3, duration: 1.4, pitch: 12 });
      if (e.type === 'fireflies' && t > at(0)) out.push({ at: t, engine: 'chime', level: 0.24 + 0.2 * clamp(e.value ?? 0), duration: 1.9, pitch: (e.value ?? 0) > 0.5 ? 5 : 9 });
      if (e.type === 'tower') out.push({ at: t - 0.55, engine: 'riser', level: 0.2, duration: 0.6 }, { at: t, engine: 'impact', level: 0.42, duration: 1.5, pitch: -3, tone: 0.2 }, { at: t, engine: 'chime', level: 0.4, duration: 2.4 });
      if (e.type === 'spark') out.push({ at: t, engine: 'laser', level: 0.12, duration: 0.12, pitch: 8 }, { at: t + 0.02, engine: 'impact', level: 0.55, duration: 0.8, pitch: -4 });
      if ((e.type === 'prop' || e.type === 'hero') && t > at(0)) out.push({ at: t, engine: 'pop', level: 0.36, duration: 0.22, pitch: 3 }, { at: t, engine: 'swish', level: 0.16, duration: 0.3, pitch: 4 });
      if (e.type === 'burst') for (let k = 0; k < (e.name === 'coins' ? 9 : 2); k += 1) out.push(e.name === 'coins' ? { at: t + 0.45 + k * 0.085 + (k % 3) * 0.02, engine: 'ding', level: 0.13, duration: 0.35, pitch: 6 + ((k * 5) % 9), pan: k % 2 ? 0.35 : -0.35 } : { at: t + k * 0.12, engine: 'pop', level: 0.34, duration: 0.25, pitch: k * 4 });
      if (e.type === 'toss') out.push({ at: t, engine: 'swish', level: 0.2, duration: 0.3, pitch: 5 }, { at: t + (e.value ?? 0.5), engine: 'ding', level: 0.3, duration: 0.6, pitch: 9 }, { at: t + (e.value ?? 0.5) + 0.09, engine: 'ding', level: 0.14, duration: 0.4, pitch: 14 });
      if (e.type === 'boom') out.push({ at: t, engine: 'impact', level: 0.5, duration: 0.9 });
    }
    for (const role of scene.cast) {
      let move: string = role.move;
      for (const cue of role.cues ?? []) {
        const t = moment(cue.at, timing, 0);
        move = cue.move ?? move;
        if (cue.move === 'startle') out.push({ at: at(t), engine: 'pop', level: 0.28, duration: 0.2, pitch: 5 });
        if (cue.move === 'land') out.push({ at: at(t), engine: 'impact', level: 0.5, duration: 0.6, pitch: -2 });
        if (cue.move === 'cheer') out.push({ at: at(t), engine: 'pop', level: 0.2, duration: 0.2, pitch: 2 });
        if (cue.jump) out.push({ at: at(t), engine: 'whoosh', level: 0.35, duration: 0.6, pitch: 4 });
        if (cue.to && TRAVEL.has(move) && !cue.jump) {
          const until = moment(cue.until, timing, t + 1.5);
          const from = role.at;
          const far = Math.hypot(cue.to[0] - from[0], cue.to[1] - from[1]);
          const step = move === 'creep' ? 0.31 : move === 'walk' ? 0.46 : 1.05;
          const count = Math.floor(far / step);
          for (let k = 0; k < count; k += 1) out.push({ at: at(t + ((k + 0.5) / count) * (until - t)), engine: 'key', level: step > 1 ? 0.26 : 0.17, duration: 0.12, pitch: -14 + (k % 2) * 2, tone: 0.15, pan: k % 2 ? 0.2 : -0.2 });
        }
      }
    }
  });
  return out;
}

let decoder: OfflineAudioContext | null = null;
/** A recording as samples at the film's rate. */
export async function decode(audio: Blob): Promise<Float32Array> {
  decoder ??= new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await decoder.decodeAudioData(await audio.arrayBuffer());
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
  const a = buffer.getChannelData(0);
  const b = buffer.getChannelData(1);
  return a.map((v, i) => (v + b[i]!) / 2);
}

function lay(mix: Mix, sound: Mix, at: number, gain: number, pan = 0): void {
  const from = Math.round(at * SAMPLE_RATE);
  const l = gain * Math.min(1, 1 - pan);
  const r = gain * Math.min(1, 1 + pan);
  for (let i = Math.max(0, -from); i < sound.left.length && from + i < mix.left.length; i += 1) {
    mix.left[from + i]! += sound.left[i]! * l;
    mix.right[from + i]! += sound.right[i]! * r;
  }
}

/** Voice, effects and music for the whole film, balanced for phones. */
export async function mixFilm(film: Film, voices: Readonly<Record<string, Voice>>): Promise<Mix> {
  const timings = timeFilm(film, voices);
  const last = timings[timings.length - 1]!;
  const total = Math.round((last.start + last.seconds) * SAMPLE_RATE);
  const voice = new Float32Array(total);
  for (const [i, timing] of timings.entries()) {
    const audio = voices[film.scenes[i]!.id]?.audio;
    if (!audio) continue;
    const samples = await decode(audio);
    let peak = 0;
    let power = 0;
    let loud = 0;
    for (const v of samples) {
      peak = Math.max(peak, Math.abs(v));
      if (Math.abs(v) > 0.01) {
        power += v * v;
        loud += 1;
      }
    }
    // Every line speaks at the same loudness.
    const gain = Math.min(0.89 / (peak || 1), 0.155 / (Math.sqrt(power / (loud || 1)) || 1));
    const from = Math.round((timing.start + timing.lead) * SAMPLE_RATE);
    const room = Math.min(samples.length, total - from, Math.round((timing.seconds - timing.lead + 0.15) * SAMPLE_RATE));
    for (let n = 0; n < room; n += 1) voice[from + n]! += samples[n]! * gain * Math.min(1, (room - n) / 1200);
  }

  const mix: Mix = { left: new Float32Array(total), right: new Float32Array(total) };
  const made = new Map<string, Mix>();
  const sound = (h: Hit): Mix => {
    const key = `${h.engine}|${h.duration ?? 1}|${h.pitch ?? 0}|${h.tone ?? 0.5}`;
    let s = made.get(key);
    if (!s) made.set(key, (s = makeSound(h.engine, { duration: h.duration ?? 1, pitch: h.pitch ?? 0, tone: h.tone ?? 0.5, level: 1, seed: 1 })));
    return s;
  };
  for (const h of hits(film, voices)) {
    if (h.loop) {
      const s = sound(h);
      const from = Math.round(h.at * SAMPLE_RATE);
      const to = Math.min(total, Math.round(h.loop * SAMPLE_RATE));
      for (let i = from; i < to; i += 1) {
        const k = h.level * Math.min(1, (i - from) / 9600, (to - i) / 9600);
        const n = i % s.left.length;
        mix.left[i]! += s.left[n]! * k;
        mix.right[i]! += s.right[n]! * k;
      }
    } else lay(mix, sound(h), h.at, h.level, h.pan);
  }

  const music = makeMusic(film.music, total / SAMPLE_RATE);
  let duck = 1;
  let level = 0;
  for (let i = 0; i < total; i += 1) {
    level = Math.max(Math.abs(voice[i]!), level * 0.99992);
    // Music steps back while someone talks.
    duck += ((level > 0.035 ? 0.4 : 1) - duck) * (level > 0.035 ? 0.0004 : 0.00006);
    const edge = Math.min(1, i / 14_400, (total - i) / 57_600);
    const m = 0.55 * duck * edge;
    const l = voice[i]! + mix.left[i]! * 0.5 + music.left[i]! * m;
    const r = voice[i]! + mix.right[i]! * 0.5 + music.right[i]! * m;
    // Loud moments round off instead of crackling.
    mix.left[i] = Math.tanh(l * 1.32) * 0.93;
    mix.right[i] = Math.tanh(r * 1.32) * 0.93;
  }
  return mix;
}
