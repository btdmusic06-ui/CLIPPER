import * as api from '../lib/api';
import { readSavedCaptionCues, seedCaptionCues } from '../lib/manualCaptions';
import { isResolutionLocked } from '../lib/format';
import { readSavedEditorDraft } from '../lib/timelineRestore';
import { DEFAULT_AUDIO, DEFAULT_BRAND, DEFAULT_REFRAME } from '../lib/types';
import { clip, audioClip, stock, ratios, aspect, title, phase, sequence, length, finish, clamp, retiredAudioPlaceholders } from './model.js';
import { readDraft, readRevisionDraft, attachLocal } from './drafts.js';

const wait = (el, event, signal, timeout = 16000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => complete(false), timeout);
    const complete = (ok) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', fail);
      el.removeEventListener('error', fail);
      el.removeEventListener(event, ready);
      ok ? resolve() : reject(new Error('Video unavailable. Check your connection and retry.'));
    };
    const fail = () => complete(false),
      ready = () => complete(true);
    signal.addEventListener('abort', fail, { once: true });
    el.addEventListener('error', fail, { once: true });
    el.addEventListener(event, ready, { once: true });
    if (signal.aborted) fail();
  });

// Only request the frames needed for the visible timeline. No third-party URLs.
export async function inspectVideo(src, signal, count = 1) {
  signal.throwIfAborted();
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'metadata';
  try {
    const promise = wait(el, 'loadedmetadata', signal);
    el.src = src;
    await promise;
    const width = el.videoWidth,
      height = el.videoHeight,
      duration = el.duration;
    if (!width || !height || !Number.isFinite(duration) || duration < 0.1)
      throw Error('This video has no playable frames.');
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    const frames = [];
    canvas.width = count === 1 ? 288 : 140;
    canvas.height = clamp(Math.round((canvas.width * height) / width), 16, 512);
    for (let i = 0; i < count; i++) {
      const loaded = wait(el, 'seeked', signal, 4500);
      el.currentTime = count === 1 ? Math.min(0.45, duration * 0.3) : (duration * (i + 0.48)) / count;
      await loaded;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.78));
    }
    return { duration, width, height, thumb: frames[0], frames };
  } finally {
    el.removeAttribute('src');
    el.load();
  }
}

