import { CENTER, guessVoice, wordsOf, type Cut, type EventSpec, type Film, type FilmScene, type PlaceName, type Shot } from './film';
import type { LightName } from './lights';
import { figureOf, find, LIGHTS, MOODS, newId, pick, PLACES, PROPS, splitScript, TINTS, VOICES, type PlanOptions } from './plan';
import type { PropName } from './props';

const move = (from: Shot['from'], to: Shot['from'], look: Shot['look'], lookTo: Shot['look'], fov = 42): Shot => ({ from, to, look, lookTo, fov, blur: 0.15 });
/** Camera flights through each place. Neighbours differ in height, side and direction. */
const FLIGHTS: Record<PlaceName, readonly Shot[]> = {
  city: [
    move([-5.2, 1.5, 6.4], [-1.6, 1.9, 6.0], [-1.2, 1.9, -3], [2.4, 2.1, -4], 44),
    move([1.2, 0.5, 4.2], [0.4, 4.6, 8.6], [0.2, 1.8, -3], [0, 2.4, -4], 46),
    move([4.6, 0.7, 3.4], [2.6, 0.8, 2.6], [-1.5, 2.6, -4], [-2.6, 2.4, -4], 48),
    move([-2.2, 4.8, 8.4], [-0.8, 2.4, 6.4], [0.6, 2.2, -4], [0.6, 1.8, -4], 42),
  ],
  meadow: [
    move([-4.8, 1.3, 7.2], [-1.2, 1.7, 6.4], [0.4, 1.5, -6], [2.2, 1.7, -8], 44),
    move([1.6, 0.5, 4.6], [0.6, 4.2, 9.4], [0, 1.4, -6], [0, 1.6, -8], 46),
    move([4.6, 1.0, 5.4], [1.8, 1.4, 5.0], [-2.4, 1.8, -8], [-1.2, 1.9, -9], 46),
    move([-1.6, 5.2, 10.4], [-0.4, 2.0, 7.0], [0.4, 1.0, -6], [0.6, 1.6, -8], 42),
  ],
  canyon: [
    move([-3.4, 3.6, 19], [-0.8, 2.6, 14.6], [0.4, 1.2, 0], [0.2, 1.2, -6], 46),
    move([0.4, 1.5, 10.4], [0.2, 1.6, 3.4], [0, 1.0, -8], [0.2, 1.8, -14], 50),
    move([7.8, 4.4, 9.6], [6.2, 3.2, 3.2], [-0.4, 0.6, -2], [-0.6, 0.4, -6], 46),
    move([-6.6, 2.4, 6.4], [-5.0, 4.4, 1.6], [0.6, 0.4, -4], [1.6, 1.2, -10], 46),
  ],
  engine: [
    move([-0.9, 2.1, 8.3], [-0.5, 2.05, 7.3], [0, 1.9, 0], [0, 1.9, 0], 40),
    move([-1.7, 3.7, 3.9], [-1.2, 3.5, 3.4], [-0.2, 2.95, 0], [-0.1, 2.9, 0], 42),
    move([1.6, 1.7, 5.4], [1.0, 1.6, 4.8], [0, 1.5, 0], [0, 1.4, 0], 42),
    move([1.9, 3.0, 5.6], [1.3, 2.6, 6.6], [0.2, 2.4, 0], [0.1, 2.1, 0], 42),
  ],
  studio: [],
};
/** Camera moves around objects on the plinth, for one, two or three of them. */
function around(place: PlaceName, count: number, n: number): { shot: Shot; then: Shot } {
  const [x, z] = CENTER[place];
  const far = 1 + (count - 1) * 0.3;
  const side = n % 2 ? -1 : 1;
  const at = (a: number, b: number, c: number): Shot['from'] => [x + a * far, b, z + c * far];
  const look: Shot['look'] = [x, 0.74, z];
  const shots: Shot[] = [
    { from: at(side * 1.7, 1.75, 3.9), to: at(side * 0.7, 1.45, 3.7), look, fov: 38, blur: 0.7 },
    { from: at(side * 0.5, 0.55, 3.5), to: at(side * -0.3, 0.75, 3.9), look: [x, 0.8, z], fov: 40, blur: 0.7 },
    { from: at(side * -0.4, 3.1, 3.7), to: at(side * 0.3, 1.9, 3.8), look, fov: 38, blur: 0.7 },
  ];
  const seconds: Shot[] = [
    { from: at(side * -1.0, 1.25, 3.0), to: at(side * -0.6, 1.2, 2.65), look: [x, 0.78, z], fov: 38, blur: 0.9 },
    { from: at(side * 1.4, 1.5, 3.1), to: at(side * 1.0, 1.4, 2.7), look: [x, 0.74, z], fov: 38, blur: 0.9 },
  ];
  return { shot: pick(shots, n), then: count > 1 ? shots[(n + 1) % shots.length]! : pick(seconds, n) };
}
/** What stands on the plinth when a line names nothing that can be shown. */
const STAND_IN: Partial<Record<string, PropName>> = { shock: 'gift', scared: 'moon', sad: 'cloud', angry: 'magnet', worried: 'clock', awe: 'star', joy: 'trophy', determined: 'rocket', thinking: 'bulb', smug: 'key' };
/** Objects on a plinth. The first is there when the scene opens; the others arrive on their words. */
export function heroes(place: PlaceName, names: ReadonlyArray<{ name: PropName; word: number }>): EventSpec[] {
  const [x, z] = CENTER[place];
  const size = names.length > 2 ? 0.82 : names.length > 1 ? 1.0 : 1.35;
  const gap = names.length > 2 ? 0.62 : 0.8;
  return [
    { at: 0, type: 'stand', name: 'plinth', value: names.length > 2 ? 0.86 : names.length > 1 ? 0.74 : 0.56, place: [x, 0, z] },
    ...names.map(({ name, word }, i): EventSpec => ({ at: i && word ? `w${word}-0.1` : 0.05, type: 'hero', name, value: size, place: [x + (i - (names.length - 1) / 2) * gap, 0.24 + 0.46 * size, z + (names.length > 2 && i === 1 ? 0.18 : 0)] })),
  ];
}

