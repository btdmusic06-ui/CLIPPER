export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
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
  return `${m >= 60 ? String(Math.floor(m / 60)).padStart(2, '0') + ':' : ''}${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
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

export type CaptionStyleId =
  | 'karaoke'
  | 'clean'
  | 'bold'
  | 'pop'
  | 'bounce'
  | 'box-highlight'
  | 'neon-glow'
  | 'cinema'
  | 'viral-punch'
  | 'glass-pill'
  | 'editorial-serif'
  | 'retro-vhs'
  | 'brutalist'
  | 'underline-accent';

/** Every caption look the engine can render, in the order the editor lists them. */
export const CAPTION_STYLE_IDS: readonly CaptionStyleId[] = [
  'karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight', 'neon-glow',
  'cinema', 'viral-punch', 'glass-pill', 'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
];

export interface CaptionPresetMeta {
  id: CaptionStyleId;
  name: string;
  tagline: string;
  sampleWords: string[];
  defaultAccent: string;
}

export const CAPTION_PRESET_META: CaptionPresetMeta[] = [
  {
    id: 'karaoke',
    name: 'Karaoke',
    tagline: 'Word-by-word highlight flow',
    sampleWords: ['STOP', 'SCROLLING', 'RIGHT', 'NOW'],
    defaultAccent: '#ff5e1a',
  },
  {
    id: 'pop',
    name: 'Kinetic Pop',
    tagline: 'Punchy scale burst on beat',
    sampleWords: ['MAKE', 'IT', 'POP', 'LOUD'],
    defaultAccent: '#A855F7',
  },
  {
    id: 'bounce',
    name: 'Bounce',
    tagline: 'Energetic vertical hop',
    sampleWords: ['HOLD', 'THE', 'FIRST', 'HOOK'],
    defaultAccent: '#F59E0B',
  },
  {
    id: 'box-highlight',
    name: 'Box Highlight',
    tagline: 'Solid pill behind active word',
    sampleWords: ['KEY', 'IDEA', 'STANDS', 'OUT'],
    defaultAccent: '#ff5e1a',
  },
  {
    id: 'bold',
    name: 'Bold Impact',
    tagline: 'Heavy outline creator caps',
    sampleWords: ['BUILT', 'FOR', 'WATCH', 'TIME'],
    defaultAccent: '#38BDF8',
  },
  {
    id: 'clean',
    name: 'Clean Minimal',
    tagline: 'Crisp studio subtitle line',
    sampleWords: ['Clear', 'story', 'zero', 'clutter'],
    defaultAccent: '#E4E4E7',
  },
  {
    id: 'neon-glow',
    name: 'Neon Glow',
    tagline: 'Electric bloom around active word',
    sampleWords: ['LIGHT', 'UP', 'THE', 'FEED'],
    defaultAccent: '#00F0FF',
  },
  {
    id: 'cinema',
    name: 'Cinema',
    tagline: 'Netflix-style clean drop shadow',
    sampleWords: ['Every', 'frame', 'tells', 'more'],
    defaultAccent: '#FEF08A',
  },
  {
    id: 'viral-punch',
    name: 'Viral Punch',
    tagline: 'Creator slam with hard offset shadow',
    sampleWords: ['WAIT', 'FOR', 'THIS', 'PART'],
    defaultAccent: '#22C55E',
  },
  {
    id: 'glass-pill',
    name: 'Glass Pill',
    tagline: 'Frosted translucent caption bar',
    sampleWords: ['Clean', 'vibes', 'only', 'here'],
    defaultAccent: '#F472B6',
  },
  {
    id: 'editorial-serif',
    name: 'Editorial Serif',
    tagline: 'Magazine italic serif poise',
    sampleWords: ['The', 'quiet', 'art', 'wins'],
    defaultAccent: '#FDE68A',
  },
  {
    id: 'retro-vhs',
    name: 'Retro Broadcast',
    tagline: 'Monospace VHS tape & CRT bar',
    sampleWords: ['REC', '00:14', 'LIVE', 'TAPE'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'brutalist',
    name: 'Brutalist Block',
    tagline: 'High-contrast inverted sticker',
    sampleWords: ['NO', 'FLUFF', 'JUST', 'PROOF'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'underline-accent',
    name: 'Underline Focus',
    tagline: 'Crisp caps with active underline bar',
    sampleWords: ['READ', 'THIS', 'ONE', 'LINE'],
    defaultAccent: '#F97316',
  },
];

function titleKey(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** The clip's title, unless it is only the opening words of the transcript (older clips). */
function writtenTitle(
  clip: { words?: Array<{ text: string }>; title?: string; title_source?: string },
): string {
  const title = (clip.title ?? '').trim();
  if (!title) return '';
  if (clip.title_source === 'ai') return title;
  const opening = titleKey((clip.words ?? []).map((word) => word.text).join(' '));
  const key = titleKey(title.replace(/…$/, ''));
  return key && opening.startsWith(key) ? '' : title;
}

export function clipHookTitle(
  clip: { words?: Array<{ text: string }>; title?: string; title_source?: string } | undefined | null,
): string {
  const text =
    (clip && writtenTitle(clip)) ||
    (clip?.words ?? [])
      .slice(0, 9)
      .map((word) => word.text.trim())
      .filter(Boolean)
      .join(' ')
      .trim();
  if (!text) return 'Untitled clip';
  return text.length > 118 ? text.slice(0, 117).trimEnd() + '…' : text;
}

export interface ScoreBreakdown {
  overall: number;
  hook: number;
  flow: number;
  engagement: number;
  trend: number;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(99, Math.round(value)));
}

export function computeScoreBreakdown(clip: {
  scoring_mode?: string;
  score?: number;
  rank?: number;
  reasons?: string[];
  hook_window?: [number, number] | number[];
  words?: Array<{ text: string }>;
}): ScoreBreakdown | null {
  // Deterministic exports and unscored manual imports were not analysed for engagement.
  if (clip.scoring_mode === 'creative_photo_video' || clip.scoring_mode === 'manual_import') return null;
  const base = Number.isFinite(clip.score)
    ? (clip.score as number)
    : Number.isFinite(clip.rank)
      ? (clip.rank as number)
      : 72;
  const overall = clampScore(base);

  const wordCount = clip.words?.length ?? 0;
  const reasonText = (clip.reasons ?? []).join(' ').toLowerCase();
  const hasHookWindow = Array.isArray(clip.hook_window) && clip.hook_window.length >= 2 && Number(clip.hook_window[1]) > Number(clip.hook_window[0]);

  const hookBonus = (hasHookWindow ? 4 : 0) + (reasonText.includes('hook') || reasonText.includes('open') ? 3 : 0);
  const flowBonus = wordCount >= 35 && wordCount <= 160 ? 4 : wordCount >= 18 ? 1 : -5;
  const engBonus = (clip.reasons?.length ? Math.min(5, clip.reasons.length * 2) : 0) + (reasonText.includes('emotion') || reasonText.includes('story') || reasonText.includes('question') ? 2 : 0);
  const trendDelta = Number.isFinite(clip.rank) ? Math.round(((clip.rank as number) - overall) * 0.6) : (wordCount > 20 ? 1 : -2);

  return {
    overall,
    hook: clampScore(overall + hookBonus - 1),
    flow: clampScore(overall + flowBonus - 2),
    engagement: clampScore(overall + engBonus - 3),
    trend: clampScore(overall + trendDelta - 1),
  };
}

export type ClipReaction = 'like' | 'dislike' | null;

function reactionsKey(projectId: string): string {
  return `clipper_reactions_${projectId}`;
}

export function loadClipReactions(projectId: string): Record<number, ClipReaction> {
  if (typeof window === 'undefined' || !projectId) return {};
  try {
    const raw = window.localStorage.getItem(reactionsKey(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<number, ClipReaction> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx > 0 && (v === 'like' || v === 'dislike')) {
        out[idx] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveClipReaction(projectId: string, clipIndex: number, reaction: ClipReaction): Record<number, ClipReaction> {
  const next = loadClipReactions(projectId);
  if (reaction === null) {
    delete next[clipIndex];
  } else {
    next[clipIndex] = reaction;
  }
  if (typeof window !== 'undefined' && projectId) {
    try {
      window.localStorage.setItem(reactionsKey(projectId), JSON.stringify(next));
    } catch {
      /* ignore storage quota / privacy errors */
    }
  }
  return next;
}

export type ResolutionOptionMeta = {
  id: '720p' | '1080p' | '1440p' | '4k';
  label: string;
  shortLabel: string;
  dims: string;
  badge: 'Free' | 'Starter' | 'Pro';
};

export const RESOLUTION_OPTIONS: ResolutionOptionMeta[] = [
  { id: '720p', label: '720p HD', shortLabel: '720p', dims: '720×1280', badge: 'Free' },
  { id: '1080p', label: '1080p Full HD', shortLabel: '1080p', dims: '1080×1920', badge: 'Starter' },
  { id: '1440p', label: '1440p QHD (2K)', shortLabel: '1440p', dims: '1440×2560', badge: 'Pro' },
  { id: '4k', label: '4K Ultra HD', shortLabel: '4K', dims: '2160×3840', badge: 'Pro' },
];

const RESOLUTION_RANK: Record<'720p' | '1080p' | '1440p' | '4k', number> = {
  '720p': 1,
  '1080p': 2,
  '1440p': 3,
  '4k': 4,
};

export function isResolutionLocked(
  resolution: '720p' | '1080p' | '1440p' | '4k',
  account: { entitlements?: { max_resolution?: '720p' | '1080p' | '1440p' | '4k'; enforced?: boolean } } | null,
): { locked: boolean; requiredPlan: 'starter' | 'pro' | null } {
  const maxRes = account?.entitlements?.max_resolution;
  if (!maxRes || account?.entitlements?.enforced === false) {
    return { locked: false, requiredPlan: null };
  }
  if (RESOLUTION_RANK[resolution] > RESOLUTION_RANK[maxRes]) {
    return { locked: true, requiredPlan: resolution === '1080p' ? 'starter' : 'pro' };
  }
  return { locked: false, requiredPlan: null };
}
