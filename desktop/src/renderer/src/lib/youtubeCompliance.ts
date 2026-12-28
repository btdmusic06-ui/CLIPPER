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
// Known TikTok watch, short-link and media host families. This is only an intake guard.
const TIKTOK_DOMAINS = ['tiktok.com', 'tiktokv.com', 'tiktokv.us', 'tiktokv.eu', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'tiktokcdn.net', 'musical.ly', 'muscdn.com'];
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
export interface RecordingExportGuide {
  provider: string;
  sourceLabel: string;
  message: string;
  steps: readonly string[];
  href: string;
  label: string;
}
/** Fixed official creator help links, never a request to the pasted watch/media URL. */
const YOUTUBE_GUIDE: RecordingExportGuide = {
  provider: 'YouTube',
  sourceLabel: 'Your YouTube video',
  message: YOUTUBE_IMPORT_NOTICE,
  steps: ['Open YouTube Studio and find your own upload under Content.', 'Use its Download option, then choose the file in CLIPEX.'],
  href: 'https://support.google.com/youtube/answer/56100',
  label: 'YouTube Studio download help',
};
const TWITCH_GUIDE: RecordingExportGuide = {
  provider: 'Twitch',
  sourceLabel: 'Your Twitch recording',
  message: 'Twitch watch pages and playback media cannot be imported. Download your own VOD in Video Producer, then upload it.',
  steps: ['Open your Creator Dashboard and choose Video Producer.', 'Find your own recording and select Download.'],
  href: 'https://help.twitch.tv/s/article/video-on-demand',
  label: 'Twitch VOD export help',
};
const TWITCH_CLIP_GUIDE: RecordingExportGuide = {
  provider: 'Twitch',
  sourceLabel: 'A clip from your Twitch channel',
  message: 'Twitch clip links cannot be imported directly yet. Use a clip from your own channel that you have permission to edit.',
  steps: ['In Creator Dashboard, open Content, then Clips.', 'Choose your own channel’s clip and download an available landscape or portrait file.'],
  href: 'https://help.twitch.tv/s/article/how-to-use-clips?language=en_US',
  label: 'Twitch Clips Manager help',
};
const KICK_GUIDE: RecordingExportGuide = {
  provider: 'KICK',
  sourceLabel: 'Your KICK recording',
  message: 'KICK watch pages and playback media cannot be imported. Download your own VOD in Creator Dashboard, then upload it.',
  steps: ['In your Creator Dashboard on the web, open Studio, then VODs.', 'Find your own replay, select Download and choose a quality.'],
  href: 'https://help.kick.com/en/articles/7832538-how-to-download-your-kick-vod',
  label: 'KICK VOD export help',
};
const TIKTOK_GUIDE: RecordingExportGuide = {
  provider: 'TikTok',
  sourceLabel: 'Your TikTok post',
  message: 'TikTok watch and playback links cannot be imported directly. Save your own post through TikTok or use your original video file.',
  steps: ['In TikTok, open your own post and use Share, then Save video, when available. For new posts, save a copy while editing.', 'Use an original file with audio and visuals you have rights to edit outside TikTok.'],
  href: 'https://support.tiktok.com/en/using-tiktok/exploring-videos/video-downloads?lang=en',
  label: 'TikTok save your own video help',
};
export const RECORDING_EXPORT_GUIDES: RecordingExportGuide[] = [YOUTUBE_GUIDE, TWITCH_GUIDE, KICK_GUIDE, TIKTOK_GUIDE];

/** Classify only the local parsed URL. A clip-shaped path is not proof of account ownership. */
export function recordingExportGuide(url: string): RecordingExportGuide | null {
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    const host = mediaHost(url);
    if (isYouTubeMediaUrl(url)) return YOUTUBE_GUIDE;
    if (matches(host, TWITCH_DOMAINS)) {
      const isClipPage = host === 'clips.twitch.tv'
        ? /^\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
        : matches(host, ['twitch.tv']) && /^\/[A-Za-z0-9_]+\/clip\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname);
      return isClipPage ? TWITCH_CLIP_GUIDE : TWITCH_GUIDE;
    }
    if (matches(host, KICK_DOMAINS)) return KICK_GUIDE;
    if (matches(host, TIKTOK_DOMAINS)) return TIKTOK_GUIDE;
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
    if (matches(host,['vimeo.com', 'vimeocdn.com', 'rumble.com', 'dailymotion.com', 'dai.ly', 'dmcdn.net', 'loom.com', 'facebook.com', 'fb.watch', 'fbcdn.net', 'instagram.com', 'cdninstagram.com', 'x.com', 'twitter.com', 'twimg.com'])) return DIRECT_MEDIA_NOTICE;
    return null;
  } catch { return DIRECT_MEDIA_NOTICE; }
}
