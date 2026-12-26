// 2K / 4K export configuration, dimension validation, bitrate estimation, and encoder probing.

export const EXPORT_RESOLUTIONS = [
  { id: '720p', height: 720, label: '720p HD', shortLabel: '720p', badge: 'HD' },
  { id: '1080p', height: 1080, label: '1080p Full HD', shortLabel: '1080p', badge: 'FHD' },
  { id: '1440p', height: 1440, label: '2K (1440p QHD)', shortLabel: '2K', badge: '2K' },
  { id: '4k', height: 2160, label: '4K (2160p Ultra HD)', shortLabel: '4K', badge: '4K' },
];

export const EXPORT_FPS_OPTIONS = [24, 30, 60];

export const EXPORT_QUALITIES = [
  { id: 'balanced', label: 'Balanced', description: 'Smaller files, faster encoding', factor: 0.72 },
  { id: 'high', label: 'High', description: 'Recommended crisp creator output', factor: 1.0 },
  { id: 'max', label: 'Max', description: 'Maximum detail & sharp 4K graphics', factor: 1.45 },
];

export const MAX_EXPORT_EDGE = 4096;
export const MAX_EXPORT_PIXELS = 3840 * 2160;
export const MIN_EXPORT_BITRATE = 2_000_000;
export const MAX_EXPORT_BITRATE = 65_000_000;
export const AUDIO_BITRATE_BPS = 192_000;
export const MAX_REVISION_UPLOAD_BYTES = 200 * 1024 * 1024;

// Base 1080p dimensions matching clipper/editor.py RATIOS exactly.
export const RATIO_BASE_1080 = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};

export const RESOLUTION_SCALE = {
  '720p': 720 / 1080,
  '1080p': 1.0,
  '1440p': 1440 / 1080,
  '4k': 2.0,
};

// Base "High" video bitrates at 30 fps (bps).
const BASE_BITRATE_30FPS = {
  '720p': 4_500_000,
  '1080p': 9_000_000,
  '1440p': 18_000_000,
  '4k': 36_000_000,
};

export function normalizeResolutionId(input) {
  if (typeof input === 'number') {
    if (input === 720) return '720p';
    if (input === 1080) return '1080p';
    if (input === 1440) return '1440p';
    if (input === 2160) return '4k';
    return null;
  }
  const s = String(input || '').trim().toLowerCase();
  if (s === '720' || s === '720p') return '720p';
  if (s === '1080' || s === '1080p') return '1080p';
  if (s === '1440' || s === '1440p' || s === '2k') return '1440p';
  if (s === '2160' || s === '2160p' || s === '4k') return '4k';
  return null;
}

export function resolutionHeight(input) {
  const id = normalizeResolutionId(input);
  return EXPORT_RESOLUTIONS.find((r) => r.id === id)?.height ?? null;
}

export function normalizeFps(fps) {
  const n = Number(fps);
  return EXPORT_FPS_OPTIONS.includes(n) ? n : 30;
}

export function normalizeQuality(quality) {
  const q = String(quality || '').toLowerCase();
  return EXPORT_QUALITIES.some((item) => item.id === q) ? q : 'high';
}

export function resolveExportDimensions(ratio, resolutionInput) {
  const id = normalizeResolutionId(resolutionInput);
  const base = RATIO_BASE_1080[ratio];
  if (!id || !base) return null;
  const scale = RESOLUTION_SCALE[id];
  let width = Math.max(2, Math.floor(Math.round(base[0] * scale) / 2) * 2);
  let height = Math.max(2, Math.floor(Math.round(base[1] * scale) / 2) * 2);
  // Enforce safe upper bounds so malformed inputs cannot crash the browser tab.
  if (width > MAX_EXPORT_EDGE || height > MAX_EXPORT_EDGE || width * height > MAX_EXPORT_PIXELS) {
    const edgeFactor = Math.min(
      MAX_EXPORT_EDGE / width,
      MAX_EXPORT_EDGE / height,
      Math.sqrt(MAX_EXPORT_PIXELS / (width * height)),
    );
    width = Math.max(2, Math.floor((width * edgeFactor) / 2) * 2);
    height = Math.max(2, Math.floor((height * edgeFactor) / 2) * 2);
  }
  return { width, height, id, shortSide: Math.min(width, height), longSide: Math.max(width, height) };
}

export function targetVideoBitrate(resolutionInput, fps = 30, quality = 'high') {
  const id = normalizeResolutionId(resolutionInput) || '1080p';
  const safeFps = normalizeFps(fps);
  const q = EXPORT_QUALITIES.find((item) => item.id === normalizeQuality(quality)) || EXPORT_QUALITIES[1];
  const base = BASE_BITRATE_30FPS[id] || BASE_BITRATE_30FPS['1080p'];
  const fpsScale = safeFps === 60 ? 1.48 : safeFps === 24 ? 0.86 : 1.0;
  const raw = Math.round(base * fpsScale * q.factor);
  return Math.min(MAX_EXPORT_BITRATE, Math.max(MIN_EXPORT_BITRATE, raw));
}

export function estimateExportBytes(durationSeconds, resolutionInput, fps = 30, quality = 'high') {
  const sec = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  if (!sec) return 0;
  const vBps = targetVideoBitrate(resolutionInput, fps, quality);
  // Add ~6% container overhead.
  return Math.round(((vBps + AUDIO_BITRATE_BPS) / 8) * sec * 1.06);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  if (mb < 100) return mb.toFixed(1) + ' MB';
  return Math.round(mb) + ' MB';
}

