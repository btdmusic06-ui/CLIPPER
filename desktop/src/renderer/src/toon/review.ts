import { addThen, editScene, gesture } from './edit';
import { FPS, moment, timeFilm, type Cut, type Film, type FilmScene, type Timing, type Voice } from './film';
import type { Movie } from './movie';
import { sizeOf } from './render';

type Voices = Readonly<Record<string, Voice>>;
export type NoteKind = 'wait' | 'long' | 'cuts' | 'pace' | 'alike' | 'fast' | 'frame' | 'still' | 'bright' | 'dark';
export interface Note {
  /** The scene it is about; none for the whole film. */
  scene: string | null;
  kind: NoteKind;
  text: string;
  /** Film time to look at. */
  at: number;
  /** Changes only what is needed. */
  fix?: (film: Film) => Film;
}
export interface Review {
  notes: Note[];
  /** Share of the film in which the camera moves; null until the picture is checked. */
  moving: number | null;
  averageShot: number;
  hardCuts: number;
  longestWait: number;
}

/** Longest time in seconds without something new to see. */
export const WAIT = 2.5;
export const LONG = 8;
const AVERAGE = 4.5;
const FAST = 2.2;
const STILL_FRAMES = 12;

const TRAVELS = new Set(['collapse', 'stroke', 'gather', 'burst', 'toss']);
/** Every moment in a scene when something new appears: people act, things happen, words pop up, the camera goes somewhere else. */
export function newsIn(scene: FilmScene, timing: Timing): number[] {
  const out = [0];
  const from = (when: Parameters<typeof moment>[0], fallback = 0): number => moment(when, timing, fallback);
  /** Something that keeps going is news for as long as it lasts. */
  const lasts = (start: number, seconds: number): void => {
    for (let t = start; t <= start + seconds + 1e-6; t += 1) out.push(t);
  };
  for (const role of scene.cast) for (const cue of role.cues ?? []) {
    if (cue.to) lasts(from(cue.at), from(cue.until, from(cue.at) + 1.5) - from(cue.at));
    else if (cue.move || cue.mood) out.push(from(cue.at));
  }
  for (const e of scene.events ?? []) lasts(from(e.at), TRAVELS.has(e.type) ? Math.min(e.type === 'stroke' ? e.place?.[0] ?? 2 : 2, timing.seconds) : 0);
  if (scene.title?.text) out.push(from(scene.title.at, 0.15));
  for (const label of scene.labels ?? []) out.push(from(label.at, 0.3));
  if (scene.then) lasts(from(scene.then.at), 1);
  // A machine that keeps turning is always worth watching, but not for ever.
  if (scene.events?.some((e) => e.type === 'turn')) lasts(0, Math.min(3, timing.seconds));
  return [...new Set(out.map((t) => Math.min(timing.seconds, Math.max(0, t))))].sort((a, b) => a - b);
}

/** Adds one thing in the middle of a quiet stretch: a second framing first, then a gesture. */
function enliven(film: Film, id: string, word: number): Film {
  return editScene(film, id, (scene) => (scene.then || scene.place === 'engine' ? gesture(scene, word) : addThen(scene, word)));
}

