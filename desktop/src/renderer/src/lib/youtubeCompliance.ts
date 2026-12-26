/** User-selected audience is mandatory for each separate YouTube channel. */
export function hasYouTubeAudience(platform: string, value: unknown): boolean {
  return platform !== 'youtube' || typeof value === 'boolean';
}

export function youtubeAudienceOptions(value: unknown): { made_for_kids: boolean } {
  if (typeof value !== 'boolean') throw new Error('Choose Made for Kids or Not made for kids for every selected YouTube channel.');
  return { made_for_kids: value };
}

export const YOUTUBE_IMPORT_NOTICE = 'YouTube video downloads are not supported. Upload an original video file you own or have permission to edit, or use a direct video-file URL.';
export const DIRECT_MEDIA_NOTICE = 'Use a direct downloadable video-file URL, not a video watch page. You can also upload your own MP4, MOV, MKV or WebM file.';

export function isYouTubeMediaUrl(value: string): boolean {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/\.$/, '');
    return ['youtube.com','youtu.be','youtube-nocookie.com','googlevideo.com','youtube.googleapis.com','ytimg.com']
      .some((base) => hostname === base || hostname.endsWith('.' + base));
  } catch { return false; }
}

/** Client check only; backend validates file type, host and redirects. Direct signed URLs may omit an extension. */
export function directMediaImportError(url: string): string | null {
  if (isYouTubeMediaUrl(url)) return YOUTUBE_IMPORT_NOTICE;
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return DIRECT_MEDIA_NOTICE;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (['twitch.tv', 'vimeo.com', 'tiktok.com', 'rumble.com', 'dailymotion.com', 'loom.com', 'facebook.com', 'instagram.com']
      .some((base) => host === base || host.endsWith('.' + base))) return DIRECT_MEDIA_NOTICE;
    return null;
  } catch { return DIRECT_MEDIA_NOTICE; }
}
