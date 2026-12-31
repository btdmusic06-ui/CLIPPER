import { MOODS } from './face';
import type { CastMember } from './actor';
import type { Aspect, CueSpec, Cut, EventSpec, Film, FilmScene, LabelSpec, Look, Music, PlaceName, Point, Role, Shot, ShotName, TitleSpec, When } from './film';
import { LIGHTS } from './lights';
import { MOVES } from './moves';
import { isBurst, isProp } from './props';

const PLACES: readonly PlaceName[] = ['canyon', 'meadow', 'city', 'studio', 'engine'];
const SHOTS: readonly ShotName[] = ['wide', 'medium', 'close', 'low', 'side', 'orbit', 'behind', 'present'];
const CUTS: readonly Cut[] = ['cut', 'dissolve', 'whip', 'flash', 'fade', 'zoom', 'iris'];
const LOOKS: readonly Look[] = ['cinema', 'cartoon', 'stickman', 'retro'];
const HAIR: ReadonlyArray<CastMember['hair']> = ['swoop', 'bun', 'curly', 'cap', 'none'];

class Bad extends Error {}
type Raw = Record<string, unknown>;
const bad = (why: string): never => {
  throw new Bad(`This storyboard cannot be opened: ${why}.`);
};
const object = (v: unknown, what: string): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : bad(`${what} is damaged`));
const list = (v: unknown, most: number, what: string): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) && v.length <= most ? v : bad(`${what} is damaged or too long`));
const words = (v: unknown, most: number, what: string): string => (typeof v === 'string' && v.length <= most ? v : bad(`${what} is damaged or too long`));
const name = (v: unknown, what: string): string => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : bad(`${what} is damaged`));
const num = (v: unknown, low: number, high: number, what: string): number => (typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high ? v : bad(`${what} is out of range`));
const color = (v: unknown, what: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : bad(`${what} is not a color`));
const one = <V extends string>(v: unknown, from: readonly V[], what: string): V => (from.includes(v as V) ? (v as V) : bad(`it uses ${what} this version does not have`));
const key = <M extends object>(v: unknown, from: M, what: string): Extract<keyof M, string> => (typeof v === 'string' && Object.hasOwn(from, v) ? (v as Extract<keyof M, string>) : bad(`it uses ${what} this version does not have`));
const maybe = <V>(v: unknown, read: (v: unknown) => V): V | undefined => (v === undefined ? undefined : read(v));
const when = (v: unknown): When => (typeof v === 'number' ? num(v, -10, 600, 'a time') : typeof v === 'string' && /^(w\d{1,3}|end)([+-]\d*\.?\d+)?$/.test(v) ? v : bad('a time is damaged'));
const point = (v: unknown): Point => (Array.isArray(v) && v.length === 3 ? [num(v[0], -500, 500, 'a position'), num(v[1], -500, 500, 'a position'), num(v[2], -500, 500, 'a position')] : bad('a position is damaged'));
const spot = (v: unknown): readonly [number, number] => (Array.isArray(v) && v.length === 2 ? [num(v[0], -500, 500, 'a position'), num(v[1], -500, 500, 'a position')] : bad('a position is damaged'));
/** Leaves out settings that were not given. */
const trim = <V extends object>(v: V): V => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as V;

