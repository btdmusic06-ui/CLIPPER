import {afterEach, describe, expect, it, vi} from 'vitest';
import * as api from './api';

const all = ['instagram','youtube','linkedin','tiktok','facebook','x'];
const accounts = all.map(platform => ({id: platform+'-account',platform,status:'connected'}));
const posts = all.map(platform => ({id: platform+'-post',platform}));
const allowed = ['youtube','tiktok'];
const metrics = {published:1,views:2,likes:3,comments:4,shares:5};
const body = {
  project_id:'project',clip_index:1,mode:'draft' as const,
  targets:[{social_account_id:'youtube-account',caption:'test',platform_options:{made_for_kids:false}}]
};

function fakeFetch() {
  const mock=vi.fn(async (url: string, opt?: RequestInit) => {
    const data = url==='/api/social/platforms' ? {platforms:all.map(id=>({id,configured:true}))}
      : url==='/api/social/accounts' ? {accounts}
      : url==='/api/social/posts' && opt?.method==='POST' ? {posts:[],post:null}
      : url==='/api/social/posts' ? {posts}
      : url==='/api/social/posts/instagram-post' ? posts[0]
      : url==='/publishing' ? all.map(platform=>({platform,id:platform+'-plan'}))
      : url==='/api/social/analytics' ? {totals:{published:6,views:12,likes:18,comments:24,shares:30},by_platform:Object.fromEntries(all.map(id=>[id,metrics])),recent_published:posts}
      : {};
    return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
  });
  vi.stubGlobal('fetch',mock);return mock;
}
afterEach(()=>vi.unstubAllGlobals());
describe('Studio API client focus',()=>{
  it('repairs a paused YouTube item with a metadata PATCH only, never dispatching',async()=>{
    const mock=vi.fn(async (url:string,opt?:RequestInit)=>{
      const old={id:'paused',platform:'youtube',status:'needs_audience',platform_options:{category_id:'22'}};
      const response=opt?.method==='PATCH'
        ? {...old,status:'draft',mode:'draft',scheduled_at:null,platform_options:JSON.parse(String(opt.body)).platform_options}
        : old;
      return Response.json(response);
    });
    vi.stubGlobal('fetch',mock);
    await expect(api.saveYouTubePostAudience('paused',undefined)).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
    const draft=await api.saveYouTubePostAudience('paused',false);
    expect(draft.status).toBe('draft');
    expect(draft.scheduled_at).toBeNull();
    expect(draft.platform_options).toEqual({category_id:'22',made_for_kids:false});
    expect(mock.mock.calls.map(([url,opt])=>[url,opt?.method||'GET'])).toEqual([
      ['/api/social/posts/paused','GET'],['/api/social/posts/paused','PATCH']
    ]);
  });

  it('requires an explicitly chosen audience for each YouTube target and leaves TikTok unchanged', async()=>{
    const mock=fakeFetch();
    for(const mode of ['draft','immediate','scheduled'] as const) {
      await expect(api.createSocialPosts({...body, mode, targets:[{social_account_id:'youtube-account'}]})).rejects.toThrow('Made for Kids');
      await expect(api.createSocialPosts({...body, mode, targets:[{social_account_id:'youtube-account',platform_options:{made_for_kids:'false'}}]})).rejects.toThrow('Made for Kids');
    }
    expect(mock.mock.calls.filter(([url,opt])=>url==='/api/social/posts' && opt?.method==='POST')).toHaveLength(0);
    for(const choice of [true,false]){
      await api.createSocialPosts({...body,targets:[{social_account_id:'youtube-account',platform_options:{made_for_kids:choice}},{social_account_id:'tiktok-account'}]});
      const sent=JSON.parse(String(mock.mock.calls.at(-1)?.[1]?.body));
      expect(sent.targets[0].platform_options.made_for_kids).toBe(choice);
      expect(sent.targets[1].platform_options).toBeUndefined();
    }
  });
  it('blocks YouTube URL imports and legacy YouTube planning before any request', async()=>{
    const mock=fakeFetch();
    await expect(api.importUrl({url:'https://youtu.be/abc'})).rejects.toThrow('YouTube video downloads');
    for (const url of [
      'https://vm.tiktok.com/short',
      'https://tiktok.com/@creator/video/123',
      'https://v1.tiktokcdn-us.com/video.mp4',
      'https://clips.twitch.tv/ExampleSlug',
      'https://kick.com/channel/videos/123',
    ]) await expect(api.importUrl({url})).rejects.toThrow();
    await expect(api.createPlan('p',1,{platform:'youtube'})).rejects.toThrow('connected YouTube channel');
    await expect(api.searchVideos('test','youtube')).rejects.toThrow('search is unavailable');
    expect(mock).not.toHaveBeenCalled();
    await api.importUrl({url:'https://example.test/owned.mp4'});
    expect(mock.mock.calls.at(-1)?.[0]).toBe('/projects/import-url');
  });

  it('filters mixed provider server responses, keeps both active',async()=>{
    fakeFetch();
    expect((await api.getSocialPlatforms()).platforms.map(x=>x.id)).toEqual(allowed);
    expect((await api.listSocialAccounts()).map(x=>x.platform)).toEqual(allowed);
    expect((await api.listSocialPosts()).map(x=>x.platform)).toEqual(allowed);
    expect((await api.listPublishing()).map(x=>x.platform)).toEqual(allowed);
    const analytics=await api.getSocialAnalytics();
    expect(Object.keys(analytics.by_platform)).toEqual(allowed);
    expect(analytics.recent_published.map(x=>x.platform)).toEqual(allowed);
    expect(analytics.totals.views).toBe(2); // YouTube raw counts are never aggregated
    expect(analytics.totals.published).toBe(2);
  });
  it('rejects inactive new connection, scheduling, and stale account targets before sending',async()=>{
    const mock=fakeFetch();
    await expect(api.startSocialOAuth('instagram')).rejects.toThrow();
    await expect(api.createPlan('p',1,{platform:'facebook'})).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
    await expect(api.createSocialPosts({...body,targets:[{social_account_id:'instagram-account'}]})).rejects.toThrow();
    expect(mock.mock.calls.map(c=>c[0])).toEqual(['/api/social/accounts']);
    await api.createSocialPosts(body);
    expect(mock.mock.calls.some(c=>c[0]==='/api/social/posts'&&c[1]?.method==='POST')).toBe(true);
  });
  it('prevents a hidden historical post from being published, retried or synced',async()=>{
    const mock=fakeFetch();
    await expect(api.publishSocialPostNow('instagram-post')).rejects.toThrow();
    await expect(api.retrySocialPost('instagram-post')).rejects.toThrow();
    await expect(api.syncSocialPostAnalytics('instagram-post')).rejects.toThrow();
    expect(mock.mock.calls.every(c=>c[0]==='/api/social/posts/instagram-post'&&!c[1]?.method)).toBe(true);
  });
});