const safeId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s);
export const revisionAsset = (pid, r) => ({
  id: 'revision-' + r.revision,
  name: 'Revision ' + r.revision.slice(0, 8),
  custom: true,
  kind: 'video',
  src: '/projects/' + pid + '/edits/' + r.revision + '/download',
  duration: Number(r.spec?.duration || r.duration || 0),
  revision: r.revision,
  revisionSpec: r.spec || null,
  remote: true,
});
export async function openProject(props, signal, urls) {
  const { projectId: pid, index, caps, account } = props;
  if (!safeId(pid) || !Number.isInteger(index) || index < 1) throw Error('Unknown project or clip.');
  const [project, clips, session, engine] = await Promise.all([
    api.getProject(pid, signal),
    api.getClips(pid, signal),
    api.getSession(),
    api.getCapabilities().catch(() => caps),
  ]);
  signal.throwIfAborted();
  // Another tab can switch the signed-in user while Studio is still open.
  // Use only the server's stable account identifier, even on team projects.
  const owner = session.account?.creative_owner_id;
  if (!session.authenticated || owner !== account?.creative_owner_id || project.id !== pid) {
    throw Error('Your Studio session changed. Refresh Studio before opening this draft.');
  }
  const source = clips[index - 1];
  if (
    !source ||
    !Number.isFinite(source.start) ||
    !Number.isFinite(source.end) ||
    source.start < 0 ||
    source.end <= source.start
  ) {
    throw Error('This clip is not available. Return to clips to select another one.');
  }
  const sourceDuration = source.end - source.start;
  const key = /^[a-f0-9]{64}$/.test(owner) ? JSON.stringify([owner, pid, index, source.start, source.end]) : null;
  const features = engine?.features || {};
  const original = '/projects/' + pid + '/clips/' + index + '/download';
  const clean = '/projects/' + pid + '/clips/' + index + '/caption-preview';
  const name = source.title?.trim() || project.title?.trim() || 'Clip ' + index;
  const data = await Promise.all([
    api.getRevisions(pid, signal).catch(() => []),
    features.timeline_media ? api.listEditorAssets(pid, signal).catch(() => []) : [],
    readDraft(key),
    inspectVideo(original, signal).catch(() => null),
    api.listClipDubs(pid, index).catch(() => []),
  ]);
  signal.throwIfAborted();
  const [revisions, imports, prior, preview, dubs] = data;
  let src = original,
    metadata = preview;
  const local = prior?.project;
  // Older exports may contain cuts or hard subtitles. Align the editable source
  // and transcript before offering automatic cues, never scale the text to fit.
  const needsClean =
    !preview ||
    Math.abs(preview.duration - sourceDuration) > 0.23 ||
    (source.words?.length > 0 && source.caption_mode !== 'source');
  const wantClean = local ? prior.clean : needsClean;
  if (wantClean && (features.manual_caption_cues || prior?.clean)) {
    try {
      const prepared = await api.prepareCaptionPreview(pid, index, signal);
      if (prepared.download !== clean) throw Error('Unexpected preview path');
      metadata = await inspectVideo(clean, signal);
      src = clean;
    } catch {
      if (prior?.clean) throw Error('The saved draft needs the clean source. Retry when the engine is ready.');
    }
  }
  signal.throwIfAborted();
  if (!metadata) throw Error('Unable to load the clip. Retry or return to clips.');
  const aligned = Math.abs(metadata.duration - sourceDuration) <= 0.23;
  const main = { id: 'source', name, kind: 'video', src, custom: true, remote: true, ...metadata };
  if (aligned) main.duration = sourceDuration;
  const currentRevs = revisions.filter((r) => Number(r.spec?.index) === index && safeId(r.revision));
  const assets = { source: main };
  if (src === clean && preview)
    assets.original = {
      id: 'original',
      name: 'Original export',
      kind: 'video',
      src: original,
      custom: true,
      remote: true,
      ...preview,
    };
  for (const a of imports)
    assets['asset-' + a.id] = {
      ...a,
      id: 'asset-' + a.id,
      assetId: a.id,
      src: a.preview_url,
      remote: true,
      custom: true,
    };
  for (const r of currentRevs) {
    const a = revisionAsset(pid, r);
    assets[a.id] = a;
  }
  for (const d of dubs) if (/^[a-f0-9]{32}$/.test(d.id)) assets['dub-'+d.id] = { id: 'dub-'+d.id, kind: 'video', custom:true, remote:true, name: 'Dubbed ' + String(d.target_language).toUpperCase(), src: api.dubDownloadUrl(pid,d.id), duration: 0 };
  Object.assign(assets, stock, attachLocal(prior?.files || [], urls));
  const ratio = ratios.reduce((a, b) =>
    Math.abs(aspect(a) - main.width / main.height) < Math.abs(aspect(b) - main.width / main.height) ? a : b,
  );
  const initial = {
    name,
    ratio,
    clips: [clip(main)],
    layers: [],
    hidden: {},
    locked: {},
    markers: [],
    groups: {},
    captions: {
      spoken: 'Auto',
      bilingual: false,
      language: 'Spanish',
      keywords: true,
      emoji: false,
      fillers: false,
    },
  };
  const cues =
    aligned && (src === clean || !needsClean)
      ? (readSavedCaptionCues(currentRevs[0]?.spec?.caption_cues, source) ??
        seedCaptionCues(source.words || [], source) ??
        [])
      : [];
  Object.assign(assets, retiredAudioPlaceholders(local, assets));
  if (local && [...local.clips, ...local.layers].some((c) => c.asset && !Object.hasOwn(assets, c.asset))) {
    throw Error(
      'A file in your saved draft could not be loaded. The draft is unchanged. Check project access and retry.',
    );
  }
  if (local) {
    for (const id of new Set([...local.clips, ...local.layers].map((c) => c.asset).filter(Boolean))) {
      const a = assets[id];
      if (a.kind === 'video' && !a.duration) Object.assign(a, await inspectVideo(a.src, signal));
    }
  }
  return {
    pid,
    index,
    key,
    clips,
    features,
    dubbingReady: engine?.wave_b?.ai_video_dubbing === 'ready',
    dubLanguages: engine?.tts?.languages || null,
    source,
    assets,
    initial,
    cues,
    aligned,
    clean: src === clean,
    project: local || initial,
    requestedRevision: props.restoreRevision && currentRevs.some((r) => r.revision === props.restoreRevision) ? props.restoreRevision : null,
    blocked: prior?.blocked || !key,
    restored: !!local,
    generation: prior?.generation ?? null,
    favorites: prior?.favorites || [],
    presets: prior?.presets || [],
    allowedResolutions: ['720p', '1080p', '1440p', '4k'].filter((id) =>
      (!Array.isArray(features.resolutions) || features.resolutions.includes(id)) && !isResolutionLocked(id, account).locked
    ),
    account,
    revision: prior?.revision || null,
  };
}

