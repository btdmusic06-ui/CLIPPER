import { describe, expect, it } from 'vitest';
import { frameShape, previewWords, templateStyle } from './templates';
import type { Clip, GalleryItem } from './types';

const item = (preset: Record<string, unknown>): GalleryItem => ({ id: 't', title: 'T', preset });
const clip = (texts: string[]): Clip => ({ start: 0, end: 5, words: texts.map((text, i) => ({ text, start: i, end: i + 1 })) });

describe('clip templates', () => {
  it('uses the template caption look, falling back to karaoke', () => {
    expect(templateStyle(item({ caption_style: 'neon-glow' }))).toBe('neon-glow');
    expect(templateStyle(item({ caption_style: 'retro-vhs' }))).toBe('retro-vhs');
    expect(templateStyle(item({ caption_style: 'made-up' }))).toBe('karaoke');
    expect(templateStyle(item({}))).toBe('karaoke');
  });

  it("previews on the clip's own first words, without punctuation", () => {
    expect(previewWords(clip(['So,', 'here’s', 'the', 'thing.', 'Really']))).toEqual(['So', 'here’s', 'the', 'thing']);
    expect(previewWords(clip(['...', 'Hi']))).toEqual(['STOP', 'SCROLLING', 'RIGHT', 'NOW']);
    expect(previewWords(null)).toEqual(['STOP', 'SCROLLING', 'RIGHT', 'NOW']);
  });

  it('draws each frame in its own shape', () => {
    expect(frameShape('9:16').aspect).toBe('9 / 16');
    expect(frameShape('4:5').aspect).toBe('4 / 5');
    expect(frameShape('1:1').aspect).toBe('1 / 1');
    expect(frameShape('16:9').aspect).toBe('16 / 9');
    expect(frameShape('weird').aspect).toBe('9 / 16');
  });
});
