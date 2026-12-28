/**
 * Wave 2 CLIPEX Studio library expansion.
 * Appends original catalogs without rewriting Wave 1 extra files.
 * Run from desktop/: node scripts/generate-studio-libraries-wave2.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../src/renderer/src/lib/studio-presets');
mkdirSync(root, { recursive: true });

const SANS = 'Archivo, Inter, Arial, sans-serif';
const CLEAN = 'Inter, system-ui, -apple-system, sans-serif';
const IMPACT = 'Impact, "Arial Black", Archivo, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO = '"JetBrains Mono", Consolas, "Courier New", monospace';
const SCRIPT = '"Segoe Script", "Brush Script MT", Georgia, cursive';
const COMIC = '"Trebuchet MS", "Arial Black", sans-serif';

const dump = (value) => JSON.stringify(value, null, 2);
const write = (name, body) => writeFileSync(resolve(root, name), body);

const load = async (rel) => import(pathToFileURL(resolve(here, rel)).href);

const textMod = await load('../src/renderer/src/workspace/presets/textStyles.js');
const stickerMod = await load('../src/renderer/src/workspace/presets/stickers.js');
const effectMod = await load('../src/renderer/src/workspace/presets/effects.js');
const transMod = await load('../src/renderer/src/workspace/presets/transitions.js');
const capMod = await load('../src/renderer/src/workspace/presets/captionStyles.js');
const filterMod = await load('../src/renderer/src/workspace/presets/filters.js');
const tplMod = await load('../src/renderer/src/workspace/presets/templates.js');

const usedText = new Set(textMod.TEXT_STYLE_PRESETS.map((s) => s.id));
const usedSticker = new Set(stickerMod.STICKER_PRESETS.map((s) => s.id));
const usedEffect = new Set(effectMod.EFFECT_PRESETS.map((s) => s.id));
const usedTrans = new Set(transMod.TRANSITION_PRESETS.map((s) => s.id));
const usedCap = new Set(capMod.CAPTION_STYLE_PRESETS.map((s) => s.id));
const usedFilter = new Set(filterMod.FILTER_PRESETS.map((s) => s.id));
const usedTpl = new Set(tplMod.TEMPLATE_PRESETS.map((s) => s.name));

function take(set, id) {
  let next = id;
  let n = 2;
  while (set.has(next)) next = id + ' ' + n++;
  set.add(next);
  return next;
}

const PALETTES = [
  ['#ffffff', '#111116'], ['#ffe600', '#000000'], ['#ff3b5c', '#14080c'], ['#2cdad2', '#062022'],
  ['#38bdf8', '#082032'], ['#a855f7', '#1a0b2e'], ['#facc15', '#1c1404'], ['#4ade80', '#052e16'],
  ['#fb7185', '#2a0a12'], ['#f97316', '#1c0c04'], ['#e2e8f0', '#0f172a'], ['#f8fafc', '#18181b'],
];
const NEON = ['#34d399', '#f59e0b', '#38bdf8', '#fb7185', '#c084fc', '#fb923c', '#2dd4bf', '#eab308', '#ef4444', '#818cf8'];
const COVERS = ['tower', 'alley', 'train', 'crossing', 'coast', 'pulse', 'feat-broll', 'creator-vertical', 'feat-cooking', 'sol-advertiser', 'sol-real-estate', 'clipper-v2'];

// ---------------------------------------------------------------------------
// Text styles: +300 → 600 total
// ---------------------------------------------------------------------------
const TEXT_WAVE2 = [];
function addText(cat, rows) {
  for (const row of rows) TEXT_WAVE2.push({ cat, ...row, id: take(usedText, row.id) });
}

const TEXT_BANKS = {
  'Bold & Viral': ['Clip Magnet', 'Thumb Stop', 'Open Cold', 'Hard Open', 'Stay Loud', 'Cut Fast', 'No Buffer', 'Peak Hour', 'Drop Frame', 'Hit Mark', 'Wide Hook', 'Slam Title', 'Rush Line', 'Bold Relay', 'Front Row', 'Main Feed', 'Night Hook', 'Arena Cut', 'Score Hit', 'Last Frame', 'Go Live Cut', 'Raw Take', 'Street Cut', 'Heat Line'],
  'Neon & Glow': ['Neon Harbor', 'Neon Orchid', 'Neon Copper', 'Neon Glacier', 'Neon Ember', 'Neon Lagoon', 'Neon Quartz', 'Neon Saffron', 'Neon Cobalt', 'Neon Moss', 'Tube Harbor', 'Night Arcade', 'Laser Mint', 'Pulse Orchid', 'Glow Harbor', 'Arcade Ice', 'Cyber Harbor', 'Vapor Ice', 'Halo Mint', 'Signal Ice', 'Orbit Mint', 'Ember Ice', 'Mint Harbor', 'Ultra Harbor'],
  Cinematic: ['Wide Harbor', 'Chapter Two', 'End Card', 'Cold Harbor', 'Steel Title', 'Night Reel', 'Epic Lower', 'Film Slate', 'Quiet Epic', 'Lens Title', 'Director Card', 'Score Card', 'Act Three', 'Fade Title', 'Letterbox Line', 'Noir Title', 'Travel Reel', 'Dawn Title', 'Dusk Title', 'Harbor Epic', 'Ridge Title', 'Canyon Title', 'Harbor Close', 'Final Card'],
  'Luxury & Serif': ['Ivory Note', 'Gilded Line', 'Silk Caption', 'Marble Title', 'Velvet Note', 'Pearl Line', 'Opal Title', 'Satin Caption', 'Bronze Note', 'Champagne Line', 'Noir Serif', 'Atelier Title', 'Maison Line', 'Couture Note', 'Gallery Serif', 'Estate Title', 'Linen Caption', 'Amber Serif', 'Ivory Chapter', 'Gold Leaf', 'Quiet Luxury', 'Harbor Serif', 'Night Atelier', 'Soft Gilt'],
  Minimal: ['Quiet Sans', 'Thin Line', 'Soft Label', 'Plain Title', 'Air Caption', 'Calm Note', 'Bare Type', 'Light Sans', 'Still Title', 'Clean Note', 'Mute Caption', 'Soft Sans', 'Open Label', 'Pale Title', 'Quiet Note', 'Thin Caption', 'Air Title', 'Calm Sans', 'Bare Label', 'Light Note', 'Still Caption', 'Clean Title', 'Mute Sans', 'Soft Label Two'],
  Gradient: ['Sunset Wash', 'Ocean Wash', 'Berry Wash', 'Citrus Wash', 'Aurora Wash', 'Candy Wash', 'Forest Wash', 'Dusk Wash', 'Ice Wash', 'Ember Wash', 'Mint Wash', 'Grape Wash', 'Coral Wash', 'Gold Wash', 'Sky Wash', 'Rose Wash', 'Lime Wash', 'Plum Wash', 'Sand Wash', 'Night Wash', 'Peach Wash', 'Teal Wash', 'Honey Wash', 'Storm Wash'],
  'Retro & Y2K': ['Chrome Pop', 'Bubble Type', 'Pixel Title', 'Tape Label', 'Disco Line', 'Arcade Title', 'VHS Caption', 'Mall Type', 'Neon Tape', 'Cyber Mall', 'Gel Title', 'Star Chrome', 'Lime Tape', 'Pink Gel', 'Blue Pixel', 'Gold Disco', 'Mint Arcade', 'Orange VHS', 'Purple Mall', 'Silver Chrome', 'Candy Pixel', 'Ice Gel', 'Sunset Tape', 'Night Arcade Two'],
  'Comic & 3D': ['Pow Title', 'Bam Caption', 'Zap Line', 'Wham Note', 'Kapow Title', 'Smash Caption', 'Boom Line', 'Crash Note', 'Pop 3D', 'Block 3D', 'Stack Title', 'Depth Caption', 'Comic Gold', 'Comic Ice', 'Comic Rose', 'Comic Lime', 'Toon Title', 'Toon Caption', 'Ink Title', 'Ink Caption', 'Panel Title', 'Panel Caption', 'Burst Title', 'Burst Caption'],
  'Boxed & Pill': ['Pill Harbor', 'Box Harbor', 'Tag Harbor', 'Chip Harbor', 'Badge Harbor', 'Lower Harbor', 'Pill Ice', 'Box Ice', 'Tag Ice', 'Chip Ice', 'Badge Ice', 'Lower Ice', 'Pill Ember', 'Box Ember', 'Tag Ember', 'Chip Ember', 'Badge Ember', 'Lower Ember', 'Pill Mint', 'Box Mint', 'Tag Mint', 'Chip Mint', 'Badge Mint', 'Lower Mint'],
  'Tech & News': ['Wire Title', 'Desk Caption', 'Ticker Line', 'Brief Note', 'Signal Title', 'Grid Caption', 'Mono Brief', 'Data Line', 'Alert Title', 'Update Caption', 'Feed Line', 'Report Note', 'Studio Desk', 'Night Desk', 'Field Brief', 'Live Desk', 'Code Title', 'Terminal Line', 'Packet Note', 'Node Caption', 'Relay Title', 'Beacon Line', 'Pulse Desk', 'Scan Brief'],
  'Script & Hand': ['Ink Script', 'Brush Note', 'Marker Line', 'Pen Title', 'Hand Caption', 'Soft Script', 'Night Script', 'Gold Script', 'Rose Script', 'Mint Script', 'Ice Script', 'Ember Script', 'Quiet Hand', 'Bold Hand', 'Loose Script', 'Tight Script', 'Studio Hand', 'Travel Script', 'Diary Line', 'Letter Hand', 'Note Script', 'Sign Script', 'Chalk Line', 'Pencil Note'],
  'Sports & Energy': ['Kick Title', 'Dash Caption', 'Sprint Line', 'Match Note', 'Goal Title', 'Court Caption', 'Track Line', 'Arena Note', 'Power Title', 'Rush Caption', 'Drive Line', 'Clutch Note', 'Final Whistle', 'Overtime Title', 'Warmup Caption', 'Podium Line', 'Victory Note', 'Huddle Title', 'Lane Caption', 'Pace Line', 'Rally Note', 'Serve Title', 'Dunk Caption', 'Finish Line'],
};

for (const [cat, names] of Object.entries(TEXT_BANKS)) {
  addText(cat, names.map((id, i) => {
    const [color, stroke] = PALETTES[i % PALETTES.length];
    const sample = id.split(' ')[0].toUpperCase().slice(0, 8);
    if (cat === 'Neon & Glow') {
      const glow = NEON[i % NEON.length];
      return { id, sample, font: i % 5 === 0 ? MONO : SANS, weight: 850, uppercase: true, sizeFactor: 0.086, tracking: 0.06, color: '#f8fafc', glow: { color: glow, blur: 0.32 }, stroke: { color: glow, width: 0.026 }, featured: i < 1 };
    }
    if (cat === 'Luxury & Serif') {
      return { id, sample: id.split(' ')[0], font: SERIF, weight: 500, italic: i % 2 === 0, sizeFactor: 0.084, tracking: -0.01, color: '#fff6e4', shadow: { color: 'rgba(0,0,0,0.45)', blur: 0.1, y: 0.04 } };
    }
    if (cat === 'Minimal') {
      return { id, sample: id.split(' ')[0], font: CLEAN, weight: 650, sizeFactor: 0.07, color: '#f4f4f5', shadow: { color: 'rgba(0,0,0,0.4)', blur: 0.08, y: 0.03 } };
    }
    if (cat === 'Gradient') {
      return { id, sample, font: SANS, weight: 860, uppercase: true, sizeFactor: 0.088, gradient: [PALETTES[i % PALETTES.length][0], NEON[i % NEON.length]], stroke: { color: '#111116', width: 0.03 } };
    }
    if (cat === 'Script & Hand') {
      return { id, sample: id.split(' ')[0], font: SCRIPT, weight: 600, sizeFactor: 0.09, color, shadow: { color: 'rgba(0,0,0,0.5)', blur: 0.1, y: 0.04 } };
    }
    if (cat === 'Boxed & Pill') {
      return { id, sample, font: SANS, weight: 820, uppercase: true, sizeFactor: 0.068, color: i % 2 ? '#111116' : '#ffffff', bg: { style: i % 3 === 0 ? 'pill' : 'box', color: i % 2 ? color : stroke, padX: 0.28, padY: 0.18, radius: 0.15 } };
    }
    if (cat === 'Tech & News') {
      return { id, sample, font: MONO, weight: 650, sizeFactor: 0.062, tracking: 0.04, color: '#93c5fd', bg: { style: 'box', color: 'rgba(15,23,42,0.82)', border: 'rgba(147,197,253,0.45)', padX: 0.28, padY: 0.18, radius: 0.12 } };
    }
    if (cat === 'Comic & 3D') {
      return { id, sample, font: COMIC, weight: 900, uppercase: true, sizeFactor: 0.09, color, stroke: { color: stroke, width: 0.07 }, extrude: { color: stroke, depth: 4 }, hardShadow: { color: stroke, x: 0.05, y: 0.06 } };
    }
    if (cat === 'Cinematic') {
      return { id, sample, font: SANS, weight: 860, uppercase: true, sizeFactor: 0.11, tracking: 0.12, color: '#ffffff', shadow: { color: 'rgba(0,0,0,0.58)', blur: 0.14, y: 0.05 } };
    }
    return { id, sample, font: i % 2 ? IMPACT : SANS, weight: 900, uppercase: true, sizeFactor: 0.09, tracking: -0.02, color, stroke: { color: stroke, width: 0.07 }, hardShadow: i % 3 === 0 ? { color: stroke, x: 0.06, y: 0.07 } : undefined, featured: i < 1 };
  }));
}

// Extra 12 to clear 600 with margin (300 existing + 12*24 = 288, plus these)
for (const [i, id] of ['Wave Two Hook', 'Studio Punch', 'Clip Harbor', 'Feed Magnet', 'Open Harbor', 'Cut Harbor', 'Loud Harbor', 'Peak Harbor', 'Drop Harbor', 'Hit Harbor', 'Wide Harbor Hook', 'Slam Harbor'].entries()) {
  const [color, stroke] = PALETTES[i % PALETTES.length];
  TEXT_WAVE2.push({ cat: 'Bold & Viral', id: take(usedText, id), sample: 'HOOK', font: IMPACT, weight: 900, uppercase: true, sizeFactor: 0.092, color, stroke: { color: stroke, width: 0.07 } });
}

// ---------------------------------------------------------------------------
// Stickers: +320 → 605
// ---------------------------------------------------------------------------
const STICKER_KINDS = [
  ['pill', (i, label) => ({ kind: 'pill', label, bg: PALETTES[i % PALETTES.length][0], fg: PALETTES[i % PALETTES.length][1] })],
  ['tag', (i, label) => ({ kind: 'tag', label, bg: PALETTES[i % PALETTES.length][0], fg: PALETTES[i % PALETTES.length][1] })],
  ['stamp', (i, label) => ({ kind: 'stamp', label, color: NEON[i % NEON.length] })],
  ['star', (i) => ({ kind: 'star', points: 5 + (i % 5), color: NEON[i % NEON.length] })],
  ['heart', (i) => ({ kind: i % 2 ? 'heart' : 'heartOutline', color: NEON[i % NEON.length] })],
  ['sparkle', (i) => ({ kind: i % 2 ? 'sparkle' : 'sparkleCluster', color: NEON[i % NEON.length] })],
  ['arrow', (i) => ({ kind: 'arrow', dir: (i * 45) % 360, color: NEON[i % NEON.length] })],
  ['bubble', (i, label) => ({ kind: i % 2 ? 'bubble' : 'comicBurst', label, bg: PALETTES[i % PALETTES.length][0], fg: PALETTES[i % PALETTES.length][1] })],
];
const STICKER_CATS = [
  'Social & Engagement', 'Reactions & Badges', 'Arrows & Pointers', 'Shapes & Bursts', 'Sparkles & Energy',
  'Camera & HUD', 'Speech & Comic', 'Music & Podcast', 'Gaming & Tech', 'Lifestyle & Travel',
  'Sale & Promo', 'Education', 'Weather', 'Food & Drink', 'Holidays', 'Emoji Faces',
  'Fitness', 'Pets', 'Nature', 'Office', 'Beauty', 'Sports',
];
const STICKER_LABELS = ['GO', 'NOW', 'YES', 'WOW', 'NEW', 'TOP', 'HOT', 'PRO', 'VIP', 'WIN', 'LIVE', 'SAVE', 'NOTE', 'TIP', 'DAY', 'SET'];
const STICKER_WAVE2 = [];
for (let i = 0; i < 324; i++) {
  const cat = STICKER_CATS[i % STICKER_CATS.length];
  const label = STICKER_LABELS[i % STICKER_LABELS.length];
  const [kindName, make] = STICKER_KINDS[i % STICKER_KINDS.length];
  const id = take(usedSticker, 'w2-st-' + String(i + 1).padStart(3, '0'));
  STICKER_WAVE2.push({
    id,
    name: cat.split(' ')[0] + ' ' + label + ' ' + (i + 1),
    cat,
    ...make(i, label),
  });
}

// ---------------------------------------------------------------------------
// Effects: +186 → 303
// ---------------------------------------------------------------------------
const EFFECT_ENGINES = [
  ['shake', 'Motion & Zoom', true], ['handheld', 'Motion & Zoom', true], ['pulse', 'Motion & Zoom', true],
  ['beat', 'Nightclub', true], ['kenburns', 'Video Effects', true], ['zoompunch', 'Video Effects', true],
  ['blur', 'Lens', false], ['dream', 'Light & Glow', false], ['mono', 'Texture', false],
  ['invert', 'Glitch', false], ['flash', 'Light & Glow', true], ['strobe', 'Nightclub', true],
  ['exposure', 'Light & Glow', true], ['huecycle', 'Cartoon/Comic', true], ['vhs', 'Retro', true],
  ['sharpen', 'Lens', false], ['poster', 'Cartoon/Comic', false], ['duotone', 'Cartoon/Comic', false],
  ['grade', 'Video Effects', false], ['gate', 'Opening & Closing', false], ['dust', 'Texture', true],
  ['vignette', 'Lens', false], ['glow', 'Light & Glow', false], ['tilt', 'Lens', false],
  ['radial', 'Lens', false], ['chromatic', 'Glitch', true], ['scanlines', 'Retro', true],
  ['crt', 'Retro', true], ['grain', 'Texture', true], ['halftone', 'Cartoon/Comic', false],
  ['pixelate', 'Glitch', false], ['leak', 'Light & Glow', true], ['flare', 'Light & Glow', true],
  ['bokeh', 'Atmosphere & Particles', true], ['rain', 'Atmosphere & Particles', true],
  ['snow', 'Atmosphere & Particles', true], ['sparkle', 'Spark', true], ['embers', 'Spark', true],
  ['confetti', 'Spark', true], ['letterbox', 'Split/Frame', false], ['mirrorX', 'Split/Frame', false],
  ['mirrorY', 'Split/Frame', false], ['kaleido', 'Split/Frame', true], ['echo', 'Subject/Body-style Effects', true],
  ['frame', 'Split/Frame', false],
];
const EFFECT_WAVE2 = [];
for (let i = 0; i < 186; i++) {
  const [engine, cat, speed] = EFFECT_ENGINES[i % EFFECT_ENGINES.length];
  const id = take(usedEffect, 'FX ' + engine + ' ' + String(i + 1).padStart(3, '0'));
  EFFECT_WAVE2.push({
    id,
    cat,
    retro: cat === 'Retro',
    trending: i < 24,
    engine,
    thumbCss: 'contrast(' + (1.05 + (i % 5) * 0.04).toFixed(2) + ') saturate(' + (0.9 + (i % 4) * 0.1).toFixed(2) + ')',
    speed,
    params: { amount: 0.55 + (i % 6) * 0.08, density: 0.8 + (i % 5) * 0.15 },
  });
}

// ---------------------------------------------------------------------------
// Transitions: +108 → 204
// ---------------------------------------------------------------------------
const TRANS_ENGINES = [
  ['dissolve', 'Basic & Fade'], ['luma', 'Basic & Fade'], ['dip', 'Basic & Fade'], ['flashcolor', 'Light & Flash'],
  ['leak', 'Light & Flash'], ['slide', 'Slide & Push'], ['push', 'Slide & Push'], ['diag', 'Wipe & Shape'],
  ['corner', 'Wipe & Shape'], ['iris', 'Mask'], ['box', 'Mask'], ['star', 'Mask'], ['blinds', 'Split'],
  ['splitv', 'Split'], ['zoom', 'Zoom & Spin'], ['spin', 'Zoom & Spin'], ['flipv', 'Camera'],
  ['roll', 'Camera'], ['glitchv', 'Glitch'], ['vhs', 'Retro'], ['scan', 'Retro'], ['pixel', 'Glitch'],
  ['mosaic', 'Glitch'], ['shake', 'Camera'], ['blur', 'Blur & Wave'], ['focus', 'Blur & Wave'],
  ['whip', 'Blur & Wave'], ['wave', 'Blur & Wave'], ['checker', 'Split'], ['door', 'Wipe & Shape'],
  ['clock', 'Wipe & Shape'], ['diamond', 'Mask'],
];
const TRANS_WAVE2 = [];
for (let i = 0; i < 108; i++) {
  const [engine, cat] = TRANS_ENGINES[i % TRANS_ENGINES.length];
  const id = take(usedTrans, 'Cut ' + engine + ' ' + String(i + 1).padStart(3, '0'));
  TRANS_WAVE2.push({
    id,
    cat,
    retro: cat === 'Retro',
    trending: i < 18,
    engine,
    cls: engine,
    params: { dir: i % 4, amount: 0.7 + (i % 4) * 0.08 },
  });
}

// ---------------------------------------------------------------------------
// Captions: +96 → 184
// ---------------------------------------------------------------------------
const CAP_CATS = ['Viral & Pop', 'Karaoke & Highlight', 'Cinema & Minimal', 'Neon & Gradient', 'Boxed & Pill', 'Retro & Broadcast', 'Soft & Story'];
const CAP_ANIMS = ['Word Pop', 'Karaoke Sweep', 'Bounce', 'Typewriter', 'Slide Up', 'Fade Word', 'Glow Pulse', 'Scale Punch', 'Wave', 'Shake Word', 'Stamp', 'Elastic', 'Cascade', 'Pulse Word'];
const CAP_WAVE2 = [];
for (let i = 0; i < 96; i++) {
  const cat = CAP_CATS[i % CAP_CATS.length];
  const id = take(usedCap, 'Cap ' + cat.split(' ')[0] + ' ' + String(i + 1).padStart(2, '0'));
  const [color] = PALETTES[i % PALETTES.length];
  CAP_WAVE2.push({
    id,
    cat,
    featured: i < 8,
    sample: i % 2 ? 'WATCH THIS' : 'KEEP GOING',
    font: i % 3 === 0 ? IMPACT : SANS,
    weight: 850,
    uppercase: i % 2 === 0,
    sizeFactor: 0.056 + (i % 4) * 0.002,
    color,
    accentColor: NEON[i % NEON.length],
    stroke: { color: '#000000', width: 0.08 },
    defaultAnim: CAP_ANIMS[i % CAP_ANIMS.length],
  });
}

// ---------------------------------------------------------------------------
// Filters: +130 → 253
// ---------------------------------------------------------------------------
const FILTER_CATS = ['Cinematic', 'Film & Analog', 'Retro', 'Portrait & Beauty', 'B&W', 'Vivid & Social', 'Mood & Season', 'Food & Product', 'Travel & Nature', 'Night & Neon', 'Duotone & Stylized'];
const FILTER_WAVE2 = [];
for (let i = 0; i < 130; i++) {
  const cat = FILTER_CATS[i % FILTER_CATS.length];
  const id = take(usedFilter, 'Look ' + cat.split(' ')[0] + ' ' + String(i + 1).padStart(2, '0'));
  const p = {
    contrast: 0.92 + (i % 8) * 0.04,
    brightness: 0.94 + (i % 6) * 0.02,
    saturate: cat === 'B&W' ? 0.05 : 0.85 + (i % 7) * 0.12,
    hueRotate: ((i * 17) % 50) - 25,
  };
  if (cat === 'B&W') p.grayscale = 1;
  if (cat === 'Film & Analog' || cat === 'Retro') p.sepia = 0.18 + (i % 5) * 0.08;
  if (cat === 'Night & Neon') p.tint = [NEON[i % NEON.length], 0.12, 'screen'];
  if (cat === 'Duotone & Stylized') p.tint = [PALETTES[i % PALETTES.length][0], 0.16, 'overlay'];
  if (i % 4 === 0) p.vignette = 0.22;
  if (i % 5 === 0) p.fade = 0.1;
  FILTER_WAVE2.push({ id, cat, featured: i < 10, p });
}

// ---------------------------------------------------------------------------
// Templates: +80 → 152
// ---------------------------------------------------------------------------
const TPL_CATS = ['For You', 'Short-Form Hooks', 'Podcast & Talk', 'Promo & Product', 'Cinematic & Travel', 'Music & Beats', 'Tutorial & Listicle', 'Vlog & Lifestyle', 'Gaming & Tech', 'Memes & Social'];
const SAFE_FILTERS = filterMod.FILTER_PRESETS.filter((f) => f.id !== 'Original').map((f) => f.id);
const SAFE_EFFECTS = ['None', ...effectMod.EFFECT_PRESETS.map((e) => e.id)];
const SAFE_TEXT = textMod.TEXT_STYLE_PRESETS.map((s) => s.id);
const SAFE_CAP = capMod.CAPTION_STYLE_PRESETS.map((s) => s.id);
const SAFE_TRANS = transMod.TRANSITION_PRESETS.map((t) => t.id);
const SAFE_STICKER = stickerMod.STICKER_PRESETS.map((s) => s.id);
const TEMPLATE_WAVE2 = [];
for (let i = 0; i < 80; i++) {
  const name = take(usedTpl, 'Studio Pack ' + String(i + 1).padStart(2, '0'));
  const cover = COVERS[i % COVERS.length];
  TEMPLATE_WAVE2.push({
    name,
    label: 'PACK ' + String(i + 1).padStart(2, '0'),
    subLabel: TPL_CATS[i % TPL_CATS.length].toUpperCase(),
    cover,
    cats: (i % 3 === 0 ? 'For You ' : '') + TPL_CATS[i % TPL_CATS.length],
    items: [cover, COVERS[(i + 2) % COVERS.length], COVERS[(i + 4) % COVERS.length]],
    seconds: 8 + (i % 6),
    transition: SAFE_TRANS[i % SAFE_TRANS.length],
    style: i % 2 ? 'bold' : 'wide',
    ratio: i % 2 ? '9:16' : '16:9',
    filter: SAFE_FILTERS[i % SAFE_FILTERS.length],
    filterIntensity: 80,
    effect: SAFE_EFFECTS[i % SAFE_EFFECTS.length],
    effectStrength: 40,
    textStyle: SAFE_TEXT[i % SAFE_TEXT.length],
    captionStyle: SAFE_CAP[i % SAFE_CAP.length],
    captionAnim: 'Word Pop',
    sticker: SAFE_STICKER[i % SAFE_STICKER.length],
  });
}

// ---------------------------------------------------------------------------
// New sections
// ---------------------------------------------------------------------------
const IN_ENGINES = ['fade', 'pop', 'rise', 'drop', 'slideL', 'slideR', 'spin', 'zoom', 'blur', 'flip', 'wipe', 'bounce', 'elastic', 'swing', 'shake', 'stretch', 'flash', 'iris'];
const COMBO_ENGINES = ['push', 'pull', 'panL', 'panR', 'driftU', 'driftD', 'pulse', 'sway', 'orbit', 'breath', 'handheld', 'snap', 'float', 'rock', 'drift', 'throb'];
const ANIMATIONS = [{ id: 'None', cat: 'In', engine: 'none', params: {} }];
const usedAnim = new Set(['None']);
const LEGACY_IN = ['Fade', 'Pop', 'Rise', 'Drop', 'Slide', 'Slide right', 'Spin', 'Zoom', 'Blur', 'Flip', 'Wipe'];
const LEGACY_COMBO = ['Push in', 'Pull out', 'Pan left', 'Pan right', 'Drift up', 'Drift down', 'Pulse', 'Sway', 'Orbit', 'Breath', 'Handheld', 'Snap zoom'];
for (const id of LEGACY_IN) {
  usedAnim.add(id);
  ANIMATIONS.push({ id, cat: 'In', engine: id.toLowerCase().replace(' ', ''), params: { amount: 1 } });
  ANIMATIONS.push({ id: id + ' Out', cat: 'Out', engine: id.toLowerCase().replace(' ', ''), params: { amount: 1 } });
}
for (const id of LEGACY_COMBO) {
  usedAnim.add(id);
  ANIMATIONS.push({ id, cat: 'Combo', engine: id.toLowerCase().replaceAll(' ', ''), params: { amount: 1 } });
}
for (let i = 0; i < 36; i++) {
  const engine = IN_ENGINES[i % IN_ENGINES.length];
  const inn = take(usedAnim, 'In ' + engine + ' ' + String(i + 1).padStart(2, '0'));
  const out = take(usedAnim, 'Out ' + engine + ' ' + String(i + 1).padStart(2, '0'));
  ANIMATIONS.push({ id: inn, cat: 'In', engine, params: { amount: 0.7 + (i % 5) * 0.08 } });
  ANIMATIONS.push({ id: out, cat: 'Out', engine, params: { amount: 0.7 + (i % 5) * 0.08 } });
}
for (let i = 0; i < 28; i++) {
  const engine = COMBO_ENGINES[i % COMBO_ENGINES.length];
  const id = take(usedAnim, 'Combo ' + engine + ' ' + String(i + 1).padStart(2, '0'));
  ANIMATIONS.push({ id, cat: 'Combo', engine, params: { amount: 0.7 + (i % 5) * 0.08 } });
}

const OVERLAY_ENGINES = ['gradient', 'grid', 'leak', 'burn', 'bokeh', 'dust', 'grain', 'frame', 'card', 'rays', 'scan', 'orbs', 'stripes', 'vignette', 'noise'];
const OVERLAY_CATS = ['Gradients', 'Grids', 'Light Leaks', 'Film Burns', 'Bokeh', 'Dust & Grain', 'Frames', 'Intro Cards', 'Outro Cards'];
const OVERLAYS = [];
for (let i = 0; i < 126; i++) {
  const engine = OVERLAY_ENGINES[i % OVERLAY_ENGINES.length];
  const cat = OVERLAY_CATS[i % OVERLAY_CATS.length];
  OVERLAYS.push({
    id: 'ov-' + String(i + 1).padStart(3, '0'),
    name: cat.replace(' & ', ' ') + ' ' + String(i + 1).padStart(2, '0'),
    cat,
    engine,
    params: {
      a: PALETTES[i % PALETTES.length][0],
      b: NEON[i % NEON.length],
      c: PALETTES[(i + 3) % PALETTES.length][1],
      amount: 0.45 + (i % 6) * 0.08,
      speed: 0.6 + (i % 5) * 0.15,
      label: cat.startsWith('Intro') ? 'START' : cat.startsWith('Outro') ? 'END' : '',
    },
  });
}

const MASK_SHAPES = [
  ['None', 'none'], ['Circle', 'circle'], ['Rectangle', 'rect'], ['Horizontal', 'hbar'], ['Vertical', 'vbar'], ['Split', 'split'],
  ['Oval', 'oval'], ['Rounded', 'round'], ['Diamond', 'diamond'], ['Triangle', 'triangle'], ['Hexagon', 'hex'],
  ['Star', 'star'], ['Heart', 'heart'], ['Filmstrip', 'film'], ['Vignette', 'vignette'], ['Mirror X', 'mirrorx'],
  ['Mirror Y', 'mirrory'], ['Split H', 'splith'], ['Split V', 'splitv'], ['Social Tall', 'social'],
  ['Polaroid', 'polaroid'], ['Circle Left', 'circleL'], ['Circle Right', 'circleR'], ['Diagonal', 'diag'],
  ['Blinds', 'blinds'], ['Iris', 'iris'], ['Letterbox', 'letterbox'], ['Pillarbox', 'pillar'],
  ['Corner TL', 'cornerTL'], ['Corner BR', 'cornerBR'], ['Cross', 'cross'], ['Ring', 'ring'],
  ['Arch', 'arch'], ['Wave', 'wave'], ['Checker', 'checker'], ['Slash', 'slash'],
  ['Plus', 'plus'], ['Badge', 'badge'], ['Ticket', 'ticket'], ['Soft Circle', 'softcircle'],
  ['Wide Band', 'wideband'], ['Tall Band', 'tallband'], ['Inset Frame', 'inset'], ['Double Frame', 'double'],
];
const MASKS = MASK_SHAPES.map(([id, shape], i) => ({
  id,
  name: id,
  cat: i < 6 ? 'Basic' : shape.includes('mirror') || shape.includes('split') ? 'Split & Mirror' : shape.includes('film') || shape.includes('polaroid') || shape.includes('social') ? 'Film & Social' : shape.includes('vignette') || shape.includes('letter') || shape.includes('pillar') || shape.includes('inset') || shape.includes('double') || shape.includes('Frame') ? 'Frames' : 'Shapes',
  shape,
  size: 62 + (i % 5) * 6,
  feather: shape === 'vignette' || shape === 'softcircle' ? 28 : 0,
}));

const TEXT_TEMPLATE_CATS = ['Chat Bubbles', 'Lower Thirds', 'Title Cards', 'Quote Cards', 'Countdowns', 'Callouts', 'Price Badges', 'Subscribe'];
const TEXT_TEMPLATES = [];
for (let i = 0; i < 84; i++) {
  const cat = TEXT_TEMPLATE_CATS[i % TEXT_TEMPLATE_CATS.length];
  const style = SAFE_TEXT[i % SAFE_TEXT.length];
  const subStyle = SAFE_TEXT[(i + 7) % SAFE_TEXT.length];
  TEXT_TEMPLATES.push({
    id: 'tt-' + String(i + 1).padStart(3, '0'),
    name: cat.replace(' ', ' ') + ' ' + String(i + 1).padStart(2, '0'),
    cat,
    elements: [
      { kind: 'text', text: cat === 'Countdowns' ? '03' : cat === 'Price Badges' ? 'SAVE 20' : cat === 'Subscribe' ? 'FOLLOW' : cat === 'Quote Cards' ? 'MAKE THE CUT' : 'YOUR LINE', style, x: 0, y: cat === 'Lower Thirds' ? 28 : -6, size: cat === 'Countdowns' ? 140 : 92, enter: 'Rise' },
      { kind: 'text', text: cat === 'Chat Bubbles' ? 'Seen 2:14' : cat === 'Lower Thirds' ? 'HOST NAME' : 'CLIPEX STUDIO', style: subStyle, x: 0, y: cat === 'Lower Thirds' ? 36 : 12, size: 64, enter: 'Fade' },
    ],
  });
}

const SOUND_ENGINES = ['whoosh', 'swish', 'impact', 'sub', 'riser', 'downer', 'click', 'key', 'pop', 'ding', 'chime', 'buzz', 'glitch', 'shutter', 'laser', 'coin', 'heartbeat', 'clock', 'rain', 'wind', 'vinyl', 'hum', 'fabric-sweep', 'metal-latch', 'air-release', 'finger-snap', 'glass-tap', 'reel-advance', 'paper-crumple', 'water-drop'];
const SFX_CATS = ['Whoosh & Transition', 'UI & Pop', 'Impact & Hit', 'Riser & Cinematic', 'Glitch & Tech', 'Comedy & Cartoon', 'Ambience', 'Beats & Loops'];
const SFX_ENGINE_FOR_CAT = {
  'Whoosh & Transition': ['whoosh', 'swish', 'fabric-sweep', 'air-release'],
  'UI & Pop': ['click', 'key', 'pop', 'ding', 'chime', 'finger-snap', 'glass-tap'],
  'Impact & Hit': ['impact', 'sub', 'metal-latch', 'shutter'],
  'Riser & Cinematic': ['riser', 'downer', 'laser'],
  'Glitch & Tech': ['glitch', 'buzz', 'reel-advance'],
  'Comedy & Cartoon': ['coin', 'pop', 'paper-crumple', 'water-drop'],
  Ambience: ['rain', 'wind', 'vinyl', 'hum'],
  'Beats & Loops': ['heartbeat', 'clock', 'hum', 'vinyl'],
};
const AUDIO_SFX = [];
for (let i = 0; i < 128; i++) {
  const cat = SFX_CATS[i % SFX_CATS.length];
  const engines = SFX_ENGINE_FOR_CAT[cat];
  const engine = engines[i % engines.length];
  const loop = ['rain', 'wind', 'vinyl', 'hum', 'heartbeat', 'clock'].includes(engine);
  AUDIO_SFX.push({
    id: 'sfx-' + String(i + 1).padStart(3, '0'),
    name: cat.split(' ')[0] + ' ' + engine + ' ' + String(i + 1).padStart(2, '0'),
    cat,
    engine,
    loop,
    params: {
      duration: loop ? 4 : 0.35 + (i % 8) * 0.12,
      pitch: (i % 9) - 4,
      tone: 0.3 + (i % 6) * 0.1,
      seed: 11 + i * 3,
      level: 0.9,
    },
  });
}

const GRADE_CATS = ['Clean', 'Cinema', 'Film', 'Portrait', 'Night', 'Vivid', 'Mono', 'Warm', 'Cool'];
const COLOR_GRADES = [];
for (let i = 0; i < 64; i++) {
  const cat = GRADE_CATS[i % GRADE_CATS.length];
  COLOR_GRADES.push({
    id: 'grade-' + String(i + 1).padStart(2, '0'),
    name: cat + ' Grade ' + String(i + 1).padStart(2, '0'),
    cat,
    grade: {
      brightness: ((i * 3) % 21) - 8,
      contrast: ((i * 5) % 25) - 6,
      saturation: cat === 'Mono' ? -80 : ((i * 7) % 31) - 8,
      temperature: cat === 'Warm' ? 18 + (i % 10) : cat === 'Cool' || cat === 'Night' ? -16 - (i % 8) : ((i * 4) % 17) - 8,
      exposure: ((i * 2) % 13) - 4,
      shadows: ((i * 3) % 15) - 6,
      highlights: ((i * 4) % 15) - 6,
      tint: ((i * 5) % 13) - 6,
    },
    filter: i % 3 === 0 ? SAFE_FILTERS[i % SAFE_FILTERS.length] : 'Original',
  });
}

write('textStyles.wave2.js', `// Wave 2 original text styles.\nexport const TEXT_STYLE_WAVE2 = ${dump(TEXT_WAVE2)};\n`);
write('stickers.wave2.js', `// Wave 2 original vector stickers using existing Canvas kinds.\nexport const STICKER_WAVE2 = ${dump(STICKER_WAVE2)};\n`);
write('effects.wave2.js', `// Wave 2 original effects. Each id is rendered by effectEngines.\nexport const EFFECT_WAVE2 = ${dump(EFFECT_WAVE2)};\n`);
write('transitions.wave2.js', `// Wave 2 original transitions. Each id is rendered by transitionEngines.\nexport const TRANSITION_WAVE2 = ${dump(TRANS_WAVE2)};\n`);
write('captionStyles.wave2.js', `// Wave 2 original caption styles.\nexport const CAPTION_STYLE_WAVE2 = ${dump(CAP_WAVE2)};\n`);
write('filters.wave2.js', `// Wave 2 original color/look filters.\nexport const FILTER_WAVE2 = ${dump(FILTER_WAVE2)};\n`);
write('templates.wave2.js', `// Wave 2 original editor templates.\nexport const TEMPLATE_WAVE2 = ${dump(TEMPLATE_WAVE2)};\n`);
write('animations.js', `// Original In / Out / Combo clip animations.\nexport const ANIMATION_PRESETS = ${dump(ANIMATIONS)};\n`);
write('overlays.js', `// Original procedural overlay and background presets.\nexport const OVERLAY_PRESETS = ${dump(OVERLAYS)};\n`);
write('masks.js', `// Original mask and frame presets.\nexport const MASK_PRESETS = ${dump(MASKS)};\n`);
write('textTemplates.js', `// Original multi-element text lockups.\nexport const TEXT_TEMPLATE_PRESETS = ${dump(TEXT_TEMPLATES)};\n`);
write('audioSfx.js', `// Original procedural sound effects and loops.\nexport const AUDIO_SFX_PRESETS = ${dump(AUDIO_SFX)};\n`);
write('colorGrades.js', `// Original one-click color grading presets.\nexport const COLOR_GRADE_PRESETS = ${dump(COLOR_GRADES)};\n`);

write('index.js', `export { TEXT_STYLE_EXTRAS } from './textStyles.extra.js';
export { STICKER_EXTRAS } from './stickers.extra.js';
export { FILTER_EXTRAS } from './filters.extra.js';
export { CAPTION_STYLE_EXTRAS } from './captionStyles.extra.js';
export { EFFECT_EXTRAS } from './effects.extra.js';
export { TRANSITION_EXTRAS } from './transitions.extra.js';
export { TEMPLATE_EXTRAS } from './templates.extra.js';
export { TEXT_STYLE_WAVE2 } from './textStyles.wave2.js';
export { STICKER_WAVE2 } from './stickers.wave2.js';
export { FILTER_WAVE2 } from './filters.wave2.js';
export { CAPTION_STYLE_WAVE2 } from './captionStyles.wave2.js';
export { EFFECT_WAVE2 } from './effects.wave2.js';
export { TRANSITION_WAVE2 } from './transitions.wave2.js';
export { TEMPLATE_WAVE2 } from './templates.wave2.js';
export { ANIMATION_PRESETS } from './animations.js';
export { OVERLAY_PRESETS } from './overlays.js';
export { MASK_PRESETS } from './masks.js';
export { TEXT_TEMPLATE_PRESETS } from './textTemplates.js';
export { AUDIO_SFX_PRESETS } from './audioSfx.js';
export { COLOR_GRADE_PRESETS } from './colorGrades.js';
`);

console.log({
  textWave2: TEXT_WAVE2.length,
  textTotal: textMod.TEXT_STYLE_PRESETS.length + TEXT_WAVE2.length,
  stickersWave2: STICKER_WAVE2.length,
  stickersTotal: stickerMod.STICKER_PRESETS.length + STICKER_WAVE2.length,
  effectsWave2: EFFECT_WAVE2.length,
  effectsTotal: effectMod.EFFECT_PRESETS.length + EFFECT_WAVE2.length,
  transitionsWave2: TRANS_WAVE2.length,
  transitionsTotal: transMod.TRANSITION_PRESETS.length + TRANS_WAVE2.length,
  captionsWave2: CAP_WAVE2.length,
  captionsTotal: capMod.CAPTION_STYLE_PRESETS.length + CAP_WAVE2.length,
  filtersWave2: FILTER_WAVE2.length,
  filtersTotal: filterMod.FILTER_PRESETS.length + FILTER_WAVE2.length,
  templatesWave2: TEMPLATE_WAVE2.length,
  templatesTotal: tplMod.TEMPLATE_PRESETS.length + TEMPLATE_WAVE2.length,
  animations: ANIMATIONS.length,
  overlays: OVERLAYS.length,
  masks: MASKS.length,
  textTemplates: TEXT_TEMPLATES.length,
  audio: AUDIO_SFX.length,
  grades: COLOR_GRADES.length,
});
