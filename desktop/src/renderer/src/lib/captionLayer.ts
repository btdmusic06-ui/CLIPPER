export type CaptionMode = 'auto' | 'source' | 'generate';

export function readCaptionMode(value: unknown): CaptionMode {
  return value === 'source' || value === 'generate' ? value : 'auto';
}

/** Keep the transcript and subtitle files independent of the visible video layer. */
export function addCaptionLayer(mode: CaptionMode, sourceHasCaptions?: boolean): boolean {
  return mode === 'generate' || (mode === 'auto' && sourceHasCaptions !== true);
}

/** A clip download or revision may already contain our rendered subtitles. Never overlay those. */
export function canPreviewCaptionLayer(cleanSource: boolean, enabled: boolean, mode: CaptionMode, sourceHasCaptions?: boolean): boolean {
  // Unknown legacy footage must be checked when saving a render before preview overlays are safe.
  return cleanSource && enabled && (mode === 'generate' || (mode === 'auto' && sourceHasCaptions === false));
}
