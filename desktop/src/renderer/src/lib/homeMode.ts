import type { StudioView } from '../components/StudioSidebar';
import { routeHomeIntent, type HomeIntent } from './homeIntent';

/** What the Home box is for: describing a new video, clipping one, or finding ideas. */
export type HomeMode = 'describe' | 'clip' | 'link' | 'ideas';
/** What a described video is made as. */
export type MakeAs = 'faceless' | 'videogen';

const MODE_KEY = 'clipex.home.mode';
const MAKE_AS_KEY = 'clipex.home.makeAs';

export const DESCRIBE_PLACEHOLDERS = [
  'A 30-second video on three money habits that make you rich',
  'Explain how black holes form, for curious teenagers',
  'Five quick tips for better sleep, upbeat and friendly',
  'A calm 45-second story about a lighthouse keeper',
];

export const IDEAS_PLACEHOLDER = 'A topic or niche, e.g. home workouts, budget travel, Valorant tips';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readHomeMode(): HomeMode {
  const saved = storage()?.getItem(MODE_KEY);
  return saved === 'clip' || saved === 'link' || saved === 'ideas' || saved === 'describe' ? saved : 'describe';
}

export function saveHomeMode(mode: HomeMode): void {
  try {
    storage()?.setItem(MODE_KEY, mode);
  } catch {
    /* private mode */
  }
}

export function readMakeAs(): MakeAs {
  return storage()?.getItem(MAKE_AS_KEY) === 'videogen' ? 'videogen' : 'faceless';
}

export function saveMakeAs(value: MakeAs): void {
  try {
    storage()?.setItem(MAKE_AS_KEY, value);
  } catch {
    /* private mode */
  }
}

export type HomeAction =
  | { kind: 'clip' }
  | { kind: 'intent'; intent: HomeIntent }
  | { kind: 'tool'; view: StudioView; text: string; brief?: boolean }
  | { kind: 'error'; message: string };

/**
 * What submitting the Home box does. A link or a file is always clipped. A short command such as
 * "remove background" opens its tool in any mode; a longer description is made as the chosen kind
 * of video, since descriptions often mention captions, voices or intros in passing.
 */
export function routeHomePrompt({ mode, makeAs, text, hasFile }: { mode: HomeMode; makeAs: MakeAs; text: string; hasFile: boolean }): HomeAction {
  const value = text.trim();
  if (hasFile || /^https?:\/\//i.test(value)) return { kind: 'clip' };
  const intent = routeHomeIntent(value);
  const words = value ? value.split(/\s+/).length : 0;
  if (mode === 'link') return { kind: 'error', message: 'Paste a direct downloadable video-file URL, or upload your original recording.' };
  if (mode === 'clip') {
    if (intent) return { kind: 'intent', intent };
    return {
      kind: 'error',
      message: 'Paste a direct video-file URL, upload a video, or say what you want to make, for example “remove background” or “voiceover: welcome to my channel”.',
    };
  }
  if (mode === 'ideas') {
    if (!value) return { kind: 'error', message: 'Type a topic or niche to research, for example “home workouts”.' };
    const topic = intent?.view === 'trends' && intent.text ? intent.text : value;
    return { kind: 'tool', view: 'trends', text: topic };
  }
  if (!value) return { kind: 'error', message: 'Describe the video you want, for example “a 30-second video on three money habits”.' };
  const command = intent && intent.view !== 'faceless' && intent.view !== 'videogen' && (words <= 6 || Boolean(intent.text));
  if (command && intent) return { kind: 'intent', intent };
  return makeAs === 'videogen' ? { kind: 'tool', view: 'videogen', text: value } : { kind: 'tool', view: 'faceless', text: value, brief: true };
}
