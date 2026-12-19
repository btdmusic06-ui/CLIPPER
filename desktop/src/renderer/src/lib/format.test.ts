import { describe, expect, it } from 'vitest';
import { engineLabel, formatClock, formatDuration, isHexColor, shortId, splitSegment } from './format';

describe('format helpers', () => {
  it('formats clocks and durations from real seconds', () => {
    expect(formatClock(75.9)).toBe('1:15');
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
});
