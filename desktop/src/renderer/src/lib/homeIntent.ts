import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import type { VideoToolId } from './types';

export interface HomeIntent {
  view: StudioView;
  tab?: ProducerTabId;
  label: string;
  /** Words to hand to the tool (a script), when the request carried any. */
  text?: string;
  /** Which fix the Video tools page opens on. */
  videoTool?: VideoToolId;
}

const INTENTS: Array<{ test: RegExp; view: StudioView; tab?: ProducerTabId; label: string; carriesText?: boolean; carriesTopic?: boolean; videoTool?: VideoToolId }> = [
  { test: /\b(trend\w*|what'?s (working|hot|popular)|what (should i|to) post|content (ideas|plan)|video ideas|niche research|research (a |my |the )?(topic|niche))\b/i, view: 'trends', label: 'Trend research', carriesTopic: true },
  { test: /\b(remove|erase|cut ?out|delete|replace|change)\b.*\b(background|bg)\b.*\b(video|clip|footage|mp4)\b|\b(video|clip|footage)\b.*\b(remove|erase|cut ?out|replace)\b.*\b(background|bg)\b|\bgreen ?screen\b/i, view: 'videotools', videoTool: 'remove_background', label: 'Remove video background' },
  { test: /\b(stabili[sz]\w*|shaky|steady|deshake|camera shake)\b/i, view: 'videotools', videoTool: 'stabilize', label: 'Stabilize video' },
  { test: /\b(slow[- ]?mo\w*|slow motion|slow (it|this|the \w+)? ?down)\b/i, view: 'videotools', videoTool: 'slow_motion', label: 'Slow motion' },
  { test: /\b(resize|aspect ratio|change the shape|make it (vertical|square|portrait|landscape|widescreen))\b|\b(to|into) (9:16|1:1|4:5|16:9)\b/i, view: 'videotools', videoTool: 'resize', label: 'Resize video' },
  { test: /\b(remove|erase|cut ?out|delete)\b.*\b(background|bg)\b|\btransparent (png|background)\b|\bcut ?out\b/i, view: 'cutout', label: 'Remove background' },
  { test: /\b(voice ?over|voice|text to speech|tts|narrat\w*|read (it )?(out|aloud))\b/i, view: 'voice', label: 'Voice Studio', carriesText: true },
  { test: /\b(faceless|script to video|story video|explainer)\b/i, view: 'faceless', label: 'Faceless video', carriesText: true },
  { test: /\b(dub\w*|translat\w*)\b/i, view: 'producer', tab: 'dubbing', label: 'Video dubbing' },
  { test: /\b(caption\w*|subtitle\w*|srt|vtt)\b/i, view: 'producer', tab: 'captions', label: 'Auto captions' },
  { test: /\b(thumbnail\w*|cover image)\b/i, view: 'producer', tab: 'thumbnails', label: 'Thumbnails' },
  { test: /\b(3d (stickman|stick figure|cartoon|story|film|movie)s?|animated story|explainer|freestyle)\b/i, view: 'film3d', label: '3D films' },
  { test: /\b(3d (scene|video|render|model|animation)s?|hard[- ]surface)\b/i, view: 'scene3d', label: '3D scenes' },
  { test: /\b(motion graphics?|intro|lower[- ]thirds?|waveform)\b/i, view: 'openmotion', label: 'Motion graphics' },
  { test: /\b(generate|animate|ai video|text to video|image to video)\b/i, view: 'videogen', label: 'AI video' },
  { test: /\b(template\w*|inspiration|caption looks?)\b/i, view: 'gallery', label: 'Clip templates' },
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
  if (match.carriesTopic) {
    const afterColon = text.match(/:\s*(.+)$/s);
    const afterWord = text.match(/\b(?:about|for|in|on|around)\s+(?:my\s+|the\s+)?(.+?)[\s?.!]*$/i);
    carried = (afterColon?.[1] || afterWord?.[1] || '').replace(/\s+(channel|niche|videos?)$/i, '').trim();
  }
  return { view: match.view, tab: match.tab, label: match.label, text: carried || undefined, videoTool: match.videoTool };
}
