import type { CastMember } from './actor';
import type { Mood, Word } from './face';
import type { LightName } from './lights';
import type { MoveName } from './moves';

/** Seconds into the scene, a spoken word ("w3" is the fourth word), or the end ("end-0.5"). */
export type When = number | string;
export type PlaceName = 'canyon' | 'meadow' | 'city' | 'studio' | 'engine';
/** Where people and objects stand in each place. */
export const CENTER: Record<PlaceName, readonly [number, number]> = { canyon: [0, 12], engine: [0, 0], meadow: [0, 0], city: [0, 0], studio: [0, 0] };
export type Look = 'cinema' | 'cartoon' | 'stickman' | 'retro';
export type Aspect = '9:16' | '16:9';
export type Cut = 'cut' | 'dissolve' | 'whip' | 'flash' | 'fade' | 'zoom' | 'iris';
export type CaptionStyle = 'pop' | 'clean' | 'box' | 'none';
export type Music = 'hopeful' | 'tense' | 'bright' | 'none';
export type Point = readonly [number, number, number];

export interface CueSpec {
  at: When;
  move?: MoveName;
  mood?: Mood;
  to?: readonly [number, number];
  until?: When;
  turn?: number;
  look?: Point | null;
  /** Jumps this high while moving to `to`. */
  jump?: number;
}
export interface Role {
  id: string;
  at: readonly [number, number];
  face: number;
  move: MoveName;
  mood: Mood;
  speaks?: boolean;
  holds?: 'lantern' | null;
  cues?: CueSpec[];
}
export interface EventSpec {
  at: When;
  type: string;
  /** Which prop, for `prop` events. */
  name?: string;
  value?: number;
  place?: Point;
  /** Who holds the object. Without it the object floats. */
  by?: string;
}
/** A camera move. With `follow`, points are measured from the first character. */
export interface Shot {
  from: Point;
  to?: Point;
  look: Point;
  lookTo?: Point;
  fov?: number;
  fovTo?: number;
  follow?: boolean;
  shake?: number;
  blur?: number;
  lines?: number;
  /** Finishes the move early and then drifts. */
  until?: When;
}
export type ShotName = 'wide' | 'medium' | 'close' | 'low' | 'side' | 'orbit' | 'behind' | 'present';
export interface TitleSpec {
  text: string;
  at?: When;
  until?: When;
  color?: string;
  /** Height on the screen, 0 top to 1 bottom. */
  y?: number;
}
export interface LabelSpec {
  text: string;
  on: string;
  at?: When;
  until?: When;
  color?: string;
  side?: 'left' | 'right';
}
export interface FilmScene {
  id: string;
  line: string;
  place: PlaceName;
  light: LightName;
  shot: ShotName | Shot;
  /** The camera travels to a second framing without a cut. */
  then?: { at: When; shot: ShotName | Shot };
  cast: Role[];
  events?: EventSpec[];
  title?: TitleSpec | null;
  labels?: LabelSpec[];
  /** Quiet before the first word and after the last. */
  lead?: number;
  pause?: number;
  /** How this scene begins. */
  cut?: Cut;
  look?: Look;
  /** The studio's backdrop color. */
  tint?: string;
  lantern?: { power: number; at?: Point };
}
export interface Film {
  version: 1;
  id: string;
  title: string;
  aspect: Aspect;
  look: Look;
  cast: CastMember[];
  voice: { id: string; rate: number; pitch: number };
  music: Music;
  captions: { style: CaptionStyle; color: string };
  scenes: FilmScene[];
}
export interface Voice {
  /** Length of the recording in seconds. */
  seconds: number;
  words: Word[];
  /** The recording itself; without one the scene is silent but still timed. */
  audio?: Blob;
}

export const FPS = 30;
export const LEAD = 0.22;
export const PAUSE = 0.42;
export const MAX_SECONDS = 180;

/** The voice that reads a scene: the speaker's own, or the film's. */
export function voiceOf(film: Film, scene: FilmScene): { id: string; rate: number; pitch: number } {
  const speaker = scene.cast.find((c) => c.speaks)?.id;
  return film.cast.find((c) => c.id === speaker)?.voice ?? film.voice;
}

