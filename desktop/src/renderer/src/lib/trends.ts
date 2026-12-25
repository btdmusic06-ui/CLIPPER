import type { TrendReport } from './types';

/** 1234 → "1.2K", 3500000 → "3.5M"; a dash when YouTube hid the number. */
export function compactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  const abs = Math.abs(value);
  const fmt = (n: number, unit: string) => `${n >= 100 ? Math.round(n) : Number(n.toFixed(1))}${unit}`;
  if (abs >= 1e9) return fmt(value / 1e9, 'B');
  if (abs >= 1e6) return fmt(value / 1e6, 'M');
  if (abs >= 1e3) return fmt(value / 1e3, 'K');
  return String(Math.round(value));
}

/** How a title style's views compare with the middle video, in words. */
export function liftLabel(lift: number | null | undefined): string {
  if (!lift) return 'views unknown';
  if (lift >= 1.15) return `${Number(lift.toFixed(1))}× the middle`;
  if (lift <= 0.87) return `${Number(lift.toFixed(1))}× the middle`;
  return 'about the middle';
}

/** The 7-day plan as plain text, ready to paste into notes or a calendar. */
export function planText(report: Pick<TrendReport, 'topic' | 'plan' | 'hashtags'>): string {
  const lines = [`7-day plan: ${report.topic}`, ''];
  for (const entry of report.plan) {
    lines.push(`Day ${entry.day} (${entry.format === 'short' ? 'short' : 'long'}): ${entry.title}`);
    if (entry.note) lines.push(`  ${entry.note}`);
  }
  if (report.hashtags.length) lines.push('', report.hashtags.join(' '));
  return lines.join('\n');
}
