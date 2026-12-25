import {afterEach, describe, expect, it, vi} from 'vitest';
import * as api from './api';

const all = ['instagram','youtube','linkedin','tiktok','facebook','x'];
const accounts = all.map(platform => ({id: platform+'-account',platform,status:'connected'}));
const posts = all.map(platform => ({id: platform+'-post',platform}));
const allowed = ['youtube','tiktok'];
const metrics = {published:1,views:2,likes:3,comments:4,shares:5};
const body = {
  project_id:'project',clip_index:1,mode:'draft' as const,
  targets:[{social_account_id:'youtube-account',caption:'test'}]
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
  it('filters mixed provider server responses, keeps both active',async()=>{
    fakeFetch();
    expect((await api.getSocialPlatforms()).platforms.map(x=>x.id)).toEqual(allowed);
    expect((await api.listSocialAccounts()).map(x=>x.platform)).toEqual(allowed);
    expect((await api.listSocialPosts()).map(x=>x.platform)).toEqual(allowed);
    expect((await api.listPublishing()).map(x=>x.platform)).toEqual(allowed);
    const analytics=await api.getSocialAnalytics();
    expect(Object.keys(analytics.by_platform)).toEqual(allowed);
    expect(analytics.recent_published.map(x=>x.platform)).toEqual(allowed);
    expect(analytics.totals.views).toBe(4);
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
