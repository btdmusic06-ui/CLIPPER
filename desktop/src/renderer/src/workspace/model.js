// The edit is kept separate from browser resources. All timing is in output seconds.
import { lookups, filterCats, filterCss, FILTER_PRESETS, FILTER_BY_ID } from './presets/filters.js';
import { effectCats, EFFECT_PRESETS, EFFECT_BY_ID } from './presets/effects.js';
import { transitionCats, TRANSITION_PRESETS, TRANSITION_BY_ID } from './presets/transitions.js';
import { textStyles, textStyleCats, TEXT_STYLE_PRESETS, TEXT_STYLE_BY_ID } from './presets/textStyles.js';
import {
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_BY_ID,
  CAPTION_ANIMATIONS,
  captionStyleCats,
} from './presets/captionStyles.js';
import {
  STICKER_PRESETS,
  STICKER_BY_ID,
  stickerCats,
  drawStickerVector,
  stickerThumbUrl,
  clearStickerThumbCache,
} from './presets/stickers.js';
import { templates, templateCats, TEMPLATE_PRESETS } from './presets/templates.js';
import {
  ANIMATION_PRESETS,
  ANIMATION_BY_ID,
  animationCats,
  animationIns,
  animationOuts,
  animationCombos,
} from './presets/animations.js';
import { OVERLAY_PRESETS, OVERLAY_BY_ID, overlayCats } from './presets/overlays.js';
import { overlayThumbUrl } from './presets/overlayRenderer.js';
import { MASK_PRESETS, MASK_BY_ID, maskCats } from './presets/masks.js';
import { TEXT_TEMPLATE_PRESETS, TEXT_TEMPLATE_BY_ID, textTemplateCats } from './presets/textTemplates.js';
import { AUDIO_SFX_PRESETS, AUDIO_SFX_BY_ID, audioSfxCats, sfxWavFile, sfxObjectUrl } from './presets/audioSfx.js';
import { COLOR_GRADE_PRESETS, COLOR_GRADE_BY_ID, colorGradeCats } from './presets/colorGrades.js';

