import { describe, expect, it } from 'vitest';
import { CAST, cinemaMember } from './cast';
import { act, addPerson, addScene, copyScene, editScene, moveScene, moveTo, propOf, recast, removePerson, removeScene, setProp } from './edit';
import { heatAt, pistonTop, valveLift } from './engine';
import { CUP_FILM } from './cup.film';
import { ENGINE_FILM } from './engine.film';
import { FPS, guessVoice, matchWords, moment, sceneKey, timeFilm, timeScene, voiceOf, wordsOf, type Film } from './film';
import { planFreestyle } from './freestyle';
import { LANTERN } from './lantern.film';
import { hits } from './mixer';
import { writeMp4 } from './mp4';
import { fitWords, narrate, unspoken, voiceKey } from './narrate';
import { captionGroups } from './overlay';
import { figureOf, planFilm, splitScript } from './plan';
import { checkStory, differs, extremes, fixAll, newsIn, WAIT } from './review';
import { readFilm } from './read';
import { overflow, type SavedVoice } from './store';

const STORY = `Milo was happy. He saved every coin he ever found.
Then one night, the box was gone! Who would steal from Milo?
He ran across the city, past the shops and the parked cars, until he could not run any more.
And there it was: his sister had used it to buy him a birthday gift.`;
const keys = (film: Film): Promise<string[]> => Promise.all(timeFilm(film, {}).map((t, i) => sceneKey(film, i, t, '1080x1920')));
const changed = async (a: Film, b: Film): Promise<string[]> => {
  const before = new Set(await keys(a));
  return (await keys(b)).flatMap((k, i) => (before.has(k) ? [] : [b.scenes[i]!.id]));
};

describe('timing', () => {
  it('starts scenes on whole frames, one after another', () => {
    const times = timeFilm(LANTERN, {});
    times.forEach((t, i) => {
      expect(Number.isInteger(Math.round(t.start * FPS * 1e6) / 1e6)).toBe(true);
      if (i) expect(t.start).toBeCloseTo(times[i - 1]!.start + times[i - 1]!.seconds, 9);
    });
  });
  it('finds words and the end', () => {
    const t = timeScene(LANTERN.scenes[0]!, { seconds: 2, words: [{ text: 'a', start: 0, end: 0.4 }, { text: 'b', start: 1, end: 1.4 }] });
    expect(moment('w1', t, 0)).toBeCloseTo(1 + t.lead);
    expect(moment('w1-0.25', t, 0)).toBeCloseTo(0.75 + t.lead);
    expect(moment('w99', t, 0)).toBeCloseTo(1 + t.lead);
    expect(moment('end-0.5', t, 0)).toBeCloseTo(t.seconds - 0.5);
    expect(moment('nonsense', t, 7)).toBe(7);
  });
  it('keeps the script’s spelling when the voice counts words differently', () => {
    const heard = [{ text: 'It', start: 0, end: 0.2 }, { text: 'cost', start: 0.2, end: 0.5 }, { text: 'forty', start: 0.5, end: 0.9 }, { text: 'dollars', start: 0.9, end: 1.4 }];
    expect(matchWords('It cost $40.', heard).map((w) => w.text)).toEqual(['It', 'cost', '$40.']);
    const out = matchWords('It cost $40.', heard);
    out.forEach((w, i) => expect(w.end > w.start && (!i || w.start >= out[i - 1]!.start)).toBe(true));
  });
  it('shows every word in exactly one caption', () => {
    for (const film of [LANTERN, ENGINE_FILM]) for (const [i, t] of timeFilm(film, {}).entries()) {
      expect(captionGroups(t.words, t.seconds).flatMap((g) => g.words.map((w) => w.text))).toEqual(wordsOf(film.scenes[i]!.line));
    }
  });
});

