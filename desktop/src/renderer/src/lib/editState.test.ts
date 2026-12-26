import { describe, expect, it } from 'vitest';
import { deleteSegment, editFingerprint, moveSegment, setSegmentBounds, sourceAtSequenceTime, splitSource, trimSource } from './editState';
const segments = [{ start: 10, end: 12 }, { start: 5, end: 7 }];
describe('editor state', () => {
  it('fingerprints canonical object keys, but changes for every export-sensitive value', () => {
    const base = { ratio: '9:16', resolution: '1080p', audio: { mute: false }, words: ['hello'], segments, broll: ['asset-a'] };
    const f = editFingerprint('project', 1, base);
    expect(editFingerprint('project', 1, { ...base, audio: { mute: false } })).toBe(f);
    expect(editFingerprint('project', 1, { segments, words: ['hello'], audio: { mute: false }, ratio: '9:16', broll: ['asset-a'], resolution: '1080p' })).toBe(f);
    for (const change of [{ ratio: '1:1' }, { resolution: '4k' }, { audio: { mute: true } }, { words: ['world'] }, { segments: [...segments].reverse() }, { broll: ['asset-b'] }]) {
      expect(editFingerprint('project', 1, { ...base, ...change })).not.toBe(f);
    }
    expect(editFingerprint('other', 1, base)).not.toBe(f);
    expect(editFingerprint('project', 2, base)).not.toBe(f);
  });
  it('reorders and deletes the chosen segment, never the only remaining segment', () => {
    expect(moveSegment(segments, 0, -1)).toBeNull();
    expect(moveSegment(segments, 0, 1)).toEqual({ segments: [...segments].reverse(), selected: 1 });
    expect(deleteSegment(segments, 0)).toEqual({ segments: [segments[1]], selected: 0 });
    expect(deleteSegment([segments[0]!], 0)).toBeNull();
    expect(deleteSegment(segments, -1)).toBeNull();
  });
  it('splits the selected source segment in sequence order and guards minimum duration', () => {
    expect(splitSource(segments, 10.1, 0)).toBeNull();
    expect(splitSource(segments, NaN, 0)).toBeNull();
    expect(splitSource(segments, 6, 1)).toEqual({ segments: [segments[0], { start: 5, end: 6 }, { start: 6, end: 7 }], selected: 2 });
    expect(splitSource(Array.from({ length: 20 }, () => ({ start: 0, end: 2 })), 1, 0)).toBeNull();
  });
  it('trims selected source edges non-destructively', () => {
    expect(trimSource(segments, 0, 'start', 10.75)).toEqual({ segments: [{ start: 10.75, end: 12 }, segments[1]], selected: 0 });
    expect(trimSource(segments, 1, 'end', 6.5)).toEqual({ segments: [segments[0], { start: 5, end: 6.5 }], selected: 1 });
    expect(trimSource(segments, 0, 'start', 11.9)).toBeNull();
    expect(trimSource(segments, 0, 'end', 13)).toBeNull();
  });
  it('accepts explicit source bounds without requiring preview time to match', () => {
    expect(setSegmentBounds(segments, 1, { start: 5.2, end: 8 }, 4, 12)).toEqual({segments: [segments[0], {start: 5.2, end: 8}], selected: 1});
    expect(setSegmentBounds(segments, 1, { start: 3, end: 8 }, 4, 12)).toBeNull();
    expect(setSegmentBounds(segments, 1, { start: 5, end: 5.2 }, 4, 12)).toBeNull();
    expect(setSegmentBounds(segments, 1, { start: 5, end: Infinity }, 4, 12)).toBeNull();
  });
  it('maps hard-cut sequence time to source without assuming chronological order', () => {
    expect(sourceAtSequenceTime(segments, 0)).toEqual({ sourceTime: 10, index: 0 });
    expect(sourceAtSequenceTime(segments, 2)).toEqual({ sourceTime: 5, index: 1 });
    expect(sourceAtSequenceTime(segments, 3)).toEqual({ sourceTime: 6, index: 1 });
    expect(sourceAtSequenceTime(segments, 4)).toEqual({ sourceTime: 7, index: 1 });
    expect(sourceAtSequenceTime(segments, 4.1)).toBeNull();
  });
});
