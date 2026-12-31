import { CENTER, guessVoice, wordsOf, type Cut, type EventSpec, type Film, type FilmScene, type LabelSpec, type Look, type PlaceName, type Shot } from './film';
import type { LightName } from './lights';
import { chooseHomePlace, CINEMA_TINTS, figureOf, find, has, LIGHTS, MOODS, newId, pick, PLACES, PROPS, splitScript, TINTS, VOICES, type PlanOptions } from './plan';
import type { PropName } from './props';

const move = (from: Shot['from'], to: Shot['from'], look: Shot['look'], lookTo: Shot['look'], fov = 42, fovTo = fov - 2): Shot => ({ from, to, look, lookTo, fov, fovTo, blur: 0.28 });
/** Camera flights through each place. Neighbours differ in height, side and direction. */
const FLIGHTS: Record<PlaceName, readonly Shot[]> = {
  city: [
    move([-5.2, 1.5, 6.4], [-1.6, 1.9, 6.0], [-1.2, 1.9, -3], [2.4, 2.1, -4], 44, 41),
    move([1.2, 0.5, 4.2], [0.4, 4.6, 8.6], [0.2, 1.8, -3], [0, 2.4, -4], 46, 43),
    move([4.6, 0.7, 3.4], [2.6, 0.8, 2.6], [-1.5, 2.6, -4], [-2.6, 2.4, -4], 48, 44),
    move([-2.2, 4.8, 8.4], [-0.8, 2.4, 6.4], [0.6, 2.2, -4], [0.6, 1.8, -4], 42, 39),
  ],
  meadow: [
    move([-4.8, 1.3, 7.2], [-1.2, 1.7, 6.4], [0.4, 1.5, -6], [2.2, 1.7, -8], 44, 41),
    move([1.6, 0.5, 4.6], [0.6, 4.2, 9.4], [0, 1.4, -6], [0, 1.6, -8], 46, 42),
    move([4.6, 1.0, 5.4], [1.8, 1.4, 5.0], [-2.4, 1.8, -8], [-1.2, 1.9, -9], 46, 43),
    move([-1.6, 5.2, 10.4], [-0.4, 2.0, 7.0], [0.4, 1.0, -6], [0.6, 1.6, -8], 42, 39),
  ],
  canyon: [
    move([-3.4, 3.6, 19], [-0.8, 2.6, 14.6], [0.4, 1.2, 0], [0.2, 1.2, -6], 46, 42),
    move([0.4, 1.5, 10.4], [0.2, 1.6, 3.4], [0, 1.0, -8], [0.2, 1.8, -14], 50, 46),
    move([7.8, 4.4, 9.6], [6.2, 3.2, 3.2], [-0.4, 0.6, -2], [-0.6, 0.4, -6], 46, 43),
    move([-6.6, 2.4, 6.4], [-5.0, 4.4, 1.6], [0.6, 0.4, -4], [1.6, 1.2, -10], 46, 43),
  ],
  engine: [
    move([-0.9, 2.1, 8.3], [-0.5, 2.05, 7.3], [0, 1.9, 0], [0, 1.9, 0], 40, 38),
    move([-1.7, 3.7, 3.9], [-1.2, 3.5, 3.4], [-0.2, 2.95, 0], [-0.1, 2.9, 0], 42, 39),
    move([1.6, 1.7, 5.4], [1.0, 1.6, 4.8], [0, 1.5, 0], [0, 1.4, 0], 42, 39),
    move([1.9, 3.0, 5.6], [1.3, 2.6, 6.6], [0.2, 2.4, 0], [0.1, 2.1, 0], 42, 40),
  ],
  studio: [],
};
/** Camera moves around objects on the plinth, for one, two or three of them, with shallow cinema DoF. */
function around(place: PlaceName, count: number, n: number): { shot: Shot; then: Shot } {
  const [x, z] = CENTER[place];
  const far = 1 + (count - 1) * 0.3;
  const side = n % 2 ? -1 : 1;
  const at = (a: number, b: number, c: number): Shot['from'] => [x + a * far, b, z + c * far];
  const look: Shot['look'] = [x, 0.78, z];
  const shots: Shot[] = [
    { from: at(side * 1.65, 1.68, 3.8), to: at(side * 0.65, 1.4, 3.45), look, fov: 38, fovTo: 35, blur: 0.74 },
    { from: at(side * 0.55, 0.52, 3.45), to: at(side * -0.35, 0.78, 3.75), look: [x, 0.84, z], fov: 40, fovTo: 37, blur: 0.74 },
    { from: at(side * -0.45, 2.9, 3.6), to: at(side * 0.32, 1.82, 3.55), look, fov: 38, fovTo: 35, blur: 0.76 },
  ];
  const seconds: Shot[] = [
    { from: at(side * -0.95, 1.24, 2.92), to: at(side * -0.58, 1.18, 2.55), look: [x, 0.8, z], fov: 37, fovTo: 34, blur: 0.9 },
    { from: at(side * 1.35, 1.48, 3.0), to: at(side * 0.95, 1.38, 2.62), look: [x, 0.78, z], fov: 37, fovTo: 34, blur: 0.9 },
  ];
  return { shot: pick(shots, n), then: count > 1 ? shots[(n + 1) % shots.length]! : pick(seconds, n) };
}
/** What stands on the plinth when a line names nothing that can be shown. */
const STAND_IN: Partial<Record<string, PropName>> = { shock: 'gift', scared: 'moon', sad: 'cloud', angry: 'magnet', worried: 'clock', awe: 'star', joy: 'trophy', determined: 'rocket', thinking: 'bulb', smug: 'key' };
const PROP_LABELS: Partial<Record<PropName, string>> = {
  panel: 'Solar panel', battery: 'Battery', rocket: 'Rocket', globe: 'Earth', bulb: 'Clean energy',
  laptop: 'Workspace', headphones: 'Audio', coin: 'Savings', clock: 'Timing', gear: 'Mechanism',
  phone: 'Mobile', chart: 'Growth', house: 'Home', sun: 'Sunlight', plant: 'Growth',
};
/** Objects on a plinth. The first is there when the scene opens; the others arrive on their words. */
export function heroes(place: PlaceName, names: ReadonlyArray<{ name: PropName; word: number }>): EventSpec[] {
  const [x, z] = CENTER[place];
  const size = names.length > 2 ? 0.82 : names.length > 1 ? 1.0 : 1.22;
  const gap = names.length > 2 ? 0.62 : 0.8;
  return [
    { at: 0, type: 'stand', name: 'plinth', value: names.length > 2 ? 0.86 : names.length > 1 ? 0.74 : 0.56, place: [x, 0, z] },
    ...names.map(({ name, word }, i): EventSpec => ({ at: i && word ? `w${word}-0.1` : 0.05, type: 'hero', name, value: size, place: [x + (i - (names.length - 1) / 2) * gap, 0.24 + 0.46 * size, z + (names.length > 2 && i === 1 ? 0.18 : 0)] })),
  ];
}