describe('captions', () => {
  it('leaves no short word on its own in a longer phrase', () => {
    for (const line of ['And make it at home the rest of the week.', 'So I made one rule.', 'It goes in a jar every morning before I can spend it.', 'That is only five dollars.']) {
      const { words, seconds } = guessVoice(line);
      const cards = captionGroups(words, seconds).map((g) => g.words.map((w) => w.text));
      expect(Math.min(...cards.map((c) => c.length)), JSON.stringify(cards)).toBeGreaterThan(1);
    }
  });
});

describe('planner', () => {
  it('keeps people on their own side for the whole conversation', () => {
    const film = planFilm('Bea: Hello there.\nOtto: Good morning.\nBea: Nice weather.\nOtto: It really is.');
    for (const id of ['bea', 'otto']) expect(new Set(film.scenes.map((s) => Math.sign(s.cast.find((c) => c.id === id)!.at[0]))).size).toBe(1);
  });
  it('shows the first object that is mentioned', () => {
    expect(propOf(planFilm('This cup costs me five dollars.').scenes[0]!)).toEqual({ name: 'cup', word: 1 });
  });
  it('keeps every word of the script, in order', () => {
    const said = splitScript(STORY).map((l) => l.line).join(' ');
    expect(wordsOf(said)).toEqual(wordsOf(STORY));
    expect(splitScript(STORY).every((l) => wordsOf(l.line).length <= 20)).toBe(true);
  });
  it('makes a film that its own reader accepts', () => {
    const film = planFilm(STORY, { title: 'The box' });
    expect(readFilm(JSON.parse(JSON.stringify(film)))).toEqual(JSON.parse(JSON.stringify(film)));
    expect(film.scenes[0]!.title?.text).toBe('The box');
    expect(film.scenes.some((s) => s.place === 'city')).toBe(true);
    expect(film.scenes.some((s) => propOf(s)?.name === 'gift')).toBe(true);
  });
  it('gives each speaker their own voice', () => {
    const film = planFilm('Bea: Did you hear that?\nOtto: Hear what? I was asleep.\nBea: Exactly.');
    const order = film.scenes.map((s) => s.cast.find((c) => c.speaks)!.id);
    expect(order.filter((id, i) => id !== order[i - 1])).toEqual(['bea', 'otto', 'bea']);
    expect(new Set(film.scenes.map((s) => voiceOf(film, s).id)).size).toBe(2);
    expect(film.scenes.every((s) => s.cast.length === 2)).toBe(true);
  });
  it('only uses scenes the engine can draw, whatever is typed', () => {
    for (const text of ['Hi', '...!? 😀 go', 'a '.repeat(900), 'Крыша дома', '1. Save money.\n2. Sleep more.', '<script>alert(1)</script> walk to the farm at midnight']) {
      const film = planFilm(text);
      expect(film.scenes.length).toBeLessThanOrEqual(40);
      expect(() => readFilm(JSON.parse(JSON.stringify(film)))).not.toThrow();
    }
    expect(() => planFilm('  \n ')).toThrow('Write a script first');
  });
});

describe('storyboard files', () => {
  it('opens the built-in films unchanged and accepts local voice IDs', () => {
    for (const film of [LANTERN, ENGINE_FILM, CUP_FILM]) expect(readFilm(JSON.parse(JSON.stringify(film)))).toEqual(JSON.parse(JSON.stringify(film)));
    for (const id of ['local:kokoro:am_michael', 'windows:Microsoft David Desktop', 'local:espeak']) {
      const localFilm = { ...structuredClone(LANTERN), voice: { id, rate: 0, pitch: 0 } };
      expect(readFilm(JSON.parse(JSON.stringify(localFilm))).voice.id).toBe(id);
    }
  });
  it('refuses damaged ones and drops what it does not know', () => {
    const film = (): any => JSON.parse(JSON.stringify(LANTERN));
    const breaks: Array<(f: any) => void> = [
      (f) => (f.version = 2), (f) => (f.scenes = []), (f) => (f.scenes[0].place = 'constructor'), (f) => (f.scenes[0].light = '__proto__'), (f) => (f.scenes[0].cast[0].move = 'toString'),
      (f) => (f.scenes[0].cast[0].id = 'nobody'), (f) => (f.scenes[0].pause = 1e9), (f) => (f.scenes[0].cast[0].at = [null, 0]), (f) => (f.captions.color = 'url(http://x)'), (f) => (f.scenes[1].id = f.scenes[0].id),
      (f) => (f.scenes[0].events = Array(500).fill({ at: 0, type: 'dust' })), (f) => (f.scenes[0].line = 'x'.repeat(601)), (f) => (f.scenes[0].events = [{ at: 0, type: 'prop', name: 'sword' }]),
    ];
    for (const change of breaks) {
      const f = film();
      change(f);
      expect(() => readFilm(f), String(change)).toThrow('This storyboard cannot be opened');
    }
    for (const junk of [null, 3, 'x', [], {}]) expect(() => readFilm(junk)).toThrow();
    expect(readFilm({ ...film(), extra: { onload: 'x' } })).not.toHaveProperty('extra');
  });
});

