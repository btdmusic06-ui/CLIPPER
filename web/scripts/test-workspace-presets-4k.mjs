import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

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
const {
  FILTER_PRESETS,
  FILTER_BY_ID,
  filterCats,
  filterCss,
  EFFECT_PRESETS,
  EFFECT_BY_ID,
  effectCats,
  TRANSITION_PRESETS,
  TRANSITION_BY_ID,
  transitionCats,
  TEXT_STYLE_PRESETS,
  TEXT_STYLE_BY_ID,
  textStyles,
  textStyleCats,
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_BY_ID,
  CAPTION_ANIMATIONS,
  captionStyleCats,
  STICKER_PRESETS,
  STICKER_BY_ID,
  stickerCats,
  TEMPLATE_PRESETS,
  templateCats,
  stock,
  clip,
  title,
  applyTemplateStyle,
  ratios,
} = await import('../../desktop/src/renderer/src/workspace/model.js');
const {
  EXPORT_RESOLUTIONS,
  EXPORT_FPS_OPTIONS,
  EXPORT_QUALITIES,
  MAX_EXPORT_EDGE,
  MAX_EXPORT_PIXELS,
  MIN_EXPORT_BITRATE,
  MAX_EXPORT_BITRATE,
  normalizeResolutionId,
  resolveExportDimensions,
  targetVideoBitrate,
  estimateExportBytes,
  formatBytes,
  getExportWarning,
  selectExportMimeTypes,
  selectBestExportMime,
  describeCodec,
} = await import('../../desktop/src/renderer/src/workspace/exportConfig.js');
const { checkRevision, canDirectExport, checkDirectExport, renderRevision } = await import('../../desktop/src/renderer/src/workspace/revision.js');
const { makeCaptions } = await import('../../desktop/src/renderer/src/workspace/project.js');
hook.deregister();

