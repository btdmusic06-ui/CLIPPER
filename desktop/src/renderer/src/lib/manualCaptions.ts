import type { CaptionSegmentItem, Word } from './types';

export const MAX_CAPTION_CUES = 500;
export const MAX_CAPTION_TEXT = 300;
export const MIN_CAPTION_SECONDS = 0.05;
type Window = { start: number; end: number };

/** A null track means auto captions. An empty array explicitly removes captions. */
export function validateCaptionCues(cues: readonly CaptionSegmentItem[], bounds: Window): string {
  if (cues.length > MAX_CAPTION_CUES) return 'Use at most 500 captions per clip.';
  for (const [index, cue] of cues.entries()) {
    const label = `Caption ${index + 1}`;
    if (!normalizeCaptionText(cue.text)) return `${label}: enter some text or delete this caption.`;
    if (cue.text.trim().length > MAX_CAPTION_TEXT) return `${label}: use 300 characters or fewer.`;
    if (!Number.isFinite(cue.start) || !Number.isFinite(cue.end)
      || cue.start < bounds.start || cue.end > bounds.end
      || cue.end - cue.start + 1e-9 < MIN_CAPTION_SECONDS) {
      return `${label}: enter valid start/end times inside the clip (at least 0.05s apart).`;
    }
  }
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.start < sorted[i - 1]!.end) return 'Caption time ranges cannot overlap.';
  }
  return '';
}

// Mirror the engine's readable plain-text normalization so stored cue verification is exact.
function normalizeCaptionText(value: string): string {
  return value.replace(/\r\n|\r|\u2028|\u2029/g, '\n')
    .replace(/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
}

export function canonicalCaptionCues(cues: readonly CaptionSegmentItem[]): CaptionSegmentItem[] {
  return cues.map(({ start, end, text }) => ({ start, end, text: normalizeCaptionText(text) })).sort((a, b) => a.start - b.start);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

/**** Track exact current render request without importing the newer desktop timeline. ****/
export function captionRenderFingerprint(projectId: string, clipIndex: number, body: unknown): string {
  return JSON.stringify(canonical({ projectId, clipIndex, body }));
}

export function confirmsRenderedCaptionCues(value: unknown, expected: readonly CaptionSegmentItem[], bounds: Window): boolean {
  const saved = readSavedCaptionCues(value, bounds);
  return saved !== null && JSON.stringify(saved) === JSON.stringify(canonicalCaptionCues(expected));
}

export function readSavedCaptionCues(value: unknown, bounds: Window): CaptionSegmentItem[] | null {
  if (!Array.isArray(value) || value.length > MAX_CAPTION_CUES) return null;
  if (!value.every((item) => item && typeof item === 'object'
    && typeof item.start === 'number' && typeof item.end === 'number' && typeof item.text === 'string')) return null;
  return validateCaptionCues(value, bounds) ? null : canonicalCaptionCues(value);
}

/** Short phrase groups preserve corrected source words and their timings.
 * Adjacent overlapping recognizer words stay together, never invent timing. */
export function seedCaptionCues(words: readonly Word[], bounds: Window): CaptionSegmentItem[] | null {
  const cues: CaptionSegmentItem[] = [];
  let count = 0;
  for (const word of [...words].sort((a, b) => a.start - b.start)) {
    const text = word.text.trim();
    if (!text) continue;
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end)) return null;
    if (word.end <= bounds.start || word.start >= bounds.end) continue;
    const start = Math.max(bounds.start, Math.min(bounds.end - MIN_CAPTION_SECONDS, word.start));
    const end = Math.min(bounds.end, Math.max(word.end, start + MIN_CAPTION_SECONDS));
    if (end - start + 1e-9 < MIN_CAPTION_SECONDS) return null;
    const previous = cues[cues.length - 1];
    if (previous && (start < previous.end || (count < 6 && start - previous.end < 0.8
      && end - previous.start <= 3.5 && previous.text.length + text.length < 72))) {
      previous.end = Math.max(previous.end, end);
      previous.text += ' ' + text;
      count++;
    } else {
      cues.push({ start, end, text });
      count = 1;
    }
  }
  return validateCaptionCues(cues, bounds) ? null : cues;
}

/** Find room at or after the playhead; a caption can also be added in an earlier gap. */
export function nextCaptionCue(cues: readonly CaptionSegmentItem[], bounds: Window, playhead: number): CaptionSegmentItem | null {
  if (cues.length >= MAX_CAPTION_CUES || !Number.isFinite(playhead)
    || cues.some((cue) => !Number.isFinite(cue.start) || !Number.isFinite(cue.end))) return null;
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  const find = (from: number, until: number) => {
    let cursor = from;
    for (const cue of sorted) {
      if (cue.end <= cursor) continue;
      const limit = Math.min(until, cue.start);
      if (limit - cursor + 1e-9 >= MIN_CAPTION_SECONDS) return { start: cursor, end: Math.min(limit, cursor + 2), text: '' };
      cursor = Math.max(cursor, cue.end);
      if (cursor >= until) return null;
    }
    return until - cursor + 1e-9 >= MIN_CAPTION_SECONDS
      ? { start: cursor, end: Math.min(until, cursor + 2), text: '' } : null;
  };
  const time = Math.max(bounds.start, Math.min(bounds.end, playhead));
  return find(time, bounds.end) ?? find(bounds.start, time);
}

export function activeCaption(cues: readonly CaptionSegmentItem[], sourceTime: number): CaptionSegmentItem | undefined {
  // HTMLMediaElement may round a seek to one microsecond before the requested
  // timestamp. Match the preview clock only; cue/export timestamps are unchanged.
  const previewTime = sourceTime + 0.00001;
  return cues.find((cue) => previewTime >= cue.start && previewTime < cue.end);
}

export function captionTime(sourceTime: number, clipStart: number): number | '' {
  return Number.isFinite(sourceTime) ? Number((sourceTime - clipStart).toFixed(3)) : '';
}