/** What the storyboard alone can tell. Quick enough to run after every change. */
export function checkStory(film: Film, voices: Voices): Review {
  const times = timeFilm(film, voices);
  const notes: Note[] = [];
  let longestWait = 0;
  times.forEach((timing, i) => {
    const scene = film.scenes[i]!;
    const news = [...newsIn(scene, timing), timing.seconds];
    let gap = 0;
    let at = 0;
    for (let n = 1; n < news.length; n += 1) if (news[n]! - news[n - 1]! > gap) {
      gap = news[n]! - news[n - 1]!;
      at = news[n - 1]!;
    }
    longestWait = Math.max(longestWait, gap);
    if (gap > WAIT) {
      const middle = at + gap / 2;
      const word = timing.words.reduce((best, w, n) => (Math.abs(w.start - middle) < Math.abs((timing.words[best]?.start ?? 0) - middle) ? n : best), 0);
      notes.push({ scene: scene.id, kind: 'wait', at: timing.start + at, text: `Nothing new to see for ${gap.toFixed(1)} seconds`, ...(scene.cast.length || !scene.then ? { fix: (f: Film) => enliven(f, scene.id, word) } : {}) });
    }
    if (timing.seconds > LONG) notes.push({ scene: scene.id, kind: 'long', at: timing.start, text: `Lasts ${timing.seconds.toFixed(1)} seconds. Split it into two scenes` });
  });
  const joins = film.scenes.slice(1);
  const hard = joins.filter((s) => (s.cut ?? 'cut') === 'cut');
  const hardCuts = joins.length ? hard.length / joins.length : 0;
  const total = times.reduce((n, t) => n + t.seconds, 0);
  const averageShot = total / Math.max(1, times.length + film.scenes.filter((s) => s.then).length);
  if (joins.length > 2 && hardCuts > 0.5) notes.push({ scene: null, kind: 'cuts', at: times[1]!.start, text: `${hard.length} of ${joins.length} cuts are straight cuts`, fix: soften });
  if (averageShot > AVERAGE) notes.push({ scene: null, kind: 'pace', at: 0, text: `Shots last ${averageShot.toFixed(1)} seconds on average` });
  return { notes, moving: null, averageShot, hardCuts, longestWait };
}
/** Turns every other straight cut into a dissolve. */
function soften(film: Film): Film {
  let n = 0;
  return { ...film, scenes: film.scenes.map((s, i): FilmScene => (i && (s.cut ?? 'cut') === 'cut' && n++ % 3 !== 2 ? { ...s, cut: 'dissolve' satisfies Cut } : s)) };
}

const W = 27;
const H = 48;
/** Average difference between two small pictures, 0 to 255. */
export const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
  return sum / (a.length * 0.75);
};
/** Share of a picture that is almost white, and almost black. */
export const extremes = (p: Uint8ClampedArray): { white: number; black: number } => {
  let white = 0;
  let black = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (Math.min(p[i]!, p[i + 1]!, p[i + 2]!) > 238) white += 1;
    if (Math.max(p[i]!, p[i + 1]!, p[i + 2]!) < 14) black += 1;
  }
  return { white: (white * 4) / p.length, black: (black * 4) / p.length };
};