const DANGEROUS_PATTERN = /https?:\/\/|dangerouslySetInnerHTML|<script|javascript:|onerror\s*=|onload\s*=|<iframe|eval\(|new Function/i;

function assertUniqueAndSafe(items, idKey, label) {
  const seen = new Set();
  for (const item of items) {
    const id = item[idKey];
    assert.equal(typeof id, 'string', `${label} item missing string ${idKey}`);
    assert.ok(id.trim().length > 0, `${label} item has blank ${idKey}`);
    assert.ok(!seen.has(id), `${label} has duplicate id: ${id}`);
    seen.add(id);
    const serialized = JSON.stringify(item);
    assert.ok(!DANGEROUS_PATTERN.test(serialized), `${label} item ${id} contains forbidden URL or HTML pattern`);
  }
}

test('all 7 preset catalogs meet expanded counts, have unique IDs, valid categories, and zero external URLs/HTML', () => {
  assert.ok(TEXT_STYLE_PRESETS.length >= 50, `expected >= 50 text styles, got ${TEXT_STYLE_PRESETS.length}`);
  assert.ok(STICKER_PRESETS.length >= 90, `expected >= 90 stickers, got ${STICKER_PRESETS.length}`);
  assert.ok(EFFECT_PRESETS.length >= 40, `expected >= 40 effects, got ${EFFECT_PRESETS.length}`);
  assert.ok(TRANSITION_PRESETS.length >= 34, `expected >= 34 transitions, got ${TRANSITION_PRESETS.length}`);
  assert.ok(CAPTION_STYLE_PRESETS.length >= 30, `expected >= 30 caption styles, got ${CAPTION_STYLE_PRESETS.length}`);
  assert.ok(CAPTION_ANIMATIONS.length >= 8, `expected >= 8 caption animations, got ${CAPTION_ANIMATIONS.length}`);
  assert.ok(FILTER_PRESETS.length - 1 >= 50, `expected >= 50 filters (excl Original), got ${FILTER_PRESETS.length - 1}`);
  assert.ok(TEMPLATE_PRESETS.length >= 25, `expected >= 25 templates, got ${TEMPLATE_PRESETS.length}`);

  assertUniqueAndSafe(TEXT_STYLE_PRESETS, 'id', 'textStyles');
  assertUniqueAndSafe(STICKER_PRESETS, 'id', 'stickers');
  assertUniqueAndSafe(EFFECT_PRESETS, 'id', 'effects');
  assertUniqueAndSafe(TRANSITION_PRESETS, 'id', 'transitions');
  assertUniqueAndSafe(CAPTION_STYLE_PRESETS, 'id', 'captionStyles');
  assertUniqueAndSafe(FILTER_PRESETS, 'id', 'filters');
  assertUniqueAndSafe(TEMPLATE_PRESETS, 'name', 'templates');

  // Verify all legacy names remain present for draft backwards compatibility
  for (const name of ['Cinematic', 'Classic', 'Editorial', 'Bold', 'Highlight', 'Subtitle', 'Outline', 'Karaoke']) {
    assert.ok(TEXT_STYLE_BY_ID[name], `missing legacy text style ${name}`);
    assert.ok(textStyles.includes(name));
  }
  for (const name of ['Original', 'Teal night', 'Warm film', 'Dusk', 'B&W', 'Noir', 'City pop', 'Vintage', 'Fade', 'Golden', 'Clean', 'Ocean', 'Chrome', 'Candy']) {
    assert.ok(FILTER_BY_ID[name], `missing legacy filter ${name}`);
  }
  for (const name of ['Dream', 'Vignette', 'VHS', 'B&W', 'Soft glow', 'Invert', 'Shake', 'Chromatic', 'Blur', 'Flash', 'Pulse', 'Pixelate']) {
    assert.ok(EFFECT_BY_ID[name], `missing legacy effect ${name}`);
  }
  for (const name of ['Dissolve', 'Zoom', 'Flash', 'Slide left', 'Blur', 'Glitch', 'Circle', 'Fade black', 'Light leak', 'Wipe', 'Slide up', 'Push', 'Fade white', 'Focus', 'Shake']) {
    assert.ok(TRANSITION_BY_ID[name], `missing legacy transition ${name}`);
  }

  // Verify category maps reference valid preset IDs
  for (const list of Object.values(filterCats)) for (const id of list) assert.ok(FILTER_BY_ID[id]);
  for (const list of Object.values(effectCats)) for (const id of list) assert.ok(EFFECT_BY_ID[id]);
  for (const list of Object.values(transitionCats)) for (const id of list) assert.ok(TRANSITION_BY_ID[id]);
  for (const list of Object.values(textStyleCats)) for (const id of list) assert.ok(TEXT_STYLE_BY_ID[id]);
  for (const list of Object.values(captionStyleCats)) for (const id of list) assert.ok(CAPTION_STYLE_BY_ID[id]);
  for (const list of Object.values(stickerCats)) for (const id of list) assert.ok(STICKER_BY_ID[id]);
  assert.ok(templateCats.length >= 8);

  // Verify every template references valid stock items, filters, effects, transitions, styles, and stickers
  for (const tpl of TEMPLATE_PRESETS) {
    assert.ok(ratios.includes(tpl.ratio), `template ${tpl.name} invalid ratio ${tpl.ratio}`);
    assert.ok(stock[tpl.cover], `template ${tpl.name} invalid cover ${tpl.cover}`);
    for (const item of tpl.items) assert.ok(stock[item], `template ${tpl.name} invalid stock item ${item}`);
    if (tpl.filter) assert.ok(FILTER_BY_ID[tpl.filter], `template ${tpl.name} invalid filter ${tpl.filter}`);
    if (tpl.effect && tpl.effect !== 'None') assert.ok(EFFECT_BY_ID[tpl.effect], `template ${tpl.name} invalid effect ${tpl.effect}`);
    assert.ok(TRANSITION_BY_ID[tpl.transition], `template ${tpl.name} invalid transition ${tpl.transition}`);
    if (tpl.textStyle) assert.ok(TEXT_STYLE_BY_ID[tpl.textStyle], `template ${tpl.name} invalid textStyle ${tpl.textStyle}`);
    if (tpl.captionStyle) assert.ok(CAPTION_STYLE_BY_ID[tpl.captionStyle], `template ${tpl.name} invalid captionStyle ${tpl.captionStyle}`);
    if (tpl.sticker) assert.ok(STICKER_BY_ID[tpl.sticker], `template ${tpl.name} invalid sticker ${tpl.sticker}`);
  }
});

test('filter intensity scales deterministically between 0% (none) and 100%', () => {
  assert.equal(filterCss('Original', 100), 'none');
  assert.equal(filterCss('Teal & Orange', 0), 'none');
  const half = filterCss('Noir', 50);
  const full = filterCss('Noir', 100);
  assert.match(half, /grayscale\(0\.500\)/);
  assert.match(full, /grayscale\(1\.000\)/);
});

test('applyTemplateStyle updates styling without deleting or corrupting user source media', () => {
  const userClip = { ...clip({ id: 'source', kind: 'video', duration: 8 }), id: 'user-clip-1' };
  const userCap = { ...title('Hello world', 0.5, 2, 'Subtitle'), kind: 'caption', id: 'user-cap-1' };
  const project = {
    name: 'My Video',
    ratio: '9:16',
    clips: [userClip],
    layers: [userCap],
    hidden: {},
    locked: {},
    markers: [],
    groups: {},
    captions: { spoken: 'Auto', bilingual: false, language: 'Spanish', keywords: true },
  };
  const tpl = TEMPLATE_PRESETS.find((t) => t.name === 'Viral Hook 3s');
  const res = applyTemplateStyle(project, tpl);
  assert.equal(res.project.clips.length, 1);
  assert.equal(res.project.clips[0].id, 'user-clip-1');
  assert.equal(res.project.clips[0].asset, 'source');
  assert.equal(res.project.clips[0].span, 8);
  assert.equal(res.project.clips[0].filter, tpl.filter);
  assert.equal(res.project.clips[0].effect, tpl.effect);
  // Preserves user's caption text while updating its style
  const cap = res.project.layers.find((l) => l.id === 'user-cap-1');
  assert.ok(cap);
  assert.equal(cap.text, 'Hello world');
  assert.equal(cap.style, tpl.captionStyle);
  // Adds template title & sticker overlays cleanly
  assert.ok(res.project.layers.some((l) => l.kind === 'text' && l.templateOverlay));
  assert.ok(res.project.layers.some((l) => l.kind === 'sticker' && l.templateOverlay));
});

test('caption_translation remains disabled and guarded for restored bilingual drafts', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected translation network call'));
  const source = { id: 'source', kind: 'video', duration: 6 };
  const restored = {
    clips: [clip(source)],
    layers: [],
    captions: { bilingual: true, language: 'French', style: 'Hormozi Bold', animation: 'Scale Punch' },
  };
  const cues = [{ start: 10, end: 12.5, text: 'Keep captions working offline' }];
  const session = { pid: 'p1', index: 1, source: { start: 10, end: 16 }, features: { caption_translation: false }, cues };
  const out = await makeCaptions(restored, session);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(out.layers.length, 1);
  assert.equal(out.layers[0].text, cues[0].text);
  assert.equal(out.layers[0].translation, '');
  assert.equal(out.layers[0].style, 'Hormozi Bold');
  assert.equal(out.layers[0].captionAnim, 'Scale Punch');
});

