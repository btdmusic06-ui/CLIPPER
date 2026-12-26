// The edit is kept separate from browser resources. All timing is in output seconds.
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
export const lookups = {
  Original: 'none',
  'Teal night': 'contrast(1.13) saturate(1.28) hue-rotate(-10deg)',
  'Warm film': 'sepia(.32) contrast(1.07) saturate(1.3)',
  Dusk: 'hue-rotate(-23deg) brightness(.93) saturate(1.33)',
  'B&W': 'grayscale(1) contrast(1.18)',
  'Soft gray': 'grayscale(1) brightness(1.18) contrast(.82)',
  Noir: 'grayscale(1) contrast(1.6) brightness(.85)',
  'City pop': 'contrast(1.12) saturate(1.65) hue-rotate(-14deg)',
  Vintage: 'sepia(.55) contrast(.92) brightness(1.08)',
  Fade: 'contrast(.72) brightness(1.14) saturate(.8)',
  Golden: 'sepia(.5) saturate(1.8) brightness(1.08)',
  Clean: 'contrast(1.04) brightness(1.1) saturate(.9)',
  Ocean: 'hue-rotate(15deg) saturate(1.36) contrast(.97)',
  Chrome: 'grayscale(.45) contrast(1.3) saturate(1.4)',
  Candy: 'hue-rotate(-50deg) saturate(1.85)',
};
export const filterCats = {
  Featured: ['Teal night', 'Warm film', 'Noir', 'Dusk', 'City pop', 'Vintage', 'Ocean', 'Fade', 'Golden'],
  Classic: ['Clean', 'Warm film', 'Chrome'],
  'B&W': ['B&W', 'Soft gray', 'Noir'],
  Film: ['Warm film', 'Fade', 'Chrome'],
  Life: ['Clean', 'Ocean', 'Golden'],
  Retro: ['Vintage', 'Candy', 'City pop'],
  Movies: ['Dusk', 'Teal night', 'Noir'],
};
export const transitionCats = {
  Trending: [
    'Dissolve',
    'Zoom',
    'Flash',
    'Slide left',
    'Blur',
    'Glitch',
    'Circle',
    'Fade black',
    'Light leak',
    'Wipe',
    'Slide up',
    'Push',
  ],
  Pro: ['Zoom', 'Glitch', 'Light leak'],
  Overlay: ['Dissolve', 'Light leak', 'Flash'],
  'Light Effects': ['Flash', 'Fade white', 'Light leak'],
  Movement: ['Push', 'Zoom', 'Slide up'],
  Blur: ['Blur', 'Focus'],
  Basic: ['Dissolve', 'Fade white', 'Fade black'],
  Mask: ['Circle', 'Wipe'],
  Slide: ['Slide left', 'Slide up', 'Push'],
  Glitch: ['Glitch', 'Shake'],
};
export const effectCats = {
  Trending: [
    'Dream',
    'Vignette',
    'VHS',
    'B&W',
    'Soft glow',
    'Invert',
    'Shake',
    'Chromatic',
    'Blur',
    'Flash',
    'Pulse',
    'Pixelate',
  ],
  Pro: ['VHS', 'Chromatic', 'Dream'],
  Overlay: ['Vignette', 'Soft glow', 'Dream'],
  'Light Effects': ['Soft glow', 'Flash', 'Pulse'],
  Movement: ['Shake', 'Pulse'],
  Blur: ['Blur', 'Dream'],
  Basic: ['B&W', 'Invert', 'Vignette'],
  Glitch: ['VHS', 'Pixelate', 'Chromatic'],
};
export const templateCats = [
  'For You',
  'Memes',
  'Intro',
  'Outro',
  'Transition',
  'Fitness',
  'Vlog',
  'Lyrics',
  'For TikTok',
];
export const templates = [
  [
    'City Lights',
    'NIGHT SHIFT',
    'tower',
    'Intro Vlog',
    ['tower', 'alley', 'train', 'crossing'],
    12,
    'Dissolve',
    'wide',
  ],
  ['Postcards', 'Postcards', 'coast', 'Vlog Outro', ['coast', 'crossing', 'tower'], 9, 'Slide left', 'serif'],
  [
    'Beat Drop',
    'BEAT DROP',
    'pulse',
    'Intro Transition For TikTok',
    ['pulse', 'train', 'pulse', 'alley', 'crossing', 'pulse'],
    8,
    'Flash',
    'bold',
  ],
  [
    'Street Diary',
    'Street Diary',
    'crossing',
    'Vlog Transition',
    ['crossing', 'feat-broll', 'train', 'alley', 'tower'],
    15,
    'Blur',
    'soft',
  ],
  [
    'In Motion',
    'IN MOTION',
    'sol-advertiser',
    'Fitness For TikTok',
    ['sol-advertiser', 'train', 'crossing', 'coast'],
    10,
    'Zoom',
    'sport',
  ],
  ['Last Train', 'LAST TRAIN', 'train', 'Outro Lyrics', ['train', 'alley', 'crossing'], 12, 'Fade black', 'wide'],
  [
    'Quick Take',
    'POV',
    'creator-vertical',
    'Memes For TikTok',
    ['creator-vertical', 'pulse', 'creator-vertical'],
    6,
    'Push',
    'bold',
  ],
  [
    'After Hours',
    'after hours',
    'feat-broll',
    'Vlog Lyrics',
    ['feat-broll', 'tower', 'alley', 'train'],
    14,
    'Dissolve',
    'serif',
  ],
  [
    'Kitchen Cut',
    'A little taste',
    'feat-cooking',
    'Vlog For TikTok',
    ['feat-cooking', 'coast', 'feat-cooking'],
    9,
    'Circle',
    'soft',
  ],
  ['On Air', 'ON AIR', 'clipper-v2', 'Intro Memes', ['clipper-v2', 'feat-podcast-duo'], 6, 'Glitch', 'sport'],
  [
    'One More',
    'ONE MORE',
    'sol-livestream',
    'Memes Fitness',
    ['sol-livestream', 'sol-advertiser', 'pulse'],
    8,
    'Shake',
    'bold',
  ],
  [
    'Until Next Time',
    'See you soon',
    'alley',
    'Outro Lyrics',
    ['train', 'alley', 'tower'],
    10,
    'Fade black',
    'soft',
  ],
].map(([name, label, cover, cats, items, seconds, transition, style]) => ({
  name,
  label,
  cover,
  cats,
  items,
  seconds,
  transition,
  style,
}));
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
stock.music = {
  id: 'music',
  name: 'Neon Hours',
  src: mediaFile('workspace/neon-hours.mp3'),
  kind: 'audio',
  duration: 24,
};
stock.rain = {
  id: 'rain',
  name: 'Tokyo Rain',
  src: mediaFile('workspace/tokyo-rain.mp3'),
  kind: 'audio',
  duration: 24,
};
export const textStyles = [
  'Cinematic',
  'Classic',
  'Editorial',
  'Bold',
  'Highlight',
  'Subtitle',
  'Outline',
  'Karaoke',
];
export const motions = ['None', 'Push in', 'Pull out', 'Pan left', 'Pan right', 'Drift up', 'Pulse', 'Sway'];
export const entrances = ['None', 'Fade', 'Pop', 'Rise', 'Slide', 'Spin', 'Zoom', 'Blur'];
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
    grade: defaultGrade(),
    effect: 'None',
    strength: 70,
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
export const title = (text, start, span = 3, style = 'Classic') => ({
  ...base(),
  kind: 'text',
  text,
  start,
  span,
  style,
  color: '#ffffff',
  size: 100,
  tracking: 0,
  align: 'center',
  weight: 800,
  font: 'Archivo',
  shadow: true,
  sub: '',
  animation: 'None',
});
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
    transition: tpl.transition,
    motion: ['Push in', 'Pull out', 'Pan left', 'Drift up'][i % 4],
    frames: [
      { t: 0, scale: 100, x: 0, y: 0, rotate: 0 },
      { t: 1, scale: 108, x: 0, y: 0, rotate: 0 },
    ],
  }));
  const style = { bold: 'Bold', serif: 'Editorial', wide: 'Cinematic', soft: 'Classic', sport: 'Highlight' }[
    tpl.style
  ];
  const label = {
    ...title(tpl.label, start + 0.15, Math.min(3.2, tpl.seconds - 0.2), style),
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
  layers.push(label, { ...audioClip(stock.music, start), group, volume: -3, span: tpl.seconds });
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
    f = lookups[c.filter];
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