describe('targeted edits', () => {
  it('redraws only the scene that changed', async () => {
    const id = LANTERN.scenes[3]!.id;
    expect(await changed(LANTERN, editScene(LANTERN, id, { title: { text: 'NEW' } }))).toEqual([id]);
    expect(await changed(LANTERN, editScene(LANTERN, id, { look: 'retro' }))).toEqual([id]);
    expect(await changed(LANTERN, { ...LANTERN, music: 'none', title: 'Other' })).toEqual([]);
  });
  it('also redraws the scene before a new cut, because it ends differently', async () => {
    const [before, here] = [LANTERN.scenes[2]!.id, LANTERN.scenes[3]!.id];
    const cut = LANTERN.scenes[3]!.cut === 'iris' ? 'zoom' : 'iris';
    expect(await changed(LANTERN, editScene(LANTERN, here, { cut }))).toEqual([before, here]);
  });
  it('redraws everything when the captions change', async () => {
    expect((await changed(LANTERN, { ...LANTERN, captions: { style: 'box', color: '#ffffff' } })).length).toBe(LANTERN.scenes.length);
  });
  it('never changes the film it was given, and every result can be opened', () => {
    const start = planFilm(STORY);
    const copy = structuredClone(start);
    const id = start.scenes[1]!.id;
    let film = editScene(start, id, (s) => moveScene(s, 'engine'));
    film = addPerson(film, id, 'juno');
    film = recast(film, id, 'juno', 'otto');
    film = editScene(film, id, (s) => setProp(act(s, 'milo', 'cheer'), 'key', 99));
    const added = addScene(film, id, 'A new line.');
    film = copyScene(added.film, added.id).film;
    film = moveTo(film, added.id, -1);
    film = removePerson(film, id, 'milo');
    expect(film.scenes.find((s) => s.id === id)!.cast).toEqual([expect.objectContaining({ id: 'otto', speaks: true })]);
    film = removeScene(film, start.scenes[0]!.id);
    expect(() => readFilm(JSON.parse(JSON.stringify(film)))).not.toThrow();
    expect(start).toEqual(copy);
  });
  it('moves people out of actions that need the old place', () => {
    const jump = LANTERN.scenes.find((s) => s.cast.some((r) => r.cues?.some((c) => c.jump)))!;
    const moved = moveScene(jump, 'studio');
    expect(moved.cast[0]!.cues?.some((c) => c.to || c.jump) ?? false).toBe(false);
    expect(moved.light).toBe('studio');
  });
});

describe('objects in hands', () => {
  it('puts something small in the speaker’s hand and keeps it there when the person changes', () => {
    const film = planFilm('I bought a new phone today.');
    const scene = film.scenes[0]!;
    const event = scene.events!.find((e) => e.type === 'prop')!;
    expect(event.by).toBe(scene.cast[0]!.id);
    const next = recast(film, scene.id, scene.cast[0]!.id, 'juno').scenes[0]!;
    expect(next.events!.find((e) => e.type === 'prop')!.by).toBe('juno');
  });
  it('refuses a toss or a hero object the engine cannot draw', () => {
    for (const type of ['toss', 'hero', 'stand', 'fill']) {
      const film = JSON.parse(JSON.stringify(CUP_FILM));
      film.scenes[0].events = [{ at: 0, type, name: 'constructor' }];
      expect(() => readFilm(film)).toThrow('object');
    }
  });
  it('only lets people hold things in the scenes they are in', () => {
    for (const s of CUP_FILM.scenes) for (const e of s.events ?? []) if (e.by) expect(s.cast.map((c) => c.id)).toContain(e.by);
  });
});

