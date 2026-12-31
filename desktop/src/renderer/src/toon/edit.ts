import { CAST, cinemaMember } from './cast';
import type { Mood } from './face';
import { timeFilm, wordsOf, type Film, type FilmScene, type PlaceName, type Role, type Voice } from './film';
import type { MoveName } from './moves';
import { freeScene, heroes } from './freestyle';
import { newId, planScene, propEvent, secondShot, twoShot } from './plan';
import type { PropName } from './props';

/** Every edit returns a new film and leaves the scenes it did not touch as they were. */
export const editScene = (film: Film, id: string, change: Partial<FilmScene> | ((scene: FilmScene) => FilmScene)): Film => ({
  ...film,
  scenes: film.scenes.map((s) => (s.id !== id ? s : typeof change === 'function' ? change(s) : { ...s, ...change })),
});

/** The objects on a scene's plinth, in order. */
const standing = (scene: FilmScene): Array<{ name: PropName; word: number }> => (scene.events ?? []).filter((e) => e.type === 'hero').map((e) => ({ name: e.name as PropName, word: Number(/^w(\d+)/.exec(String(e.at))?.[1] ?? 0) }));
const SPOT: Record<PlaceName, readonly [number, number]> = { canyon: [0, 12], engine: [-0.9, 2.2], meadow: [0, 0], city: [0, 0], studio: [0, 0] };
/** Moves a scene somewhere else. Actions that only work in the old place are dropped. */
export function moveScene(scene: FilmScene, place: PlaceName): FilmScene {
  if (scene.place === place) return scene;
  if (!scene.cast.length) {
    const indoors = place === 'studio' || place === 'engine';
    const next = freeScene(scene.line, { id: scene.id, index: 0, place, light: indoors ? 'studio' : scene.light === 'studio' ? 'day' : scene.light, last: false });
    const row = standing(scene);
    const { then: _old, lantern: _lamp, ...kept } = scene;
    return {
      ...kept, place, light: next.light, shot: next.shot, ...(next.then ? { then: next.then } : {}), labels: [],
      events: row.length && place !== 'engine' ? [...heroes(place, row), ...(next.events ?? []).filter((e) => e.type !== 'hero' && e.type !== 'stand')] : next.events,
    };
  }
  const [x, z] = SPOT[place];
  const people = scene.cast.length;
  const cast = scene.cast.map((role, i): Role => ({
    ...role, at: [x + (people > 1 ? (i ? 0.52 : -0.5) : 0), z - (i ? 0.05 : 0)], face: people > 1 ? (i ? -0.6 : 0.5) : Math.abs(role.face) > 0.8 ? 0.15 : role.face, holds: null,
    move: ['sit', 'slump', 'fall', 'crank'].includes(role.move) ? 'stand' : role.move,
    cues: role.cues?.filter((c) => !c.to && !c.jump).map((c) => ({ ...c, look: undefined })),
  }));
  const inside = place === 'studio' || place === 'engine';
  const { lantern: _lantern, then: _then, ...rest } = scene;
  return {
    ...rest, place, cast, light: inside ? 'studio' : scene.light === 'studio' ? 'day' : scene.light, labels: [],
    shot: place === 'engine' ? { from: [-0.6, 1.9, 7.6], to: [-0.4, 1.8, 6.9], look: [-0.3, 1.6, 0], fov: 40, blur: 0.2 } : people > 1 ? twoShot(x, z, 0) : typeof scene.shot === 'string' ? scene.shot : people ? 'medium' : 'wide',
    events: [...(place === 'engine' ? [] : (scene.events ?? []).filter((e) => e.type === 'prop').map((e) => (e.place ? { ...e, place: [x, 2.2, z] as const } : e))), ...(place === 'engine' ? [{ at: 0, type: 'turn', value: 0.8 }] : [])],
  };
}
/** Gives a character one plain action for the whole scene. */
export const act = (scene: FilmScene, id: string, move: MoveName): FilmScene => ({
  ...scene,
  cast: scene.cast.map((role) => (role.id !== id ? role : { ...role, move, cues: role.cues?.flatMap(({ move: _move, to, jump, until: _until, ...cue }) => (to || jump || (cue.mood === undefined && cue.look === undefined && cue.turn === undefined) ? [] : [cue])) })),
});
export const feel = (scene: FilmScene, id: string, mood: Mood): FilmScene => ({
  ...scene,
  cast: scene.cast.map((role) => (role.id !== id ? role : { ...role, mood, cues: role.cues?.map(({ mood: _mood, ...cue }) => cue) })),
});
/** Swaps who is in a scene. The new person takes the same place and action. */
export function recast(film: Film, sceneId: string, from: string, to: string): Film {
  const base = film.cast.find((c) => c.id === to) ?? CAST[to];
  if (!base || from === to) return film;
  const member = film.cast.some((c) => c.id === to) ? base : film.look === 'cinema' || film.look === 'stickman' ? cinemaMember(base) : base;
  const next = editScene(film, sceneId, (scene) => (scene.cast.some((r) => r.id === to) ? scene : { ...scene, cast: scene.cast.map((r) => (r.id === from ? { ...r, id: to } : r)), events: scene.events?.map((e) => (e.by === from ? { ...e, by: to } : e)) }));
  return tidyCast({ ...next, cast: next.cast.some((c) => c.id === to) ? next.cast : [...next.cast, member] });
}
export function addPerson(film: Film, sceneId: string, id: string): Film {
  const scene = film.scenes.find((s) => s.id === sceneId);
  const base = film.cast.find((c) => c.id === id) ?? CAST[id];
  if (!scene || !base || scene.cast.some((r) => r.id === id)) return film;
  const member = film.cast.some((c) => c.id === id) ? base : film.look === 'cinema' || film.look === 'stickman' ? cinemaMember(base) : base;
  const lead = scene.cast[0];
  const [x, z] = lead?.at ?? SPOT[scene.place];
  const role: Role = { id, at: lead ? [x + 0.52, z - 0.05] : [x, z], face: lead ? -0.6 : 0.1, move: 'stand', mood: 'happy', speaks: !lead };
  // A second person needs room: the first steps aside and the camera moves back.
  const cast = lead && scene.cast.length === 1 && !lead.cues?.some((c) => c.to) ? [{ ...lead, at: [x - 0.5, z] as const, face: 0.5 }, role] : [...scene.cast, role];
  const shot = cast.length > 1 && typeof scene.shot === 'string' && scene.place !== 'engine' ? twoShot(x, z, 0) : scene.shot;
  const prop = propOf(scene);
  const next = editScene(film, sceneId, ({ then: _then, ...s }) => { const placed = { ...s, cast, shot }; return prop ? setProp(placed, prop.name, prop.word) : placed; });
  return { ...next, cast: next.cast.some((c) => c.id === id) ? next.cast : [...next.cast, member] };
}
export function removePerson(film: Film, sceneId: string, id: string): Film {
  return tidyCast(editScene(film, sceneId, (scene) => {
    const cast = scene.cast.filter((r) => r.id !== id);
    if (cast[0] && !cast.some((r) => r.speaks) && scene.cast.some((r) => r.speaks)) cast[0] = { ...cast[0], speaks: true };
    const { then: _then, ...kept } = scene;
    const alone = { ...kept, cast, shot: cast.length === 1 && scene.cast.length > 1 && typeof scene.shot !== 'string' && !scene.shot.follow && scene.place !== 'engine' ? 'medium' as const : scene.shot };
    const prop = propOf(scene);
    return prop ? setProp(alone, prop.name, prop.word) : alone;
  }));
}
const tidyCast = (film: Film): Film => {
  const used = new Set(film.scenes.flatMap((s) => s.cast.map((r) => r.id)));
  return { ...film, cast: film.cast.filter((c) => used.has(c.id)) };
};
export const speaks = (scene: FilmScene, id: string): FilmScene => ({ ...scene, cast: scene.cast.map((r) => ({ ...r, speaks: r.id === id })) });

