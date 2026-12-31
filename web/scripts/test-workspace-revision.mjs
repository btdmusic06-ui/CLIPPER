import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Match Next's shared renderer aliases and run the actual API adapter against
// an in-memory fetch stub. No server, account or media files are required.
const library = new URL('../../desktop/src/renderer/src/lib/', import.meta.url);
const hook = registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('@studio/lib/')) return next(new URL(id.slice(12) + '.ts', library).href);
    if (context.parentURL?.includes('/workspace/') && id.startsWith('../lib/')) return next(id + '.ts');
    if (/\/(workspace|effects)\//.test(context.parentURL ?? '') && /^((\.\.\/)+effects\/|\.\/)\w+$/.test(id)) return next(id + '.ts');
    if (context.parentURL?.includes('/workspace/') && id === '@fix-webm-duration/fix') return next(id, { ...context, parentURL: import.meta.url });
    if (context.parentURL?.startsWith(library.href)) {
      if (id.startsWith('./')) return next(id + '.ts');
      if (id === 'zod') return next(id, { ...context, parentURL: import.meta.url });
    }
    return next(id);
  },
});
// Loaded after the hook, which static imports would run ahead of.
const { clip, audioClip, ratios, title } = await import('../../desktop/src/renderer/src/workspace/model.js');
const { nativeParts, checkRevision, renderRevision } = await import('../../desktop/src/renderer/src/workspace/revision.js');
const { makeCaptions, compatibleRevision } = await import('../../desktop/src/renderer/src/workspace/project.js');
hook.deregister();

const session = {
  pid: 'test',
  index: 2,
  clean: true,
  aligned: true,
  source: { start: 10, end: 15 },
  features: { timeline_media: true },
};
const source = { id: 'source', kind: 'video', duration: 5 };
test('a bilingual draft can generate timed captions when translation is offline', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected translation request'));
  const restored = { clips: [clip(source)], layers: [], captions: { bilingual: true, language: 'Spanish' } };
  const cues = [{ start: 11, end: 13, text: 'Keep my transcript' }];
  const result = await makeCaptions(restored, { ...session, cues });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(result.layers[0].text, cues[0].text);
  assert.equal(result.layers[0].translation, '');
  assert.equal(result.layers[0].start, 1);
  assert.equal(result.layers[0].span, 2);
});
const music = { id: 'music-track', kind: 'audio', assetId: 'f'.repeat(32), duration: 3 };
const assets = { source, [music.id]: music };
const project = { name: 'Test', clips: [clip(source)], ratio: '9:16', hidden: {}, layers: [] };
const revision = 'a'.repeat(32),
  download = '/projects/test/edits/' + revision + '/download';

test('source edits keep absolute bounds, project audio keeps its output-clock placement', async (t) => {
  const picture = { ...project.clips[0], in: 1.6, span: 3.400000000000001, speed: 0.5, muted: true };
  const audio = { ...audioClip(music, 2.4), speed: 1.25, volume: -6 };
  const edit = { ...project, clips: [picture], layers: [audio] };
  const draft = nativeParts(session, edit, assets);
  assert.deepEqual(draft.segments, [
    { start: 11.6, end: 15, speed: 0.5, asset_id: null, audio_gain_db: 0, audio_muted: true },
  ]);
  assert.deepEqual(draft.audio_tracks, [
    {
      start: 0,
      end: 3,
      timeline_start: 2.4,
      speed: 1.25,
      asset_id: music.assetId,
      gain_db: -6,
      fade_in_s: 0.25,
      fade_out_s: 0.8,
      muted: false,
    },
  ]);
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, '/projects/test/clips/2/timeline');
    assert.deepEqual(JSON.parse(request.body), {
      ...draft,
      transition: 'cut',
      ratio: '9:16',
      resolution: '720p',
      fps: 30,
      caption_mode: 'source',
    });
    return Response.json({ revision, download });
  });
  assert.equal((await renderRevision(session, edit, 720, draft)).result.download, download);
});

test('composed layers, effects, exported source pixels and incompatible timings require recording', () => {
  assert.equal(nativeParts({ ...session, clean: false }, project, assets), null);
  for (const delta of [
    { layers: [title('Title', 1)] },
    { ratio: '16:9' },
    { layers: [audioClip(music, 4)] },
    { clips: [{ ...project.clips[0], speed: 4 }] },
    { clips: [{ ...project.clips[0], effect: 'Blur' }] },
  ])
    assert.equal(nativeParts(session, { ...project, ...delta }, assets), null);
});

test('invalid exports and plan limits fail before upload', async (t) => {
  const restricted = { ...session, account: { entitlements: { enforced: true, max_resolution: '720p' } } };
  for (const ratio of ratios) assert.equal(checkRevision(restricted, { ...project, ratio }, 720), '');
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected network');
  });
  await assert.rejects(renderRevision(restricted, project, 1080, null), /plan/);
  await assert.rejects(renderRevision(session, { ...project, ratio: '5:4' }, 720, null), /ratio/);
  await assert.rejects(
    renderRevision(session, { ...project, clips: [clip(source, 121)] }, 720, null),
    /120 seconds/,
  );
  await assert.rejects(renderRevision(session, project, 720, null, new Blob([])), /playable/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('a busy renderer can retry the same uploaded mix without consuming another media slot', async (t) => {
  let uploads = 0,
    renders = 0;
  const id = 'b'.repeat(32),
    recorded = new Blob(['fixture'], { type: 'video/mp4' });
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (url === '/projects/test/editor-assets') {
      uploads++;
      const file = request.body.get('file');
      return Response.json({
        id,
        kind: 'video',
        name: file.name,
        width: 720,
        height: 1280,
        bytes: file.size,
        duration: 5.03,
        has_audio: true,
        preview_url: url + '/' + id + '/media',
      });
    }
    assert.equal(url, '/projects/test/clips/2/timeline');
    assert.deepEqual(JSON.parse(request.body).segments, [{ asset_id: id, start: 0, end: 5, speed: 1 }]);
    return ++renders === 1
      ? Response.json({ detail: 'Busy' }, { status: 409 })
      : Response.json({ revision, download });
  });
  await assert.rejects(renderRevision(session, project, 720, null, recorded), /Busy/);
  assert.equal((await renderRevision(session, project, 720, null, recorded)).result.revision, revision);
  assert.equal(uploads, 1);
  assert.equal(renders, 2);
});