describe('freestyle', () => {
  const SCRIPT = 'A solar panel turns sunlight into electricity. At night, a battery keeps the lights on. It saves about 1,500 dollars a year! In the city, whole streets can share the power.';
  const heroes = (s: { events?: Array<{ type: string; name?: string }> }): string[] => (s.events ?? []).filter((e) => e.type === 'hero').map((e) => e.name!);
  it('shows what the narrator names, without characters', () => {
    const film = planFreestyle(SCRIPT, { place: 'studio' });
    expect(film.cast).toEqual([]);
    expect(film.scenes.every((s) => s.cast.length === 0)).toBe(true);
    expect(heroes(film.scenes[0]!)).toEqual(['panel', 'sun', 'bulb']);
    expect(film.scenes.some((s) => heroes(s).includes('battery'))).toBe(true);
    expect(film.scenes.some((s) => s.title?.text === '$1,500')).toBe(true);
    // An empty studio is never shown.
    expect(film.scenes.every((s) => heroes(s).length > 0)).toBe(true);
  });
  it('has no quiet stretches and survives a file', () => {
    for (const text of [SCRIPT, 'Hi', '...!? 😀 go', 'a '.repeat(900), 'Крыша дома', '1. Save money.\n2. Sleep more.']) {
      const film = planFreestyle(text);
      expect(() => readFilm(JSON.parse(JSON.stringify(film)))).not.toThrow();
    }
    expect(checkStory(planFreestyle(SCRIPT), {}).notes.filter((n) => n.kind === 'wait')).toEqual([]);
    expect(() => planFreestyle(' ')).toThrow('Write a script first');
  });
  it('can be edited: swap an object, change the place, add a scene', () => {
    const film = planFreestyle(SCRIPT, { place: 'studio' });
    const first = film.scenes[0]!;
    expect(heroes(setProp(first, 'laptop', 2))).toEqual(['laptop', 'sun', 'bulb']);
    expect(propOf(setProp(first, 'laptop', 2))?.name).toBe('laptop');
    const moved = moveScene(first, 'meadow');
    expect(heroes(moved)).toEqual(['panel', 'sun', 'bulb']);
    expect(moved.light).toBe('day');
    expect(heroes(moveScene(first, 'engine'))).toEqual([]);
    const added = addScene(film, first.id, 'Headphones for the ride home.');
    expect(added.film.cast).toEqual([]);
    expect(heroes(added.film.scenes[1]!)[0]).toBe('headphones');
  });
});

