import { createElement, type DependencyList, type EffectCallback } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EffectsView } from './EffectsView';

const { scrollTo, callbacks } = vi.hoisted(() => ({
  scrollTo: vi.fn(),
  callbacks: [] as EffectCallback[],
}));

// Capture the real shelf/search effect during a render without a browser canvas.
// Some browsers return a Promise from scrollTo. React accepts a destructor or
// undefined, never a Promise, when it runs the effect at mount/update.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useRef: () => ({ current: { scrollTo } }),
    useEffect: (callback: EffectCallback, dependencies?: DependencyList) => {
      if (dependencies?.[0] === 'transitions' && dependencies?.[1] === '') callbacks.push(callback);
    },
  };
});
vi.mock('../effects/drawing', () => ({ useRenderer: () => ({ renderer: null, problem: '' }) }));
vi.mock('../effects/EffectCard', () => ({ EffectCard: () => null }));
vi.mock('../effects/EffectStage', () => ({ EffectStage: () => null }));
vi.mock('../effects/FootagePanel', () => ({ FootagePanel: () => null }));
vi.mock('../effects/ExportStrip', () => ({ ExportStrip: () => null }));
vi.mock('../effects/ParamControls', () => ({ ParamControls: () => null }));

describe('Effects shelf scroll lifecycle', () => {
  beforeEach(() => {
    callbacks.length = 0;
    scrollTo.mockReset();
  });
  it.each([undefined, Promise.resolve()])('does not return scrollTo result (%s) as a cleanup', (scrollResult) => {
    scrollTo.mockReturnValue(scrollResult);
    renderToStaticMarkup(createElement(EffectsView, { projects: [], onNotify: vi.fn() }));
    expect(callbacks).toHaveLength(1);
    expect(callbacks[0]!()).toBeUndefined();
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
  });
});