test('all supported resolutions map to engine identifiers and enforce capability limits', async (t) => {
  const full = { ...session, features: {...session.features,resolutions:['720p','1080p','1440p','4k']} };
  assert.equal(checkRevision(full, project, 2160), '');
  assert.notEqual(checkRevision({...full,features:{...full.features,resolutions:['720p','1080p']}},project,2160),'');
  const fetch=t.mock.method(globalThis,'fetch',async (url,req)=>{
    const payload=JSON.parse(req.body);
    assert.equal(payload.resolution,'4k');
    assert.equal(url,'/projects/test/clips/2/timeline');
    return Response.json({revision,download});
  });
  assert.equal((await renderRevision(full,project,2160,nativeParts(full,project,assets))).result.revision,revision);
  assert.equal(fetch.mock.callCount(),1);
});

test('effect recipe properties force the actual layered capture route',()=>{
  for (const key of ['transitionRecipe','overlayRecipe','lookRecipe']) {
    assert.equal(nativeParts(session,{...project,clips:[{...project.clips[0],[key]:{id:'recipe',params:{}}}]},assets),null);
  }
});

test('source-baked captions are preserved unless the user explicitly adds another layer',async()=>{
  const existing={...session,source:{...session.source,source_has_captions:true},cues:[{start:11,end:13,text:'Actual words'}]};
  const draft={...project,captions:{keywords:false}};
  await assert.rejects(makeCaptions(draft,existing),/burned into/);
  const added=await makeCaptions({...draft,captions:{...draft.captions,addOverBaked:true}},existing);
  assert.equal(added.layers[0].text,'Actual words');
});

test('compatible prior source/media revisions reopen with exact source and output clocks',()=>{
  const base={...session,source:{...session.source,words:[]},initial:{...project,captions:{}}};
  const item={revision,revisionSpec:{editor_draft:{segments:[{start:11,end:14,speed:1.5,audio_gain_db:-3}],audio_tracks:[{asset_id:music.assetId,start:0,end:1,timeline_start:.5,speed:1,gain_db:-6,fade_in_s:0,fade_out_s:0}],ratio:'9:16',caption_mode:'source',transition:'cut'}}};
  const media={...assets,['asset-'+music.assetId]:{...music,id:'asset-'+music.assetId}};
  const restored=compatibleRevision(base,item,media);
  assert(restored);assert.equal(restored.clips[0].in,1);assert.equal(restored.clips[0].span,3);
  assert.equal(restored.clips[0].speed,1.5);assert.equal(restored.clips[0].volume,-3);
  assert.equal(restored.layers[0].start,.5);assert.equal(restored.layers[0].span,1);assert.equal(restored.layers[0].volume,-6);
  for(const incompatible of [{caption_mode:'generate'},{transition:'fade'},{audio:{source_regions:[]}}]){
    assert.equal(compatibleRevision(base,{...item,revisionSpec:{editor_draft:{...item.revisionSpec.editor_draft,...incompatible}}},media),null);
  }
});

test('incomplete layered capture cannot create a final revision', async(t)=>{
  const fetch=t.mock.method(globalThis,'fetch',async(url)=>{
    assert.equal(url,'/projects/test/editor-assets','must not send a timeline render for short capture');
    return Response.json({id:'c'.repeat(32),kind:'video',name:'test-mix.mp4',width:720,height:1280,bytes:9,has_audio:true,duration:4.85,preview_url:'/projects/test/editor-assets/'+'c'.repeat(32)+'/media'});
  });
  await assert.rejects(renderRevision({...session},project,720,null,new Blob(['synthetic'],{type:'video/mp4'})),/incomplete capture/);
  assert.equal(fetch.mock.callCount(),1);
});
test('only modern editor renders and standalone Effects is absent from the main sidebar',async()=>{
  const {readFileSync}=await import('node:fs');
  const root=new URL('../../desktop/src/renderer/src/',import.meta.url);
  const app=readFileSync(new URL('App.tsx',root),'utf8');
  const sidebar=readFileSync(new URL('components/StudioSidebar.tsx',root),'utf8');
  const library=readFileSync(new URL('workspace/Library.jsx',root),'utf8');
  assert.match(app,/import\('\.\/workspace\/Workspace'\)/);
  assert.doesNotMatch(app,/import\('\.\/views\/(Editor|EffectsView)'\)/);
  assert.doesNotMatch(sidebar,/targetView:\s*'effects'/);
  assert.match(app,/Effects in your editor/);
  assert.match(library,/RecipeLibrary/);
  assert.match(library,/\['Effects', 'Sparkles'\]/);
});