/** One scene without characters: objects on a plinth, or a flight through a place. */
export function freeScene(line: string, { id, index, place, light, last, look = 'cinema' }: { id: string; index: number; place: PlaceName; light: LightName; last: boolean; look?: Look }): FilmScene {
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
  const second = long < 2.1 || turnAt >= words.length ? null : views.then;
  const party = mood === 'joy' && /!\s*$/.test(line);
  const tints = look === 'cinema' || look === 'stickman' ? CINEMA_TINTS : TINTS;
  const firstProp = named[0];
  const labels: LabelSpec[] = showing && firstProp && PROP_LABELS[firstProp.name] && !figure
    ? [{ text: PROP_LABELS[firstProp.name]!, on: firstProp.name, at: `w${Math.min(firstProp.word + 1, Math.max(0, words.length - 1))}`, color: look === 'cinema' ? '#f5c451' : '#ffd23e', side: index % 2 ? 'left' : 'right' }]
    : [];

  return {
    id, line, place, light, shot: views.shot, ...(second ? { then: { at: `w${turnAt}`, shot: second } } : {}), cast: [], tint: pick(tints, index),
    cut: index === 0 ? 'cut' : pick<Cut>(['dissolve', 'zoom', 'dissolve', 'whip', 'cut'], index),
    ...(index === 0 ? { lead: 0.28 } : {}),
    ...(last ? { pause: 1.1 } : {}),
    events: [
      ...(showing ? heroes(place, named) : []),
      ...(place === 'engine' ? [{ at: 0, type: 'turn', value: 0.8 }] : []),
      ...(figure?.money && figure.value >= 100 ? [{ at: `w${figure.word}+0.2`, type: 'burst', name: 'coins', place: [CENTER[place][0], 0, CENTER[place][1] + 0.3] as const }] : party ? [{ at: `w${Math.floor(words.length / 2)}`, type: 'burst', name: 'confetti', place: [CENTER[place][0], 0, CENTER[place][1]] as const }] : []),
      ...((light === 'night' || light === 'dramatic') && (place === 'meadow' || place === 'canyon') ? [{ at: 0, type: 'fireflies', value: 0.7 }] : []),
    ],
    labels,
    title: figure ? { text: figure.text, at: `w${figure.word}`, y: 0.13, color: figure.money ? '#7be07b' : '#f5c451' } : null,
  };
}

