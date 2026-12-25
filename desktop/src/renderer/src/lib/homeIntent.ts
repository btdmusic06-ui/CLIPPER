import type { ProducerTabId, StudioView } from '../components/StudioSidebar';

export interface HomeIntent {
  view: StudioView;
  tab?: ProducerTabId;
  label: string;
  /** Words to hand to the tool (a script), when the request carried any. */
  text?: string;
}

const INTENTS: Array<{ test: RegExp; view: StudioView; tab?: ProducerTabId; label: string; carriesText?: boolean }> = [
  { test: /\b(remove|erase|cut ?out|delete)\b.*\b(background|bg)\b|\btransparent (png|background)\b|\bcut ?out\b/i, view: 'cutout', label: 'Remove background' },
  { test: /\b(voice ?over|voice|text to speech|tts|narrat\w*|read (it )?(out|aloud))\b/i, view: 'voice', label: 'Voice Studio', carriesText: true },
  { test: /\b(faceless|script to video|story video|explainer)\b/i, view: 'faceless', label: 'Faceless video', carriesText: true },
  { test: /\b(dub\w*|translat\w*)\b/i, view: 'producer', tab: 'dubbing', label: 'Video dubbing' },
  { test: /\b(caption\w*|subtitle\w*|srt|vtt)\b/i, view: 'producer', tab: 'captions', label: 'Auto captions' },
  { test: /\b(thumbnail\w*|cover image)\b/i, view: 'producer', tab: 'thumbnails', label: 'Thumbnails' },
  { test: /\b(motion graphics?|intro|lower[- ]thirds?|waveform)\b/i, view: 'openmotion', label: 'Motion graphics' },
  { test: /\b(generate|animate|ai video|text to video|image to video)\b/i, view: 'videogen', label: 'AI video' },
  { test: /\b(template\w*|inspiration|ideas?)\b/i, view: 'gallery', label: 'Inspiration' },
  { test: /\b(schedule|calendar|post (it|to)|publish)\b/i, view: 'calendar', label: 'Schedule posts' },
  { test: /\b(find|search)\b.*\b(moment|clip|line|where)\b/i, view: 'producer', tab: 'search', label: 'Moment search' },
  { test: /\b(all tools|tools)\b/i, view: 'tools', label: 'All tools' },
];

/** What a plain-language request on Home should open, or null when it names no tool. */
export function routeHomeIntent(raw: string): HomeIntent | null {
  const text = raw.trim();
  if (!text || /^https?:\/\//i.test(text)) return null;
  const match = INTENTS.find((intent) => intent.test.test(text));
  if (!match) return null;
  let carried = '';
  if (match.carriesText) {
    const quoted = text.match(/["“”'‘’](.+)["“”'‘’]/);
    const afterColon = text.match(/:\s*(.+)$/s);
    carried = (quoted?.[1] || afterColon?.[1] || '').trim();
  }
  return { view: match.view, tab: match.tab, label: match.label, text: carried || undefined };
}