/** Plays the whole film without sound, measuring every frame and looking at one picture a second. */
export async function checkFilm(movie: Movie, film: Film, voices: Voices, { signal, onProgress }: { signal: AbortSignal; onProgress?: (done: number) => void }): Promise<Review> {
  const review = checkStory(film, voices);
  const full = sizeOf(film.aspect, '720p');
  movie.load(film, voices, Math.round(full.width / 6) * 2, Math.round(full.height / 6) * 2);
  const small = document.createElement('canvas');
  small.width = film.aspect === '16:9' ? H : W;
  small.height = film.aspect === '16:9' ? W : H;
  const pen = small.getContext('2d', { willReadFrequently: true })!;
  const total = movie.timings.reduce((n, t) => n + t.frames, 0);
  let count = 0;
  let moving = 0;
  let last: Uint8ClampedArray | null = null;
  let since = 0;
  let paused = performance.now();
  const { notes } = review;
  for (const [index, timing] of movie.timings.entries()) {
    const scene = film.scenes[index]!;
    const about = { scene: scene.id };
    let before: ReturnType<Movie['view']> | null = null;
    let fastest = 0;
    let fastAt = 0;
    let hidden = 0;
    let hiddenAt = 0;
    const quiet = new Map<string, number>();
    let frozen: { id: string; at: number } | null = null;
    let alike: number | null = null;
    let glare = 0;
    let gloom = 0;
    let looks = 0;
    for (let i = 0; i < timing.frames; i += 1) {
      if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
      movie.seek(index, i / FPS);
      const view = movie.view();
      const speaker = scene.cast.find((c) => c.speaks)?.id;
      if (before) {
        const turn = (view.aim.clone().sub(view.eye).angleTo(before.aim.clone().sub(before.eye)) * 180) / Math.PI;
        if (turn > fastest) {
          fastest = turn;
          fastAt = i;
        }
        if (turn > 0.02 || view.eye.distanceTo(before.eye) > 0.0012) moving += 1;
        for (const p of view.people) {
          const old = before.people.find((o) => o.id === p.id)!;
          const moved = p.points.reduce((n, at, k) => Math.max(n, at.distanceTo(old.points[k]!)), 0);
          const run = moved < 0.00025 ? (quiet.get(p.id) ?? 0) + 1 : 0;
          quiet.set(p.id, run);
          if (run > STILL_FRAMES) frozen ??= { id: p.id, at: i };
        }
      }
      // Only while they talk: a film may open on something else.
      const talking = i / FPS >= (timing.words[0]?.start ?? 0) && i / FPS <= (timing.words[timing.words.length - 1]?.end ?? 0);
      const face = talking ? view.people.find((p) => p.id === speaker)?.head : undefined;
      if (face) {
        const at = face.clone().project(movie.stage.camera);
        // Lifting a hand out of frame is fine; losing the speaker's face is not.
        if (at.z < 1 && (Math.abs(at.x) > 0.97 || Math.abs(at.y) > 0.97)) {
          if (!hidden) hiddenAt = i;
          hidden += 1;
        }
      }
      before = view;
      if ((count + i) % FPS === FPS / 2) {
        movie.draw();
        pen.drawImage(movie.stage.canvas, 0, 0, small.width, small.height);
        const now = pen.getImageData(0, 0, small.width, small.height).data;
        const { white, black } = extremes(now);
        glare = Math.max(glare, white);
        gloom += black > 0.8 ? 1 : 0;
        looks += 1;
        if (last && differs(last, now) < 4.5) {
          since += 1;
          // Three pictures in a row that look the same.
          if (since >= 2) alike ??= i;
        } else since = 0;
        last = now;
      }
      if (performance.now() - paused > 40) {
        onProgress?.((count + i) / total);
        await new Promise((r) => setTimeout(r));
        paused = performance.now();
      }
    }
    count += timing.frames;
    const at = (frame: number): number => timing.start + frame / FPS;
    if (alike !== null) notes.push({ ...about, kind: 'alike', at: at(alike), text: 'The picture hardly changes for 3 seconds', ...(scene.cast.length ? { fix: (f: Film) => enliven(f, scene.id, Math.floor(timing.words.length / 2)) } : {}) });
    if (fastest > FAST) notes.push({ ...about, kind: 'fast', at: at(fastAt), text: `The camera turns ${fastest.toFixed(1)}° in one frame, too fast to follow` });
    if (hidden > FPS / 2) notes.push({ ...about, kind: 'frame', at: at(hiddenAt), text: 'The speaker’s face leaves the picture', fix: (f) => editScene(f, scene.id, ({ then: _then, ...s }) => (_then ? s : { ...s, shot: s.cast.length > 1 ? 'wide' : 'medium' })) });
    if (frozen) notes.push({ ...about, kind: 'still', at: at(frozen.at), text: `${film.cast.find((c) => c.id === frozen!.id)?.name ?? 'Someone'} stands completely still` });
    if (glare > 0.35) notes.push({ ...about, kind: 'bright', at: timing.start, text: `${Math.round(glare * 100)}% of the picture is almost white` });
    if (looks && gloom === looks) notes.push({ ...about, kind: 'dark', at: timing.start, text: 'Almost all of the picture is black' });
  }
  review.moving = moving / Math.max(1, total);
  const order = new Map(film.scenes.map((s, i) => [s.id, i]));
  notes.sort((a, b) => (order.get(a.scene ?? '') ?? -1) - (order.get(b.scene ?? '') ?? -1));
  return review;
}
/** Applies every fix that has one. */
export const fixAll = (film: Film, notes: readonly Note[]): Film => {
  const seen = new Set<string>();
  return notes.reduce((f, n) => {
    // Two notes about one quiet stretch need one fix.
    const key = `${n.scene}|${n.kind === 'alike' ? 'wait' : n.kind}`;
    if (!n.fix || seen.has(key)) return f;
    seen.add(key);
    return n.fix(f);
  }, film);
};
