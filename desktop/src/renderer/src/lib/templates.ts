import { CAPTION_STYLE_IDS, type CaptionStyleId } from './format';
import type { Clip, GalleryItem } from './types';

const SAMPLE_WORDS = ['STOP', 'SCROLLING', 'RIGHT', 'NOW'];

export function presetString(item: GalleryItem, key: string): string {
  const value = item.preset?.[key];
  return typeof value === 'string' ? value : '';
}

/** The caption look a template uses, falling back to karaoke for older published styles. */
export function templateStyle(item: GalleryItem): CaptionStyleId {
  const style = presetString(item, 'caption_style');
  return (CAPTION_STYLE_IDS as readonly string[]).includes(style) ? (style as CaptionStyleId) : 'karaoke';
}

/** Up to four words of a clip to show in the previews, so each look is seen on the user's own words. */
export function previewWords(clip: Clip | null | undefined): string[] {
  if (!clip) return SAMPLE_WORDS;
  const words = clip.words
    .map((w) => w.text.replace(/[^\p{L}\p{N}'’-]+/gu, '').trim())
    .filter(Boolean)
    .slice(0, 4);
  return words.length >= 2 ? words : SAMPLE_WORDS;
}

export function frameShape(ratio: string): { aspect: string; width: string } {
  switch (ratio) {
    case '16:9':
      return { aspect: '16 / 9', width: '100%' };
    case '1:1':
      return { aspect: '1 / 1', width: '62%' };
    case '4:5':
      return { aspect: '4 / 5', width: '52%' };
    default:
      return { aspect: '9 / 16', width: '40%' };
  }
}