export function getExportWarning(resolutionInput, fps, durationSeconds, estimatedBytes) {
  const id = normalizeResolutionId(resolutionInput) || '1080p';
  const safeFps = normalizeFps(fps);
  const warnings = [];
  if (id === '4k' && safeFps === 60) {
    warnings.push(
      '4K at 60 fps uses high GPU/RAM memory. Keep this tab active and close heavy background tabs for smooth capture.',
    );
  } else if (id === '4k') {
    warnings.push(
      '4K Ultra HD renders directly at 2160p for razor-sharp text & graphics. Encoding may take more CPU/GPU than 1080p.',
    );
  } else if (id === '1440p' && safeFps === 60) {
    warnings.push('2K at 60 fps requires steady hardware encoding. Keep this tab visible during capture.');
  }
  if (estimatedBytes > MAX_REVISION_UPLOAD_BYTES * 0.9) {
    warnings.push(
      'Estimated size (' +
        formatBytes(estimatedBytes) +
        ') may exceed the 200 MB cloud revision limit. Use a shorter timeline or lower bitrate, or select direct download if your account permits it.',
    );
  }
  if (durationSeconds > 120) {
    warnings.push('Timeline exceeds 120s revision limit. Shorten it or select permitted direct download.');
  }
  return warnings;
}

// Codec candidate profiles ordered by resolution suitability.
// 4K/2K requires H.264 High Level 5.1/5.2 (avc1.640033 / avc1.640034) or VP9/HEVC.
const HIGH_RES_MIMES = [
  'video/mp4;codecs=avc1.640034,mp4a.40.2', // H.264 High L5.2 (4K60)
  'video/mp4;codecs=avc1.640033,mp4a.40.2', // H.264 High L5.1 (4K30)
  'video/mp4;codecs=avc1.640032,mp4a.40.2', // H.264 High L5.0 (2K60/4K24)
  'video/mp4;codecs=hvc1.1.6.L150.90,mp4a.40.2', // HEVC Main L5.0
  'video/webm;codecs=vp9,opus', // VP9 handles 2K/4K reliably in Chromium
  'video/mp4;codecs=avc1.64002a,mp4a.40.2', // H.264 High L4.2
  'video/mp4;codecs=avc1.420028,mp4a.40.2', // H.264 Baseline L4.0
  'video/webm;codecs=vp8,opus',
  'video/mp4',
  'video/webm',
];

const STANDARD_RES_MIMES = [
  'video/mp4;codecs=avc1.64002a,mp4a.40.2', // H.264 High L4.2 (1080p60)
  'video/mp4;codecs=avc1.420028,mp4a.40.2', // H.264 Baseline L4.0
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/mp4',
  'video/webm',
];

export function selectExportMimeTypes(resolutionInput = '1080p', isSupportedFn) {
  const id = normalizeResolutionId(resolutionInput) || '1080p';
  const list = id === '4k' || id === '1440p' ? HIGH_RES_MIMES : STANDARD_RES_MIMES;
  const check =
    typeof isSupportedFn === 'function'
      ? isSupportedFn
      : (mime) => {
          try {
            return !!globalThis.MediaRecorder?.isTypeSupported?.(mime);
          } catch {
            return false;
          }
        };
  return list.filter((mime) => check(mime));
}

export function selectBestExportMime(resolutionInput = '1080p', isSupportedFn) {
  return selectExportMimeTypes(resolutionInput, isSupportedFn)[0] || null;
}

export function describeCodec(mime) {
  if (!mime) return 'Unavailable';
  const low = mime.toLowerCase();
  if (low.includes('hvc1') || low.includes('hev1')) return 'MP4 · HEVC';
  if (low.includes('avc1.640034')) return 'MP4 · H.264 High L5.2';
  if (low.includes('avc1.640033')) return 'MP4 · H.264 High L5.1';
  if (low.includes('avc1.640032')) return 'MP4 · H.264 High L5.0';
  if (low.includes('avc1')) return 'MP4 · H.264';
  if (low.includes('vp9')) return 'WebM · VP9';
  if (low.includes('vp8')) return 'WebM · VP8';
  if (low.includes('mp4')) return 'MP4';
  if (low.includes('webm')) return 'WebM';
  return mime;
}

export async function probeEncoderCapability(ratio, resolutionInput, fps = 30, quality = 'high') {
  const dims = resolveExportDimensions(ratio, resolutionInput);
  if (!dims) return { supported: false, reason: 'Unsupported ratio or resolution.' };
  const mimes = selectExportMimeTypes(dims.id);
  const bestMime = mimes[0] || null;
  let webCodecsH264 = null;
  if (typeof globalThis.VideoEncoder?.isConfigSupported === 'function') {
    const codec = dims.id === '4k' ? 'avc1.640034' : dims.id === '1440p' ? 'avc1.640032' : 'avc1.64002a';
    try {
      const res = await globalThis.VideoEncoder.isConfigSupported({
        codec,
        width: dims.width,
        height: dims.height,
        framerate: normalizeFps(fps),
        bitrate: targetVideoBitrate(dims.id, fps, quality),
      });
      webCodecsH264 = !!res?.supported;
    } catch {
      webCodecsH264 = false;
    }
  }
  const hasRecorder =
    !!bestMime &&
    !!globalThis.AudioContext &&
    !!globalThis.HTMLCanvasElement?.prototype?.captureStream;
  return {
    supported: hasRecorder,
    dims,
    bestMime,
    candidates: mimes,
    codecLabel: describeCodec(bestMime),
    webCodecsH264,
    isFallbackWebm: !!bestMime && bestMime.includes('webm'),
    reason: hasRecorder
      ? ''
      : 'This browser does not support timeline recording for ' +
        dims.id.toUpperCase() +
        '. Try Chrome/Edge or use 1080p.',
  };
}
