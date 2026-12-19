export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(start: number, end: number): string {
  return `${(Math.max(0, end - start)).toFixed(1)}s`;
}

export function formatTimecode(seconds: number, fps = 30): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const whole = Math.floor(seconds);
  const frames = Math.min(fps - 1, Math.floor((seconds - whole) * fps));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}

export function engineLabel(flag: { installed?: boolean; available?: boolean; active?: boolean } | undefined): string {
  if (!flag) return 'unknown';
  if (flag.active) return 'active';
  if (flag.available) return 'available';
  if (flag.installed) return 'installed';
  return 'unavailable';
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function splitSegment(segments: Array<{ start: number; end: number }>, playhead: number): Array<{ start: number; end: number }> | null {
  const index = segments.findIndex((seg) => playhead > seg.start + 0.5 && playhead < seg.end - 0.5);
  if (index < 0) return null;
  const current = segments[index];
  if (!current) return null;
  const next = segments.slice();
  next.splice(index, 1, { start: current.start, end: playhead }, { start: playhead, end: current.end });
  return next;
}
