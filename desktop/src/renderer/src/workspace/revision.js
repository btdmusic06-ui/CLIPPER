import { fixWebmDuration } from '@fix-webm-duration/fix';
import * as api from '../lib/api';
import { isResolutionLocked } from '../lib/format';
import { validateMediaDraft } from '../lib/mediaTimeline';
import { defaultGrade, filename, duration, lane, ratios, aspect } from './model.js';
import {
  normalizeResolutionId,
  normalizeFps,
  EXPORT_FPS_OPTIONS,
  MAX_REVISION_UPLOAD_BYTES,
} from './exportConfig.js';

const originalGrade = JSON.stringify(defaultGrade());
const needsAudioEffects = (c) => c.enhance || c.noise || (c.voice && c.voice !== 'Original') || c.pitch === false;

// Preserve native, source-clock edits whenever the engine can represent the complete edit.
// Compositions with extra layers/effects are captured once, then saved through the same
// project-scoped timeline endpoint with the normal account and watermark checks.
export function nativeParts(session, p, assets) {
  if (p.hidden.video) return null;
  const segments = [],
    audio_tracks = [];
  for (const c of p.clips) {
    const a = assets[c.asset],
      source = c.asset === 'source';
    // The clean preview is a 9:16 centre crop of the raw source. A downloaded
    // clip can already have cuts, captions or branding and must keep those pixels.
    if (
      !a ||
      a.kind !== 'video' ||
      (!a.assetId && !source) ||
      (source && (!session.clean || !session.aligned || p.ratio !== '9:16'))
    )
      return null;
    // Imported media is letterboxed by the server, while the canvas defaults to fill.
    if (!source && !c.fit && !(Math.abs(a.width / a.height - aspect(p.ratio)) < 0.002)) return null;
    if (
      c.transitionRecipe || c.overlayRecipe || c.lookRecipe ||
      c.frames.length ||
      c.curve !== 'None' ||
      c.transition !== 'None' ||
      c.motion !== 'None' ||
      c.enter !== 'None' ||
      c.exit !== 'None' ||
      c.scale !== 100 ||
      c.x ||
      c.y ||
      c.opacity !== 100 ||
      c.rotate ||
      c.flip ||
      c.effect !== 'None' ||
      c.filter !== 'Original' ||
      c.fadeIn ||
      c.fadeOut ||
      needsAudioEffects(c) ||
      c.smooth ||
      JSON.stringify(c.grade) !== originalGrade
    )
      return null;
    const start = (source ? session.source.start : 0) + c.in;
    const limit = source ? session.source.end : a.duration;
    // Split + trim can accumulate a fraction of a microsecond. The source
    // renderer requires exact bounds, even at the last frame of the clip.
    if (start + c.span > limit + 0.000001) return null;
    const end = Math.min(start + c.span, limit);
    if (source && end - start < 0.5) return null;
    segments.push({
      start,
      end,
      speed: c.speed,
      asset_id: a.assetId || null,
      audio_gain_db: c.volume ?? 0,
      audio_muted: !!(c.detached || c.muted),
    });
  }
  for (const c of p.layers) {
    if (p.hidden[lane(c)]) continue;
    const a = assets[c.asset];
    if (c.kind !== 'audio' || !a?.assetId || a.kind !== 'audio' || needsAudioEffects(c)) return null;
    audio_tracks.push({
      asset_id: a.assetId,
      start: c.in,
      end: c.in + c.span,
      timeline_start: c.start,
      speed: c.speed,
      gain_db: c.volume ?? 0,
      muted: !!c.muted,
      fade_in_s: c.fadeIn ?? 0,
      fade_out_s: c.fadeOut ?? 0,
    });
  }
  const draft = { segments, audio_tracks };
  const media = Object.values(assets)
    .filter((a) => a.assetId)
    .map((a) => ({ ...a, id: a.assetId }));
  return validateMediaDraft(draft, media, session.source) ? null : draft;
}

export function checkRevision(session, p, heightOrId, fps = 30) {
  const seconds = duration(p);
  if (!p.clips.length || !Number.isFinite(seconds) || seconds < 0.5 || seconds > 120.000001)
    return 'Use between 0.5 and 120 seconds of video for a project revision.';
  const resId = normalizeResolutionId(heightOrId);
  if (!ratios.includes(p.ratio) || !resId || (Array.isArray(session.features.resolutions) && !session.features.resolutions.includes(resId)))
    return 'Choose a supported aspect ratio and export resolution.';
  if (!EXPORT_FPS_OPTIONS.includes(Number(fps)))
    return 'Choose a supported frame rate (24, 30, or 60 fps).';
  if (Array.isArray(session.features.fps_options) && !session.features.fps_options.includes(Number(fps)))
    return 'This engine does not support the selected frame rate.';
  if (!session.features.timeline_media)
    return 'This engine does not support media revisions. Reconnect to a supported engine for project export.';
  if (isResolutionLocked(resId, session.account).locked)
    return 'Choose a resolution included in your plan.';
  return '';
}

