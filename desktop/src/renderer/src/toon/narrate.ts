import { decode } from './mixer';
import { guessVoice, matchWords, voiceOf, type Film, type Voice } from './film';
import type { Word } from './face';
import type { SavedVoice } from './store';

export type Speak = (body: { lines: string[]; voice: string; rate: number; pitch: number }) => Promise<Array<{ audio: string; mime?: string; words: Word[] }>>;

/** Changes when a scene needs a new recording. */
export function voiceKey(film: Film, index: number): string {
  const scene = film.scenes[index]!;
  const { id, rate, pitch } = voiceOf(film, scene);
  return JSON.stringify([scene.line.trim(), id, rate, pitch]);
}
/** Scenes whose recording is missing or was made for other words. Your own recordings stay until you replace them. */
export const unspoken = (film: Film, voices: Readonly<Record<string, SavedVoice>>): number[] =>
  film.scenes.flatMap((scene, i) => (scene.line.trim() && !voices[scene.id]?.own && voices[scene.id]?.of !== voiceKey(film, i) ? [i] : []));

const bytes = (base64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** Records the scenes that need it, one request for each voice. */
export async function narrate(film: Film, voices: Readonly<Record<string, SavedVoice>>, speak: Speak): Promise<Record<string, SavedVoice>> {
  const groups = new Map<string, number[]>();
  for (const i of unspoken(film, voices)) {
    const key = JSON.stringify(voiceOf(film, film.scenes[i]!));
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const out: Record<string, SavedVoice> = { ...voices };
  for (const [key, indexes] of groups) {
    const { id, rate, pitch } = JSON.parse(key) as Film['voice'];
    const made = await speak({ lines: indexes.map((i) => film.scenes[i]!.line), voice: id, rate, pitch });
    if (made.length !== indexes.length) throw new Error('The voice service did not return every line. Try again.');
    for (const [n, i] of indexes.entries()) {
      const { audio, mime, words } = made[n]!;
      const scene = film.scenes[i]!;
      const blob = new Blob([bytes(audio)], { type: mime || 'audio/mpeg' });
      const end = words[words.length - 1]?.end;
      out[scene.id] = { audio: blob, words: matchWords(scene.line, words), seconds: end ? end + 0.12 : (await decode(blob)).length / 48_000, of: voiceKey(film, i) };
    }
  }
  return out;
}

/** Fits word times to a person's own recording, using where it is loud. */
export function fitWords(line: string, samples: Float32Array, rate: number): Voice {
  const step = Math.round(rate / 100);
  const loud: number[] = [];
  let peak = 0;
  for (let at = 0; at + step <= samples.length; at += step) {
    let sum = 0;
    for (let i = at; i < at + step; i += 1) sum += samples[i]! ** 2;
    const level = Math.sqrt(sum / step);
    loud.push(level);
    peak = Math.max(peak, level);
  }
  if (peak < 0.004) throw new Error('That recording is silent. Check your microphone and record again.');
  const gate = peak * 0.09;
  const speech = loud.map((v) => v > gate);
  const guess = guessVoice(line);
  const talk = speech.reduce((n, on) => n + (on ? 1 : 0), 0) / 100;
  const said = guess.words.reduce((n, w) => n + w.end - w.start, 0) || 1;
  // Time only runs while the person is talking, so pauses land between words.
  const clock = (spoken: number): number => {
    let n = 0;
    for (let i = 0; i < speech.length; i += 1) {
      if (speech[i]) n += 0.01;
      if (n >= spoken - 1e-6) return i / 100;
    }
    return speech.length / 100;
  };
  let at = 0;
  const words = guess.words.map((w) => {
    const start = clock(at + 0.01);
    at += ((w.end - w.start) / said) * talk;
    return { text: w.text, start, end: Math.max(start + 0.05, clock(at) + 0.01) };
  });
  return { seconds: Math.min(samples.length / rate, (speech.lastIndexOf(true) + 1) / 100 + 0.12), words };
}
export async function ownVoice(line: string, audio: Blob): Promise<SavedVoice> {
  let samples: Float32Array;
  try {
    samples = await decode(audio);
  } catch {
    throw new Error('That file could not be read as sound. Use an MP3, WAV, M4A or WebM file.');
  }
  if (samples.length > 48_000 * 60) throw new Error('Keep one scene under 60 seconds.');
  return { ...fitWords(line, samples, 48_000), audio, own: true, of: '' };
}