export {
  lookups,
  filterCats,
  filterCss,
  FILTER_PRESETS,
  FILTER_BY_ID,
  effectCats,
  EFFECT_PRESETS,
  EFFECT_BY_ID,
  transitionCats,
  TRANSITION_PRESETS,
  TRANSITION_BY_ID,
  textStyles,
  textStyleCats,
  TEXT_STYLE_PRESETS,
  TEXT_STYLE_BY_ID,
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_BY_ID,
  CAPTION_ANIMATIONS,
  captionStyleCats,
  STICKER_PRESETS,
  STICKER_BY_ID,
  stickerCats,
  drawStickerVector,
  stickerThumbUrl,
  clearStickerThumbCache,
  templates,
  templateCats,
  TEMPLATE_PRESETS,
  ANIMATION_PRESETS,
  ANIMATION_BY_ID,
  animationCats,
  animationIns,
  animationOuts,
  animationCombos,
  OVERLAY_PRESETS,
  OVERLAY_BY_ID,
  overlayCats,
  overlayThumbUrl,
  MASK_PRESETS,
  MASK_BY_ID,
  maskCats,
  TEXT_TEMPLATE_PRESETS,
  TEXT_TEMPLATE_BY_ID,
  textTemplateCats,
  AUDIO_SFX_PRESETS,
  AUDIO_SFX_BY_ID,
  audioSfxCats,
  sfxWavFile,
  sfxObjectUrl,
  COLOR_GRADE_PRESETS,
  COLOR_GRADE_BY_ID,
  colorGradeCats,
};

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const uid = (prefix = 'c') => prefix + '-' + Math.random().toString(36).slice(2, 10);
export const fmt = (n, d = 1) => Number(n || 0).toFixed(d);
export const pad = (n) => String(n).padStart(2, '0');
export function time(t, frames = true) {
  const ticks = Math.max(0, Math.round((t || 0) * 30)),
    s = Math.floor(ticks / 30);
  return (
    (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') +
    pad(Math.floor(s / 60) % 60) +
    ':' +
    pad(s % 60) +
    (frames ? ':' + pad(ticks % 30) : '')
  );
}
export const ratios = ['16:9', '9:16', '1:1', '4:5'];
export const aspect = (r) =>
  r
    .split(':')
    .map(Number)
    .reduce((a, b) => a / b);
export const file = (path) => '/' + path;
const mediaFile = (name) => file('media/' + name);
export const presets = {
  None: [1, 1, 1, 1, 1, 1],
  Custom: [1, 1.35, 0.72, 0.72, 1.35, 1],
  Montage: [1, 2.1, 2.45, 0.32, 1, 1],
  Hero: [1, 1.7, 0.3, 0.3, 1.7, 1],
  Bullet: [1, 1, 0.22, 0.22, 1, 1],
  'Jump Cut': [0.65, 0.65, 2.5, 2.5, 0.65, 0.65],
  'Flash In': [2.6, 2.35, 1.6, 0.8, 0.55, 0.55],
  'Flash Out': [0.55, 0.55, 0.8, 1.6, 2.35, 2.6],
};
export const stock = {};
for (const [id, name] of Object.entries({
  tower: 'Blue hour',
  alley: 'Lantern alley',
  train: 'Last train',
  crossing: 'Shibuya crossing',
  coast: 'Coastal drive',
  pulse: 'Warehouse set',
})) {
  stock[id] = {
    id,
    name,
    kind: 'image',
    src: mediaFile('workspace/' + id + '.jpg'),
    thumb: mediaFile('workspace/' + id + '-thumb.jpg'),
    duration: 5,
  };
}
for (const [id, name] of Object.entries({
  'feat-broll': 'Night walk',
  'creator-vertical': 'First take',
  'feat-cooking': 'Fresh pasta',
  'sol-advertiser': 'Rooftop run',
  'sol-real-estate': 'House tour',
  'clipper-v2': 'Studio mic',
  'feat-podcast-duo': 'Interview',
  'sol-livestream': 'Live stream',
})) {
  stock[id] = {
    id,
    name,
    kind: 'video',
    src: mediaFile(id + '.mp4'),
    thumb: mediaFile(id + '-poster.jpg'),
    duration: 5,
  };
}
// Keep only the two retired stock IDs for draft recovery, never a playable source.
const retiredAudioIds = new Set(['music', 'rain']);
export const missingBundledAudioMessage = 'Bundled audio is unavailable. Select the missing audio clip to relink a file you own or remove it before exporting.';
export function retiredAudioPlaceholders(project, assets = {}) {
  const missing = {};
  for (const layer of project?.layers || []) {
    if (layer.kind !== 'audio' || !retiredAudioIds.has(layer.asset) || !Number.isFinite(layer.span) || layer.span <= 0) continue;
    if (Object.hasOwn(assets, layer.asset) && !assets[layer.asset]?.missing) continue;
    const duration = Math.max(0, layer.in || 0) + layer.span;
    missing[layer.asset] = { id: layer.asset, name: 'Unavailable bundled audio', kind: 'audio', missing: true,
      duration: Math.max(duration, missing[layer.asset]?.duration || 0, assets[layer.asset]?.duration || 0) };
  }
  return missing;
}
export function hasMissingBundledAudio(project, assets) {
  return (project?.layers || []).some(layer => layer.kind === 'audio' && retiredAudioIds.has(layer.asset) &&
    (!assets[layer.asset] || assets[layer.asset].missing));
}
export function relinkRetiredAudio(layer, replacement) {
  if (layer?.kind !== 'audio' || !retiredAudioIds.has(layer.asset) || replacement?.kind !== 'audio' ||
      !replacement.src || replacement.missing || !Number.isFinite(layer.span) || layer.span <= 0 || !Number.isFinite(replacement.duration) || replacement.duration + .001 < layer.span)
    return null;
  return { asset: replacement.id, in: 0, loop: false };
}
export const motions = ['None', 'Push in', 'Pull out', 'Pan left', 'Pan right', 'Drift up', 'Drift down', 'Pulse', 'Sway', 'Orbit', 'Breath', 'Handheld', 'Snap zoom'];
export const entrances = ['None', 'Fade', 'Pop', 'Rise', 'Drop', 'Slide', 'Slide right', 'Spin', 'Zoom', 'Blur', 'Flip', 'Wipe'];
export const defaultGrade = () => ({
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  exposure: 0,
  shadows: 0,
  highlights: 0,
  tint: 0,
  hsl: {},
  curves: { RGB: [0, 25, 50, 75, 100] },
  wheels: {},
  mask: 'None',
  feather: 0,
  invert: false,
});
const base = () => ({
  id: uid(),
  in: 0,
  scale: 100,
  x: 0,
  y: 0,
  rotate: 0,
  opacity: 100,
  flip: false,
  speed: 1,
  enter: 'None',
  exit: 'None',
  motion: 'None',
  animLength: 0.55,
});
export function clip(asset, span = asset.kind === 'image' ? 4.8 : asset.duration) {
  return {
    ...base(),
    kind: 'video',
    asset: asset.id,
    span,
    volume: 0,
    filter: 'Original',
    filterIntensity: 100,
    grade: defaultGrade(),
    effect: 'None',
    strength: 70,
    effectSpeed: 1,
    curve: 'None',
    points: presets.None,
    transition: 'None',
    transLength: 0.55,
    smooth: false,
    frames: [],
  };
}
export const audioClip = (asset, start = 0, bus = 'music') => ({
  ...base(),
  kind: 'audio',
  bus,
  start,
  asset: asset.id,
  span: asset.duration,
  volume: 0,
  fadeIn: 0.25,
  fadeOut: 0.8,
  enhance: 0,
  noise: false,
  voice: 'Original',
  pitch: true,
});
export const title = (text, start, span = 3, style = 'Classic') => {
  const preset = TEXT_STYLE_BY_ID[style] || CAPTION_STYLE_BY_ID[style];
  return {
    ...base(),
    kind: 'text',
    text,
    start,
    span,
    style,
    color: preset?.color || '#ffffff',
    colorCustom: false,
    accentColor: preset?.accentColor || '',
    bgColor: '',
    strokeColor: preset?.stroke?.color || '#000000',
    strokeWidth: 0,
    size: 100,
    tracking: preset?.tracking ?? 0,
    align: 'center',
    weight: preset?.weight || 800,
    weightCustom: false,
    font: 'Archivo',
    fontCustom: false,
    shadow: true,
    sub: '',
    animation: 'None',
    captionAnim: preset?.defaultAnim || 'None',
  };
};
export const overlay = (asset, start, span = 3) => ({
  ...base(),
  kind: 'overlay',
  asset: asset.id,
  start,
  span,
  x: 25,
  y: -23,
  scale: 35,
});
export const backdrop = (preset, start, span = 4) => ({
  ...base(),
  kind: 'backdrop',
  backdrop: preset.id,
  name: preset.name,
  start,
  span,
  x: 0,
  y: 0,
  scale: 100,
  opacity: 88,
});
export const isText = (c) => ['caption', 'text', 'sticker'].includes(c?.kind);
export const length = (c) => (c ? c.span / (c.speed || 1) : 0);
export const finish = (c) => c.start + length(c);
export function sequence(project) {
  let start = 0;
  return project.clips.map((c, index) => {
    const item = { ...c, start, index };
    start += length(c);
    return item;
  });
}
export function duration(project) {
  const L = project.clips.reduce((a, c) => a + length(c), 0);
  return L || Math.max(0, ...project.layers.map(finish));
}
export function frameAt(seq, t) {
  return seq.find((c) => t >= c.start && t < finish(c)) || seq.at(-1);
}
export const local = (c, t) => clamp((t - c.start) / length(c), 0, 1);
export function rampAt(points, u) {
  if (!points || points.length < 2) return 1;
  const p = clamp(u, 0, 1) * (points.length - 1),
    i = Math.min(Math.floor(p), points.length - 2);
  const k = p - i;
  return points[i] + (points[i + 1] - points[i]) * (k * k * (3 - 2 * k));
}
// Integrate the editable rate curve. Normalize the integral so the cut stays on its beat.
export function phase(points, u) {
  if (!points || points.length < 2) return u;
  const n = points.length - 1;
  let sum = 0,
    partial = 0;
  for (let i = 0; i < n; i++) {
    const k = clamp(n * u - i, 0, 1),
      v = points[i],
      d = points[i + 1] - v;
    sum += v + d / 2;
    partial += v * k + d * (k ** 3 - 0.5 * k ** 4);
  }
  return partial / sum;
}
export const clock = (c, t) => c.in + phase(c.points, local(c, t)) * c.span;
export const lane = (c) => (c.kind === 'audio' ? c.bus : c.kind);
export const all = (p) => [...sequence(p), ...p.layers];
export const find = (p, id) => all(p).find((c) => c.id === id);
export function update(p, id, patch) {
  const change = (c) => (c.id === id ? { ...c, ...patch } : c);
  return { ...p, clips: p.clips.map(change), layers: p.layers.map(change) };
}
export function remove(p, id) {
  return { ...p, clips: p.clips.filter((c) => c.id !== id), layers: p.layers.filter((c) => c.id !== id) };
}
export function split(p, id, t) {
  const c = find(p, id);
  if (!c || p.locked[lane(c)] || t - c.start < 0.12 || finish(c) - t < 0.12) return null;
  const left = t - c.start,
    right = finish(c) - t,
    a = clock(c, t) - c.in,
    b = c.span - a;
  const trimPoints = (start, end) =>
    c.points?.map((v, i) => rampAt(c.points, start + ((end - start) * i) / (c.points.length - 1)));
  const u = local(c, t);
  const one = {
    ...c,
    span: a,
    speed: a / left,
    exit: 'None',
    transition: 'None',
    transitionRecipe: null,
    fadeOut: 0,
    points: trimPoints(0, u),
  };
  const two = {
    ...c,
    id: uid(),
    start: t,
    in: c.in + a,
    span: b,
    speed: b / right,
    enter: 'None',
    fadeIn: 0,
    points: trimPoints(u, 1),
  };
  if (c.kind === 'caption') {
    const words = c.text.split(/\s+/),
      k = clamp(Math.round(words.length * u), 1, Math.max(1, words.length - 1));
    one.text = words.slice(0, k).join(' ');
    two.text = words.slice(k).join(' ') || c.text;
    if (c.translation) {
      const trans = c.translation.split(' '),
        m = clamp(Math.round(trans.length * u), 1, Math.max(1, trans.length - 1));
      one.translation = trans.slice(0, m).join(' ');
      two.translation = trans.slice(m).join(' ') || c.translation;
    }
  }
  const key = c.kind === 'video' ? 'clips' : 'layers';
  return { project: { ...p, [key]: p[key].flatMap((v) => (v.id === id ? [one, two] : [v])) }, id: two.id };
}
export function trim(p, c, side, delta, limit = Infinity) {
  if (!c || p.locked[lane(c)]) return p;
  let shift = delta * c.speed;
  if (side === 'left') {
    shift = clamp(
      shift,
      Math.max(-c.in, c.kind === 'video' ? -Infinity : -c.start * c.speed),
      c.span - 0.2 * c.speed,
    );
    return update(p, c.id, {
      span: c.span - shift,
      in: c.in + shift,
      ...(c.kind === 'video' ? {} : { start: c.start + shift / c.speed }),
    });
  }
  shift = clamp(shift, 0.2 * c.speed - c.span, Math.max(0, limit - c.in - c.span));
  return update(p, c.id, { span: c.span + shift });
}
/**
 * Safely apply a multi-layer template's look, aspect ratio, filter, effect, transition,
 * caption styling, title overlay, and sticker onto the user's existing clips WITHOUT
 * deleting or corrupting user source media. Fully undoable via project history.
 */
export function applyTemplateStyle(p, tpl) {
  if (!p.clips.length) return addTemplate(p, tpl, 0);
  const totalSec = duration(p);
  const group = uid('tpl');
  const clips = p.clips.map((c, idx) => ({
    ...c,
    filter: tpl.filter || c.filter || 'Original',
    lookRecipe: tpl.filter ? null : c.lookRecipe,
    filterIntensity: tpl.filterIntensity ?? 85,
    effect: tpl.effect || 'None',
    overlayRecipe: null,
    strength: tpl.effectStrength ?? 50,
    transition: idx < p.clips.length - 1 ? tpl.transition || c.transition : c.transition,
    transitionRecipe: idx < p.clips.length-1 && tpl.transition ? null : c.transitionRecipe,
  }));

  const capStyle = tpl.captionStyle || 'Karaoke Gold';
  const capAnim = tpl.captionAnim || CAPTION_STYLE_BY_ID[capStyle]?.defaultAnim || 'Word Pop';
  const capPreset = CAPTION_STYLE_BY_ID[capStyle];
  const preservedLayers = p.layers
    .filter((l) => !l.templateOverlay)
    .map((l) =>
      l.kind === 'caption'
        ? {
            ...l,
            style: capStyle,
            captionAnim: capAnim,
            color: capPreset?.color || l.color,
            colorCustom: false,
            accentColor: capPreset?.accentColor || l.accentColor,
          }
        : l,
    );

  const titleStyle = tpl.textStyle || 'Cinematic';
  const introSpan = Math.max(0.8, Math.min(3.2, totalSec * 0.65));
  const titleLayer = {
    ...title(tpl.label, Math.min(0.15, Math.max(0, totalSec - introSpan)), introSpan, titleStyle),
    sub: tpl.subLabel || '',
    y: -22,
    size: 82,
    enter: 'Rise',
    exit: 'Fade',
    group,
    templateOverlay: true,
  };
  const addedLayers = [titleLayer];

  if (tpl.sticker && STICKER_BY_ID[tpl.sticker]) {
    addedLayers.push({
      ...title(STICKER_BY_ID[tpl.sticker].name, Math.min(0.25, Math.max(0, totalSec - introSpan)), introSpan),
      kind: 'sticker',
      icon: tpl.sticker,
      x: 32,
      y: -34,
      scale: 85,
      enter: 'Pop',
      exit: 'Fade',
      group,
      templateOverlay: true,
    });
  }

  return {
    id: titleLayer.id,
    start: 0,
    project: {
      ...p,
      ratio: ratios.includes(tpl.ratio) ? tpl.ratio : p.ratio,
      groups: { ...p.groups, [group]: tpl.name },
      captions: { ...p.captions, style: capStyle, animation: capAnim },
      clips,
      layers: [...preservedLayers, ...addedLayers],
    },
  };
}
export function addTemplate(p, tpl, at) {
  const group = uid('group'),
    seq = sequence(p),
    index = seq.findIndex((c) => at < c.start + length(c) / 2);
  const pos = index < 0 ? seq.length : index,
    start = seq[pos]?.start ?? seq.reduce((a, c) => a + length(c), 0);
  const items = tpl.items.map((id, i) => ({
    ...clip(stock[id], tpl.seconds / tpl.items.length),
    group,
    slot: i + 1,
    filter: tpl.filter || 'Original',
    filterIntensity: tpl.filterIntensity ?? 85,
    effect: tpl.effect || 'None',
    overlayRecipe: null,
    strength: tpl.effectStrength ?? 50,
    transition: tpl.transition,
    motion: ['Push in', 'Pull out', 'Pan left', 'Drift up'][i % 4],
    frames: [
      { t: 0, scale: 100, x: 0, y: 0, rotate: 0 },
      { t: 1, scale: 108, x: 0, y: 0, rotate: 0 },
    ],
  }));
  const style =
    tpl.textStyle ||
    { bold: 'Bold', serif: 'Editorial', wide: 'Cinematic', soft: 'Classic', sport: 'Highlight' }[tpl.style] ||
    'Classic';
  const label = {
    ...title(tpl.label, start + 0.15, Math.min(3.2, tpl.seconds - 0.2), style),
    sub: tpl.subLabel || '',
    size: 80,
    group,
    enter: 'Rise',
    exit: 'Fade',
  };
  const shift = (c) => (c.start >= start ? { ...c, start: c.start + tpl.seconds } : c);
  const layers = p.layers.flatMap((c) => {
    if (c.start < start && finish(c) > start) {
      const offset = (start - c.start) * c.speed;
      return [
        { ...c, span: offset, fadeOut: 0 },
        { ...c, id: uid(), start: start + tpl.seconds, span: c.span - offset, in: c.in + offset, fadeIn: 0 },
      ];
    }
    return [shift(c)];
  });
  // Templates apply picture, text and motion only. Add your own audio explicitly.
  layers.push(label);
  if (tpl.sticker && STICKER_BY_ID[tpl.sticker]) {
    layers.push({
      ...title(STICKER_BY_ID[tpl.sticker].name, start + 0.3, Math.min(3, tpl.seconds - 0.3)),
      kind: 'sticker',
      icon: tpl.sticker,
      x: 32,
      y: -34,
      scale: 85,
      group,
      enter: 'Pop',
      exit: 'Fade',
    });
  }
  return {
    id: items[0].id,
    start,
    project: {
      ...p,
      groups: { ...p.groups, [group]: tpl.name },
      clips: [...p.clips.slice(0, pos), ...items, ...p.clips.slice(pos)],
      layers,
    },
  };
}
export const languages = [
  'English',
  'Spanish',
  'French',
  'German',
  'Italian',
  'Portuguese',
  'Japanese',
  'Korean',
  'Arabic',
  'Dutch',
  'Polish',
  'Hindi',
  'Chinese',
];
export function mergeCaptions(p, id) {
  const list = p.layers.filter((c) => c.kind === 'caption').sort((a, b) => a.start - b.start);
  const i = list.findIndex((v) => v.id === id),
    a = list[i],
    b = list[i + 1];
  if (!a || !b) return p;
  return update(remove(p, b.id), id, {
    text: a.text + ' ' + b.text,
    translation: [a.translation, b.translation].filter(Boolean).join(' '),
    span: (finish(b) - a.start) * a.speed,
  });
}
export function subtitles(p) {
  const stamp = (t) => {
    const ms = Math.round(1000 * t),
      s = Math.floor(ms / 1000);
    return (
      pad(Math.floor(s / 3600)) +
      ':' +
      pad(Math.floor(s / 60) % 60) +
      ':' +
      pad(s % 60) +
      ',' +
      String(ms % 1000).padStart(3, '0')
    );
  };
  const arr = p.layers
    .filter((c) => c.kind === 'caption' && c.start < duration(p))
    .sort((a, b) => a.start - b.start);
  return arr
    .map((c, i) =>
      [i + 1, stamp(c.start) + ' --> ' + stamp(Math.min(finish(c), duration(p))), c.text, c.translation]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}
export function adjustFilter(c) {
  const g = c.grade || defaultGrade(),
    f = filterCss(c.filter, c.filterIntensity ?? 100);
  let filters = [
    f === 'none' ? '' : f,
    g.brightness || g.exposure ? 'brightness(' + ((100 + g.brightness) / 100) * 2 ** (g.exposure / 70) + ')' : '',
    g.contrast ? 'contrast(' + (100 + g.contrast) + '%)' : '',
    g.saturation ? 'saturate(' + (100 + g.saturation) + '%)' : '',
  ];
  return filters.filter(Boolean).join(' ') || 'none';
}
export function gainAt(c, t) {
  if (c.muted || t < c.start || t >= finish(c)) return 0;
  return (
    Math.pow(10, (c.volume || 0) / 20) *
    Math.min(1, c.fadeIn ? (t - c.start) / c.fadeIn : 1, c.fadeOut ? (finish(c) - t) / c.fadeOut : 1)
  );
}

// Preserved legacy Lucide icon sticker names for saved draft compatibility.
export const stickers = [
  'MapPin',
  'Camera',
  'Heart',
  'Sparkles',
  'CloudRain',
  'Sunset',
  'Zap',
  'Plane',
  'Headphones',
  'Star',
  'Music',
  'Flame',
  'Smile',
  'Aperture',
  'Compass',
  'Moon',
  'ArrowUpRight',
  'CirclePlay',
  'TrainFront',
  'Umbrella',
  'Building2',
  'Lightbulb',
  'Clock',
  'Footprints',
];
export function filename(s) {
  return (
    s
      .replace(/[^\p{L}\p{N}_. -]/gu, '')
      .trim()
      .slice(0, 85) || 'CLIPEX'
  );
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
