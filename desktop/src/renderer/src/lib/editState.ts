import type { Segment } from './types';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export function editFingerprint(projectId: string, clipIndex: number, body: unknown): string {
  return JSON.stringify(canonical({ projectId, clipIndex, body }));
}

export type TimelineChange = { segments: Segment[]; selected: number };

export function moveSegment(segments: Segment[], index: number, offset: -1 | 1): TimelineChange | null {
  const target = index + offset;
  if (!segments[index] || target < 0 || target >= segments.length) return null;
  const next = segments.slice();
  const item = next.splice(index, 1)[0]!;
  next.splice(target, 0, item);
  return { segments: next, selected: target };
}

export function deleteSegment(segments: Segment[], index: number): TimelineChange | null {
  if (segments.length <= 1 || !segments[index]) return null;
  const next = segments.filter((_, i) => i !== index);
  return { segments: next, selected: Math.min(index, next.length - 1) };
}

export function splitSource(segments: Segment[], sourceTime: number, preferred: number): TimelineChange | null {
  if (segments.length >= 20 || !Number.isFinite(sourceTime)) return null;
  const contains = (part: Segment | undefined) => !!part && sourceTime >= part.start + 0.5 && sourceTime <= part.end - 0.5;
  const index = contains(segments[preferred]) ? preferred : segments.findIndex(contains);
  if (index < 0) return null;
  const part = segments[index]!;
  const next = segments.slice();
  next.splice(index, 1, { start: part.start, end: sourceTime }, { start: sourceTime, end: part.end });
  return { segments: next, selected: index + 1 };
}

export function trimSource(segments: Segment[], index: number, edge: 'start' | 'end', sourceTime: number): TimelineChange | null {
  const part = segments[index];
  if (!part || !Number.isFinite(sourceTime)) return null;
  if (sourceTime <= part.start || sourceTime >= part.end) return null;
  const nextPart = edge === 'start' ? { ...part, start: sourceTime } : { ...part, end: sourceTime };
  if (nextPart.end - nextPart.start < 0.5) return null;
  const next = segments.slice();
  next[index] = nextPart;
  return { segments: next, selected: index };
}

export function sourceAtSequenceTime(segments: Segment[], seconds: number): { sourceTime: number; index: number } | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    const part = segments[i]!;
    const length = part.end - part.start;
    if (length <= 0) return null;
    if (seconds < cursor + length || (i === segments.length - 1 && seconds === cursor + length)) {
      return { sourceTime: part.start + seconds - cursor, index: i };
    }
    cursor += length;
  }
  return null;
}

/** Explicit source times remain reliable even if a generated preview was retimed. */
export function setSegmentBounds(segments: Segment[], index: number, part: Segment, lower: number, upper: number): TimelineChange | null {
  if (!segments[index] || ![part.start, part.end, lower, upper].every(Number.isFinite)) return null;
  if (part.start < lower || part.end > upper || part.end - part.start < 0.5) return null;
  const next = segments.slice();
  next[index] = part;
  if (next.reduce((sum, item) => sum + item.end - item.start, 0) > 120) return null;
  return { segments: next, selected: index };
}