/** Turns any script into a narrated 3D film without characters: places, objects and explanations. */
export function planFreestyle(script: string, { title, aspect = '9:16', look = 'cinema', place = 'auto', light: fixedLight = 'auto', voice }: PlanOptions = {}): Film {
  // Shorter lines than a character film, because nobody acts while the narrator talks.
  const lines = splitScript(script, 13).slice(0, 40).map((l) => l.line);
  if (!lines.length) throw new Error('Write a script first.');
  const whole = lines.join(' ');
  const home: PlaceName = place !== 'auto' ? place : chooseHomePlace(whole, false);
  let now = home;
  const told = new Set<string>();
  const defaultOutdoorLight: LightName = home === 'canyon' ? 'sunset' : look === 'cinema' ? 'golden' : 'day';
  const scenes = lines.map((line, index) => {
    let light: LightName = fixedLight !== 'auto' ? fixedLight : defaultOutdoorLight;
    if (place === 'auto') now = find(PLACES, line)?.[0] ?? now;
    const inside = now === 'studio' || now === 'engine';
    if (fixedLight === 'auto') {
      if (now === 'engine') light = 'studio';
      else if (now === 'studio') light = has(line, 'dark|night|dramatic|spark|mystery') ? 'dramatic' : 'studio';
      else light = find(LIGHTS, line)?.[0] ?? defaultOutdoorLight;
    }
    const scene = freeScene(line, { id: `s${index + 1}`, index, place: now, light: inside && fixedLight === 'auto' ? light : light, last: index === lines.length - 1 && lines.length > 2, look });
    if (scene.title && told.has(scene.title.text)) scene.title = null;
    else if (scene.title) told.add(scene.title.text);
    return scene;
  });
  scenes.forEach((s, i) => {
    const before = scenes[i - 1];
    if (before && before.place !== s.place) s.cut = look === 'cinema' ? 'dissolve' : 'iris';
    else if (before && before.light !== s.light) s.cut = 'fade';
  });
  const heading = (title ?? '').trim();
  if (heading) {
    const firstWords = wordsOf(scenes[0]!.line).length;
    scenes[0]!.title = { text: heading, at: 0.15, until: firstWords > 4 ? 'w4' : 2.0, y: 0.12, color: look === 'cinema' ? '#f5c451' : '#ffd23e' };
  }
  return {
    version: 1, id: newId(), title: heading || wordsOf(lines[0]!).slice(0, 5).join(' '), aspect, look, cast: [], voice: voice ?? VOICES.bea!,
    music: home === 'canyon' || home === 'meadow' ? 'hopeful' : 'bright',
    captions: { style: look === 'cartoon' || look === 'retro' ? 'pop' : 'clean', color: look === 'cinema' ? '#f5c451' : '#ffd23e' },
    scenes,
  };
}