const voiceId = (v: unknown): string => {
  if (typeof v !== 'string') return bad('a voice is damaged');
  if (
    /^[\w-]{1,60}$/.test(v) ||
    /^local:kokoro:[a-z]{2}_[a-z]{2,20}$/.test(v) ||
    /^windows:[A-Za-z0-9 _().-]{1,64}$/.test(v) ||
    v === 'local:espeak'
  ) {
    return v;
  }
  return bad('a voice is damaged');
};
const voice = (v: unknown): Film['voice'] => {
  const r = object(v, 'a voice');
  return { id: voiceId(r.id), rate: num(r.rate, -50, 100, 'the voice speed'), pitch: num(r.pitch, -50, 50, 'the voice pitch') };
};
const member = (v: unknown): CastMember => {
  const r = object(v, 'a character');
  return trim({
    id: name(r.id, 'a character'), name: words(r.name, 40, 'a name'), hair: one(r.hair, HAIR, 'hair'), hairColor: color(r.hairColor, 'the hair color'), skin: color(r.skin, 'the skin color'),
    jacket: color(r.jacket, 'the jacket'), trim: color(r.trim, 'the trim'), shoes: color(r.shoes, 'the shoe color'), scarf: r.scarf === null || r.scarf === undefined ? null : color(r.scarf, 'the scarf'),
    glasses: r.glasses === true, voice: maybe(r.voice, voice),
  });
};
const cue = (v: unknown): CueSpec => {
  const r = object(v, 'an action');
  return trim({
    at: when(r.at), move: maybe(r.move, (x) => key(x, MOVES, 'an action')), mood: maybe(r.mood, (x) => key(x, MOODS, 'a feeling')), to: maybe(r.to, spot), until: maybe(r.until, when),
    turn: maybe(r.turn, (x) => num(x, -20, 20, 'a turn')), look: r.look === null ? null : maybe(r.look, point), jump: maybe(r.jump, (x) => num(x, 0, 10, 'a jump')),
  });
};
const role = (v: unknown): Role => {
  const r = object(v, 'a character');
  return trim({
    id: name(r.id, 'a character'), at: spot(r.at), face: num(r.face, -20, 20, 'a turn'), move: key(r.move, MOVES, 'an action'), mood: key(r.mood, MOODS, 'a feeling'),
    speaks: maybe(r.speaks, (x) => x === true), holds: r.holds === 'lantern' ? 'lantern' as const : undefined, cues: maybe(r.cues, (x) => list(x, 60, 'a list of actions').map(cue)),
  });
};
const shot = (v: unknown): ShotName | Shot => {
  if (typeof v === 'string') return one(v, SHOTS, 'a camera move');
  const r = object(v, 'a camera move');
  const fov = (x: unknown): number => num(x, 5, 120, 'a lens');
  return trim({
    from: point(r.from), to: maybe(r.to, point), look: point(r.look), lookTo: maybe(r.lookTo, point), fov: maybe(r.fov, fov), fovTo: maybe(r.fovTo, fov), follow: maybe(r.follow, (x) => x === true),
    shake: maybe(r.shake, (x) => num(x, 0, 5, 'a shake')), blur: maybe(r.blur, (x) => num(x, 0, 5, 'a blur')), lines: maybe(r.lines, (x) => num(x, 0, 5, 'an effect')), until: maybe(r.until, when),
  });
};
const event = (v: unknown): EventSpec => {
  const r = object(v, 'an effect');
  const type = name(r.type, 'an effect');
  if (['prop', 'hero', 'stand', 'toss', 'fill'].includes(type) && !isProp(String(r.name))) bad('it uses an object this version does not have');
  if (type === 'burst' && !isBurst(String(r.name))) bad('it uses an effect this version does not have');
  return trim({ at: when(r.at), type, name: maybe(r.name, (x) => name(x, 'an object')), value: maybe(r.value, (x) => num(x, -1000, 1000, 'an effect')), place: maybe(r.place, point), by: maybe(r.by, (x) => name(x, 'a character')) });
};
const height = (x: unknown): number => num(x, 0, 1, 'a title');
const title = (v: unknown): TitleSpec => {
  const r = object(v, 'a title');
  return trim({ text: words(r.text, 80, 'a title'), at: maybe(r.at, when), until: maybe(r.until, when), color: maybe(r.color, (x) => color(x, 'a title color')), y: maybe(r.y, height) });
};
const label = (v: unknown): LabelSpec => {
  const r = object(v, 'a label');
  return trim({ text: words(r.text, 60, 'a label'), on: name(r.on, 'a label'), at: maybe(r.at, when), until: maybe(r.until, when), color: maybe(r.color, (x) => color(x, 'a label color')), side: maybe(r.side, (x) => one(x, ['left', 'right'] as const, 'a label')) });
};
const scene = (v: unknown): FilmScene => {
  const r = object(v, 'a scene');
  const seconds = (x: unknown): number => num(x, 0, 30, 'a pause');
  return trim({
    id: name(r.id, 'a scene'), line: words(r.line, 600, 'a line'), place: one(r.place, PLACES, 'a place'), light: key(r.light, LIGHTS, 'a light'), shot: shot(r.shot),
    then: maybe(r.then, (x) => {
      const t = object(x, 'a camera move');
      return { at: when(t.at), shot: shot(t.shot) };
    }),
    cast: list(r.cast, 6, 'a scene').map(role),
    events: maybe(r.events, (x) => list(x, 60, 'a list of effects').map(event)), title: r.title === null ? null : maybe(r.title, title), labels: maybe(r.labels, (x) => list(x, 20, 'a list of labels').map(label)),
    lead: maybe(r.lead, seconds), pause: maybe(r.pause, seconds), cut: maybe(r.cut, (x) => one(x, CUTS, 'a cut')), look: maybe(r.look, (x) => one(x, LOOKS, 'a look')), tint: maybe(r.tint, (x) => color(x, 'a backdrop')),
    lantern: maybe(r.lantern, (x) => {
      const l = object(x, 'a lantern');
      return trim({ power: num(l.power, 0, 10, 'a lantern'), at: maybe(l.at, point) });
    }),
  });
};

/** Checks a storyboard from a file and keeps only what CLIPEX understands. */
export function readFilm(value: unknown): Film {
  if (!value || typeof value !== 'object' || (value as Raw).version !== 1 || !Array.isArray((value as Raw).scenes)) bad('it is not a CLIPEX 3D storyboard');
  const r = value as Raw;
  const captions = object(r.captions, 'the caption style');
  const film: Film = {
    version: 1, id: name(r.id, 'the film'), title: words(r.title, 200, 'the title'), aspect: one<Aspect>(r.aspect, ['9:16', '16:9'], 'a shape'), look: one(r.look, LOOKS, 'a look'),
    cast: list(r.cast, 6, 'the cast').map(member), voice: voice(r.voice), music: one<Music>(r.music, ['hopeful', 'tense', 'bright', 'none'], 'music'),
    captions: { style: one(captions.style, ['pop', 'clean', 'box', 'none'] as const, 'captions'), color: color(captions.color, 'the caption color') },
    scenes: list(r.scenes, 40, 'the scene list').map(scene),
  };
  if (!film.scenes.length) bad('it has no scenes');
  const people = new Set(film.cast.map((c) => c.id));
  if (people.size !== film.cast.length) bad('two characters share one name');
  if (new Set(film.scenes.map((s) => s.id)).size !== film.scenes.length) bad('two scenes share one name');
  for (const s of film.scenes) {
    if (s.cast.some((c) => !people.has(c.id)) || new Set(s.cast.map((c) => c.id)).size !== s.cast.length) bad('a scene uses a character that is not in the cast');
  }
  return film;
}