test('2K and 4K export dimension math produces exact even aspect-aware dimensions within safe bounds', () => {
  const expected = {
    '9:16': {
      '720p': [720, 1280],
      '1080p': [1080, 1920],
      '1440p': [1440, 2560],
      '4k': [2160, 3840],
    },
    '16:9': {
      '720p': [1280, 720],
      '1080p': [1920, 1080],
      '1440p': [2560, 1440],
      '4k': [3840, 2160],
    },
    '1:1': {
      '720p': [720, 720],
      '1080p': [1080, 1080],
      '1440p': [1440, 1440],
      '4k': [2160, 2160],
    },
    '4:5': {
      '720p': [720, 900],
      '1080p': [1080, 1350],
      '1440p': [1440, 1800],
      '4k': [2160, 2700],
    },
  };
  for (const ratio of ratios) {
    for (const res of EXPORT_RESOLUTIONS) {
      const dims = resolveExportDimensions(ratio, res.id);
      assert.ok(dims, `failed to resolve ${ratio} ${res.id}`);
      assert.deepEqual([dims.width, dims.height], expected[ratio][res.id]);
      assert.equal(dims.width % 2, 0);
      assert.equal(dims.height % 2, 0);
      assert.ok(dims.width <= MAX_EXPORT_EDGE && dims.height <= MAX_EXPORT_EDGE);
      assert.ok(dims.width * dims.height <= MAX_EXPORT_PIXELS);
    }
  }
  assert.equal(normalizeResolutionId(1440), '1440p');
  assert.equal(normalizeResolutionId(2160), '4k');
  assert.equal(normalizeResolutionId('2k'), '1440p');
  assert.equal(normalizeResolutionId('4K'), '4k');
  assert.equal(resolveExportDimensions('21:9', '4k'), null);
  assert.equal(resolveExportDimensions('16:9', '8k'), null);
});

