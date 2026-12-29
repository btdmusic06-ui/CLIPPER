import { describe, expect, it } from 'vitest';
import { findGuides, GUIDES } from './studioGuides';

describe('bundled desktop guides', () => {
  it('lists every guide in its own center and gives each a unique, stable ID', () => {
    const ids = [...GUIDES.learning, ...GUIDES.help].map(g => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const center of ['learning', 'help'] as const) {
      expect(findGuides(center, '   ')).toEqual(GUIDES[center]);
      expect(GUIDES[center].every(g => g.steps.length >= 2 && g.tip.length > 10)).toBe(true);
    }
  });
  it('searches keywords, steps and titles without changing the catalog', () => {
    expect(findGuides('help', ' CUDA   Model ').map(g => g.id)).toEqual(['render']);
    expect(findGuides('help', 'TikTok unavailable').map(g => g.id)).toContain('socials');
    expect(findGuides('learning', 'hook payoff').map(g => g.id)).toEqual(['stickman']);
    expect(findGuides('help', 'xxyyzz')).toEqual([]);
  });
});
