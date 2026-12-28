/**
 * Generates original CLIPEX Studio library expansions.
 * Run from desktop/: node scripts/generate-studio-libraries.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/lib/studio-presets');
mkdirSync(root, { recursive: true });

const SANS = 'Archivo, Inter, Arial, sans-serif';
const CLEAN = 'Inter, system-ui, -apple-system, sans-serif';
const IMPACT = 'Impact, "Arial Black", Archivo, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO = '"JetBrains Mono", Consolas, "Courier New", monospace';
const SCRIPT = '"Segoe Script", "Brush Script MT", Georgia, cursive';
const COMIC = '"Trebuchet MS", "Arial Black", sans-serif';

const dump = (value) => JSON.stringify(value, null, 2);

function write(name, body) {
  writeFileSync(resolve(root, name), body);
}

// ---------------------------------------------------------------------------
// Text styles: 243 extras → 300 total with the 57 existing presets.
// ---------------------------------------------------------------------------
const TEXT_ROWS = [];
function addText(cat, rows) {
  for (const row of rows) TEXT_ROWS.push({ cat, ...row });
}

const PALETTES = [
  ['#ffffff', '#111116'],
  ['#ffe600', '#000000'],
  ['#ff3b5c', '#14080c'],
  ['#2cdad2', '#062022'],
  ['#38bdf8', '#082032'],
  ['#a855f7', '#1a0b2e'],
  ['#facc15', '#1c1404'],
  ['#4ade80', '#052e16'],
  ['#fb7185', '#2a0a12'],
  ['#f97316', '#1c0c04'],
  ['#e2e8f0', '#0f172a'],
  ['#f8fafc', '#18181b'],
];

function viral(id, sample, i, extra = {}) {
  const [color, stroke] = PALETTES[i % PALETTES.length];
  return {
    id,
    sample,
    font: i % 2 ? IMPACT : SANS,
    weight: 900,
    uppercase: true,
    sizeFactor: 0.09 + (i % 5) * 0.003,
    tracking: -0.02,
    color,
    stroke: { color: stroke, width: 0.07 + (i % 4) * 0.008 },
    hardShadow: i % 3 === 0 ? { color: stroke, x: 0.06, y: 0.07 } : undefined,
    featured: i < 3,
    ...extra,
  };
}

addText('Bold & Viral', [
  ['Hook Slam', 'HOOK'], ['Scroll Stop', 'STOP'], ['Watch This', 'WATCH'], ['No Skip', 'NOSKIP'],
  ['Drop Mic', 'DROP'], ['Full Send', 'SEND'], ['Main Character', 'MAIN'], ['Plot Twist', 'TWIST'],
  ['Stay Tuned', 'STAY'], ['Big Reveal', 'REVEAL'], ['Final Boss', 'BOSS'], ['Clutch Play', 'CLUTCH'],
  ['Zero Chill', 'ZERO'], ['Loud Type', 'LOUD'], ['Punchline', 'PUNCH'], ['Hard Cut', 'CUT'],
  ['Open Loop', 'LOOP'], ['Cold Open', 'COLD'], ['Payoff', 'PAYOFF'], ['Replay That', 'REPLAY'],
  ['Unfiltered', 'RAW'], ['Street Heat', 'HEAT'], ['Night Drop', 'DROP'], ['Arena Type', 'ARENA'],
  ['Scoreboard', 'SCORE'], ['Hype Train', 'HYPE'], ['Last Call', 'LAST'], ['Go Time', 'GO'],
].map(([id, sample], i) => viral(id, sample, i, i % 4 === 1 ? { skew: -0.12 } : {})));

addText('Neon & Glow', [
  ['Neon Mint', 'MINT', '#d1fae5', '#34d399'], ['Neon Amber', 'AMBER', '#fff7d6', '#f59e0b'],
  ['Neon Ice', 'ICE', '#e0f2fe', '#38bdf8'], ['Neon Rose', 'ROSE', '#ffe4e6', '#fb7185'],
  ['Neon Grape', 'GRAPE', '#f3e8ff', '#c084fc'], ['Neon Coral', 'CORAL', '#ffedd5', '#fb923c'],
  ['Neon Aqua', 'AQUA', '#ccfbf1', '#2dd4bf'], ['Neon Gold', 'GOLD', '#fef9c3', '#eab308'],
  ['Neon Redline', 'REDLINE', '#fee2e2', '#ef4444'], ['Neon Indigo', 'INDIGO', '#e0e7ff', '#818cf8'],
  ['Tube Sign', 'OPEN', '#f0fdfa', '#14b8a6'], ['Night Market', 'NIGHT', '#fdf4ff', '#e879f9'],
  ['Laser Grid', 'GRID', '#ecfeff', '#22d3ee'], ['Pulse Halo', 'PULSE', '#f5f3ff', '#a78bfa'],
  ['Glow Script', 'Glow', '#fff7ed', '#fb923c'], ['Arcade Neon', 'PLAY', '#fef08a', '#facc15'],
  ['Cyber Lime', 'BYTE', '#ecfccb', '#84cc16'], ['Vapor Sign', 'VAPOR', '#fae8ff', '#e879f9'],
  ['Halo White', 'HALO', '#ffffff', '#93c5fd'], ['Signal Pink', 'SIGNAL', '#fce7f3', '#f472b6'],
  ['Orbit Glow', 'ORBIT', '#e0f2fe', '#60a5fa'], ['Ember Neon', 'EMBER', '#ffedd5', '#f97316'],
  ['Mint Outline', 'MINT', '#99f6e4', '#2dd4bf'], ['Ultra Violet', 'ULTRA', '#ede9fe', '#8b5cf6'],
].map(([id, sample, color, glow], i) => ({
  id, sample, font: i % 5 === 0 ? MONO : SANS, weight: 850, uppercase: true,
  sizeFactor: 0.088, tracking: 0.07, color,
  glow: { color: glow, blur: 0.34 + (i % 4) * 0.02 },
  stroke: { color: glow, width: 0.028 },
  strokeOnly: i % 7 === 0,
  featured: i < 2,
})));

addText('Cinematic', [
  ['Wide Epic', 'EPIC'], ['Chapter One', 'CHAPTER'], ['End Title', 'END'], ['Cold Steel', 'STEEL'],
  ['Desert Title', 'DUNE'], ['Harbor Lights', 'HARBOR'], ['Night Reel', 'REEL'], ['Slow Burn', 'BURN'],
  ['Credit Roll', 'CAST'], ['Festival Cut', 'FEST'], ['Lens Wide', 'WIDE'], ['Score Cue', 'CUE'],
  ['Act Two', 'ACT II'], ['Intertitle', 'THEN'], ['Matte Frame', 'FRAME'], ['Silver Print', 'PRINT'],
  ['Dust Title', 'DUST'], ['Voyage', 'VOYAGE'], ['North Star', 'NORTH'], ['Last Light', 'LIGHT'],
  ['Quiet Storm', 'STORM'], ['Opening Card', 'OPEN'],
].map(([id, sample], i) => ({
  id, sample, font: i % 3 === 0 ? SERIF : SANS, weight: i % 3 === 0 ? 600 : 750,
  uppercase: true, italic: i % 5 === 0, sizeFactor: 0.086, tracking: 0.16 + (i % 4) * 0.03,
  color: i % 2 ? '#f5f0e6' : '#ffffff',
  shadow: { color: 'rgba(0,0,0,0.7)', blur: 0.18, y: 0.05 },
  featured: i === 0,
})));

addText('Luxury & Serif', [
  ['Ivory Serif', 'Ivory'], ['Gilded Italic', 'Gilded'], ['Maison Title', 'MAISON'], ['Pearl Script', 'Pearl'],
  ['Velvet Cover', 'VELVET'], ['Opal Line', 'OPAL'], ['Satin Caption', 'Satin'], ['Noir Serif', 'NOIR'],
  ['Couture', 'COUTURE'], ['Atelier Gold', 'ATELIER'], ['Silk Label', 'Silk'], ['Marble Type', 'MARBLE'],
  ['Gallery Card', 'GALLERY'], ['Heirloom', 'Heirloom'], ['Crown Serif', 'CROWN'], ['Linen Italic', 'Linen'],
  ['Obsidian Serif', 'OBSIDIAN'], ['Champagne Caps', 'SOIREE'], ['Studio Folio', 'FOLIO'], ['Quiet Luxury', 'Quiet'],
].map(([id, sample], i) => ({
  id, sample, font: i % 4 === 0 ? SCRIPT : SERIF, weight: i % 4 === 0 ? 600 : 600,
  italic: i % 2 === 0, uppercase: sample === sample.toUpperCase() && sample.length > 3,
  sizeFactor: 0.084, tracking: i % 2 ? 0.12 : 0.02,
  color: i % 3 === 0 ? '#f5d487' : '#fff6e8',
  gradient: i % 3 === 0 ? ['#fff3c4', '#d9a441'] : undefined,
  shadow: { color: 'rgba(0,0,0,0.5)', blur: 0.12, y: 0.04 },
  featured: i === 0,
})));

addText('Minimal', [
  ['Air Light', 'Air'], ['Quiet Sans', 'Quiet'], ['Paper White', 'Paper'], ['Soft Caption', 'caption'],
  ['Thin Caps', 'THIN'], ['Studio Note', 'Note'], ['Clear Type', 'Clear'], ['Neutral Line', 'Neutral'],
  ['Fog Label', 'Fog'], ['Daylight', 'Daylight'], ['Ink Light', 'Ink'], ['Plain Speak', 'Plain'],
  ['Bare Title', 'Bare'], ['Calm Sans', 'Calm'], ['Open Air', 'OPEN'], ['Still Frame', 'Still'],
  ['Muted Caps', 'MUTED'], ['Light Editorial', 'Light'], ['Soft Mono', 'mono'], ['White Space', 'SPACE'],
].map(([id, sample], i) => ({
  id, sample, font: i % 5 === 0 ? MONO : CLEAN, weight: 400 + (i % 4) * 100,
  uppercase: sample === sample.toUpperCase(), sizeFactor: 0.068, tracking: i % 2 ? 0.18 : -0.01,
  color: '#f8fafc', shadow: { color: 'rgba(0,0,0,0.4)', blur: 0.08, y: 0.03 },
})));

addText('Gradient', [
  ['Candy Fade', ['#ff4d8d', '#ff9a3c']], ['Mint Fade', ['#34d399', '#22d3ee']],
  ['Berry Fade', ['#a855f7', '#f472b6']], ['Solar Fade', ['#facc15', '#f97316']],
  ['Ice Fade', ['#e0f2fe', '#38bdf8']], ['Lava Fade', ['#fb7185', '#7f1d1d']],
  ['Forest Fade', ['#86efac', '#166534']], ['Dusk Fade', ['#c4b5fd', '#1e1b4b']],
  ['Peach Fade', ['#fed7aa', '#fb7185']], ['Ocean Deep', ['#67e8f9', '#1d4ed8']],
  ['Chrome Pink', ['#ffffff', '#f472b6', '#38bdf8']], ['Gold Leaf', ['#fff7cc', '#d4a017']],
  ['Aurora Night', ['#2dd4bf', '#818cf8', '#f472b6']], ['Citrus Pop', ['#fde047', '#84cc16']],
  ['Rose Metal', ['#ffe4e6', '#fb7185', '#9f1239']], ['Arctic Fade', ['#f8fafc', '#94a3b8']],
  ['Magma Fade', ['#fef08a', '#ef4444']], ['Lagoon Fade', ['#99f6e4', '#0f766e']],
  ['Ultraviolet', ['#ddd6fe', '#7c3aed']], ['Sunset Ink', ['#fdba74', '#be123c']],
].map(([id, gradient], i) => ({
  id, sample: id.split(' ')[0].toUpperCase().slice(0, 6), font: i % 3 === 0 ? IMPACT : SANS,
  weight: 900, uppercase: true, sizeFactor: 0.092, tracking: 0.03,
  color: gradient[0], gradient,
  shadow: { color: 'rgba(0,0,0,0.55)', blur: 0.12, y: 0.05 },
  featured: i === 0,
})));

addText('Retro & Y2K', [
  ['Tape Deck', 'TAPE'], ['CRT Green', 'CRT'], ['Disco Type', 'DISCO'], ['Mall Soft', 'MALL'],
  ['Pixel Score', 'SCORE'], ['Boombox', 'BASS'], ['Cassette', 'SIDE A'], ['Polaroid Type', 'SNAP'],
  ['Arcade Coin', 'COIN'], ['Chrome Kiss', 'KISS'], ['Bubble Y2K', 'Y2K'], ['Laser Disc', 'LASER'],
  ['Funk Serif', 'FUNK'], ['Roller Rink', 'ROLL'], ['Pager Text', 'PAGE'], ['Dial Up', 'DIAL'],
  ['Mixtape', 'MIX'], ['Neon Grid 80', 'GRID'], ['Sunset Strip', 'STRIP'], ['VHS Play', 'PLAY'],
  ['Retro Cola', 'COLA'], ['Starlight 79', '1979'],
].map(([id, sample], i) => ({
  id, sample, font: i % 3 === 0 ? MONO : i % 3 === 1 ? IMPACT : SANS,
  weight: 900, uppercase: true, italic: i % 4 === 0, skew: i % 2 ? -0.12 : 0,
  sizeFactor: 0.09, tracking: 0.05,
  color: ['#ff85e4', '#ffee32', '#00f5ff', '#ffb703'][i % 4],
  stroke: { color: '#1b1133', width: 0.06 },
  hardShadow: { color: ['#6c2bd9', '#ff006e', '#1b1464', '#fb8500'][i % 4], x: 0.06, y: 0.07 },
  featured: i === 0,
})));

addText('Comic & 3D', [
  ['Zap Burst', 'ZAP!'], ['Bam Block', 'BAM!'], ['Wham Type', 'WHAM'], ['Kapow', 'KAPOW'],
  ['Splat Ink', 'SPLAT'], ['Toon Outline', 'TOON'], ['Pop Art', 'POP'], ['Bubble 3D', 'BUBBLE'],
  ['Extrude Lime', 'LIME'], ['Extrude Red', 'RED'], ['Sticker Yell', 'HEY'], ['Halftone Type', 'DOTS'],
  ['Manga Slam', 'MANGA'], ['Panel Title', 'PANEL'], ['Action Line', 'ACTION'], ['Gag Bold', 'GAG'],
  ['Hero Outline', 'HERO'], ['Villain Type', 'VILLAIN'], ['Issue One', 'ISSUE'], ['Cover Pop', 'COVER'],
].map(([id, sample], i) => ({
  id, sample, font: i % 2 ? COMIC : IMPACT, weight: 900, uppercase: true,
  skew: i % 3 === 0 ? -0.1 : 0, sizeFactor: 0.096, tracking: 0.02,
  color: ['#ffdd00', '#ffffff', '#2cdad2', '#ff3b5c'][i % 4],
  stroke: { color: '#000000', width: 0.09 },
  extrude: i % 4 === 1 ? { color: '#0ea5e9', depth: 6 } : undefined,
  hardShadow: i % 4 !== 1 ? { color: '#e63946', x: 0.07, y: 0.08 } : undefined,
})));

addText('Boxed & Pill', [
  ['Soft Pill', 'SOFT'], ['Ink Box', 'INK'], ['Alert Pill', 'ALERT'], ['Mint Box', 'MINT'],
  ['Gold Tag', 'GOLD'], ['Night Pill', 'NIGHT'], ['Paper Box', 'NOTE'], ['Coral Pill', 'CORAL'],
  ['Glass Pill', 'GLASS'], ['Tape Note', 'TAPE'], ['Ribbon Sale', 'SALE'], ['Lower Chip', 'HOST'],
  ['Underline Pop', 'POP'], ['Studio Chip', 'STUDIO'], ['Live Box', 'LIVE'], ['Tip Box', 'TIP'],
  ['Quote Box', 'QUOTE'], ['Price Pill', 'PRICE'], ['New Box', 'NEW'], ['Focus Pill', 'FOCUS'],
].map(([id, sample], i) => {
  const styles = ['pill', 'box', 'glass', 'tape', 'ribbon', 'lower-third', 'underline'];
  const style = styles[i % styles.length];
  const dark = i % 2 === 0;
  return {
    id, sample, font: style === 'tape' ? SCRIPT : SANS, weight: 800,
    uppercase: style !== 'tape', sizeFactor: 0.072, tracking: 0.04,
    color: dark ? '#111827' : '#ffffff',
    bg: {
      style,
      color: dark ? ['#ffed68', '#ffffff', '#2cdad2', '#f5ebd6'][i % 4] : ['#111827', '#dc2626', '#2563eb', '#7c3aed'][i % 4],
      border: style === 'glass' ? 'rgba(255,255,255,0.34)' : undefined,
      accent: style === 'lower-third' ? '#2cdad2' : undefined,
      padX: 0.34, padY: 0.2, radius: style === 'pill' ? 0.5 : 0.12,
    },
  };
}));

addText('Tech & News', [
  ['HUD Green', '> OK'], ['HUD Amber', '> WARN'], ['Data Mono', 'DATA'], ['Packet', 'PKT_01'],
  ['News Red', 'ALERT'], ['News Blue', 'UPDATE'], ['Anchor Bar', 'ANCHOR'], ['Ticker Line', 'TICKER'],
  ['Code Night', 'main()'], ['Shell Prompt', '$ RUN'], ['Radar Tag', 'RADAR'], ['Scan Line', 'SCAN'],
  ['Briefing', 'BRIEF'], ['Wire Copy', 'WIRE'], ['Studio Desk', 'DESK'], ['Field Report', 'FIELD'],
].map(([id, sample], i) => ({
  id, sample, font: i % 2 ? SANS : MONO, weight: 750, uppercase: i % 2 === 0,
  sizeFactor: 0.064, tracking: 0.06, color: i % 2 ? '#ffffff' : '#4ade80',
  bg: {
    style: i % 3 === 0 ? 'lower-third' : 'box',
    color: i % 2 ? '#dc2626' : 'rgba(6,20,12,0.86)',
    border: i % 2 ? undefined : '#22c55e',
    accent: '#ffffff',
    padX: 0.34, padY: 0.2, radius: 0.08,
  },
})));

addText('Script & Hand', [
  ['Hand Note', 'hello'], ['Ink Script', 'yours'], ['Marker Hand', 'note'], ['Soft Script', 'dear'],
  ['Brush Line', 'flow'], ['Journal', 'today'], ['Love Letter', 'love'], ['Cafe Script', 'cafe'],
  ['Postcard Hand', 'wish'], ['Doodle Type', 'doodle'], ['Signature Ink', 'signed'], ['Warm Script', 'warm'],
  ['Night Script', 'night'], ['Gold Script', 'gold'], ['Mint Script', 'fresh'], ['Story Hand', 'story'],
].map(([id, sample], i) => ({
  id, sample, font: SCRIPT, weight: 600, sizeFactor: 0.084, tracking: 0,
  color: ['#fff5e6', '#fde68a', '#fecdd3', '#bbf7d0'][i % 4],
  shadow: { color: 'rgba(0,0,0,0.5)', blur: 0.12, y: 0.04 },
})));

addText('Sports & Energy', [
  ['Kickoff', 'KICK'], ['Overtime', 'OT'], ['Hat Trick', 'HAT'], ['Photo Finish', 'FINISH'],
  ['Power Play', 'POWER'], ['Fast Break', 'BREAK'], ['Match Point', 'MATCH'], ['Home Run', 'HOME'],
  ['Knockout', 'KO'], ['Podium', 'WIN'], ['Sprint', 'GO'], ['Rally', 'RALLY'],
  ['Draft Pick', 'PICK'], ['Game Day', 'GAME'], ['Final Whistle', 'FINAL'],
].map(([id, sample], i) => viral(id, sample, i + 3, { skew: -0.16, font: IMPACT })));

if (TEXT_ROWS.length !== 243) {
  throw new Error('Expected 243 extra text styles, got ' + TEXT_ROWS.length);
}

write('textStyles.extra.js', `// Extra original text styles. Concatenated after the preserved 57-style catalog.
export const TEXT_STYLE_EXTRAS = ${dump(TEXT_ROWS.map(({ cat, ...rest }) => ({ ...rest, cat })))};
`);

// ---------------------------------------------------------------------------
// Stickers
// ---------------------------------------------------------------------------
const STICKER_ROWS = [];
function addStickers(cat, rows) {
  for (const row of rows) STICKER_ROWS.push({ cat, ...row });
}

const PILL_COLORS = [
  ['#ff2e63', '#ffffff'], ['#2563eb', '#ffffff'], ['#2cdad2', '#062022'], ['#dc2626', '#ffffff'],
  ['#7c3aed', '#ffffff'], ['#111827', '#facc15'], ['#22c55e', '#052e16'], ['#f97316', '#ffffff'],
  ['#e11d48', '#ffffff'], ['#facc15', '#111827'], ['#0f172a', '#38bdf8'], ['#14b8a6', '#042f2e'],
];

function pills(cat, items, kind = 'pill') {
  return items.map((label, i) => {
    const [bg, fg] = PILL_COLORS[i % PILL_COLORS.length];
    const id = (cat.slice(0, 3) + '-' + label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return { id, name: label, kind, label, bg, fg, border: i % 4 === 0 ? fg : undefined };
  });
}

addStickers('Social & Engagement', pills('Social & Engagement', [
  'DUET', 'STITCH', 'REPOST', 'PINNED', 'TRENDING', 'VIRAL', 'WATCH', 'SWIPE UP', 'TAP HERE', 'LINK',
  'DM ME', 'Q AND A', 'POLL', 'VOTE', 'JOIN', 'RSVP',
]));
addStickers('Reactions & Badges', [
  ...pills('Reactions & Badges', ['NO WAY', 'ICONIC', 'MOOD', 'FACTS', 'SLAY', 'OOF', 'YIKES', 'BRUH', 'SHEESH', 'GOAT'], 'tag'),
  { id: 'mood-smile', name: 'Chill Smile', kind: 'smiley', bg: '#38bdf8', fg: '#0f172a' },
  { id: 'mood-gold', name: 'Gold Smile', kind: 'smiley', bg: '#f59e0b', fg: '#111827' },
  { id: 'score-perfect', name: 'Perfect Score', kind: 'hundred', color: '#22c55e' },
  { id: 'ribbon-mvp', name: 'MVP Ribbon', kind: 'ribbon', label: 'MVP', bg: '#7c3aed', fg: '#ffffff' },
  { id: 'stamp-fresh', name: 'Fresh Stamp', kind: 'stamp', label: 'FRESH', color: '#14b8a6' },
  { id: 'stars-gold-row', name: 'Gold Stars', kind: 'stars5', color: '#fbbf24' },
]);
addStickers('Arrows & Pointers', [
  { id: 'arrow-ne', name: 'Arrow NE', kind: 'arrow', dir: -45, color: '#f472b6' },
  { id: 'arrow-nw', name: 'Arrow NW', kind: 'arrow', dir: -135, color: '#a78bfa' },
  { id: 'arrow-se', name: 'Arrow SE', kind: 'arrow', dir: 45, color: '#34d399' },
  { id: 'arrow-sw', name: 'Arrow SW', kind: 'arrow', dir: 135, color: '#fb7185' },
  { id: 'arrow-curve-pink', name: 'Pink Curve', kind: 'curveArrow', color: '#f472b6' },
  { id: 'arrow-curve-lime', name: 'Lime Curve', kind: 'curveArrow', color: '#a3e635' },
  { id: 'chevron-gold', name: 'Gold Chevrons', kind: 'chevrons', color: '#facc15' },
  { id: 'chevron-cyan', name: 'Cyan Chevrons', kind: 'chevrons', color: '#22d3ee' },
  { id: 'callout-gold', name: 'Gold Circle', kind: 'calloutCircle', color: '#facc15' },
  { id: 'callout-cyan', name: 'Cyan Circle', kind: 'calloutCircle', color: '#22d3ee' },
  { id: 'underline-pink', name: 'Pink Underline', kind: 'underline', color: '#f472b6' },
  { id: 'underline-gold', name: 'Gold Underline', kind: 'underline', color: '#facc15' },
  { id: 'target-cyan', name: 'Cyan Reticle', kind: 'target', color: '#22d3ee' },
  { id: 'target-lime', name: 'Lime Reticle', kind: 'target', color: '#a3e635' },
]);
addStickers('Shapes & Bursts', [
  { id: 'star-pink', name: 'Pink Star', kind: 'star', points: 5, color: '#f472b6' },
  { id: 'star-cyan', name: 'Cyan Star', kind: 'star', points: 5, color: '#22d3ee' },
  { id: 'burst-violet', name: 'Violet Burst', kind: 'star', points: 12, color: '#a855f7' },
  { id: 'heart-gold', name: 'Gold Heart', kind: 'heart', color: '#facc15' },
  { id: 'heart-mint', name: 'Mint Heart', kind: 'heart', color: '#2dd4bf' },
  { id: 'heart-outline-gold', name: 'Gold Heart Line', kind: 'heartOutline', color: '#facc15' },
  { id: 'frame-gold', name: 'Gold Frame', kind: 'frame', color: '#facc15' },
  { id: 'frame-pink', name: 'Pink Frame', kind: 'frame', color: '#f472b6' },
  { id: 'ring-gold', name: 'Gold Ring', kind: 'ring', color: '#facc15', accent: '#f97316' },
  { id: 'poly-oct', name: 'Octagon', kind: 'poly', sides: 8, color: '#fb7185' },
  { id: 'poly-tri', name: 'Triangle', kind: 'poly', sides: 3, color: '#4ade80' },
  { id: 'diamond-pink', name: 'Pink Gem', kind: 'diamond', color: '#f472b6' },
  { id: 'crown-silver', name: 'Silver Crown', kind: 'crown', color: '#e2e8f0' },
  { id: 'polaroid-cream', name: 'Cream Polaroid', kind: 'polaroid', color: '#f5ebd6' },
]);
addStickers('Sparkles & Energy', [
  { id: 'sparkle-pink', name: 'Pink Sparkle', kind: 'sparkle', color: '#f9a8d4' },
  { id: 'sparkle-cyan', name: 'Cyan Sparkle', kind: 'sparkle', color: '#67e8f9' },
  { id: 'cluster-white', name: 'White Cluster', kind: 'sparkleCluster', color: '#f8fafc' },
  { id: 'flame-blue', name: 'Blue Flame', kind: 'flame', color: '#38bdf8', accent: '#e0f2fe' },
  { id: 'bolt-cyan', name: 'Cyan Bolt', kind: 'bolt', color: '#22d3ee' },
  { id: 'shock-pink', name: 'Pink Shockwave', kind: 'shockwave', color: '#f472b6' },
  { id: 'sun-orange', name: 'Orange Sun', kind: 'sun', color: '#fb923c' },
  { id: 'moon-gold', name: 'Gold Moon', kind: 'moon', color: '#fde68a' },
  { id: 'cloud-blue', name: 'Blue Cloud', kind: 'cloud', color: '#bae6fd' },
  { id: 'rain-violet', name: 'Violet Rain', kind: 'rainCloud', color: '#c4b5fd' },
  { id: 'party-cyan', name: 'Cyan Party', kind: 'party', color: '#22d3ee', accent: '#f472b6' },
]);
addStickers('Camera & HUD', [
  { id: 'rec-amber', name: 'Amber REC', kind: 'rec', color: '#f59e0b' },
  { id: 'battery-mid', name: 'Mid Battery', kind: 'battery', level: 0.5, color: '#facc15' },
  { id: 'viewfinder-gold', name: 'Gold Viewfinder', kind: 'viewfinder', color: '#facc15' },
  { id: 'hud-raw', name: 'RAW Tag', kind: 'hudTag', label: 'RAW · LOG', color: '#f8fafc' },
  { id: 'hud-hdr', name: 'HDR Tag', kind: 'hudTag', label: 'HDR', color: '#38bdf8' },
  { id: 'af-gold', name: 'Gold AF Box', kind: 'afBox', color: '#facc15' },
  { id: 'signal-gold', name: 'Gold Signal', kind: 'signal', color: '#facc15' },
  { id: 'lens-gold', name: 'Gold Lens', kind: 'lens', color: '#fde68a' },
  { id: 'slate-gold', name: 'Gold Slate', kind: 'slate', color: '#facc15' },
]);
addStickers('Speech & Comic', [
  { id: 'bubble-hi', name: 'HI Bubble', kind: 'bubble', label: 'HI!', bg: '#facc15', fg: '#111827' },
  { id: 'bubble-ok', name: 'OK Bubble', kind: 'bubble', label: 'OK', bg: '#22c55e', fg: '#052e16' },
  { id: 'bubble-no', name: 'NO Bubble', kind: 'bubble', label: 'NO!', bg: '#ef4444', fg: '#ffffff' },
  { id: 'burst-pow', name: 'POW Burst', kind: 'comicBurst', label: 'POW!', bg: '#f97316', fg: '#111827' },
  { id: 'burst-bam', name: 'BAM Burst', kind: 'comicBurst', label: 'BAM!', bg: '#38bdf8', fg: '#0f172a' },
  { id: 'burst-zap', name: 'ZAP Burst', kind: 'comicBurst', label: 'ZAP!', bg: '#a855f7', fg: '#ffffff' },
  { id: 'thought-why', name: 'Why Thought', kind: 'thought', label: 'WHY?', bg: '#e0f2fe', fg: '#0f172a' },
  { id: 'quote-gold', name: 'Gold Quote', kind: 'quote', color: '#facc15' },
  { id: 'bang-gold', name: 'Gold Bang', kind: 'bang', color: '#facc15' },
]);
addStickers('Music & Podcast', [
  { id: 'eq-pink', name: 'Pink Bars', kind: 'eqBars', color: '#f472b6' },
  { id: 'mic-gold', name: 'Gold Mic', kind: 'mic', color: '#facc15' },
  { id: 'phones-gold', name: 'Gold Phones', kind: 'headphones', color: '#facc15' },
  { id: 'vinyl-pink', name: 'Pink Vinyl', kind: 'vinyl', color: '#f472b6' },
  { id: 'note-gold', name: 'Gold Note', kind: 'note', color: '#facc15' },
  { id: 'play-mint', name: 'Mint Play', kind: 'playCircle', color: '#2dd4bf' },
  { id: 'wave-pink', name: 'Pink Wave', kind: 'waveLine', color: '#f472b6' },
  ...pills('Music & Podcast', ['ENCORE', 'DROP', 'BASS', 'LOFI']),
]);
addStickers('Gaming & Tech', [
  { id: 'pad-cyan', name: 'Cyan Pad', kind: 'gamepad', color: '#22d3ee' },
  { id: 'trophy-silver', name: 'Silver Trophy', kind: 'trophy', color: '#e2e8f0' },
  { id: 'code-lime', name: 'Lime Code', kind: 'code', color: '#a3e635' },
  { id: 'rocket-cyan', name: 'Cyan Rocket', kind: 'rocket', color: '#22d3ee' },
  { id: 'chip-gold', name: 'Gold Chip', kind: 'chip', color: '#facc15' },
  { id: 'cursor-gold', name: 'Gold Cursor', kind: 'cursor', color: '#facc15' },
  ...pills('Gaming & Tech', ['1UP', 'COMBO', 'BOSS', 'RESPAWN', 'PATCH', 'BETA', 'BUILD', 'SHIP']),
]);
addStickers('Lifestyle & Travel', [
  { id: 'pin-gold', name: 'Gold Pin', kind: 'pin', color: '#facc15' },
  { id: 'plane-gold', name: 'Gold Plane', kind: 'plane', color: '#facc15' },
  { id: 'coffee-cream', name: 'Cream Coffee', kind: 'coffee', color: '#f5d0a9' },
  { id: 'fit-cyan', name: 'Cyan Fitness', kind: 'dumbbell', color: '#22d3ee' },
  { id: 'clock-pink', name: 'Pink Clock', kind: 'clock', color: '#f472b6' },
  { id: 'cal-mint', name: 'Mint Calendar', kind: 'calendar', color: '#2dd4bf' },
  { id: 'bag-gold', name: 'Gold Bag', kind: 'bag', color: '#facc15' },
  { id: 'plate-mint', name: 'Mint Plate', kind: 'plate', color: '#2dd4bf' },
]);
addStickers('Sale & Promo', pills('Sale & Promo', [
  'SALE', '50% OFF', 'DEAL', 'FREE', 'NEW IN', 'LIMITED', 'DROP', 'RESTOCK', 'BUNDLE', 'GIFT',
  'CODE', 'SAVE', 'TODAY', 'ENDS SOON', 'VIP', 'EARLY',
]));
addStickers('Education', [
  ...pills('Education', ['TIP', 'STEP 1', 'STEP 2', 'STEP 3', 'NOTE', 'QUIZ', 'RECAP', 'HOMEWORK', 'EXAM', 'LESSON'], 'tag'),
  { id: 'edu-star', name: 'Lesson Star', kind: 'star', points: 5, color: '#38bdf8' },
  { id: 'edu-clock', name: 'Study Timer', kind: 'clock', color: '#38bdf8' },
]);
addStickers('Weather', [
  { id: 'wx-sun', name: 'Bright Sun', kind: 'sun', color: '#fbbf24' },
  { id: 'wx-moon', name: 'Night Moon', kind: 'moon', color: '#c4b5fd' },
  { id: 'wx-cloud', name: 'Soft Cloud', kind: 'cloud', color: '#e2e8f0' },
  { id: 'wx-rain', name: 'Rain Day', kind: 'rainCloud', color: '#7dd3fc' },
  { id: 'wx-bolt', name: 'Storm Bolt', kind: 'bolt', color: '#fde047' },
  ...pills('Weather', ['SUNNY', 'RAIN', 'SNOW', 'WIND', 'FOG', 'HOT DAY']),
]);
addStickers('Food & Drink', [
  { id: 'food-coffee', name: 'Morning Coffee', kind: 'coffee', color: '#d97706' },
  { id: 'food-plate', name: 'Dinner Plate', kind: 'plate', color: '#fb923c' },
  ...pills('Food & Drink', ['TASTY', 'RECIPE', 'SPICY', 'FRESH', 'SWEET', 'BRUNCH', 'DINNER', 'SNACK']),
]);
addStickers('Holidays', [
  { id: 'holiday-star', name: 'Holiday Star', kind: 'star', points: 5, color: '#facc15' },
  { id: 'holiday-heart', name: 'Holiday Heart', kind: 'heart', color: '#fb7185' },
  { id: 'holiday-sparkle', name: 'Holiday Sparkle', kind: 'sparkle', color: '#fde68a' },
  { id: 'holiday-party', name: 'Holiday Party', kind: 'party', color: '#f472b6', accent: '#facc15' },
  ...pills('Holidays', ['CHEERS', 'PARTY', 'WISH', 'JOY', 'GLOW', 'FESTIVE', 'COUNTDOWN', 'NEW YEAR']),
]);
addStickers('Emoji Faces', [
  { id: 'face-sun', name: 'Sunny Face', kind: 'smiley', bg: '#fde047', fg: '#713f12' },
  { id: 'face-mint', name: 'Mint Face', kind: 'smiley', bg: '#6ee7b7', fg: '#064e3b' },
  { id: 'face-pink', name: 'Pink Face', kind: 'smiley', bg: '#f9a8d4', fg: '#831843' },
  { id: 'face-violet', name: 'Violet Face', kind: 'smiley', bg: '#c4b5fd', fg: '#2e1065' },
  { id: 'face-coral', name: 'Coral Face', kind: 'smiley', bg: '#fdba74', fg: '#7c2d12' },
  { id: 'face-ice', name: 'Ice Face', kind: 'smiley', bg: '#bae6fd', fg: '#0c4a6e' },
]);

const stickerIds = new Set(STICKER_ROWS.map((s) => s.id));
if (stickerIds.size !== STICKER_ROWS.length) throw new Error('Duplicate extra sticker ids');

write('stickers.extra.js', `// Extra original vector stickers. Kinds match the existing Canvas 2D renderer.
export const STICKER_EXTRAS = ${dump(STICKER_ROWS)};
`);

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------
const FILTER_ROWS = [];
function addFilters(cat, rows) {
  for (const row of rows) FILTER_ROWS.push({ cat, ...row });
}
function grade(id, p, featured = false) {
  return { id, p, featured };
}

addFilters('Cinematic', [
  grade('Steel Blue', { contrast: 1.2, saturate: 0.92, hueRotate: 14, tint: ['#1e3a5f', 0.16, 'soft-light'], vignette: 0.22 }),
  grade('Amber Epic', { contrast: 1.16, saturate: 1.2, sepia: 0.18, tint: ['#d97706', 0.12, 'soft-light'], vignette: 0.2 }),
  grade('Night Scope', { contrast: 1.28, brightness: 0.86, saturate: 0.8, tint: ['#0b1220', 0.22, 'multiply'], vignette: 0.34 }),
  grade('Soft Scope', { contrast: 0.94, brightness: 1.04, saturate: 0.88, fade: 0.16, tint: ['#334155', 0.12, 'soft-light'] }),
  grade('Copper Grade', { contrast: 1.18, saturate: 1.14, split: ['#1f2937', '#c2410c', 0.2], vignette: 0.18 }),
  grade('Ice Trailer', { contrast: 1.22, saturate: 1.05, hueRotate: 18, tint: ['#0ea5e9', 0.12, 'soft-light'] }),
  grade('Warmer Matte', { contrast: 0.9, brightness: 0.98, saturate: 0.84, fade: 0.2, tint: ['#7c4a2d', 0.14, 'soft-light'] }),
  grade('High Drama', { contrast: 1.4, brightness: 0.9, saturate: 1.1, vignette: 0.32 }),
  grade('Quiet Film', { contrast: 1.06, brightness: 0.96, saturate: 0.9, fade: 0.12 }),
  grade('Teal Ember', { contrast: 1.18, saturate: 1.22, split: ['#0f766e', '#ea580c', 0.2] }, true),
]);
addFilters('Film & Analog', [
  grade('Stock 50', { sepia: 0.18, contrast: 1.1, saturate: 1.16, brightness: 1.03 }),
  grade('Stock 250', { sepia: 0.28, contrast: 1.04, saturate: 1.22, tint: ['#f6bd60', 0.1, 'soft-light'] }),
  grade('Faded Print', { sepia: 0.36, contrast: 0.88, brightness: 1.1, fade: 0.18 }),
  grade('Dusty Reel', { sepia: 0.4, contrast: 0.94, brightness: 1.02, fade: 0.14, vignette: 0.2 }),
  grade('Warm Lab', { sepia: 0.22, contrast: 1.08, saturate: 1.18, tint: ['#fb923c', 0.1, 'soft-light'] }),
  grade('Cool Lab', { contrast: 1.06, saturate: 0.96, hueRotate: 10, tint: ['#38bdf8', 0.1, 'soft-light'] }),
  grade('Expired Roll', { sepia: 0.5, contrast: 0.84, brightness: 1.12, fade: 0.22, saturate: 0.86 }),
  grade('Contact Sheet', { grayscale: 0.35, contrast: 1.2, brightness: 1.02 }),
  grade('Slide Film', { contrast: 1.16, saturate: 1.34, tint: ['#f59e0b', 0.08, 'soft-light'] }),
  grade('Matte Analog', { contrast: 0.92, brightness: 1.06, saturate: 0.9, fade: 0.18 }),
]);
addFilters('Portrait & Beauty', [
  grade('Soft Key', { brightness: 1.1, contrast: 0.94, saturate: 1.04, tint: ['#ffd6ba', 0.1, 'screen'] }),
  grade('Peach Light', { brightness: 1.08, contrast: 0.98, saturate: 1.1, tint: ['#fdba74', 0.1, 'soft-light'] }),
  grade('Cool Beauty', { brightness: 1.08, contrast: 1.02, saturate: 0.94, tint: ['#bae6fd', 0.08, 'screen'] }),
  grade('Honey Skin', { sepia: 0.14, brightness: 1.06, saturate: 1.14, tint: ['#f4a261', 0.08, 'soft-light'] }),
  grade('Porcelain', { brightness: 1.16, contrast: 0.9, saturate: 0.86, fade: 0.12 }),
  grade('Rose Studio', { brightness: 1.06, contrast: 1.02, saturate: 1.08, tint: ['#fb7185', 0.08, 'soft-light'] }),
  grade('Natural Soft', { brightness: 1.04, contrast: 1.02, saturate: 0.98 }),
  grade('Glow Skin', { brightness: 1.12, contrast: 0.96, saturate: 1.06, tint: ['#fecdd3', 0.1, 'screen'] }),
]);
addFilters('B&W', [
  grade('Ink Mono', { grayscale: 1, contrast: 1.5, brightness: 0.92 }),
  grade('Soft Mono', { grayscale: 1, contrast: 0.88, brightness: 1.12, fade: 0.14 }),
  grade('Press Mono', { grayscale: 1, contrast: 1.36, brightness: 1.04, sepia: 0.08 }),
  grade('Night Mono', { grayscale: 1, contrast: 1.42, brightness: 0.84, vignette: 0.3 }),
  grade('Silver Soft', { grayscale: 1, contrast: 1.1, brightness: 1.08 }),
  grade('Charcoal Fade', { grayscale: 1, contrast: 0.96, brightness: 0.98, fade: 0.2 }),
  grade('Blue Mono', { grayscale: 1, contrast: 1.22, tint: ['#334155', 0.16, 'soft-light'] }),
  grade('Warm Mono', { grayscale: 1, contrast: 1.18, sepia: 0.18 }),
]);
addFilters('Vivid & Social', [
  grade('Pop Magenta', { contrast: 1.14, saturate: 1.58, hueRotate: -12, tint: ['#f472b6', 0.1, 'screen'] }, true),
  grade('Pop Cyan', { contrast: 1.14, saturate: 1.52, hueRotate: 10, tint: ['#22d3ee', 0.1, 'screen'] }),
  grade('Candy Punch', { contrast: 1.18, saturate: 1.7, brightness: 1.04 }),
  grade('Social Warm', { contrast: 1.12, saturate: 1.4, sepia: 0.16, tint: ['#fb923c', 0.1, 'soft-light'] }),
  grade('Club Night', { contrast: 1.26, saturate: 1.64, split: ['#1e1b4b', '#f472b6', 0.22] }),
  grade('Lime Pop', { contrast: 1.12, saturate: 1.48, hueRotate: 16, tint: ['#84cc16', 0.1, 'soft-light'] }),
  grade('Sunset Pop', { contrast: 1.14, saturate: 1.5, sepia: 0.2, tint: ['#fb7185', 0.1, 'soft-light'] }),
  grade('Clean Punch', { contrast: 1.2, saturate: 1.28, brightness: 1.04 }),
]);
addFilters('Mood & Season', [
  grade('Spring Air', { brightness: 1.08, saturate: 1.16, hueRotate: 8, tint: ['#86efac', 0.1, 'soft-light'] }),
  grade('Summer Haze', { brightness: 1.1, saturate: 1.22, sepia: 0.14, fade: 0.08 }),
  grade('Autumn Fog', { contrast: 1.08, saturate: 1.1, sepia: 0.26, tint: ['#b45309', 0.12, 'soft-light'] }),
  grade('Winter Glass', { contrast: 1.06, saturate: 0.74, hueRotate: 12, tint: ['#93c5fd', 0.14, 'soft-light'] }),
  grade('Rain Window', { contrast: 1.04, saturate: 0.7, brightness: 0.94, tint: ['#334155', 0.16, 'soft-light'] }),
  grade('Golden Field', { sepia: 0.3, saturate: 1.28, brightness: 1.05, tint: ['#f59e0b', 0.12, 'soft-light'] }),
  grade('Blue Hour', { contrast: 1.12, brightness: 0.92, saturate: 1.1, tint: ['#1d4ed8', 0.16, 'soft-light'] }),
  grade('Desert Noon', { sepia: 0.32, contrast: 1.1, saturate: 1.08, tint: ['#d6b48a', 0.12, 'soft-light'] }),
]);
addFilters('Retro', [
  grade('Tube TV', { contrast: 1.18, saturate: 0.82, sepia: 0.16, fade: 0.1 }),
  grade('Mall Photo', { sepia: 0.28, contrast: 0.96, brightness: 1.08, saturate: 1.1, fade: 0.12 }),
  grade('Arcade Wash', { contrast: 1.22, saturate: 1.4, hueRotate: -18, split: ['#312e81', '#f472b6', 0.2] }),
  grade('Tape Fade', { contrast: 0.9, brightness: 1.08, saturate: 0.84, fade: 0.2, sepia: 0.18 }),
  grade('Disco Gel', { contrast: 1.16, saturate: 1.5, hueRotate: -24, tint: ['#a855f7', 0.12, 'screen'] }),
  grade('Yearbook', { sepia: 0.34, contrast: 1.04, brightness: 1.04, fade: 0.1 }),
  grade('Camcorder Day', { contrast: 1.1, saturate: 0.9, brightness: 1.02, fade: 0.08 }),
  grade('Chrome 99', { grayscale: 0.25, contrast: 1.24, saturate: 1.2, hueRotate: -8 }),
]);
addFilters('Food & Product', [
  grade('Fresh Plate', { brightness: 1.08, saturate: 1.28, contrast: 1.08, tint: ['#86efac', 0.06, 'soft-light'] }),
  grade('Warm Kitchen', { sepia: 0.16, brightness: 1.06, saturate: 1.2, tint: ['#f59e0b', 0.1, 'soft-light'] }),
  grade('Clean Pack', { brightness: 1.1, contrast: 1.08, saturate: 0.96 }),
  grade('Berry Pop', { contrast: 1.12, saturate: 1.36, tint: ['#fb7185', 0.08, 'soft-light'] }),
  grade('Citrus Shelf', { brightness: 1.08, saturate: 1.32, hueRotate: 6, tint: ['#facc15', 0.08, 'soft-light'] }),
  grade('Cocoa Warm', { sepia: 0.24, contrast: 1.08, saturate: 1.1, tint: ['#92400e', 0.1, 'soft-light'] }),
]);

write('filters.extra.js', `// Extra original color-look filters using the existing grade schema.
export const FILTER_EXTRAS = ${dump(FILTER_ROWS)};
`);

// ---------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------
const CAPTION_ROWS = [];
function addCaptions(cat, rows) {
  for (const row of rows) CAPTION_ROWS.push({ cat, defaultAnim: 'Word Pop', sizeFactor: 0.058, weight: 850, font: SANS, ...row });
}

addCaptions('Viral & Pop', [
  { id: 'Hook White', sample: 'WAIT FOR IT', uppercase: true, color: '#ffffff', accentColor: '#ffe600', stroke: { color: '#000000', width: 0.1 }, hardShadow: { color: '#000000', x: 0.05, y: 0.06 }, featured: true, defaultAnim: 'Word Pop' },
  { id: 'Punch Yellow', sample: 'DO THIS', uppercase: true, color: '#ffe600', accentColor: '#ffffff', stroke: { color: '#111116', width: 0.09 }, defaultAnim: 'Scale Punch' },
  { id: 'Coral Slam', sample: 'NO WAY', uppercase: true, color: '#ffffff', accentColor: '#fb7185', stroke: { color: '#1f0a10', width: 0.09 }, defaultAnim: 'Bounce' },
  { id: 'Mint Punch', sample: 'TRY THIS', uppercase: true, color: '#ecfdf5', accentColor: '#34d399', stroke: { color: '#052e16', width: 0.08 }, defaultAnim: 'Word Pop' },
  { id: 'Violet Hook', sample: 'LOOK HERE', uppercase: true, color: '#f5f3ff', accentColor: '#c084fc', stroke: { color: '#1e1b4b', width: 0.08 }, defaultAnim: 'Scale Punch' },
  { id: 'Sport Cap', sample: 'GAME TIME', font: IMPACT, uppercase: true, color: '#ffffff', accentColor: '#f97316', stroke: { color: '#000000', width: 0.1 }, defaultAnim: 'Bounce' },
  { id: 'Dual Ice', sample: 'TWO TONES', uppercase: true, color: '#38bdf8', accentColor: '#f472b6', dualColor: true, stroke: { color: '#0f172a', width: 0.08 }, defaultAnim: 'Word Pop' },
  { id: 'Comic Cap', sample: 'POW LINE', font: COMIC, uppercase: true, color: '#ffef5a', accentColor: '#ff4d6d', stroke: { color: '#000000', width: 0.1 }, defaultAnim: 'Word Pop' },
  { id: 'Night Hook', sample: 'AFTER DARK', uppercase: true, color: '#f8fafc', accentColor: '#38bdf8', stroke: { color: '#020617', width: 0.09 }, defaultAnim: 'Glow Pulse' },
  { id: 'Soft Viral', sample: 'stay close', color: '#ffffff', accentColor: '#fda4af', stroke: { color: '#111827', width: 0.06 }, defaultAnim: 'Fade Word' },
]);
addCaptions('Karaoke & Highlight', [
  { id: 'Karaoke Ice', sample: 'ACTIVE WORD', uppercase: true, color: '#ffffff', accentColor: '#67e8f9', karaoke: true, stroke: { color: '#082f49', width: 0.07 }, defaultAnim: 'Karaoke Sweep' },
  { id: 'Karaoke Rose', sample: 'SING ALONG', uppercase: true, color: '#fff1f2', accentColor: '#fb7185', karaoke: true, stroke: { color: '#4c0519', width: 0.07 }, defaultAnim: 'Karaoke Sweep' },
  { id: 'Karaoke Lime', sample: 'HIT THE BEAT', uppercase: true, color: '#f7fee7', accentColor: '#a3e635', karaoke: true, stroke: { color: '#14532d', width: 0.07 }, defaultAnim: 'Word Pop' },
  { id: 'Pill Orange', sample: 'SWEEP IN', uppercase: true, color: '#ffffff', accentColor: '#ffffff', activeWordBg: '#f97316', karaoke: true, defaultAnim: 'Word Pop' },
  { id: 'Pill Violet', sample: 'BEAT SYNC', uppercase: true, color: '#ffffff', accentColor: '#ffffff', activeWordBg: '#7c3aed', karaoke: true, defaultAnim: 'Bounce' },
  { id: 'Underline Mint', sample: 'READ THIS', uppercase: true, color: '#ffffff', accentColor: '#2dd4bf', activeUnderline: '#2dd4bf', karaoke: true, defaultAnim: 'Word Pop' },
  { id: 'Underline Gold', sample: 'KEY LINE', uppercase: true, color: '#ffffff', accentColor: '#facc15', activeUnderline: '#facc15', karaoke: true, defaultAnim: 'Word Pop' },
  { id: 'Sweep Coral', sample: 'FOLLOW ME', uppercase: true, color: '#ffe4e6', accentColor: '#fb7185', karaoke: true, defaultAnim: 'Karaoke Sweep' },
]);
addCaptions('Cinema & Minimal', [
  { id: 'Soft Sub', sample: 'A quiet line', font: CLEAN, weight: 600, sizeFactor: 0.05, color: '#ffffff', bg: { style: 'box', color: 'rgba(0,0,0,0.7)', padX: 0.28, padY: 0.18, radius: 0.14 }, defaultAnim: 'None' },
  { id: 'Ivory Sub', sample: 'Evening light', font: SERIF, weight: 500, italic: true, sizeFactor: 0.052, color: '#fff7ed', defaultAnim: 'Fade Word' },
  { id: 'Thin Sub', sample: 'minimal line', font: CLEAN, weight: 400, sizeFactor: 0.048, color: '#e2e8f0', defaultAnim: 'None' },
  { id: 'Wide Sub', sample: 'THE LONG TAKE', font: SANS, weight: 700, uppercase: true, sizeFactor: 0.05, color: '#f8fafc', tracking: 0.12, defaultAnim: 'Fade Word' },
  { id: 'Credit Sub', sample: 'Directed by', font: SERIF, weight: 500, sizeFactor: 0.05, color: '#f5f0e6', defaultAnim: 'Slide Up' },
  { id: 'Glass Sub', sample: 'Soft glass', font: CLEAN, weight: 600, sizeFactor: 0.05, color: '#ffffff', bg: { style: 'glass', color: 'rgba(255,255,255,0.16)', border: 'rgba(255,255,255,0.34)', padX: 0.32, padY: 0.18, radius: 0.22 }, defaultAnim: 'Slide Up' },
  { id: 'Doc Sub', sample: 'FIELD NOTE', font: CLEAN, weight: 650, uppercase: true, sizeFactor: 0.048, color: '#ffffff', bg: { style: 'underline', color: '#2cdad2', padX: 0.12, padY: 0.12 }, defaultAnim: 'None' },
  { id: 'Night Sub', sample: 'After midnight', font: CLEAN, weight: 600, sizeFactor: 0.05, color: '#e2e8f0', shadow: { color: 'rgba(0,0,0,0.7)', blur: 0.12, y: 0.04 }, defaultAnim: 'Fade Word' },
]);
addCaptions('Neon & Gradient', [
  { id: 'Neon Cap Cyan', sample: 'NEON LINE', uppercase: true, color: '#e0ffff', accentColor: '#00f0ff', glow: { color: '#00f0ff', blur: 0.32 }, defaultAnim: 'Glow Pulse' },
  { id: 'Neon Cap Pink', sample: 'CLUB LINE', uppercase: true, color: '#ffe8f7', accentColor: '#ff2a9d', glow: { color: '#ff2a9d', blur: 0.34 }, defaultAnim: 'Glow Pulse' },
  { id: 'Neon Cap Lime', sample: 'VOLT LINE', uppercase: true, color: '#f2ffcf', accentColor: '#7dff00', glow: { color: '#7dff00', blur: 0.3 }, defaultAnim: 'Word Pop' },
  { id: 'Gradient Cap', sample: 'COLOR LINE', uppercase: true, color: '#ff9a5a', accentColor: '#ffe45e', gradient: ['#ff4d8d', '#ff9a3c', '#ffe45e'], defaultAnim: 'Scale Punch' },
  { id: 'Ocean Cap', sample: 'WAVE LINE', uppercase: true, color: '#38bdf8', accentColor: '#818cf8', gradient: ['#22d3ee', '#3b82f6', '#818cf8'], defaultAnim: 'Wave' },
  { id: 'Fire Cap', sample: 'HEAT LINE', font: IMPACT, uppercase: true, color: '#ff6b35', accentColor: '#fff275', gradient: ['#fff275', '#ff6b35', '#d90429'], defaultAnim: 'Bounce' },
  { id: 'Aurora Cap', sample: 'DREAM LINE', uppercase: true, color: '#34d399', accentColor: '#f472b6', gradient: ['#2dd4bf', '#a78bfa', '#f472b6'], defaultAnim: 'Glow Pulse' },
  { id: 'Chrome Cap', sample: 'METAL LINE', font: IMPACT, uppercase: true, color: '#e2e8f0', accentColor: '#ffffff', gradient: ['#ffffff', '#94a3b8', '#f8fafc'], defaultAnim: 'Word Pop' },
]);
addCaptions('Boxed & Pill', [
  { id: 'Pill Dark', sample: 'LIVE NOW', uppercase: true, color: '#ffffff', accentColor: '#2cdad2', bg: { style: 'pill', color: 'rgba(9,16,18,0.88)', border: '#2cdad2', padX: 0.36, padY: 0.18, radius: 0.5 }, defaultAnim: 'Word Pop' },
  { id: 'Pill Gold', sample: 'SAVE THIS', uppercase: true, color: '#111827', accentColor: '#111827', bg: { style: 'pill', color: '#facc15', padX: 0.36, padY: 0.18, radius: 0.5 }, defaultAnim: 'Bounce' },
  { id: 'Box Coral', sample: 'HOT TAKE', uppercase: true, color: '#ffffff', accentColor: '#fecdd3', bg: { style: 'box', color: '#e11d48', padX: 0.3, padY: 0.18, radius: 0.1 }, defaultAnim: 'Word Pop' },
  { id: 'Box Mint', sample: 'PRO TIP', uppercase: true, color: '#042f2e', accentColor: '#042f2e', bg: { style: 'box', color: '#5eead4', padX: 0.3, padY: 0.18, radius: 0.1 }, defaultAnim: 'Slide Up' },
  { id: 'Tape Cap', sample: 'side note', font: SCRIPT, weight: 700, sizeFactor: 0.052, color: '#1f2937', accentColor: '#b45309', bg: { style: 'tape', color: '#f5ebd6', padX: 0.34, padY: 0.2, radius: 0.04 }, defaultAnim: 'Typewriter' },
  { id: 'Lower Cap', sample: 'HOST NAME', uppercase: true, color: '#ffffff', accentColor: '#2cdad2', bg: { style: 'lower-third', color: 'rgba(15,23,42,0.88)', accent: '#2cdad2', padX: 0.38, padY: 0.2, radius: 0.08 }, defaultAnim: 'Slide Up' },
  { id: 'Ribbon Cap', sample: 'NEW DROP', uppercase: true, color: '#ffffff', accentColor: '#fecdd3', bg: { style: 'ribbon', color: '#e11d48', padX: 0.36, padY: 0.18, radius: 0.08 }, defaultAnim: 'Word Pop' },
  { id: 'Glass Pill Cap', sample: 'SOFT LINE', uppercase: true, color: '#ffffff', accentColor: '#e0f2fe', bg: { style: 'glass', color: 'rgba(255,255,255,0.16)', border: 'rgba(255,255,255,0.34)', padX: 0.34, padY: 0.18, radius: 0.4 }, defaultAnim: 'Fade Word' },
]);
addCaptions('Retro & Broadcast', [
  { id: 'CRT Cap', sample: '> READY_', font: MONO, weight: 700, sizeFactor: 0.05, color: '#4ade80', accentColor: '#bbf7d0', bg: { style: 'box', color: 'rgba(4,16,10,0.86)', border: '#22c55e', padX: 0.28, padY: 0.18, radius: 0.08 }, defaultAnim: 'Typewriter' },
  { id: 'Amber Terminal', sample: '> LOAD_', font: MONO, weight: 700, sizeFactor: 0.05, color: '#fbbf24', accentColor: '#fde68a', bg: { style: 'box', color: 'rgba(28,16,4,0.86)', border: '#f59e0b', padX: 0.28, padY: 0.18, radius: 0.08 }, defaultAnim: 'Typewriter' },
  { id: 'News Cap', sample: 'LIVE UPDATE', uppercase: true, color: '#ffffff', accentColor: '#facc15', bg: { style: 'lower-third', color: '#1e3a8a', accent: '#ef4444', padX: 0.38, padY: 0.2, radius: 0.06 }, defaultAnim: 'Slide Up' },
  { id: 'Tape Cap Gold', sample: 'PLAY 00:22', font: MONO, weight: 700, uppercase: true, sizeFactor: 0.052, color: '#facc15', accentColor: '#ffffff', bg: { style: 'box', color: 'rgba(0,0,0,0.68)', padX: 0.26, padY: 0.16, radius: 0.04 }, defaultAnim: 'Typewriter' },
  { id: 'Arcade Cap', sample: 'LEVEL UP!', font: MONO, weight: 900, uppercase: true, sizeFactor: 0.056, color: '#fde047', accentColor: '#38bdf8', stroke: { color: '#1e1b4b', width: 0.08 }, defaultAnim: 'Bounce' },
  { id: 'Paper Cap', sample: 'Chapter two.', font: MONO, weight: 600, sizeFactor: 0.05, color: '#18181b', accentColor: '#b91c1c', bg: { style: 'tape', color: '#f4efe6', padX: 0.32, padY: 0.18, radius: 0.05 }, defaultAnim: 'Typewriter' },
  { id: 'Broadcast White', sample: 'ON AIR NOW', uppercase: true, color: '#ffffff', accentColor: '#ef4444', bg: { style: 'box', color: 'rgba(15,23,42,0.86)', padX: 0.3, padY: 0.18, radius: 0.08 }, defaultAnim: 'Slide Up' },
  { id: 'Pager Cap', sample: 'PAGE 01', font: MONO, weight: 700, uppercase: true, sizeFactor: 0.05, color: '#a3e635', accentColor: '#ecfccb', defaultAnim: 'Typewriter' },
]);
addCaptions('Soft & Story', [
  { id: 'Story Soft', sample: 'once upon', font: SERIF, weight: 500, italic: true, sizeFactor: 0.052, color: '#fff7ed', accentColor: '#fdba74', defaultAnim: 'Fade Word' },
  { id: 'Diary Cap', sample: 'dear diary', font: SCRIPT, weight: 600, sizeFactor: 0.054, color: '#fff1f2', accentColor: '#fb7185', defaultAnim: 'Typewriter' },
  { id: 'Calm Cap', sample: 'breathe in', font: CLEAN, weight: 500, sizeFactor: 0.05, color: '#f8fafc', accentColor: '#99f6e4', defaultAnim: 'Fade Word' },
  { id: 'Letter Cap', sample: 'with love', font: SCRIPT, weight: 600, sizeFactor: 0.054, color: '#fce7f3', accentColor: '#f9a8d4', defaultAnim: 'Fade Word' },
  { id: 'Warm Story', sample: 'that summer', font: SERIF, weight: 500, sizeFactor: 0.052, color: '#ffedd5', accentColor: '#fb923c', defaultAnim: 'Slide Up' },
  { id: 'Quiet Cap', sample: 'still here', font: CLEAN, weight: 500, sizeFactor: 0.05, color: '#e2e8f0', accentColor: '#94a3b8', defaultAnim: 'None' },
]);

write('captionStyles.extra.js', `// Extra original caption styles using the existing caption schema.
export const CAPTION_STYLE_EXTRAS = ${dump(CAPTION_ROWS)};
`);

// ---------------------------------------------------------------------------
// Effects — each extra has an engine the renderer implements.
// ---------------------------------------------------------------------------
const EFFECT_ROWS = [
  ['Soft Vignette', 'Retro', false, true, 'vignette', 'contrast(1.2) brightness(0.9)', false, { amount: 0.7 }],
  ['Hard Vignette', 'Color & Optics', false, false, 'vignette', 'contrast(1.3) brightness(0.82)', false, { amount: 1 }],
  ['Fine Scan', 'Retro', true, true, 'scanlines', 'contrast(1.18) saturate(0.9)', true, { density: 1.4 }],
  ['Thick Scan', 'Retro', true, false, 'scanlines', 'contrast(1.22)', true, { density: 0.7 }],
  ['Light Grain', 'Retro', true, true, 'grain', 'contrast(1.08) sepia(0.1)', true, { amount: 0.45 }],
  ['Heavy Grain', 'Retro', true, false, 'grain', 'contrast(1.12) sepia(0.16)', true, { amount: 1 }],
  ['RGB Drift', 'Color & Optics', true, true, 'chromatic', 'saturate(1.3) hue-rotate(20deg)', true, { shift: 0.018 }],
  ['Wide Prism', 'Color & Optics', false, true, 'chromatic', 'saturate(1.45)', true, { shift: 0.03, prism: true }],
  ['Soft Bloom', 'Light & Glow', false, true, 'glow', 'brightness(1.24) saturate(1.15)', false, { bloom: true }],
  ['Halo Glow', 'Light & Glow', false, true, 'glow', 'brightness(1.3)', false, { bloom: false }],
  ['Amber Leak', 'Light & Glow', true, true, 'leak', 'sepia(0.3) saturate(1.4)', true, { color: '#ff8b38' }],
  ['Rose Leak', 'Light & Glow', false, false, 'leak', 'saturate(1.3)', true, { color: '#ff6fa3' }],
  ['Teal Leak', 'Light & Glow', false, false, 'leak', 'saturate(1.25)', true, { color: '#2dd4bf' }],
  ['Warm Bokeh', 'Atmosphere & Particles', false, true, 'bokeh', 'brightness(1.12)', true, { tint: '#ffc36b' }],
  ['Cool Bokeh', 'Atmosphere & Particles', false, false, 'bokeh', 'brightness(1.1)', true, { tint: '#7dd3fc' }],
  ['Soft Rain', 'Atmosphere & Particles', false, false, 'rain', 'saturate(0.8) brightness(0.94)', true, { amount: 0.6 }],
  ['Heavy Rain', 'Atmosphere & Particles', false, false, 'rain', 'saturate(0.72) brightness(0.88)', true, { amount: 1.2 }],
  ['Light Snow', 'Atmosphere & Particles', false, false, 'snow', 'brightness(1.08)', true, { amount: 0.6 }],
  ['Heavy Snow', 'Atmosphere & Particles', false, false, 'snow', 'brightness(1.12)', true, { amount: 1.2 }],
  ['Gold Spark', 'Atmosphere & Particles', false, true, 'sparkle', 'brightness(1.16)', true, { color: '#ffe08a' }],
  ['Ice Spark', 'Atmosphere & Particles', false, false, 'sparkle', 'brightness(1.14)', true, { color: '#bae6fd' }],
  ['Warm Embers', 'Atmosphere & Particles', true, false, 'embers', 'sepia(0.2) contrast(1.12)', true, { color: '#ff7a1a' }],
  ['Night Shake', 'Motion & Zoom', false, true, 'shake', 'contrast(1.1)', true, { amount: 1.2 }],
  ['Soft Pulse', 'Motion & Zoom', false, false, 'pulse', 'contrast(1.16)', true, { amount: 0.7 }],
  ['Hard Pulse', 'Motion & Zoom', false, true, 'pulse', 'contrast(1.22)', true, { amount: 1.2 }],
  ['Slow Push', 'Motion & Zoom', false, false, 'kenburns', 'contrast(1.06)', true, { amount: 0.7 }],
  ['Fast Punch', 'Motion & Zoom', false, true, 'zoompunch', 'contrast(1.18)', true, { amount: 1.1 }],
  ['Soft Handheld', 'Motion & Zoom', false, false, 'handheld', 'contrast(1.04)', true, { amount: 0.7 }],
  ['Chunk Pixel', 'Retro', true, true, 'pixelate', 'contrast(1.3)', false, { amount: 1.2 }],
  ['Fine Pixel', 'Retro', true, false, 'pixelate', 'contrast(1.2)', false, { amount: 0.6 }],
  ['Cyan Wash', 'Color & Optics', false, false, 'duotone', 'grayscale(1) hue-rotate(160deg)', false, { a: '#09203f', b: '#38ef7d' }],
  ['Rose Wash', 'Color & Optics', false, false, 'duotone', 'grayscale(1) hue-rotate(-20deg)', false, { a: '#4c0519', b: '#fb7185' }],
  ['Gold Wash', 'Color & Optics', false, false, 'duotone', 'grayscale(1) sepia(0.6)', false, { a: '#422006', b: '#facc15' }],
  ['Wide Bars', 'Frame & Split', false, true, 'letterbox', 'contrast(1.12)', false, { amount: 1.2 }],
  ['Thin Bars', 'Frame & Split', false, false, 'letterbox', 'contrast(1.08)', false, { amount: 0.7 }],
  ['Mirror Y', 'Frame & Split', false, false, 'mirrorY', 'contrast(1.08)', false, {}],
  ['Soft Frame', 'Frame & Split', false, false, 'frame', 'contrast(1.08)', false, { hud: false }],
  ['Rec Frame', 'Frame & Split', true, true, 'frame', 'contrast(1.1)', true, { hud: true }],
  ['Warm Grade', 'Color & Optics', false, false, 'grade', 'sepia(0.25) saturate(1.15)', false, { sepia: 0.28, saturate: 1.12 }],
  ['Cool Grade', 'Color & Optics', false, false, 'grade', 'hue-rotate(16deg) saturate(1.1)', false, { hue: 16, saturate: 1.1 }],
  ['Punch Grade', 'Color & Optics', false, true, 'grade', 'contrast(1.28) saturate(1.2)', false, { contrast: 1.28, saturate: 1.2 }],
  ['Fade Grade', 'Color & Optics', false, false, 'grade', 'contrast(0.86) brightness(1.1)', false, { contrast: 0.86, brightness: 1.1 }],
  ['Tape Warp', 'Retro', true, true, 'vhs', 'sepia(0.28) saturate(0.8)', true, { amount: 1 }],
  ['Tape Soft', 'Retro', true, false, 'vhs', 'sepia(0.18) saturate(0.88)', true, { amount: 0.6 }],
  ['Monitor Glow', 'Retro', true, true, 'crt', 'contrast(1.16) saturate(0.88)', true, { amount: 1 }],
  ['Security Cam', 'Retro', true, false, 'crt', 'contrast(1.2) grayscale(0.3)', true, { amount: 1.2 }],
  ['White Flash', 'Light & Glow', false, true, 'flash', 'brightness(1.5)', true, { amount: 1 }],
  ['Soft Strobe', 'Light & Glow', false, false, 'strobe', 'brightness(1.4) contrast(1.2)', true, { amount: 0.8 }],
  ['Hue Drift', 'Color & Optics', false, true, 'huecycle', 'saturate(1.4)', true, { amount: 1 }],
  ['Exposure Beat', 'Color & Optics', false, false, 'exposure', 'brightness(1.2)', true, { amount: 1 }],
  ['Dot Screen', 'Color & Optics', false, false, 'halftone', 'contrast(1.3) grayscale(0.2)', false, { amount: 1 }],
  ['Soft Blur', 'Color & Optics', false, false, 'blur', 'blur(1.8px)', false, { amount: 0.7 }],
  ['Deep Blur', 'Color & Optics', false, false, 'blur', 'blur(3px)', false, { amount: 1.3 }],
  ['Edge Sharp', 'Color & Optics', false, false, 'sharpen', 'contrast(1.28)', false, { amount: 1 }],
  ['Poster Pop', 'Color & Optics', false, false, 'poster', 'contrast(1.5) saturate(1.4)', false, { amount: 1 }],
  ['Invert Soft', 'Color & Optics', false, false, 'invert', 'invert(0.8)', false, { amount: 0.7 }],
  ['Mono Soft', 'Color & Optics', false, false, 'mono', 'grayscale(1)', false, { amount: 0.85 }],
  ['Dream Soft', 'Light & Glow', false, true, 'dream', 'brightness(1.2) saturate(1.2)', false, { amount: 0.8 }],
  ['Gate Soft', 'Retro', true, false, 'gate', 'sepia(0.3) contrast(1.12)', true, { amount: 0.8 }],
  ['Dust Soft', 'Retro', true, false, 'dust', 'sepia(0.3)', true, { amount: 0.8 }],
  ['Echo Soft', 'Frame & Split', false, false, 'echo', 'contrast(1.1)', true, { amount: 0.8 }],
  ['Kaleido Soft', 'Frame & Split', false, true, 'kaleido', 'saturate(1.2)', true, { amount: 0.8 }],
  ['Flare Soft', 'Light & Glow', false, false, 'flare', 'brightness(1.18)', true, { amount: 0.8 }],
  ['Confetti Soft', 'Atmosphere & Particles', false, false, 'confetti', 'saturate(1.3)', true, { amount: 0.8 }],
  ['Tilt Soft', 'Color & Optics', false, false, 'tilt', 'contrast(1.1)', false, { amount: 0.8 }],
  ['Radial Soft', 'Color & Optics', false, false, 'radial', 'blur(1px) contrast(1.1)', false, { amount: 0.8 }],
  ['Mirror Soft', 'Frame & Split', false, false, 'mirrorX', 'contrast(1.08)', false, {}],
  ['Beat Soft', 'Motion & Zoom', false, false, 'beat', 'contrast(1.16)', true, { amount: 0.8 }],
];

const effectsExtra = EFFECT_ROWS.map(([id, cat, retro, trending, engine, thumbCss, speed, params]) => ({
  id, cat, retro, trending, engine, thumbCss, speed, params,
}));

write('effects.extra.js', `// Extra original visual effects. Each id is rendered by effectRenderer engines.
export const EFFECT_EXTRAS = ${dump(effectsExtra)};
`);

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------
const TRANSITION_ROWS = [
  ['Dip Navy', 'Basic & Fade', true, 'dip', 'fade-black', { color: '#0b1220' }],
  ['Dip Cream', 'Basic & Fade', false, 'dip', 'fade-white', { color: '#f5efe2' }],
  ['Dip Rose', 'Basic & Fade', false, 'dip', 'fade-white', { color: '#9f1239' }],
  ['Dip Teal', 'Basic & Fade', false, 'dip', 'fade-black', { color: '#134e4a' }],
  ['Cross Soft', 'Basic & Fade', true, 'dissolve', 'dissolve', {}],
  ['Luma Soft', 'Basic & Fade', false, 'luma', 'dissolve', {}],
  ['Flash Gold', 'Light & Flash', true, 'flashcolor', 'flash', { color: '#fde68a' }],
  ['Flash Cyan', 'Light & Flash', false, 'flashcolor', 'flash', { color: '#67e8f9' }],
  ['Flash Rose', 'Light & Flash', false, 'flashcolor', 'flash', { color: '#fb7185' }],
  ['Leak Amber', 'Light & Flash', true, 'leak', 'light-leak', { color: '#ff8b38' }],
  ['Leak Violet', 'Light & Flash', false, 'leak', 'light-leak', { color: '#a78bfa' }],
  ['Slide NE', 'Slide & Push', false, 'slide', 'slide-left', { dx: 1, dy: -1 }],
  ['Slide NW', 'Slide & Push', false, 'slide', 'slide-left', { dx: -1, dy: -1 }],
  ['Slide SE', 'Slide & Push', false, 'slide', 'slide-up', { dx: 1, dy: 1 }],
  ['Slide SW', 'Slide & Push', false, 'slide', 'slide-up', { dx: -1, dy: 1 }],
  ['Push NE', 'Slide & Push', false, 'push', 'push', { dx: 1, dy: -1 }],
  ['Push SW', 'Slide & Push', false, 'push', 'push', { dx: -1, dy: 1 }],
  ['Wipe Diag Up', 'Wipe & Shape', true, 'diag', 'wipe', { dir: 1 }],
  ['Wipe Diag Down', 'Wipe & Shape', false, 'diag', 'wipe', { dir: -1 }],
  ['Wipe Corner', 'Wipe & Shape', false, 'corner', 'wipe', {}],
  ['Iris Open', 'Wipe & Shape', true, 'iris', 'circle', { open: true }],
  ['Box Wipe', 'Wipe & Shape', false, 'box', 'circle', {}],
  ['Star Wipe', 'Wipe & Shape', true, 'star', 'circle', {}],
  ['Blinds H', 'Wipe & Shape', false, 'blinds', 'wipe', { axis: 'h' }],
  ['Blinds V', 'Wipe & Shape', false, 'blinds', 'slide-up', { axis: 'v' }],
  ['Split Vertical', 'Wipe & Shape', false, 'splitv', 'wipe', {}],
  ['Zoom In Soft', 'Zoom & Spin', true, 'zoom', 'zoom', { mode: 'in' }],
  ['Zoom Out Soft', 'Zoom & Spin', false, 'zoom', 'zoom', { mode: 'out' }],
  ['Spin Reverse', 'Zoom & Spin', false, 'spin', 'zoom', { turns: -0.5 }],
  ['Spin Full', 'Zoom & Spin', true, 'spin', 'zoom', { turns: 1 }],
  ['Flip V', 'Zoom & Spin', false, 'flipv', 'push', {}],
  ['Roll Left', 'Zoom & Spin', false, 'roll', 'push', { dir: -1 }],
  ['Roll Right', 'Zoom & Spin', false, 'roll', 'push', { dir: 1 }],
  ['Glitch Vertical', 'Glitch & Retro', true, 'glitchv', 'glitch', {}],
  ['Tape Cut', 'Glitch & Retro', true, 'vhs', 'glitch', {}],
  ['Scan Cut', 'Glitch & Retro', false, 'scan', 'glitch', {}],
  ['Pixel Soft', 'Glitch & Retro', false, 'pixel', 'glitch', { amount: 0.7 }],
  ['Pixel Hard', 'Glitch & Retro', true, 'pixel', 'glitch', { amount: 1.3 }],
  ['Shake Soft', 'Glitch & Retro', false, 'shake', 'shake', { amount: 0.6 }],
  ['Shake Hard', 'Glitch & Retro', false, 'shake', 'shake', { amount: 1.3 }],
  ['Blur Soft', 'Blur & Wave', false, 'blur', 'blur', { amount: 0.7 }],
  ['Blur Hard', 'Blur & Wave', true, 'blur', 'blur', { amount: 1.3 }],
  ['Focus Soft', 'Blur & Wave', false, 'focus', 'focus', {}],
  ['Whip Up', 'Blur & Wave', false, 'whip', 'blur', { axis: 'y' }],
  ['Wave Soft', 'Blur & Wave', false, 'wave', 'blur', { amount: 0.7 }],
  ['Wave Hard', 'Blur & Wave', false, 'wave', 'blur', { amount: 1.3 }],
  ['Checker Cut', 'Wipe & Shape', false, 'checker', 'wipe', {}],
  ['Mosaic Cut', 'Glitch & Retro', false, 'mosaic', 'glitch', {}],
  ['Door Left', 'Wipe & Shape', false, 'door', 'wipe', { dir: -1 }],
  ['Door Right', 'Wipe & Shape', false, 'door', 'wipe', { dir: 1 }],
  ['Clock Reverse', 'Wipe & Shape', false, 'clock', 'circle', { dir: -1 }],
  ['Diamond Soft', 'Wipe & Shape', false, 'diamond', 'circle', {}],
];

const transitionsExtra = TRANSITION_ROWS.map(([id, cat, trending, engine, cls, params]) => ({
  id, cat, trending, engine, cls, params,
}));

write('transitions.extra.js', `// Extra original transitions. Each engine is implemented in transitionRenderer.
export const TRANSITION_EXTRAS = ${dump(transitionsExtra)};
`);

// ---------------------------------------------------------------------------
// Templates — references must resolve after catalogs are merged.
// ---------------------------------------------------------------------------
const COVERS = ['tower', 'alley', 'train', 'crossing', 'coast', 'pulse', 'feat-broll', 'creator-vertical', 'feat-cooking', 'sol-advertiser', 'sol-real-estate', 'clipper-v2', 'feat-podcast-duo', 'sol-livestream'];
const TEMPLATE_SPECS = [
  ['Night Market', 'NIGHT MARKET', 'CITY AFTER DARK', 'For You Cinematic & Travel', 'Teal Ember', 'Soft glow', 'Cinematic', 'Cinema Serif', 'rec-dot', 'Dissolve', '9:16'],
  ['Hook Lab', 'STOP SCROLL', 'THE FIRST SECOND', 'Short-Form Hooks For You', 'Pop Magenta', 'Zoom Punch', 'Hook Slam', 'Hook White', 'arrow-curve', 'Flash', '9:16'],
  ['Talk Desk', 'THE DESK', 'LONG FORM CUT', 'Podcast & Talk', 'Clean Studio', 'None', 'Lower Third Pro', 'Soft Sub', 'podcast-mic', 'Dissolve', '16:9'],
  ['Product Glow', 'NEW DROP', 'LIMITED RUN', 'Promo & Product', 'Clean Pack', 'Soft Bloom', 'Neon Pill', 'Pill Gold', 'sale-sale', 'Light leak', '9:16'],
  ['Coast Notes', 'COAST', 'SALT AIR', 'Cinematic & Travel Vlog & Lifestyle', 'Warm film', 'Film Grain', 'Editorial', 'Ivory Sub', 'pin-drop', 'Slide left', '16:9'],
  ['Beat Room', 'BASS ROOM', 'TURN IT UP', 'Music & Beats', 'Club Night', 'Beat Bounce', 'Viral Slam', 'Karaoke Ice', 'music-bars', 'Flash', '9:16'],
  ['How To Desk', 'STEP BY STEP', 'SAVE THIS', 'Tutorial & Listicle', 'Social Pop', 'None', 'Brutalist Sticker', 'Box Mint', 'edu-star', 'Wipe', '9:16'],
  ['Daily Walk', 'TODAY', 'A SMALL LOG', 'Vlog & Lifestyle', 'Portra Soft', 'Handheld', 'Classic', 'Calm Cap', 'clock-timer', 'Blur', '9:16'],
  ['Patch Notes', 'PATCH 1.2', 'WHAT CHANGED', 'Gaming & Tech', 'Nordic Cool', 'Camcorder HUD', 'Terminal HUD', 'CRT Cap', 'ai-chip', 'Push', '16:9'],
  ['Meme Desk', 'NO WAY', 'WAIT FOR IT', 'Memes & Social', 'Candy Punch', 'Shake', 'Comic Pop', 'Comic Cap', 'bubble-wow', 'Glitch', '9:16'],
  ['Kitchen Warm', 'FRESH PLATE', 'WEEKNIGHT COOK', 'Vlog & Lifestyle Promo & Product', 'Warm Kitchen', 'Soft glow', 'Masking Tape', 'Warm Story', 'food-coffee', 'Dissolve', '9:16'],
  ['Studio Mic', 'ON AIR', 'EPISODE CUT', 'Podcast & Talk', 'Coffee wait', 'None', 'Lower Third Pro', 'Soft Sub', 'mic-gold', 'Fade black', '16:9'],
  ['Sport Cut', 'GAME DAY', 'FINAL WHISTLE', 'Short-Form Hooks', 'Clean Punch', 'Zoom Punch', 'Kickoff', 'Sport Cap', 'trophy-gold', 'Zoom punch', '9:16'],
  ['Luxury Reel', 'ATELIER', 'QUIET DETAIL', 'Promo & Product Cinematic & Travel', 'Soft Key', 'Dream', 'Luxury Gold', 'Ivory Sub', 'crown-gold', 'Fade white', '9:16'],
  ['Retro Tape', 'SIDE A', 'PRESS PLAY', 'Music & Beats Memes & Social', 'Tape Fade', 'VHS', 'Y2K Chrome', 'Tape Cap Gold', 'vinyl-disc', 'Glitch', '9:16'],
  ['Travel Stamp', 'POSTCARD', 'SOMEWHERE NEW', 'Cinematic & Travel', 'Golden Hour', 'Light Leak', 'Trailer Wide', 'Wide Sub', 'airplane-stamp', 'Slide up', '16:9'],
  ['News Desk', 'UPDATE', 'LIVE DESK', 'Podcast & Talk', 'Clean', 'None', 'Breaking News', 'News Cap', 'live-pill', 'Wipe', '16:9'],
  ['Soft Story', 'CHAPTER', 'A QUIET START', 'Vlog & Lifestyle', 'Airy Pastel', 'Dream', 'Editorial', 'Story Soft', 'sparkle-4pt', 'Dissolve', '9:16'],
  ['Tech Hands', 'HANDS ON', 'REAL TEST', 'Gaming & Tech Tutorial & Listicle', 'Chrome', 'None', 'Code Mono', 'Soft Sub', 'code-brackets', 'Push', '16:9'],
  ['Party Invite', 'SAVE THE DATE', 'FRIDAY NIGHT', 'Promo & Product Memes & Social', 'City pop', 'Confetti', 'Neon Pink', 'Neon Cap Pink', 'party-popper', 'Flash', '9:16'],
  ['Winter Walk', 'COLD AIR', 'QUIET STREETS', 'Cinematic & Travel', 'Winter Glass', 'Snow', 'Hairline Air', 'Thin Sub', 'moon-crescent', 'Fade white', '9:16'],
  ['Summer Drive', 'OPEN ROAD', 'WINDOWS DOWN', 'Vlog & Lifestyle Cinematic & Travel', 'Summer Sun', 'Ken Burns', 'Hyper Sport', 'Karaoke Gold', 'sun-rays', 'Slide left', '16:9'],
  ['Fitness Log', 'DAY 12', 'KEEP GOING', 'Short-Form Hooks Vlog & Lifestyle', 'Crisp HDR', 'Pulse', 'Hyper Sport', 'Punch Yellow', 'dumbbell-fit', 'Zoom', '9:16'],
  ['Recipe Card', 'TONIGHT', 'THREE STEPS', 'Tutorial & Listicle', 'Fresh Plate', 'None', 'Boxed wait', 'Box Coral', 'utensils-food', 'Wipe', '9:16'],
  ['Creator Intro', 'HELLO', 'NEW HERE', 'For You Short-Form Hooks', 'Social Pop', 'Soft glow', 'Shorts Hook', 'Viral Pop', 'follow-pill', 'Flash', '9:16'],
  ['Outro Card', 'THANKS', 'SEE YOU NEXT', 'For You', 'Fade', 'Cinema Bars', 'Cinematic', 'Credit Sub', 'subscribe-pill', 'Fade black', '16:9'],
  ['Rain City', 'WET LIGHTS', 'NIGHT WALK', 'Cinematic & Travel', 'Rainy Blue', 'Rain', 'Noir Credits', 'Night Sub', 'rain-drops', 'Blur', '9:16'],
  ['Gold Hour', 'GOLDEN', 'LAST LIGHT', 'Cinematic & Travel', 'Golden Hour', 'Light Leak', 'Anamorphic Gold', 'Ivory Sub', 'sparkle-burst', 'Dissolve', '16:9'],
  ['Arcade Night', 'INSERT COIN', 'HIGH SCORE', 'Gaming & Tech Memes & Social', 'Arcade Wash', 'CRT Scanlines', 'Arcade 8-Bit', 'Arcade Cap', 'gamepad-icon', 'Pixelate', '9:16'],
  ['Interview Soft', 'SIT DOWN', 'ONE QUESTION', 'Podcast & Talk', 'Pearl Bright', 'None', 'Lower Third Pro', 'Soft Sub', 'headphones-pro', 'Dissolve', '16:9'],
  ['Sale Burst', 'TODAY ONLY', 'ENDS TONIGHT', 'Promo & Product', 'Pop Magenta', 'Flash', 'Shorts Hook', 'Pill Gold', 'hot-badge', 'Flash', '9:16'],
  ['Study Desk', 'FOCUS', '25 MINUTES', 'Tutorial & Listicle', 'Clean Studio', 'None', 'Swiss Clean', 'Doc Sub', 'edu-clock', 'Wipe', '16:9'],
  ['Food Close', 'TASTE', 'FIRST BITE', 'Vlog & Lifestyle', 'Citrus Shelf', 'Soft glow', 'Highlight', 'Soft Sub', 'food-plate', 'Dissolve', '9:16'],
  ['City Pop', 'NEON BLOCK', 'AFTER HOURS', 'Music & Beats Cinematic & Travel', 'Neon Night', 'Bokeh', 'Neon Cyan', 'Neon Cap Cyan', 'sparkle-4pt', 'Light leak', '9:16'],
  ['Doc Field', 'FIELD NOTE', 'ON LOCATION', 'Cinematic & Travel', 'Documentary wait', 'Film Grain', 'Documentary', 'Doc Sub', 'pin-gold', 'Dissolve', '16:9'],
  ['Countdown', 'TOP 5', 'NUMBER ONE', 'Tutorial & Listicle Short-Form Hooks', 'Social Pop', 'None', 'Comic Pop', 'Mint Punch', 'number-one', 'Diagonal Wipe', '9:16'],
  ['Soft Beauty', 'GLOW', 'SOFT LIGHT', 'Promo & Product', 'Glow Skin', 'Soft glow', 'Frosted Glass', 'Glass Sub', 'sparkle-pink', 'Fade white', '9:16'],
  ['Workshop', 'BUILD', 'FROM SCRATCH', 'Tutorial & Listicle Gaming & Tech', 'Clean Pack', 'None', 'Code Mono', 'Soft Sub', 'chip-gold', 'Push', '16:9'],
  ['Night Drive', 'LATE LANE', 'CITY LIGHTS', 'Cinematic & Travel Music & Beats', 'Teal night', 'Soft glow', 'Cinematic', 'Night Sub', 'rec-dot', 'Dissolve', '16:9'],
  ['Holiday Glow', 'CHEERS', 'WARM LIGHTS', 'Memes & Social Vlog & Lifestyle', 'Golden', 'Sparkles', 'Luxury Gold', 'Letter Cap', 'holiday-star', 'Fade white', '9:16'],
  ['Live Room', 'WE ARE LIVE', 'JUMP IN', 'Short-Form Hooks Podcast & Talk', 'Club Night', 'Pulse', 'Neon Pill', 'Broadcast White', 'live-pill', 'Flash', '9:16'],
  ['Paper Diary', 'NOTES', 'PAGE FOUR', 'Vlog & Lifestyle', 'Polaroid Cream', 'Vintage Dust', 'Masking Tape', 'Paper Cap', 'calendar-date', 'Blur', '9:16'],
  ['Launch Day', 'WE SHIPPED', 'TRY IT NOW', 'Promo & Product Gaming & Tech', 'Clean Punch', 'Zoom Punch', 'Creator Punch', 'Hook White', 'rocket-ship', 'Zoom punch', '9:16'],
  ['Quiet Mono', 'STILL', 'BLACK AND WHITE', 'Cinematic & Travel', 'Noir', 'Film Grain', 'Noir Credits', 'Thin Sub', null, 'Fade black', '16:9'],
];

// Fix placeholder filter/style names that I used as drafts.
const FILTER_FALLBACK = {
  'Coffee wait': 'Warm film',
  'Documentary wait': 'Clean',
};
const TEXT_FALLBACK = {
  'Boxed wait': 'Highlight',
};

const templatesExtra = TEMPLATE_SPECS.map((row, i) => {
  const [name, label, subLabel, cats, filter, effect, textStyle, captionStyle, sticker, transition, ratio] = row;
  const cover = COVERS[i % COVERS.length];
  return {
    name, label, subLabel, cover,
    cats: cats.includes('For You') ? cats : cats,
    items: [cover, COVERS[(i + 2) % COVERS.length], COVERS[(i + 4) % COVERS.length]],
    seconds: 8 + (i % 6),
    transition,
    style: ratio === '16:9' ? 'wide' : 'bold',
    ratio,
    filter: FILTER_FALLBACK[filter] || filter,
    filterIntensity: 80,
    effect,
    effectStrength: effect === 'None' ? 0 : 40,
    textStyle: TEXT_FALLBACK[textStyle] || textStyle,
    captionStyle,
    captionAnim: 'Word Pop',
    sticker,
  };
});

write('templates.extra.js', `// Extra original editor templates. Lookups are validated by studioLibraries tests.
export const TEMPLATE_EXTRAS = ${dump(templatesExtra)};
`);

write('index.js', `export { TEXT_STYLE_EXTRAS } from './textStyles.extra.js';
export { STICKER_EXTRAS } from './stickers.extra.js';
export { FILTER_EXTRAS } from './filters.extra.js';
export { CAPTION_STYLE_EXTRAS } from './captionStyles.extra.js';
export { EFFECT_EXTRAS } from './effects.extra.js';
export { TRANSITION_EXTRAS } from './transitions.extra.js';
export { TEMPLATE_EXTRAS } from './templates.extra.js';
`);

console.log({
  text: TEXT_ROWS.length,
  stickers: STICKER_ROWS.length,
  filters: FILTER_ROWS.length,
  captions: CAPTION_ROWS.length,
  effects: effectsExtra.length,
  transitions: transitionsExtra.length,
  templates: templatesExtra.length,
});

