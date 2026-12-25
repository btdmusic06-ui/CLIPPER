import { describe, expect, it } from 'vitest';
import { activeCaption, canonicalCaptionCues, captionRenderFingerprint as editFingerprint, confirmsRenderedCaptionCues, nextCaptionCue, readSavedCaptionCues, seedCaptionCues, validateCaptionCues } from './manualCaptions';

const clip = { start: 10, end: 18 };
describe('manual on-video captions', () => {
  it('creates timed phrases from corrected auto words, preserving source-absolute seconds', () => {
    const cues = seedCaptionCues([
      { start: 10.2, end: 10.7, text: 'Corrected' },
      { start: 10.65, end: 11.1, text: 'words' },
      { start: 13, end: 13.6, text: 'New phrase' },
    ], clip);
    expect(cues).toEqual([{ start: 10.2, end: 11.1, text: 'Corrected words' }, { start: 13, end: 13.6, text: 'New phrase' }]);
    expect(activeCaption(cues!, 10.3)?.text).toBe('Corrected words');
    expect(activeCaption(cues!, 10.199999)?.text).toBe('Corrected words'); // actual Chrome seek rounding
    expect(activeCaption(cues!, 10.19)).toBeUndefined();
    expect(activeCaption(cues!, 11.1)).toBeUndefined();
  });
  it('supports authoring from silent footage without auto words', () => {
    expect(seedCaptionCues([], clip)).toEqual([]);
    const cue = nextCaptionCue([], clip, 12);
    expect(cue).toEqual({ start: 12, end: 14, text: '' });
    expect(validateCaptionCues([cue!], clip)).toMatch(/enter some text/i);
    const valid = [{ ...cue!, text: 'My own caption' }];
    expect(validateCaptionCues(valid, clip)).toBe('');
    expect(nextCaptionCue(valid, clip, 12)).toEqual({ start: 14, end: 16, text: '' });
  });
  it('never sends overlapping, out of bounds, blank or malformed cue drafts', () => {
    expect(validateCaptionCues([{ start: 9, end: 12, text: 'bad' }], clip)).toMatch(/inside the clip/);
    expect(validateCaptionCues([{ start: 12, end: 12.01, text: 'bad' }], clip)).toMatch(/0.05s/);
    expect(validateCaptionCues([{ start: Number.NaN, end: 12, text: 'bad' }], clip)).toMatch(/valid start/);
    expect(validateCaptionCues([{ start: 10, end: 13, text: 'First' }, { start: 12, end: 14, text: 'Second' }], clip)).toMatch(/overlap/);
    expect(validateCaptionCues([{ start: 10, end: 11, text: 'x'.repeat(301) }], clip)).toMatch(/300 characters/);
    expect(nextCaptionCue([{ start: 10, end: 18, text: 'whole clip' }], clip, 12)).toBeNull();
  });
  it('sorts edits canonically without mutating the draft; restores empty or authored saved track', () => {
    const draft = [{ start: 15, end: 16, text: ' second ' }, { start: 10, end: 11, text: 'first' }];
    expect(validateCaptionCues(draft, clip)).toBe('');
    const normalized = canonicalCaptionCues(draft);
    expect(normalized.map((cue) => cue.text)).toEqual(['first', 'second']);
    expect(draft[0]!.text).toBe(' second ');
    expect(readSavedCaptionCues(draft, clip)).toEqual(normalized);
    expect(readSavedCaptionCues([], clip)).toEqual([]);
    expect(readSavedCaptionCues(null, clip)).toBeNull();
    expect(readSavedCaptionCues([{ start: '10', end: 12, text: 'bad' }], clip)).toBeNull();
  });
  it('rejects a render whose stored revision silently drops or changes the manual caption track', () => {
    const expected = [{ start: 10, end: 12, text: ' First line\r\n\r\nSecond line ' }];
    expect(confirmsRenderedCaptionCues(undefined, expected, clip)).toBe(false);
    expect(confirmsRenderedCaptionCues([], expected, clip)).toBe(false);
    expect(confirmsRenderedCaptionCues([{ start: 10, end: 12, text: 'auto text' }], expected, clip)).toBe(false);
    expect(confirmsRenderedCaptionCues([{ start: 10, end: 12, text: 'First line\nSecond line' }], expected, clip)).toBe(true);
    expect(confirmsRenderedCaptionCues([], [], clip)).toBe(true);
  });

  it('distinguishes auto, empty manual and edited cue text in the actual render fingerprint', () => {
    const auto = editFingerprint('project', 1, { body: { words: ['old'] }, assetEpoch: 0 });
    const empty = editFingerprint('project', 1, { body: { words: ['old'], caption_cues: [] }, assetEpoch: 0 });
    const first = editFingerprint('project', 1, { body: { words: ['old'], caption_cues: [{ start: 10, end: 12, text: 'New' }] }, assetEpoch: 0 });
    const changed = editFingerprint('project', 1, { body: { words: ['old'], caption_cues: [{ start: 10, end: 12, text: 'Edited' }] }, assetEpoch: 0 });
    expect(new Set([auto, empty, first, changed]).size).toBe(4);
  });
});