describe('voices', () => {
  const speak = (calls: any[]) => async (body: any) => {
    calls.push(body);
    return body.lines.map((line: string) => ({ audio: btoa(line), words: wordsOf(line).map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 })) }));
  };
  it('records only lines that changed, grouped by voice', async () => {
    const film = planFilm('Bea: Hello there.\nOtto: Hello to you.\nBea: Goodbye now.');
    const calls: any[] = [];
    const first = await narrate(film, {}, speak(calls));
    expect(calls.length).toBe(2);
    expect(unspoken(film, first)).toEqual([]);
    const next = editScene(film, film.scenes[1]!.id, { line: 'Something else.' });
    expect(unspoken(next, first)).toEqual([1]);
    calls.length = 0;
    const second = await narrate(next, first, speak(calls));
    expect(calls.map((c) => c.lines)).toEqual([['Something else.']]);
    expect(second[film.scenes[0]!.id]).toBe(first[film.scenes[0]!.id]);
    expect(second[film.scenes[1]!.id]!.of).toBe(voiceKey(next, 1));
    const wav = await narrate(planFilm('Local voice test.'), {}, async (body) =>
      body.lines.map((line) => ({ audio: btoa(line), mime: 'audio/wav', words: [{ text: 'Local', start: 0, end: 0.3 }] })));
    expect(Object.values(wav)[0]!.audio?.type).toBe('audio/wav');
  });
  it('never replaces a person’s own recording', () => {
    const film = planFilm('One line here.');
    const own: SavedVoice = { seconds: 1, words: [], own: true, of: '' };
    expect(unspoken(film, { [film.scenes[0]!.id]: own })).toEqual([]);
  });
  it('fits words to where a recording is loud', () => {
    const rate = 8000;
    const samples = new Float32Array(rate * 4);
    const talk = (from: number, to: number): void => {
      for (let i = from * rate; i < to * rate; i += 1) samples[i] = 0.4 * Math.sin(i * 0.3);
    };
    talk(1, 2);
    talk(3, 3.5);
    const { words, seconds } = fitWords('one two three', samples, rate);
    expect(words[0]!.start).toBeCloseTo(1, 1);
    expect(words[2]!.end).toBeCloseTo(3.5, 1);
    expect(seconds).toBeCloseTo(3.62, 1);
    words.forEach((w, i) => expect(w.end > w.start && (!i || w.start >= words[i - 1]!.start)).toBe(true));
    expect(() => fitWords('hello', new Float32Array(rate), rate)).toThrow('silent');
  });
});

describe('engine', () => {
  const PI = Math.PI;
  it('opens one valve at a time, on the right stroke', () => {
    expect(valveLift('in', PI * 0.5)).toBeCloseTo(1);
    expect(valveLift('out', PI * 3.5)).toBeCloseTo(1);
    // Both are shut while the gas is squeezed and burns.
    for (let a = PI * 1.2; a < PI * 2.8; a += 0.05) expect(valveLift('in', a) + valveLift('out', a)).toBe(0);
  });
  it('is at the top at the start of intake and power, and hottest when it burns', () => {
    expect(pistonTop(0)).toBeCloseTo(pistonTop(PI * 2));
    for (let a = 0.1; a < PI * 2; a += 0.1) expect(pistonTop(a)).toBeLessThan(pistonTop(0));
    expect(heatAt(PI * 2.01)).toBeGreaterThan(0.95);
    expect(heatAt(PI * 0.5)).toBeLessThan(heatAt(PI * 1.9));
  });
});

describe('sound and files', () => {
  it('places every effect inside the film', () => {
    for (const film of [LANTERN, ENGINE_FILM]) {
      const last = timeFilm(film, {}).at(-1)!;
      const list = hits(film, {});
      expect(list.length).toBeGreaterThan(film.scenes.length / 2);
      for (const h of list) expect(h.at >= -0.6 && h.at <= last.start + last.seconds, `${h.engine} at ${h.at}`).toBe(true);
    }
  });
  it('writes an MP4 whose tables point at the right bytes', async () => {
    const chunks = Array.from({ length: 40 }, (_, i) => ({ data: new Uint8Array(20 + i).fill(i + 1), key: i % 30 === 0 }));
    const sound = Array.from({ length: 64 }, (_, i) => new Uint8Array(9).fill(200 - i));
    const blob = writeMp4({ width: 1080, height: 1920, fps: 30, config: new Uint8Array(8), chunks }, { codec: 'aac', rate: 48_000, channels: 2, config: new Uint8Array([0x11, 0x90]), chunks: sound, frame: 1024, skip: 1024, length: 64_000 });
    const data = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(data.buffer);
    const find = (name: string, from = 0): number => {
      for (let i = from; i < data.length - 4; i += 1) if ([...name].every((c, k) => data[i + k] === c.charCodeAt(0))) return i;
      return -1;
    };
    // Boxes at the top level fill the file exactly.
    let at = 0;
    const names: string[] = [];
    while (at < data.length) {
      names.push(String.fromCharCode(...data.slice(at + 4, at + 8)));
      at += view.getUint32(at);
    }
    expect([names, at]).toEqual([['ftyp', 'moov', 'mdat'], data.length]);
    const videoOffsets = find('stco');
    const audioOffsets = find('stco', videoOffsets + 4);
    expect(data[view.getUint32(videoOffsets + 12)]).toBe(1);
    expect(data[view.getUint32(audioOffsets + 12)]).toBe(200);
    expect(() => writeMp4({ width: 2, height: 2, fps: 30, config: new Uint8Array(1), chunks: [] }, null)).toThrow();
  });
  it('drops the oldest finished scenes first when space runs out', () => {
    const items = [{ key: 'new', size: 60, used: 3 }, { key: 'old', size: 50, used: 1 }, { key: 'mid', size: 40, used: 2 }];
    expect(overflow(items, 100)).toEqual(['old']);
    expect(overflow(items, 60)).toEqual(['old', 'mid']);
    expect(overflow(items, 1000)).toEqual([]);
  });
  it('has four different characters', () => {
    expect(new Set(Object.values(CAST).map((c) => `${c.hair}${c.jacket}`)).size).toBe(4);
    expect(guessVoice('').seconds).toBe(0);
  });
});

