import { describe, expect, it } from 'vitest';
import { EFFECTS, KINDS, NEW_EFFECT_IDS, searchEffects } from './catalog';
import { fileKey } from './exporter';
import { readLibrary, savedEffects } from './library';
import { buildLut, cubeFile, gradeColor, LUT_SIZE } from './looks';
import { frameCount, framePosition } from './render';
import { OVERLAY_SHADERS, TRANSITION_SHADERS } from './shaders';
import { isLoopingSound, makeSound, SAMPLE_RATE, SOUND_ENGINES, wavFile } from './sounds';
import { TITLE_ENGINES } from './titles';
import { num, outputSize, type OutputSpec } from './types';

const engines: Record<string, readonly string[]> = {
  transitions: Object.keys(TRANSITION_SHADERS),
  overlays: Object.keys(OVERLAY_SHADERS),
  looks: ['grade'],
  sounds: SOUND_ENGINES,
  titles: TITLE_ENGINES,
};

describe('effect catalogue', () => {
  it('has over 100 effects, each complete and with its own id', () => {
    expect(EFFECTS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(EFFECTS.map((effect) => effect.id)).size).toBe(EFFECTS.length);
    expect(new Set(EFFECTS.map((effect) => effect.name)).size).toBe(EFFECTS.length);
    for (const effect of EFFECTS) {
      expect(engines[effect.kind], effect.id).toContain(effect.engine);
      for (const param of effect.params) {
        const value = effect.defaults[param.key];
        if (param.type === 'range') {
          expect(value, `${effect.id} ${param.key}`).toBeGreaterThanOrEqual(param.min!);
          expect(value, `${effect.id} ${param.key}`).toBeLessThanOrEqual(param.max!);
        }
        if (param.type === 'color') expect(value, `${effect.id} ${param.key}`).toMatch(/^#[0-9a-f]{6}$/);
        if (param.type === 'choice') expect(param.options, effect.id).toContain(value);
      }
    }
  });

  it('has a distinct 40-effect original expansion in all five shelves', () => {
    const expected = { transitions: 53, overlays: 49, looks: 38, sounds: 41, titles: 33 };
    const newCounts = { transitions: 9, overlays: 7, looks: 8, sounds: 8, titles: 8 };
    expect(NEW_EFFECT_IDS.size).toBe(40);
    for (const { id } of KINDS) {
      expect(EFFECTS.filter(effect => effect.kind === id)).toHaveLength(expected[id]);
      expect(EFFECTS.filter(effect => effect.kind === id && NEW_EFFECT_IDS.has(effect.id))).toHaveLength(newCounts[id]);
    }
    const pack = EFFECTS.filter(effect => NEW_EFFECT_IDS.has(effect.id));
    expect(new Set(pack.map(effect => effect.id)).size).toBe(pack.length);
    expect(searchEffects(pack, 'paper').map(effect => effect.name)).toContain('Ripped Paper');
    expect(searchEffects(pack, 'prism').map(effect => effect.name)).toContain('Prism Reflections');
  });

  it('uses every program it ships', () => {
    for (const { id } of KINDS) {
      const used = new Set(EFFECTS.filter((effect) => effect.kind === id).map((effect) => effect.engine));
      expect([...engines[id]!].filter((engine) => !used.has(engine)), id).toEqual([]);
    }
  });

  it('finds effects by any mix of name, tag and kind', () => {
    expect(searchEffects(EFFECTS, 'film warm').map((effect) => effect.name)).toContain('Film Burn');
    expect(searchEffects(EFFECTS, 'SNOW')).toHaveLength(2);
    expect(searchEffects(EFFECTS, 'zzz')).toEqual([]);
  });
});

describe('looks', () => {
  const find = (name: string) => EFFECTS.find((effect) => effect.name === name)!;
  it('changes nothing at zero strength', () => {
    for (const look of EFFECTS.filter((effect) => effect.kind === 'looks')) {
      gradeColor([0.2, 0.5, 0.8], { ...look.defaults, strength: 0 }).forEach((value, i) => expect(value).toBeCloseTo([0.2, 0.5, 0.8][i]!, 6));
    }
  });
  it('keeps greys in order, so no look turns bright areas darker than dark ones', () => {
    for (const look of EFFECTS.filter((effect) => effect.kind === 'looks')) {
      let last = -1;
      for (let i = 0; i <= 32; i += 1) {
        const [r, g, b] = gradeColor([i / 32, i / 32, i / 32], look.defaults);
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        expect(y, `${look.name} at ${i}`).toBeGreaterThanOrEqual(last - 1e-6);
        last = y;
      }
    }
  });
  it('makes black and white looks truly colorless', () => {
    const table = buildLut(find('Silver Screen').defaults, 5);
    for (let i = 0; i < table.length; i += 3) expect(Math.abs(table[i]! - table[i + 2]!)).toBeLessThan(1e-5);
  });
  it('writes a complete .cube file with red changing first', () => {
    const lines = cubeFile('Test "x"', { strength: 0 }).trim().split('\n');
    expect(lines[0]).toBe('TITLE "Test x"');
    const rows = lines.slice(4);
    expect(rows).toHaveLength(LUT_SIZE ** 3);
    expect(rows[1]).toBe('0.031250 0.000000 0.000000');
    expect(rows[LUT_SIZE]).toBe('0.000000 0.031250 0.000000');
  });
});

describe('sounds', () => {
  const sounds = EFFECTS.filter((effect) => effect.kind === 'sounds');
  it.each(sounds.map((effect) => [effect.name, effect] as const))('%s is audible, clean and the right length', (_name, effect) => {
    const sound = makeSound(effect.engine, effect.defaults);
    expect(sound.left.length).toBe(Math.round(num(effect.defaults, 'duration') * SAMPLE_RATE));
    let peak = 0;
    let bad = 0;
    let sum = 0;
    let energy = 0;
    for (const channel of [sound.left, sound.right]) {
      for (const value of channel) {
        if (!Number.isFinite(value)) bad += 1;
        peak = Math.max(peak, Math.abs(value));
        sum += value;
        energy += value * value;
      }
    }
    expect(bad).toBe(0);
    expect(peak).toBeCloseTo(10 ** (-3 / 20) * num(effect.defaults, 'level', 1), 2);
    // Almost no constant offset, which would click when the sound starts and stops.
    expect(Math.abs(sum / (2 * sound.left.length))).toBeLessThan(0.02);
    expect(Math.sqrt(energy / (2 * sound.left.length))).toBeGreaterThan(0.004);
    const last = Math.abs(sound.left.at(-1)!);
    if (isLoopingSound(effect.engine)) {
      let step = 0;
      for (let i = 1; i < sound.left.length; i += 1) step = Math.max(step, Math.abs(sound.left[i]! - sound.left[i - 1]!));
      expect(Math.abs(sound.left[0]! - sound.left.at(-1)!)).toBeLessThanOrEqual(step);
    } else expect(last).toBeLessThan(0.01);
  });
  it('makes the same file from the same settings', () => {
    const effect = sounds.find((item) => item.name === 'Data Glitch')!;
    const first = wavFile(makeSound(effect.engine, effect.defaults));
    expect(Buffer.from(first).equals(Buffer.from(wavFile(makeSound(effect.engine, effect.defaults))))).toBe(true);
    expect(Buffer.from(first.subarray(0, 4)).toString()).toBe('RIFF');
    expect(new DataView(first.buffer).getUint32(4, true)).toBe(first.length - 8);
  });
});

describe('output and saved versions', () => {
  const output: OutputSpec = { aspect: '9:16', quality: '1080p', fps: 30 };
  it('has even sizes for every shape', () => {
    for (const aspect of ['9:16', '16:9', '1:1', '4:5'] as const) {
      for (const quality of ['1080p', '4K'] as const) {
        const { width, height } = outputSize({ aspect, quality });
        expect([width % 2, height % 2, Math.max(width, height) <= 4096]).toEqual([0, 0, true]);
      }
    }
  });
  it('reaches both ends of a transition but not of a loop', () => {
    const [transition] = EFFECTS;
    const overlay = EFFECTS.find((effect) => effect.kind === 'overlays')!;
    const frames = frameCount({ duration: 1 }, 30);
    expect([framePosition(transition!, 0, frames), framePosition(transition!, frames - 1, frames)]).toEqual([0, 1]);
    expect(framePosition(overlay, frames - 1, frames)).toBeCloseTo(29 / 30);
  });
  it('gives every setting its own file, and shape only matters for video', () => {
    const [effect] = EFFECTS;
    const look = EFFECTS.find((item) => item.kind === 'looks')!;
    const key = fileKey(effect!, effect!.defaults, output);
    expect(key).toMatch(/^[a-z0-9]{4,20}$/);
    expect(fileKey(effect!, { ...effect!.defaults, soft: 0.06 }, output)).not.toBe(key);
    expect(fileKey(effect!, effect!.defaults, { ...output, fps: 60 })).not.toBe(key);
    expect(fileKey(look, look.defaults, { ...output, fps: 60 })).toBe(fileKey(look, look.defaults, output));
    expect(new Set(EFFECTS.map((item) => fileKey(item, item.defaults, output))).size).toBe(EFFECTS.length);
  });
  it('survives damaged or outdated saved data', () => {
    expect(readLibrary('{oops')).toEqual({ favorites: [], saved: [] });
    expect(readLibrary('null')).toEqual({ favorites: [], saved: [] });
    const library = readLibrary(JSON.stringify({
      favorites: ['a', 4],
      saved: [
        { id: 'saved/1', name: 'Mine', base: EFFECTS[0]!.id, params: { soft: 0.4, color1: 7, junk: 1 } },
        { id: 'saved/2', name: 'Gone', base: 'transitions/removed', params: {} },
        null,
      ],
    }));
    expect(library.favorites).toEqual(['a']);
    const [mine, ...rest] = savedEffects(library);
    expect(rest).toEqual([]);
    expect(mine!.defaults).toMatchObject({ soft: 0.4, color1: EFFECTS[0]!.defaults.color1 });
    expect(mine!.defaults).not.toHaveProperty('junk');
  });
});