test('2K/4K bitrate, size estimation, warnings, and codec fallback selection behave safely', () => {
  for (const res of EXPORT_RESOLUTIONS) {
    for (const fps of EXPORT_FPS_OPTIONS) {
      for (const q of EXPORT_QUALITIES) {
        const bps = targetVideoBitrate(res.id, fps, q.id);
        assert.ok(bps >= MIN_EXPORT_BITRATE && bps <= MAX_EXPORT_BITRATE);
        const bytes = estimateExportBytes(10, res.id, fps, q.id);
        assert.ok(bytes > 0);
      }
    }
  }
  assert.ok(targetVideoBitrate('4k', 60, 'max') > targetVideoBitrate('1440p', 30, 'high'));
  assert.ok(targetVideoBitrate('1440p', 30, 'high') > targetVideoBitrate('1080p', 30, 'high'));
  assert.match(formatBytes(25 * 1024 * 1024), /25\.0 MB/);

  const warn4k60 = getExportWarning('4k', 60, 60, 220 * 1024 * 1024);
  assert.ok(warn4k60.length >= 2);
  assert.ok(warn4k60.some((w) => /4K at 60 fps/i.test(w)));
  assert.ok(warn4k60.some((w) => /200 MB/i.test(w)));

  // High-res prioritizes H.264 High Level 5.2 / 5.1 when supported
  const mp4High = selectBestExportMime('4k', (m) => m.includes('avc1.640033') || m.includes('vp9'));
  assert.equal(mp4High, 'video/mp4;codecs=avc1.640033,mp4a.40.2');
  assert.equal(describeCodec(mp4High), 'MP4 · H.264 High L5.1');

  // Falls back cleanly to VP9 WebM when H.264 4K profiles are unsupported
  const vp9Fallback = selectBestExportMime('4k', (m) => m === 'video/webm;codecs=vp9,opus');
  assert.equal(vp9Fallback, 'video/webm;codecs=vp9,opus');
  assert.equal(describeCodec(vp9Fallback), 'WebM · VP9');

  // Candidate list preserves multiple fallbacks
  const list = selectExportMimeTypes('1440p', (m) => m.includes('avc1.640033') || m.includes('vp9') || m.includes('vp8'));
  assert.equal(list.length, 3);
  assert.equal(list[0], 'video/mp4;codecs=avc1.640033,mp4a.40.2');
  assert.equal(list[1], 'video/webm;codecs=vp9,opus');
});