// A server draft contains its real source clock and audio asset references.
// Restore only settings that can be represented exactly by this timeline. The
// immutable saved MP4 is a separately labeled recovery path for other edits.
export function compatibleRevision(session, a, assets) {
  const spec = a.revisionSpec;
  if (!spec || !spec.editor_draft) return null;
  const media = Object.values(assets).filter((x) => x.assetId).map((x) => ({ ...x, id: x.assetId }));
  const saved = readSavedEditorDraft({ revision: a.revision, spec }, session.source, media);
  if (!saved || saved.captionMode !== 'source' || saved.transition !== 'cut' ||
      saved.useIntro || saved.useOutro || saved.brollOn ||
      JSON.stringify(saved.brand) !== JSON.stringify(DEFAULT_BRAND) ||
      JSON.stringify(saved.reframe) !== JSON.stringify(DEFAULT_REFRAME) ||
      JSON.stringify(saved.audio) !== JSON.stringify(DEFAULT_AUDIO)) return null;
  const segments = saved.mediaDraft?.segments || saved.segments;
  const clips = [];
  for (const part of segments) {
    const source = !part.asset_id;
    const asset = assets[source ? 'source' : 'asset-' + part.asset_id];
    if (!asset || asset.kind !== 'video' || (source && (!session.clean || !session.aligned || saved.ratio !== '9:16')))
      return null;
    const offset = source ? session.source.start : 0;
    clips.push({
      ...clip(asset, part.end - part.start),
      in: part.start - offset,
      speed: part.speed ?? 1,
      volume: part.audio_gain_db ?? 0,
      muted: part.audio_muted === true,
      fit: !source,
    });
  }
  const layers = [];
  for (const part of saved.mediaDraft?.audio_tracks || []) {
    const asset = assets['asset-' + part.asset_id];
    if (!asset || asset.kind !== 'audio') return null;
    layers.push({
      ...audioClip(asset, part.timeline_start),
      in: part.start, span: part.end - part.start, speed: part.speed ?? 1,
      volume: part.gain_db ?? 0, muted: part.muted === true,
      fadeIn: part.fade_in_s ?? 0, fadeOut: part.fade_out_s ?? 0,
    });
  }
  return { ...session.initial, ratio: saved.ratio, clips, layers };
}
export async function prepareRevisionRestore(session, a, assets, urls, signal) {
  const current = await api.getSession();
  if (!current.authenticated || current.account?.creative_owner_id !== session.account?.creative_owner_id)
    throw Error('Your Studio session changed. Refresh Studio before restoring a revision.');
  const snapshot = await readRevisionDraft(session.key, a.revision).catch(() => null);
  signal.throwIfAborted();
  if (snapshot && snapshot.clean === session.clean) {
    const files = attachLocal(snapshot.files, urls);
    const available = { ...assets, ...files };
    Object.assign(available, retiredAudioPlaceholders(snapshot.project, available));
    if ([...snapshot.project.clips, ...snapshot.project.layers].every((c) => !c.asset || Object.hasOwn(available, c.asset)))
      return { project: snapshot.project, assets: available, kind: 'layers' };
  }
  const compatible = compatibleRevision(session, a, assets);
  if (compatible) return { project: compatible, assets, kind: 'layers' };
  const rendered = { ...a, ...await inspectVideo(a.src, signal) };
  const ratio = ratios.reduce((best, r) =>
    Math.abs(aspect(r) - rendered.width / rendered.height) < Math.abs(aspect(best) - rendered.width / rendered.height) ? r : best
  );
  return {
    project: { ...session.initial, ratio, clips: [{ ...clip(rendered), fit: true }], layers: [] },
    assets: { ...assets, [rendered.id]: rendered },
    kind: 'rendered',
  };
}