// A direct file has no server-rendered watermark. Allow it only for a
// verified owner session that is explicitly entitled to watermark-free output.
export function canDirectExport(session, resolution) {
  const account = session.account, resId = normalizeResolutionId(resolution);
  return !!(resId && account?.creative_owner_id && account?.entitlements?.watermark_free === true &&
    (!Array.isArray(session.features.resolutions) || session.features.resolutions.includes(resId)) &&
    !isResolutionLocked(resId, account).locked);
}
export function checkDirectExport(session, p, resolution, fps) {
  if (!canDirectExport(session, resolution))
    return 'Direct download is unavailable under the current account and export policy. Save a project revision instead.';
  if (!p.clips.length || !ratios.includes(p.ratio) || !Number.isFinite(duration(p)) || duration(p) < .5)
    return 'Choose a playable timeline of at least 0.5 seconds and a valid aspect ratio.';
  if (!EXPORT_FPS_OPTIONS.includes(Number(fps)))
    return 'Choose a supported frame rate.';
  return '';
}
// A container duration may have been set by the WebM repair helper. Verify
// an actual decoded near-end video frame, not just that metadata or blob size.
export async function verifyDirectCapture(blob, seconds, dims, fps) {
  if (!Number.isFinite(seconds) || seconds < .5 || !blob?.size) throw Error('The capture is empty or incomplete.');
  const url = URL.createObjectURL(blob), video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  let frameHandle, timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Could not verify the captured video.')), 8000);
      video.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
      video.onerror = () => reject(Error('The captured video could not be decoded.'));
      video.src = url;
    });
    const tolerance = Math.max(.075, 2 / Number(fps) + .015);
    if (!Number.isFinite(video.duration) || Math.abs(video.duration - seconds) > tolerance ||
        video.videoWidth !== dims.width || video.videoHeight !== dims.height ||
        typeof video.requestVideoFrameCallback !== 'function')
      throw Error('The capture duration or resolution could not be verified. Use project export or retry.');
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('The capture did not contain a verified final frame. Retry the export.')), 8000);
      const inspect = (_, frame) => {
        if (frame.mediaTime >= seconds - tolerance && frame.mediaTime <= seconds + tolerance) {
          clearTimeout(timer); resolve();
        } else frameHandle = video.requestVideoFrameCallback(inspect);
      };
      frameHandle = video.requestVideoFrameCallback(inspect);
      video.currentTime = Math.max(0, seconds - Math.max(.025, 1 / Number(fps)));
    });
  } finally {
    clearTimeout(timer);
    if (frameHandle !== undefined) video.cancelVideoFrameCallback?.(frameHandle);
    video.pause(); video.removeAttribute('src'); video.load();
    URL.revokeObjectURL(url);
  }
}
export async function prepareLocalDownloadBlob(recorded, durationSeconds) {
  if (!recorded?.size || !/^video\/(mp4|webm)\b/i.test(recorded.type))
    throw Error('The browser did not record a playable video.');
  const webm = recorded.type.includes('webm');
  const blob = webm
    ? await fixWebmDuration(recorded, Math.max(500, durationSeconds * 1000), { logger: false }).catch(
        () => recorded,
      )
    : recorded;
  return { blob, ext: webm ? 'webm' : 'mp4', mime: webm ? 'video/webm' : 'video/mp4' };
}

// Upload and render are separate requests. A busy renderer can reject the
// second request after storing the first. Reuse that mix for this exact edit
// and resolution to avoid using another slot in the project's fixed media bin.
const pendingMix = new WeakMap();

export async function renderRevision(session, p, heightOrId, parts, recorded, fps = 30) {
  const resId = normalizeResolutionId(heightOrId);
  const safeFps = normalizeFps(fps);
  const issue = checkRevision(session, p, resId, safeFps);
  if (issue) throw Error(issue);
  let segmentAsset;
  if (!parts) {
    const pending = pendingMix.get(session);
    if (pending?.project === p && pending.resId === resId && pending.fps === safeFps) {
      segmentAsset = pending.asset;
    } else {
      const prepared = await prepareLocalDownloadBlob(recorded, duration(p));
      if (!prepared.blob.size || prepared.blob.size > MAX_REVISION_UPLOAD_BYTES)
        throw Error('The rendered media must be between 1 byte and 200 MB.');
      const file = new File([prepared.blob], filename(p.name) + '-mix.' + prepared.ext, {
        type: prepared.mime,
      });
      const a = await api.uploadEditorAsset(session.pid, 'video', file);
      if (a.kind !== 'video' || a.duration < 0.5 || a.duration < duration(p) - 0.075)
        throw Error('This browser returned an incomplete capture. Keep the tab active and retry.');
      segmentAsset = { ...a, id: 'asset-' + a.id, assetId: a.id, src: a.preview_url, remote: true, custom: true };
      pendingMix.set(session, { project: p, resId, fps: safeFps, asset: segmentAsset });
    }
    parts = {
      segments: [
        {
          asset_id: segmentAsset.assetId,
          start: 0,
          end: Math.min(duration(p), segmentAsset.duration, 120),
          speed: 1,
        },
      ],
      audio_tracks: [],
    };
  }
  const body = {
    ...parts,
    transition: 'cut',
    ratio: p.ratio,
    resolution: resId,
    fps: safeFps,
    caption_mode: 'source',
  };
  const result = await api.saveEdit(session.pid, session.index, body, true).catch((error) => {
    if (error.status === 404) pendingMix.delete(session);
    throw error;
  });
  pendingMix.delete(session);
  if (
    !/^[a-f0-9]{32}$/.test(result?.revision) ||
    result.download !== '/projects/' + session.pid + '/edits/' + result.revision + '/download'
  )
    throw Error('Check project revisions for the exported video.');
  return { result, segmentAsset };
}
