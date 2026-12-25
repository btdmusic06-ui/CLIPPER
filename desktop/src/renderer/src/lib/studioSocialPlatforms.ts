// Product-level Studio scope. Provider implementations and historical records remain intact.
export const STUDIO_SOCIAL_PLATFORMS = ['youtube', 'tiktok'] as const;
export type StudioSocialPlatform = (typeof STUDIO_SOCIAL_PLATFORMS)[number];
export const STUDIO_SOCIAL_PLATFORM_NAMES = 'YouTube Shorts and TikTok';

export function isStudioSocialPlatform(value: unknown): value is StudioSocialPlatform {
  return value === 'youtube' || value === 'tiktok';
}

export function onlyStudioPlatforms<T>(items: readonly T[], platform: (item: T) => unknown): T[] {
  return items.filter((item) => isStudioSocialPlatform(platform(item)));
}

export function assertStudioSocialPlatform(value: unknown): asserts value is StudioSocialPlatform {
  if (!isStudioSocialPlatform(value)) throw new Error('YouTube Shorts and TikTok are currently available in CLIPEX Studio.');
}