const codes = {
  English: 'en',
  Spanish: 'es',
  French: 'fr',
  German: 'de',
  Italian: 'it',
  Portuguese: 'pt',
  Japanese: 'ja',
  Korean: 'ko',
  Arabic: 'ar',
  Dutch: 'nl',
  Polish: 'pl',
  Hindi: 'hi',
  Chinese: 'zh',
};
const symbols = [
  [/\b(rain|storm|shower)\b/i, 'CloudRain'],
  [/\b(heart|love|like)\b/i, 'Heart'],
  [/\b(music|song|sound)\b/i, 'Music'],
  [/\b(fly|plane|flight)\b/i, 'Plane'],
  [/\b(camera|shoot|photo)\b/i, 'Camera'],
  [/\b(light|idea|learn|tip)\b/i, 'Lightbulb'],
  [/\b(day|sun|dawn)\b/i, 'Sunset'],
  [/\b(fire|hot|flame)\b/i, 'Flame'],
  [/\b(city|town)\b/i, 'Building2'],
  [/\b(time|minute|second)\b/i, 'Clock'],
  [/\b(train|metro)\b/i, 'TrainFront'],
];
function position(c, sourceTime) {
  const u = clamp((sourceTime - c.in) / c.span, 0, 1);
  if (!u || u === 1 || c.curve === 'None') return c.start + u * length(c);
  let a = 0,
    b = 1;
  for (let i = 0; i < 19; i++) {
    const m = (a + b) / 2;
    if (phase(c.points, m) < u) a = m;
    else b = m;
  }
  return c.start + (a + b) * 0.5 * length(c);
}
export async function makeCaptions(p, session) {
  const s = p.captions,
    { pid, index, cues, source } = session;
  if (source.source_has_captions === true && !s.addOverBaked) throw Error('Source subtitles are already burned into the video. Enable new captions explicitly to overlay them.');
  if (!cues.length) throw Error('No timed words available. Add a caption manually.');
  // A local draft may have been saved while translation was available.
  const bilingual = s.bilingual && session.features.caption_translation === true;
  const translated = bilingual
    ? (await api.translateClipCaptions(pid, index, codes[s.language], cues)).segments
    : null;
  if (bilingual && translated?.length !== cues.length) throw Error('The translation could not be aligned.');
  const layers = [];
  for (const c of sequence(p)) {
    if (c.asset !== 'source') continue;
    for (const [i, r] of cues.entries()) {
      const start = position(c, r.start - source.start),
        end = position(c, r.end - source.start);
      if (end - start < 0.055) continue;
      const previous = layers.at(-1);
      if (previous?.cueIndex === i && Math.abs(finish(previous) - start) < 0.002) {
        previous.span = end - previous.start;
        continue;
      }
      const chosenStyle = s.style || (s.keywords ? 'Karaoke' : 'Subtitle');
      const chosenAnim = s.animation || (s.keywords ? 'Word Pop' : 'None');
      layers.push({
        ...title(r.text, start, end - start, chosenStyle),
        kind: 'caption',
        captionAnim: chosenAnim,
        size: 87,
        translation: translated?.[i]?.text || '',
        y: 35,
        cueIndex: i,
        emoji: s.emoji ? symbols.find(([re]) => re.test(r.text))?.[1] : null,
        filler: s.fillers ? r.text.match(/\b(um+|uh+|erm+|hmm+|you know)\b/i)?.[0] || '' : '',
      });
    }
  }
  if (!layers.length) throw Error('Add the source clip or use manual captions for this footage.');
  return { ...p, layers: [...p.layers.filter((c) => c.kind !== 'caption'), ...layers] };
}
