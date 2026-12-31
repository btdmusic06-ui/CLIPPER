import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { OutputSpec } from '../effects/types';
import { jetParts, loft, wing } from './hardSurface';
import { DEFAULT_SCENE, DURATION, sceneFrames, sceneKey, shotLength, switchOnTime, TECHNIQUES, type SceneSettings } from './settings';

const bounds = (geometry: BufferGeometry): Box3 => {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
};
const output: OutputSpec = { aspect: '16:9', quality: '1080p', fps: 30 };

describe('hard-surface modeling', () => {
  it('stretches a skin over cross-sections', () => {
    const box = bounds(loft([[0, 1, 0.5, 0.25, 0, 2], [4, 1, 0.5, 0.25, 0, 2]], 32, 3));
    expect([box.min.z, box.max.z]).toEqual([0, 4]);
    expect([box.min.x, box.max.x, box.min.y, box.max.y].map((v) => Number(v.toFixed(3)))).toEqual([2, 4, -0.25, 0.5]);
    expect(() => loft([[0, 1, 1, 1, 0, 2]])).toThrow('two sections');
  });

  it('tapers a wing toward its tip and refuses one without span', () => {
    const { position } = wing([0, 0, 0, 4], [5, 0, 1, 2], 0.2).attributes;
    const thick = (from: number, to: number): number => {
      let most = 0;
      for (let i = 0; i < position!.count; i += 1) if (position!.getX(i) >= from && position!.getX(i) <= to) most = Math.max(most, Math.abs(position!.getY(i)));
      return most;
    };
    expect(thick(4.9, 5)).toBeLessThan(thick(0, 0.1) / 2);
    expect(() => wing([1, 1, 0, 4], [1, 1, 1, 2], 0.2)).toThrow('span');
  });

  it('builds a whole, symmetrical jet', () => {
    const parts = jetParts();
    const whole = new Box3();
    for (const { name, geometry } of parts) {
      const { position, normal, uv } = geometry.attributes;
      expect(position!.count, name).toBeGreaterThan(50);
      for (const attribute of [position!, normal!, uv!]) expect(Array.from(attribute.array).every(Number.isFinite), name).toBe(true);
      whole.union(bounds(geometry));
    }
    expect(whole.max.z - whole.min.z).toBeCloseTo(17.8, 0);
    expect(whole.max.x + whole.min.x).toBeCloseTo(0, 5);
    expect(parts.filter(({ name }) => name.startsWith('left')).length).toBe(parts.filter(({ name }) => name.startsWith('right')).length);
  });
});

describe('scene settings', () => {
  it('adds techniques in order and finishes with time to spare', () => {
    const buildUp: SceneSettings = { ...DEFAULT_SCENE, buildUp: true, techniques: { ...DEFAULT_SCENE.techniques, haze: false } };
    const times = TECHNIQUES.map(({ id }) => switchOnTime(buildUp, id)).filter(Number.isFinite);
    expect(times).toHaveLength(6);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(0);
    expect(times.at(-1)).toBeLessThan(DEFAULT_SCENE.duration * 0.8);
    expect(switchOnTime(buildUp, 'haze')).toBe(Infinity);
    expect(switchOnTime(DEFAULT_SCENE, 'model')).toBe(0);
  });

  it('gives short videos at least two Auto camera angles', () => {
    for (let duration = DURATION.min; duration <= DURATION.max; duration += 1) expect(duration / shotLength(duration)).toBeGreaterThan(1.4);
  });

  it('stays inside the longest render the app accepts', () => {
    expect(sceneFrames(DURATION.max, 60)).toBeLessThanOrEqual(1200);
  });

  it('reuses a video only for exactly the same settings', () => {
    expect(sceneKey({ ...DEFAULT_SCENE }, output)).toBe(sceneKey(DEFAULT_SCENE, output));
    expect(sceneKey({ ...DEFAULT_SCENE, accent: '#ff0000' }, output)).not.toBe(sceneKey(DEFAULT_SCENE, output));
    expect(sceneKey(DEFAULT_SCENE, { ...output, fps: 60 })).not.toBe(sceneKey(DEFAULT_SCENE, output));
    expect(sceneKey(DEFAULT_SCENE, output)).toMatch(/^[a-z0-9]{4,20}$/);
  });
});