test('revision validation accepts 1440p/4k and 24/30/60 fps while respecting plan locks', async (t) => {
  const source = { id: 'source', kind: 'video', duration: 5 };
  const project = { name: '4K Clip', clips: [clip(source)], ratio: '16:9', hidden: {}, layers: [] };
  const freeSession = { pid: 'p1', index: 1, features: { timeline_media: true }, account: { entitlements: { enforced: false } } };
  const proSession = { pid: 'p1', index: 1, features: { timeline_media: true }, account: { entitlements: { enforced: true, max_resolution: '4k' } } };
  const starterSession = { pid: 'p1', index: 1, features: { timeline_media: true }, account: { entitlements: { enforced: true, max_resolution: '1080p' } } };

  assert.equal(checkRevision(freeSession, project, '1440p', 60), '');
  assert.equal(checkRevision(freeSession, project, '4k', 24), '');
  assert.equal(checkRevision(proSession, project, 2160, 30), '');
  assert.match(checkRevision(starterSession, project, '1440p', 30), /plan/);
  assert.match(checkRevision(starterSession, project, '4k', 30), /plan/);
  assert.match(checkRevision(freeSession, project, '4k', 120), /frame rate/);

  // Verify renderRevision sends resolution: '4k' and fps: 60 to the backend timeline endpoint
  const rev = 'c'.repeat(32);
  const dl = '/projects/p1/edits/' + rev + '/download';
  t.mock.method(globalThis, 'fetch', async (url, req) => {
    assert.equal(url, '/projects/p1/clips/1/timeline');
    const body = JSON.parse(req.body);
    assert.equal(body.resolution, '4k');
    assert.equal(body.fps, 60);
    return Response.json({ revision: rev, download: dl });
  });
  const res = await renderRevision(proSession, project, '4k', { segments: [{ start: 0, end: 5, speed: 1 }], audio_tracks: [] }, null, 60);
  assert.equal(res.result.revision, rev);
});

test('direct-download policy requires affirmative watermark-free entitlement, owner and allowed resolution',()=>{
  const owner='a'.repeat(64),features={timeline_media:true,resolutions:['720p','1080p','1440p','4k']};
  const session={features,account:{creative_owner_id:owner,entitlements:{enforced:true,max_resolution:'4k',watermark_free:true}}};
  assert.equal(canDirectExport(session,'4k'),true);
  for(const account of [null,{creative_owner_id:owner,entitlements:{max_resolution:'4k',watermark_free:false}},{creative_owner_id:owner,entitlements:{}},{entitlements:{watermark_free:true,max_resolution:'4k'}},{creative_owner_id:owner,entitlements:{enforced:true,max_resolution:'1080p',watermark_free:true}}]){
    assert.equal(canDirectExport({features,account},'4k'),false);
  }
  assert.equal(canDirectExport({...session,features:{...features,resolutions:['720p','1080p']}},'4k'),false);
  const a={id:'source',kind:'video',duration:3};
  const project={ratio:'9:16',clips:[clip(a)],layers:[],hidden:{}};
  assert.equal(checkDirectExport(session,project,'4k',30),'');
  assert.match(checkDirectExport({...session,account:{...session.account,entitlements:{watermark_free:false}}},project,'4k',30),/unavailable/);
});

test('server short capture is rejected before a final timeline revision',async(t)=>{
  const src={id:'source',kind:'video',duration:5};
  const project={name:'Test',ratio:'9:16',clips:[clip(src)],layers:[],hidden:{}};
  const session={pid:'p1',index:1,features:{timeline_media:true},source:{start:0,end:5}};
  const fetch=t.mock.method(globalThis,'fetch',async(url)=>{
    assert.equal(url,'/projects/p1/editor-assets');
    return Response.json({id:'c'.repeat(32),kind:'video',name:'short.mp4',width:720,height:1280,bytes:9,duration:4.85,has_audio:true,preview_url:url+'/'+'c'.repeat(32)+'/media'});
  });
  await assert.rejects(renderRevision(session,project,'720p',null,new Blob(['synthetic'],{type:'video/mp4'})),/incomplete capture/);
  assert.equal(fetch.mock.callCount(),1);
});