export const wordsOf = (line: string): string[] => line.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const beats = (word: string): number => Math.max(1, (word.toLowerCase().match(/[aeiouy]+/g) ?? []).length);
/** Word times when there is no recording. */
export function guessVoice(line: string): Voice {
  const words: Word[] = [];
  let at = 0;
  for (const text of wordsOf(line)) {
    const length = 0.13 + beats(text) * 0.15;
    words.push({ text, start: at, end: at + length });
    at += length + (/[.!?…]$/.test(text) ? 0.42 : /[,;:—]$/.test(text) ? 0.2 : 0.035);
  }
  return { seconds: at, words };
}
/** Uses the script's own spelling and punctuation with the recording's times. */
export function matchWords(line: string, heard: readonly Word[]): Word[] {
  const said = wordsOf(line);
  if (!said.length || !heard.length) return [];
  const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (said.length === heard.length) return said.map((text, i) => ({ text, start: heard[i]!.start, end: heard[i]!.end }));
  // The voice may split or join words ("don't", "40"). Line both up by letters spoken.
  const total = heard.reduce((n, w) => n + plain(w.text).length, 0) || 1;
  const want = said.reduce((n, w) => n + plain(w).length, 0) || 1;
  const at = (letters: number, edge: 'start' | 'end'): number => {
    let n = 0;
    for (const w of heard) {
      const l = plain(w.text).length;
      if (edge === 'start' ? letters < n + l - 0.001 : letters <= n + l + 0.001) return w.start + (w.end - w.start) * Math.min(1, Math.max(0, (letters - n) / (l || 1)));
      n += l;
    }
    return heard[heard.length - 1]!.end;
  };
  let n = 0;
  return said.map((text) => {
    const l = plain(text).length;
    const start = at((n / want) * total, 'start');
    n += l;
    return { text, start, end: Math.max(start + 0.06, at((n / want) * total, 'end')) };
  });
}

export interface Timing {
  start: number;
  frames: number;
  seconds: number;
  /** Words in scene time. */
  words: Word[];
  lead: number;
}
export function timeScene(scene: FilmScene, voice: Voice, start = 0): Timing {
  const lead = scene.lead ?? LEAD;
  const frames = Math.max(FPS, Math.round((lead + voice.seconds + (scene.pause ?? PAUSE)) * FPS));
  return { start, frames, seconds: frames / FPS, lead, words: voice.words.map((w) => ({ text: w.text, start: w.start + lead, end: w.end + lead })) };
}
export function timeFilm(film: Film, voices: Readonly<Record<string, Voice>>): Timing[] {
  let frame = 0;
  return film.scenes.map((scene) => {
    const timing = timeScene(scene, voices[scene.id] ?? guessVoice(scene.line), frame / FPS);
    frame += timing.frames;
    return timing;
  });
}
export function moment(when: When | undefined, timing: Timing, fallback: number): number {
  if (when === undefined) return fallback;
  if (typeof when === 'number') return when;
  const match = /^(w(\d+)|end)([+-]\d*\.?\d+)?$/.exec(when.trim());
  if (!match) return fallback;
  const shift = Number(match[3] ?? 0);
  if (match[1] === 'end') return timing.seconds + shift;
  const word = timing.words[Math.min(Number(match[2]), timing.words.length - 1)];
  return (word?.start ?? timing.lead) + shift;
}

/** Everything that changes a scene's picture. Equal keys mean the finished scene can be reused. */
export async function sceneKey(film: Film, index: number, timing: Timing, size: string, previous?: Timing): Promise<string> {
  const scene = film.scenes[index]!;
  const used = new Set(scene.cast.map((c) => c.id));
  const next = film.scenes[index + 1];
  // A dissolve shows the end of the scene before it.
  const before = scene.cut === 'dissolve' && index ? [film.scenes[index - 1], film.cast, previous?.words, previous?.frames] : null;
  const data = JSON.stringify([ENGINE, size, film.look, film.captions, film.cast.filter((c) => used.has(c.id)), scene, timing.words, timing.frames, next?.cut ?? 'end', index === 0, before]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}
/** Raise this when the drawing changes, so old finished scenes are not reused. */
export const ENGINE = 5;
