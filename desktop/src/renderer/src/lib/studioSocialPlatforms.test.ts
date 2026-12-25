import {describe, expect, it} from 'vitest';
import {assertStudioSocialPlatform, isStudioSocialPlatform, onlyStudioPlatforms, STUDIO_SOCIAL_PLATFORMS} from './studioSocialPlatforms';
describe('Studio platform focus', () => {
  it('only exposes YouTube Shorts and TikTok in Studio options', () => {
    const all = ['youtube','tiktok','instagram','facebook','linkedin','x','unknown','YouTube',null];
    expect(all.filter(isStudioSocialPlatform)).toEqual([...STUDIO_SOCIAL_PLATFORMS]);
    expect(onlyStudioPlatforms(all.map(platform => ({platform})), row => row.platform).map(row=>row.platform)).toEqual(['youtube','tiktok']);
  });
  it('does not mutate saved provider data while selecting visible rows', () => {
    const all = Object.freeze([{platform:'instagram',id:'legacy'},{platform:'youtube',id:'y'},{platform:'tiktok',id:'t'}]);
    expect(onlyStudioPlatforms(all, x=>x.platform).map(x=>x.id)).toEqual(['y','t']);
    expect(all).toHaveLength(3);
  });
  it('rejects unavailable connection or new plan destinations', () => {
    expect(()=>assertStudioSocialPlatform('youtube')).not.toThrow();
    expect(()=>assertStudioSocialPlatform('tiktok')).not.toThrow();
    for(const id of ['instagram','x','linkedin','facebook',undefined]) expect(()=>assertStudioSocialPlatform(id)).toThrow(/currently available/);
  });
});