export const propOf = (scene: FilmScene): { name: PropName; word: number } | null => {
  const event = scene.events?.find((e) => e.type === 'prop' || e.type === 'hero');
  return event ? { name: event.name as PropName, word: Number(/^w(\d+)/.exec(String(event.at))?.[1] ?? 0) } : null;
};
/** Shows an object when a word is spoken, and frames the shot so it fits. */
export function setProp(scene: FilmScene, name: PropName | null, word: number): FilmScene {
  const events = (scene.events ?? []).filter((e) => e.type !== 'prop' && e.type !== 'hero' && !(e.type === 'stand' && e.name === 'plinth'));
  if (!scene.cast.length && scene.place !== 'engine') {
    // Without characters the object stands on a plinth. The others in the scene keep their places in the row.
    const row = standing(scene);
    const old = row[0]?.name;
    const next = [...(name ? [{ name, word: Math.min(word, Math.max(0, wordsOf(scene.line).length - 1)) }] : []), ...row.slice(1).filter((r) => r.name !== name)];
    return { ...scene, events: [...(next.length ? heroes(scene.place, next) : []), ...events], labels: scene.labels?.filter((l) => l.on !== old || old === name) };
  }
  if (!name) return { ...scene, events, shot: scene.shot === 'present' ? 'medium' : scene.shot };
  return { ...scene, events: [...events, propEvent(scene.cast, name, Math.min(word, Math.max(0, wordsOf(scene.line).length - 1)))], shot: scene.cast.length > 1 || scene.place === 'engine' || typeof scene.shot !== 'string' ? scene.shot : 'present' };
}