describe('film check', () => {
  const dull = (): Film => {
    const film = planFilm('This is a long and rather quiet line that keeps going without anything new to look at.\nAnd here is another one that goes on for just as long as the first one did.\nThen a third.\nThen a fourth.');
    return { ...film, scenes: film.scenes.map(({ then: _then, title: _title, events: _events, ...s }) => ({ ...s, cut: 'cut' as const, cast: s.cast.map(({ cues: _cues, ...r }) => r) })) };
  };
  it('finds quiet stretches and straight cuts, and its own fixes clear them', () => {
    const film = dull();
    const { notes, longestWait } = checkStory(film, {});
    expect(longestWait).toBeGreaterThan(WAIT);
    expect(notes.map((n) => n.kind)).toEqual(expect.arrayContaining(['wait', 'cuts']));
    let fixed = film;
    for (let i = 0; i < 4; i += 1) fixed = fixAll(fixed, checkStory(fixed, {}).notes);
    expect(checkStory(fixed, {}).notes.filter((n) => n.fix)).toEqual([]);
    expect(readFilm(JSON.parse(JSON.stringify(fixed)))).toEqual(fixed);
  });
  it('a fix changes only its own scene', async () => {
    const film = dull();
    const note = checkStory(film, {}).notes.find((n) => n.kind === 'wait')!;
    expect(await changed(film, note.fix!(film))).toEqual([note.scene]);
  });
  it('planned films and both samples have no quiet stretches', () => {
    for (const film of [planFilm(STORY), LANTERN, ENGINE_FILM, CUP_FILM]) expect(checkStory(film, {}).notes.filter((n) => n.kind === 'wait' || n.kind === 'cuts').map((n) => `${film.title} ${n.scene} ${n.text}`)).toEqual([]);
  });
  it('counts news in order and inside the scene', () => {
    timeFilm(LANTERN, {}).forEach((t, i) => {
      const news = newsIn(LANTERN.scenes[i]!, t);
      expect(news[0]).toBe(0);
      expect(news.every((n, k) => n <= t.seconds && (!k || n > news[k - 1]!))).toBe(true);
    });
  });
  it('compares pictures', () => {
    const grey = (v: number): Uint8ClampedArray => new Uint8ClampedArray(400).fill(v);
    expect(differs(grey(10), grey(10))).toBe(0);
    expect(differs(grey(10), grey(30))).toBeCloseTo(20);
    expect(extremes(grey(255)).white).toBe(1);
    expect(extremes(grey(0)).black).toBe(1);
  });
});