/** One scene without characters: objects on a plinth, or a flight through a place. */
export function freeScene(line: string, { id, index, place, light, last }: { id: string; index: number; place: PlaceName; light: LightName; last: boolean }): FilmScene {
  const words = wordsOf(line);
  const seen = new Set<PropName>();
  const named = words.flatMap((w, word) => {
    const row = find(PROPS, w);
    if (!row || seen.has(row[0])) return [];
    seen.add(row[0]);
    return [{ name: row[0], word }];
  }).slice(0, 3);
  const figure = place === 'engine' ? null : figureOf(words);
  const mood = find(MOODS, line)?.[0] ?? '';
  // The studio is empty without an object; the other places have something to look at.
  if (!named.length && place === 'studio') named.push({ name: figure ? (figure.money ? 'coin' : 'chart') : STAND_IN[mood] ?? pick(['bulb', 'globe', 'gear', 'star'] as const, index), word: 0 });
  const showing = place !== 'engine' && named.length > 0;
  const long = guessVoice(line).seconds;
  const turnAt = Math.max(2, Math.round(words.length * 0.5), named.length > 1 ? named[named.length - 1]!.word + 2 : 0);
  const flights = FLIGHTS[place];
  const views = showing ? around(place, named.length, index) : { shot: pick(flights, index), then: pick(flights, index + 1) };
  const second = long < 2.3 || turnAt >= words.length ? null : views.then;
  const party = mood === 'joy' && /!\s*$/.test(line);
  return {
    id, line, place, light, shot: views.shot, ...(second ? { then: { at: `w${turnAt}`, shot: second } } : {}), cast: [], tint: pick(TINTS, index),
    cut: index === 0 ? 'cut' : pick<Cut>(['dissolve', 'zoom', 'dissolve', 'whip', 'cut'], index),
    ...(last ? { pause: 1.2 } : {}),
    events: [
      ...(showing ? heroes(place, named) : []),
      ...(place === 'engine' ? [{ at: 0, type: 'turn', value: 0.8 }] : []),
      ...(figure?.money && figure.value >= 100 ? [{ at: `w${figure.word}+0.2`, type: 'burst', name: 'coins', place: [CENTER[place][0], 0, CENTER[place][1] + 0.3] as const }] : party ? [{ at: `w${Math.floor(words.length / 2)}`, type: 'burst', name: 'confetti', place: [CENTER[place][0], 0, CENTER[place][1]] as const }] : []),
      ...(light === 'night' && place === 'meadow' ? [{ at: 0, type: 'fireflies', value: 0.7 }] : []),
    ],
    labels: [],
    title: figure ? { text: figure.text, at: `w${figure.word}`, y: 0.13, color: figure.money ? '#7be07b' : '#ffd23e' } : null,
  };
}

/** Turns any script into a narrated 3D film without characters: places, objects and explanations. */
export function planFreestyle(script: string, { title, aspect = '9:16', look = 'cartoon', place = 'auto', voice }: PlanOptions = {}): Film {
  // Shorter lines than a character film, because nobody acts while the narrator talks.
  const lines = splitScript(script, 13).slice(0, 40).map((l) => l.line);
  if (!lines.length) throw new Error('Write a script first.');
  const home: PlaceName = place !== 'auto' ? place : find(PLACES, lines.join(' '))?.[0] ?? 'studio';
  let now = home;
  const told = new Set<string>();
  const scenes = lines.map((line, index) => {
    let light: LightName = 'day';
    if (place === 'auto') now = find(PLACES, line)?.[0] ?? now;
    const inside = now === 'studio' || now === 'engine';
    // A mention of the night darkens that line only; nobody in the film lives through the evening.
    if (!inside) light = find(LIGHTS, line)?.[0] ?? 'day';
    const scene = freeScene(line, { id: `s${index + 1}`, index, place: now, light: inside ? 'studio' : light, last: index === lines.length - 1 && lines.length > 2 });
    if (scene.title && told.has(scene.title.text)) scene.title = null;
    else if (scene.title) told.add(scene.title.text);
    return scene;
  });
  scenes.forEach((s, i) => {
    const before = scenes[i - 1];
    if (before && before.place !== s.place) s.cut = 'iris';
    else if (before && before.light !== s.light) s.cut = 'fade';
  });
  const heading = (title ?? '').trim();
  if (heading) scenes[0]!.title = { text: heading, at: 0.15, y: 0.13, color: '#ffd23e' };
  return {
    version: 1, id: newId(), title: heading || wordsOf(lines[0]!).slice(0, 5).join(' '), aspect, look, cast: [], voice: voice ?? VOICES.bea!,
    music: home === 'canyon' || home === 'meadow' ? 'hopeful' : 'bright', captions: { style: 'pop', color: '#ffd23e' }, scenes,
  };
}