/** Gives a scene a second framing that the camera travels to on a word. */
export function addThen(scene: FilmScene, word: number): FilmScene {
  if (!scene.cast.length) {
    const free = freeScene(scene.line, { id: scene.id, index: 1, place: scene.place, light: scene.light, last: false });
    return { ...scene, then: { at: `w${word}`, shot: free.shot } };
  }
  const shot = secondShot(scene, 0);
  return shot ? { ...scene, then: { at: `w${word}`, shot } } : gesture(scene, word);
}
/** Has whoever is speaking make one more gesture. */
export function gesture(scene: FilmScene, word: number): FilmScene {
  const lead = scene.cast.find((r) => r.speaks) ?? scene.cast[0];
  if (!lead) return scene;
  const used = (lead.cues ?? []).filter((c) => c.move).map((c) => c.move);
  const move = (['present', 'point', 'shrug', 'talk'] as const).find((m) => !used.includes(m) && lead.move !== m) ?? 'talk';
  return { ...scene, cast: scene.cast.map((r) => (r === lead ? { ...r, cues: [...(r.cues ?? []), { at: `w${word}`, move }] } : r)) };
}

export function moveTo(film: Film, id: string, by: number): Film {
  const from = film.scenes.findIndex((s) => s.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= film.scenes.length) return film;
  const scenes = [...film.scenes];
  scenes.splice(to, 0, ...scenes.splice(from, 1));
  return { ...film, scenes };
}
export function addScene(film: Film, after: string, line: string): { film: Film; id: string } {
  const at = film.scenes.findIndex((s) => s.id === after);
  const near = film.scenes[at] ?? film.scenes[film.scenes.length - 1]!;
  const id = newId();
  const scenes = [...film.scenes];
  if (!film.cast.length) {
    scenes.splice(at + 1, 0, freeScene(line, { id, index: at + 1, place: near.place, light: near.light, last: false, look: film.look }));
    return { id, film: { ...film, scenes } };
  }
  const who = near.cast[0]?.id ?? film.cast[0]?.id ?? 'otto';
  const scene = planScene(line, { id, index: at + 1, who, partner: null, place: near.place, light: near.light, last: false, look: film.look });
  scenes.splice(at + 1, 0, scene);
  const known = film.cast.some((c) => c.id === who);
  const member = film.look === 'cinema' || film.look === 'stickman' ? cinemaMember(CAST[who]!) : CAST[who]!;
  return { id, film: { ...film, scenes, cast: known ? film.cast : [...film.cast, member] } };
}
export function copyScene(film: Film, id: string): { film: Film; id: string } {
  const at = film.scenes.findIndex((s) => s.id === id);
  const next = newId();
  const scenes = [...film.scenes];
  scenes.splice(at + 1, 0, { ...structuredClone(film.scenes[at]!), id: next });
  return { id: next, film: { ...film, scenes } };
}
export const removeScene = (film: Film, id: string): Film => (film.scenes.length < 2 ? film : tidyCast({ ...film, scenes: film.scenes.filter((s) => s.id !== id) }));

export const secondsOf = (film: Film, voices: Readonly<Record<string, Voice>>): number => {
  const times = timeFilm(film, voices);
  const last = times[times.length - 1];
  return last ? last.start + last.seconds : 0;
};
