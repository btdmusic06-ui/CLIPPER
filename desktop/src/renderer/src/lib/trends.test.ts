import { describe, expect, it } from 'vitest';
import { compactNumber, liftLabel, planText } from './trends';

describe('trend research helpers', () => {
  it('shortens view counts', () => {
    expect(compactNumber(950)).toBe('950');
    expect(compactNumber(1234)).toBe('1.2K');
    expect(compactNumber(349913)).toBe('350K');
    expect(compactNumber(3_500_000)).toBe('3.5M');
    expect(compactNumber(2_100_000_000)).toBe('2.1B');
    expect(compactNumber(null)).toBe('–');
  });

  it('describes how a title style compares with the middle video', () => {
    expect(liftLabel(2.29)).toBe('2.3× the middle');
    expect(liftLabel(1.0)).toBe('about the middle');
    expect(liftLabel(0.16)).toBe('0.2× the middle');
    expect(liftLabel(null)).toBe('views unknown');
  });

  it('writes the plan as plain text', () => {
    const text = planText({
      topic: 'home workouts',
      hashtags: ['#homeworkout', '#hiit'],
      plan: [
        { day: 1, title: '10-minute HIIT', format: 'short', note: 'Keep the intro short.' },
        { day: 2, title: 'Walking workout', format: 'long', note: '' },
      ],
    });
    expect(text).toBe('7-day plan: home workouts\n\nDay 1 (short): 10-minute HIIT\n  Keep the intro short.\nDay 2 (long): Walking workout\n\n#homeworkout #hiit');
  });
});
