import { describe, expect, it } from 'vitest';
import {
  CAPTION_PRESET_META,
  clipHookTitle,
  computeScoreBreakdown,
  engineLabel,
  formatClock,
  formatDuration,
  formatTimecode,
  isHexColor,
  isResolutionLocked,
  RESOLUTION_OPTIONS,
  shortId,
  splitSegment,
} from './format';

describe('format helpers', () => {
  it('formats clocks and durations from real seconds', () => {
    expect(formatClock(75.9)).toBe('1:15');
    expect(formatClock(36000.123)).toBe('10:00:00');
    expect(formatClock(43200)).toBe('12:00:00');
    expect(formatTimecode(36061.5)).toBe('10:01:01:15');
    expect(formatDuration(10, 25.5)).toBe('15.5s');
    expect(shortId('abcdef123456')).toBe('abcdef12');
  });

  it('reports honest engine labels', () => {
    expect(engineLabel({ installed: false, available: false, active: false })).toBe('unavailable');
    expect(engineLabel({ installed: true, available: false, active: false })).toBe('installed');
    expect(engineLabel({ installed: true, available: true, active: true })).toBe('active');
  });

  it('validates caption accent colors and timeline splits', () => {
    expect(isHexColor('#A855F7')).toBe(true);
    expect(isHexColor('purple')).toBe(false);
    const split = splitSegment([{ start: 0, end: 10 }], 4);
    expect(split).toEqual([
      { start: 0, end: 4 },
      { start: 4, end: 10 },
    ]);
    expect(splitSegment([{ start: 0, end: 10 }], 0.2)).toBeNull();
  });

  it('exposes all fourteen caption preset definitions', () => {
    expect(CAPTION_PRESET_META.map((p) => p.id)).toEqual([
      'karaoke',
      'pop',
      'bounce',
      'box-highlight',
      'bold',
      'clean',
      'neon-glow',
      'cinema',
      'viral-punch',
      'glass-pill',
      'editorial-serif',
      'retro-vhs',
      'brutalist',
      'underline-accent',
    ]);
  });

  it('builds hook titles from clip words with fallback and length cap', () => {
    expect(clipHookTitle({ words: [] })).toBe('Untitled clip');
    expect(clipHookTitle({
      words: ['Here', 'is', 'the', 'exact', 'hook', 'formula', 'that', 'converts', 'every', 'viewer'].map((text) => ({ text })),
    })).toBe('Here is the exact hook formula that converts every');
    const longTitle = clipHookTitle({
      words: Array.from({ length: 12 }, () => ({ text: 'supercalifragilisticexpialidocious' })),
    });
    expect(longTitle.length).toBeLessThanOrEqual(118);
  });

  it('uses a written clip title over the opening words', () => {
    const words = ['do', 'you', 'make', 'sure', 'you', 'keep', 'it', 'like', 'healthy'].map((text) => ({ text }));
    expect(clipHookTitle({ words, title: 'Why Healthy Rivalry Wins', title_source: 'ai' })).toBe('Why Healthy Rivalry Wins');
    expect(clipHookTitle({ words, title: 'My own title' })).toBe('My own title');
    // Older clips store their opening words as the title: not a real title.
    expect(clipHookTitle({ words, title: 'do you make sure you keep it…' })).toBe('do you make sure you keep it like healthy');
    expect(clipHookTitle({ words, title: '   ' })).toBe('do you make sure you keep it like healthy');
  });

  it('computes clamped deterministic virality score breakdowns', () => {
    const breakdown = computeScoreBreakdown({
      score: 91,
      rank: 95,
      hook_window: [0, 3.2],
      reasons: ['Strong opening hook', 'Clear story payoff'],
      words: Array.from({ length: 60 }, (_, i) => ({ text: `word${i}` })),
    });
    expect(breakdown).not.toBeNull();
    if (!breakdown) throw new Error('Analysed clip must retain its score');
    expect(breakdown.overall).toBe(91);
    for (const key of ['hook', 'flow', 'engagement', 'trend'] as const) {
      expect(breakdown[key]).toBeGreaterThanOrEqual(0);
      expect(breakdown[key]).toBeLessThanOrEqual(99);
    }
    const capped = computeScoreBreakdown({ score: 150 });
    expect(capped?.overall).toBe(99);
  });

  it('does not fabricate engagement scores for deterministic Creative exports', () => {
    expect(computeScoreBreakdown({ scoring_mode: 'creative_photo_video', words: [] })).toBeNull();
    expect(computeScoreBreakdown({ scoring_mode: 'creative_photo_video', score: 95 })).toBeNull();
    expect(computeScoreBreakdown({ scoring_mode: 'manual_import', words: [] })).toBeNull();
    expect(computeScoreBreakdown({ scoring_mode: 'manual_import', score: 95 })).toBeNull();
    expect(computeScoreBreakdown({ scoring_mode: 'heuristic', score: 78 })?.overall).toBe(78);
  });

  it('gates 1080p, 1440p, and 4K resolutions according to account entitlements', () => {
    expect(RESOLUTION_OPTIONS.map((o) => o.id)).toEqual(['720p', '1080p', '1440p', '4k']);
    const free = { entitlements: { max_resolution: '720p' as const, enforced: true } };
    const starter = { entitlements: { max_resolution: '1080p' as const, enforced: true } };
    const pro = { entitlements: { max_resolution: '4k' as const, enforced: true } };
    const business = { entitlements: { max_resolution: '4k' as const, enforced: true } };
    const unenforced = { entitlements: { max_resolution: '720p' as const, enforced: false } };

    expect(isResolutionLocked('720p', free)).toEqual({ locked: false, requiredPlan: null });
    expect(isResolutionLocked('1080p', free)).toEqual({ locked: true, requiredPlan: 'starter' });
    expect(isResolutionLocked('1440p', free)).toEqual({ locked: true, requiredPlan: 'pro' });
    expect(isResolutionLocked('4k', free)).toEqual({ locked: true, requiredPlan: 'pro' });

    expect(isResolutionLocked('1080p', starter)).toEqual({ locked: false, requiredPlan: null });
    expect(isResolutionLocked('1440p', starter)).toEqual({ locked: true, requiredPlan: 'pro' });
    expect(isResolutionLocked('4k', starter)).toEqual({ locked: true, requiredPlan: 'pro' });

    expect(isResolutionLocked('1440p', pro)).toEqual({ locked: false, requiredPlan: null });
    expect(isResolutionLocked('4k', pro)).toEqual({ locked: false, requiredPlan: null });
    expect(isResolutionLocked('4k', business)).toEqual({ locked: false, requiredPlan: null });

    expect(isResolutionLocked('4k', unenforced)).toEqual({ locked: false, requiredPlan: null });
    expect(isResolutionLocked('4k', null)).toEqual({ locked: false, requiredPlan: null });
  });
});