describe('numbers on screen', () => {
  const say = (line: string): string | undefined => figureOf(wordsOf(line))?.text;
  it('writes spoken numbers the way they look', () => {
    expect(say('Five dollars a day is over eighteen hundred dollars a year!')).toBe('$1,800');
    expect(say('It cost $40.')).toBe('$40');
    expect(say('Sales grew twenty-five percent.')).toBe('25%');
    expect(say('Two hundred and fifty people came.')).toBe('250');
    expect(say('About 1.5 million stars.')).toBe('1,500,000');
  });
  it('leaves small counts and years alone', () => {
    for (const line of ['One. Then ten. Then two.', 'It was built in 1998.', 'No numbers here.', 'Someone and none.']) expect(say(line)).toBeUndefined();
  });
});

describe('dissolves', () => {
  it('redraws a dissolve when the scene before it changes', async () => {
    const film = planFilm(STORY);
    const scenes = film.scenes.map((s, i) => ({ ...s, cut: i === 2 ? ('dissolve' as const) : ('cut' as const) }));
    const base = { ...film, scenes };
    const next = editScene(base, base.scenes[1]!.id, { light: 'dusk' });
    const key = async (f: Film): Promise<string[]> => { const t = timeFilm(f, {}); return Promise.all(t.map((x, i) => sceneKey(f, i, x, 's', t[i - 1]))); };
    const [a, b] = [await key(base), await key(next)];
    expect(b.flatMap((k, i) => (k === a[i] ? [] : [i]))).toEqual([1, 2]);
  });
});

describe('cinema director quality', () => {
  const ARBITRARY = 'Every great idea begins as a quiet spark in the dark.\nStep forward, and watch the horizon turn to gold.';
  it('plans arbitrary prompts with Cinematic 3D defaults, rich environment, lighting arc, and motion', () => {
    const film = planFilm(ARBITRARY, { title: 'Quiet Spark' });
    expect(film.look).toBe('cinema');
    expect(film.captions.style).toBe('clean');
    expect(film.cast[0]!.hairColor).not.toBe(CAST.milo!.hairColor);
    expect(film.scenes[0]!.place).not.toBe('studio');
    expect(film.scenes[0]!.light).toBe('night');
    expect(film.scenes.at(-1)!.light).toBe('golden');
    expect(film.scenes[0]!.title?.until).toBeDefined();
    expect(typeof film.scenes[0]!.shot).toBe('object');
    expect(checkStory(film, {}).notes.filter((n) => n.kind === 'wait' || n.kind === 'cuts')).toEqual([]);
    expect(readFilm(JSON.parse(JSON.stringify(film)))).toEqual(JSON.parse(JSON.stringify(film)));
  });

  it('supports Pro Stickman and Stylized 3D looks while preserving built-in approved films', () => {
    for (const look of ['cinema', 'stickman', 'cartoon', 'retro'] as const) {
      const film = planFilm(ARBITRARY, { look });
      expect(film.look).toBe(look);
      expect(() => readFilm(JSON.parse(JSON.stringify(film)))).not.toThrow();
    }
    expect(cinemaMember(CAST.milo!).hairColor).not.toBe(CAST.milo!.hairColor);
    expect(cinemaMember({ ...CAST.milo!, hairColor: '#123456' }).hairColor).toBe('#123456');
    expect(LANTERN.look).toBe('cartoon');
    expect(CUP_FILM.look).toBe('cartoon');
    expect(ENGINE_FILM.look).toBe('cartoon');
  });

  it('places arbitrary Freestyle sky/rocket prompts in living outdoor worlds with labels and lens depth', () => {
    const film = planFreestyle('A bright red rocket climbs fast above soft white clouds.\nHigh above the planet, sunlight turns into clean power.', { title: 'Skyward' });
    expect(film.look).toBe('cinema');
    expect(film.scenes[0]!.place).toBe('meadow');
    expect(film.scenes[0]!.labels?.length).toBeGreaterThan(0);
    expect(typeof film.scenes[0]!.shot === 'object' && (film.scenes[0]!.shot.blur ?? 0) > 0.5).toBe(true);
    expect(() => readFilm(JSON.parse(JSON.stringify(film)))).not.toThrow();
  });
});
