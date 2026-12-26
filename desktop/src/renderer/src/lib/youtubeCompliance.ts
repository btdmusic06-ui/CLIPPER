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

const YOUTUBE_DOMAINS = ['youtube.com','youtu.be','youtube-nocookie.com','googlevideo.com','ytimg.com','yt.be','youtubekids.com','youtubeeducation.com','youtube.googleapis.com','youtubei.googleapis.com','youtubeembeddedplayer.googleapis.com'];
const YOUTUBE_LABELS = ['youtube','youtube-nocookie','googlevideo','ytimg','youtubei','youtubekids'];
const TWITCH_DOMAINS = ['twitch.tv', 'ttvnw.net', 'jtvnw.net', 'twitchcdn.net'];
const KICK_DOMAINS = ['kick.com', 'kickcdn.com', 'kickcdn.net'];
function matches(host: string, domains: readonly string[]): boolean {
  return domains.some((base) => host === base || host.endsWith('.' + base));
}
function mediaHost(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
}
export function isYouTubeMediaUrl(value: string): boolean {
  try {
    const host = mediaHost(value);
    return matches(host, YOUTUBE_DOMAINS) || host.split('.').some((label) => YOUTUBE_LABELS.includes(label));
  } catch { return false; }
}
export interface RecordingExportGuide { provider: string; message: string; href: string; label: string }
/** No request is made to a platform watch URL; these are fixed official owner-export help links. */
export const RECORDING_EXPORT_GUIDES: RecordingExportGuide[] = [
  { provider: 'YouTube', message: YOUTUBE_IMPORT_NOTICE, href: 'https://support.google.com/youtube/answer/56100', label: 'Download your own video in YouTube Studio' },
  { provider: 'Twitch', message: 'Twitch watch pages and playback media cannot be imported. Download your own VOD in Video Producer, then upload it.', href: 'https://help.twitch.tv/s/article/video-on-demand', label: 'Export your own Twitch VOD' },
  { provider: 'KICK', message: 'KICK watch pages and playback media cannot be imported. Download your own VOD in Creator Dashboard, then upload it.', href: 'https://help.kick.com/en/articles/7832538-how-to-download-your-kick-vod', label: 'Export your own KICK VOD' },
];
export function recordingExportGuide(url: string): RecordingExportGuide | null {
  try {
    const host = mediaHost(url);
    if (isYouTubeMediaUrl(url)) return RECORDING_EXPORT_GUIDES[0]!;
    if (matches(host, TWITCH_DOMAINS)) return RECORDING_EXPORT_GUIDES[1]!;
    if (matches(host, KICK_DOMAINS)) return RECORDING_EXPORT_GUIDES[2]!;
    return null;
  } catch { return null; }
}

/** Client check only; backend validates file type, host and redirects. Direct signed URLs may omit an extension. */
export function directMediaImportError(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return DIRECT_MEDIA_NOTICE;
    const guide = recordingExportGuide(url);
    if (guide) return guide.message;
    const host = mediaHost(url);
    if (matches(host,['vimeo.com', 'tiktok.com', 'rumble.com', 'dailymotion.com', 'loom.com', 'facebook.com', 'instagram.com'])) return DIRECT_MEDIA_NOTICE;
    return null;
  } catch { return DIRECT_MEDIA_NOTICE; }
}
