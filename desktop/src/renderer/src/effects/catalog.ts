import { isLoopingSound } from './sounds';
import type { Effect, EffectKind, ParamDef, Params } from './types';

export const KINDS: ReadonlyArray<{ id: EffectKind; label: string; one: string }> = [
  { id: 'transitions', label: 'Transitions', one: 'Transition' },
  { id: 'overlays', label: 'Overlays', one: 'Overlay' },
  { id: 'looks', label: 'Looks', one: 'Look' },
  { id: 'sounds', label: 'Sounds', one: 'Sound' },
  { id: 'titles', label: 'Titles', one: 'Title' },
];

const range = (key: string, label: string, min: number, max: number, step = 0.01, unit = ''): ParamDef => ({ key, label, type: 'range', min, max, step, unit });
const color = (key: string, label: string): ParamDef => ({ key, label, type: 'color' });
const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

type Row = [name: string, engine: string, defaults: Params, tags: string];

const TRANSITIONS: Row[] = [
  ['Clean Slab', 'slab', { color1: '#111318', color2: '#f4f1ea', angle: 0 }, 'wipe simple corporate'],
  ['Diagonal Slab', 'slab', { color1: '#2f5bff', color2: '#ffd23f', angle: 35, amount: 0.9 }, 'wipe bold sport'],
  ['Ink Bleed', 'ink', { color1: '#0b0b0d', color2: '#3a3a44', soft: 0.25 }, 'organic liquid paint film'],
  ['Red Ink', 'ink', { color1: '#b3122a', color2: '#3d0610', soft: 0.18, scale: 1.4 }, 'organic liquid horror'],
  ['Iris Close', 'iris', { color1: '#000000', color2: '#000000' }, 'circle classic cartoon retro'],
  ['Candy Iris', 'iris', { color1: '#ff5d8f', color2: '#ffe066', amount: 1 }, 'circle fun kids'],
  ['Blinds', 'blinds', { color1: '#16181d', color2: '#8c9eff', angle: 0 }, 'slats office clean'],
  ['Fast Shutters', 'blinds', { color1: '#f5f5f2', color2: '#ff6b35', angle: 90, scale: 1.8, duration: 0.7 }, 'slats sport'],
  ['Pixel Blocks', 'blocks', { color1: '#16c79a', color2: '#19456b', amount: 0.6 }, 'grid game tech digital'],
  ['Mosaic Fall', 'blocks', { color1: '#1b1b2f', color2: '#e43f5a', angle: 270, scale: 0.6 }, 'grid digital'],
  ['Halftone', 'dots', { color1: '#111111', color2: '#f7d046', angle: 20 }, 'comic pop print dots'],
  ['Pop Dots', 'dots', { color1: '#ff3d7f', color2: '#3fb8af', angle: 90, scale: 0.7 }, 'comic fun dots'],
  ['Signal Loss', 'glitch', { color1: '#0affef', color2: '#ff2a6d', duration: 0.7, amount: 0.8 }, 'digital tech error cyber'],
  ['Mono Glitch', 'glitch', { color1: '#1a1a1a', color2: '#e8e8e8', duration: 0.6, scale: 1.6 }, 'digital tech error'],
  ['Film Burn', 'burn', { color1: '#ffb347', color2: '#c1360b', soft: 0.55, duration: 1.4 }, 'vintage film warm fire analog'],
  ['Cold Burn', 'burn', { color1: '#9fdcff', color2: '#1b3a8f', soft: 0.5, duration: 1.3 }, 'film cool dream'],
  ['Brush Stroke', 'brush', { color1: '#f2efe6', color2: '#d9d2c0', angle: 8 }, 'paint art texture'],
  ['Paint Roller', 'brush', { color1: '#ef476f', color2: '#ffd166', angle: 270, scale: 0.6 }, 'paint art fun'],
  ['Shatter', 'shards', { color1: '#dfe7ee', color2: '#7a8a99', angle: 30, duration: 0.8 }, 'glass break action'],
  ['Obsidian Shards', 'shards', { color1: '#17171f', color2: '#6246ea', angle: 200 }, 'glass break dark'],
  ['Smoke Cover', 'smoke', { color1: '#e9e9ee', color2: '#8b8d98', soft: 0.7, duration: 1.6 }, 'fog cloud soft'],
  ['Night Smoke', 'smoke', { color1: '#0c0d12', color2: '#2d3142', soft: 0.65, duration: 1.6 }, 'fog cloud cinematic'],
  ['Clock Sweep', 'clock', { color1: '#14213d', color2: '#fca311', amount: 0.7 }, 'time radial circle'],
  ['Soft Sweep', 'clock', { color1: '#ffffff', color2: '#ffffff', soft: 0.5 }, 'radial light'],
  ['Whip Streaks', 'streaks', { color1: '#0d0f14', color2: '#4cc9f0', duration: 0.6, soft: 0.2 }, 'fast speed sport motion'],
  ['Hot Streaks', 'streaks', { color1: '#ff4800', color2: '#ffd000', duration: 0.6, angle: 180, soft: 0.2 }, 'fast speed sport fire'],
  ['Light Flash', 'flash', { color1: '#fff3d6', color2: '#ffb870', soft: 0.9, duration: 0.8, amount: 0.8 }, 'light leak glow bright'],
  ['Camera Flash', 'flash', { color1: '#ffffff', color2: '#eef4ff', soft: 1, duration: 0.5, amount: 1 }, 'light photo bright'],
  ['Chevron Push', 'chevron', { color1: '#1f7a8c', color2: '#e1e5f2', angle: 0 }, 'arrow direction corporate'],
  ['Arrow Up', 'chevron', { color1: '#fb5607', color2: '#ffbe0b', angle: 90, scale: 1.5 }, 'arrow direction bold'],
  ['Liquid Wave', 'wave', { color1: '#0077b6', color2: '#90e0ef', angle: 90 }, 'water liquid summer'],
  ['Syrup', 'wave', { color1: '#7f2ccb', color2: '#ff8fab', angle: 270, scale: 0.7, duration: 1.2 }, 'liquid fun'],
  ['Diamond Grid', 'diamonds', { color1: '#0b132b', color2: '#5bc0be', angle: 45 }, 'pattern geometric'],
  ['Gold Diamonds', 'diamonds', { color1: '#c9a227', color2: '#fff3b0', angle: 0, scale: 0.6 }, 'pattern luxury geometric'],
  ['Hypno Spiral', 'spiral', { color1: '#101010', color2: '#f25f5c', duration: 1.2 }, 'retro swirl fun'],
  ['Vortex', 'spiral', { color1: '#240046', color2: '#c77dff', soft: 0.4, scale: 1.8 }, 'swirl dream'],
  ['Ripped Paper', 'paper-rip', { color1: '#e5d7b8', color2: '#fef8e7', angle: 12, amount: 0.65, soft: 0.09, duration: 0.95 }, 'paper tear scrapbook collage tactile'],
  ['Prismatic Sweep', 'prism-sweep', { color1: '#683bdf', color2: '#7de8e6', angle: 28, soft: 0.45, amount: 0.7 }, 'lens prism cinematic light iridescent'],
  ['Aperture Blades', 'aperture-blade', { color1: '#111820', color2: '#869cb5', amount: 0.48, soft: 0.12, duration: 0.8 }, 'camera aperture lens optical shutter'],
  ['Frost Bloom', 'frost-growth', { color1: '#b7d7e9', color2: '#f5ffff', amount: 0.72, soft: 0.25, duration: 1.4 }, 'ice crystal winter organic'],
  ['Silk Fold', 'silk-fold', { color1: '#2c183d', color2: '#e3b4c6', amount: 0.72, soft: 0.3, duration: 1.25, angle: 100 }, 'fashion silk curtain organic luxury'],
  ['Photographic Splice', 'film-splice', { color1: '#101114', color2: '#ffcb82', angle: 90, amount: 0.8, duration: 0.85, soft: 0.12 }, 'analog film reel cinema vintage'],
  ['Ocean Foam', 'foam-front', { color1: '#116a82', color2: '#e5ffeb', angle: 5, amount: 0.75, soft: 0.32, duration: 1.4 }, 'water surfing foamy ripple summer'],

  ['Defocus Veil', 'defocus-veil', { color1: '#e6e5f4', color2: '#ab90af', angle: 45, soft: 0.9, amount: 0.72, duration: 0.85 }, 'blur optical lens focus glow fade'],
  ['Radial Rush', 'radial-rush', { color1: '#111d30', color2: '#8ff4ff', scale: 1.4, soft: 0.27, amount: 0.75, duration: 0.64 }, 'zoom style radial speed whip cinematic mask'],

];

const OVERLAYS: Row[] = [
  ['Fine Grain', 'grain', { amount: 0.35, scale: 0.8 }, 'film texture analog cinematic'],
  ['Heavy Grain', 'grain', { amount: 0.85, scale: 1.7 }, 'film texture analog 16mm'],
  ['Dust and Hair', 'dust', { color1: '#ffffff', color2: '#101010', amount: 0.55 }, 'film texture vintage old'],
  ['Old Projector', 'dust', { color1: '#fff4dc', color2: '#1a0f08', amount: 1, scale: 1.7 }, 'film texture vintage old'],
  ['Film Scratches', 'scratches', { color1: '#f5f0e6', amount: 0.7 }, 'film vintage old damage'],
  ['Amber Leak', 'leak', { color1: '#ff9a3c', color2: '#ff3d2e', angle: 20, amount: 0.8 }, 'light leak warm vintage film'],
  ['Rose Leak', 'leak', { color1: '#ff6fa3', color2: '#8a5bff', angle: 200, amount: 0.75 }, 'light leak dream film'],
  ['Teal Leak', 'leak', { color1: '#3ce0d2', color2: '#2b6cff', angle: 90, amount: 0.6 }, 'light leak cool film'],
  ['Warm Bokeh', 'bokeh', { color1: '#ffc36b', color2: '#ff7a45', soft: 0.35, amount: 0.8 }, 'lights blur night wedding'],
  ['City Bokeh', 'bokeh', { color1: '#58c7ff', color2: '#ff5fa8', soft: 0.2, amount: 0.8, scale: 1.4 }, 'lights blur night'],
  ['Light Snow', 'snow', { color1: '#ffffff', amount: 0.5, soft: 0.6 }, 'weather winter christmas'],
  ['Heavy Snow', 'snow', { color1: '#f3f8ff', amount: 1, soft: 0.8, scale: 1.6 }, 'weather winter storm'],
  ['Drizzle', 'rain', { color1: '#dbe9f4', amount: 0.4, angle: 6 }, 'weather water'],
  ['Downpour', 'rain', { color1: '#e6f1ff', amount: 1, angle: 16, scale: 1.4 }, 'weather water storm'],
  ['Embers', 'embers', { color1: '#ffb45c', color2: '#ff4d1a', amount: 0.7 }, 'fire sparks warm'],
  ['Fairy Dust', 'embers', { color1: '#fff2b0', color2: '#a0e8ff', amount: 0.9, scale: 0.8 }, 'magic sparks dream'],
  ['Party Confetti', 'confetti', { color1: '#ff4d6d', color2: '#ffd60a', amount: 1 }, 'celebrate birthday fun'],
  ['Gold Confetti', 'confetti', { color1: '#e6b325', color2: '#fff0b3', amount: 0.7, scale: 0.8 }, 'celebrate award luxury'],
  ['VHS Tracking', 'tape', { color1: '#ff3b6b', color2: '#25c4ff', amount: 0.75 }, 'retro 80s 90s tape analog'],
  ['Worn Tape', 'tape', { color1: '#ffa24c', color2: '#5c6cff', amount: 1, speed: 2 }, 'retro 80s 90s analog'],
  ['Monitor Lines', 'screen', { color1: '#9fd3ff', amount: 0.6 }, 'crt retro tech screen'],
  ['Security Camera', 'screen', { color1: '#b7ffcf', amount: 0.95, scale: 1.7 }, 'crt cctv screen'],
  ['Soft Vignette', 'vignette', { color1: '#000000', soft: 0.7, amount: 0.65 }, 'dark edges cinematic frame'],
  ['Cinema Bars', 'bars', { color1: '#000000', amount: 1, scale: 2.39 }, 'letterbox widescreen cinematic frame'],
  ['Square Crop', 'bars', { color1: '#ffffff', amount: 1, scale: 1 }, 'frame border social'],
  ['Viewfinder', 'finder', { color1: '#ffffff', color2: '#ff2d2d', amount: 0.9 }, 'camera rec record frame'],
  ['Blue Streak Flare', 'flare', { color1: '#6bb7ff', color2: '#b58cff', amount: 0.85 }, 'lens anamorphic light cinematic'],
  ['Golden Flare', 'flare', { color1: '#ffd08a', color2: '#ff8f5a', amount: 0.85, scale: 1.4 }, 'lens sun light warm'],
  ['Ground Fog', 'fog', { color1: '#eef1f5', color2: '#aeb7c4', soft: 1, amount: 0.75 }, 'mist weather mood'],
  ['Full Haze', 'fog', { color1: '#f7efe2', color2: '#d7c8b0', soft: 0, amount: 0.5, scale: 0.7 }, 'mist smoke atmosphere'],
  ['Star Glints', 'sparkle', { color1: '#ffffff', color2: '#ffe08a', amount: 0.7 }, 'twinkle magic beauty'],
  ['Super 8 Frame', 'gate', { color1: '#050505', color2: '#d98a4a', amount: 0.8 }, 'film border vintage frame'],
  ['Window Light', 'rays', { color1: '#ffe9bd', color2: '#ffb45e', angle: 125, amount: 0.65 }, 'sun beams warm'],
  ['Speed Lines', 'lines', { color1: '#ffffff', amount: 0.75 }, 'anime manga action fast'],
  ['Northern Lights', 'aurora', { color1: '#62e8bd', color2: '#7865ff', amount: 0.64, scale: 1.1, soft: 0.72, angle: 12, duration: 6 }, 'nature aurora dreamy night glow'],
  ['Sunlit Caustics', 'caustics', { color1: '#c4f6ff', color2: '#e9e9a2', amount: 0.52, soft: 0.65, duration: 6 }, 'water pool underwater sunlight shimmer'],
  ['Glass Condensation', 'condensation', { color1: '#d9f9ff', color2: '#738da1', amount: 0.58, scale: 1.3, soft: 0.4, duration: 8 }, 'water droplets lens rain window'],
  ['Prism Reflections', 'prism-reflections', { color1: '#ffa15e', color2: '#a27aff', angle: 30, amount: 0.65, soft: 0.75, duration: 5 }, 'lens optical cinematic prism romantic'],
  ['Celebration Bursts', 'fireworks', { color1: '#ffc978', color2: '#9b8cff', amount: 0.8, duration: 6 }, 'celebration party sparks festive'],
  ['Floating Pollen', 'pollen', { color1: '#ffe9b0', color2: '#c7de95', amount: 0.65, scale: 1.1, soft: 0.6, duration: 7 }, 'nature spring sunlight particles dreamy'],
  ['Hologram Waves', 'holo-waves', { color1: '#5ce6fc', color2: '#ae8dff', amount: 0.65, scale: 1.1, soft: 0.45, duration: 4 }, 'tech hologram scanner interference digital'],

];

const LOOKS: Row[] = [
  ['Teal and Orange', '', { warmth: 0.1, contrast: 0.3, split: 0.75, shadows: '#0f6f80', highlights: '#ffb27a', saturation: 0.08 }, 'cinematic blockbuster film'],
  ['Golden Hour', '', { warmth: 0.5, exposure: 0.1, contrast: 0.15, split: 0.4, shadows: '#7a4a2a', highlights: '#ffd28a', saturation: 0.12 }, 'warm sunset travel'],
  ['Cold Morning', '', { warmth: -0.45, contrast: 0.12, split: 0.45, shadows: '#24456b', highlights: '#dff0ff', saturation: -0.15 }, 'cool blue winter'],
  ['Clean Commercial', '', { exposure: 0.12, contrast: 0.22, saturation: 0.1, warmth: 0.04 }, 'bright product neutral'],
  ['Matte Film', '', { fade: 0.75, contrast: 0.1, saturation: -0.15, split: 0.3, shadows: '#3b4a5a', highlights: '#f0dcb8' }, 'faded vintage soft'],
  ['Silver Screen', '', { saturation: -1, contrast: 0.35 }, 'black white mono noir'],
  ['High Noir', '', { saturation: -1, contrast: 0.95, exposure: -0.15 }, 'black white mono dark'],
  ['Faded Mono', '', { saturation: -1, fade: 0.9, contrast: -0.05 }, 'black white mono soft'],
  ['Bleach Pass', '', { saturation: -0.55, contrast: 0.7, warmth: -0.05 }, 'gritty war film'],
  ['Neon Night', '', { split: 1, shadows: '#3a1a8a', highlights: '#ff5fb0', saturation: 0.3, contrast: 0.3 }, 'cyber city purple pink'],
  ['Emerald City', '', { split: 0.8, shadows: '#0c5a3e', highlights: '#eaffb8', contrast: 0.25, tint: -0.25 }, 'green sci-fi'],
  ['Desert Heat', '', { warmth: 0.65, contrast: 0.35, saturation: -0.08, split: 0.35, shadows: '#5a3520', highlights: '#ffe0a0' }, 'warm dry western'],
  ['Pastel Pop', '', { exposure: 0.25, contrast: -0.2, saturation: 0.18, fade: 0.3, split: 0.3, shadows: '#8a7bc0', highlights: '#ffd6e0' }, 'soft beauty lifestyle'],
  ['Moody Forest', '', { exposure: -0.18, contrast: 0.25, saturation: -0.28, split: 0.5, shadows: '#1f3d35', highlights: '#d8c9a0' }, 'dark nature green'],
  ['Moonlight', '', { exposure: -0.3, warmth: -0.6, contrast: 0.25, saturation: -0.35, split: 0.5, shadows: '#142a5c', highlights: '#b8d0ff' }, 'night blue dark'],
  ['Vintage 70s', '', { warmth: 0.35, fade: 0.55, saturation: 0.05, tint: -0.12, split: 0.5, shadows: '#5b3a4a', highlights: '#ffe39a' }, 'retro film'],
  ['Cross Process', '', { split: 0.95, shadows: '#1a3f9a', highlights: '#e8ff70', contrast: 0.5, saturation: 0.22 }, 'retro experimental'],
  ['Rose Tint', '', { tint: 0.45, exposure: 0.08, split: 0.4, shadows: '#7a3a5c', highlights: '#ffd9e2' }, 'romantic wedding pink'],
  ['Deep Punch', '', { contrast: 0.6, saturation: 0.35 }, 'vivid sport bold'],
  ['Clear Sky', '', { warmth: -0.15, saturation: 0.25, contrast: 0.2, exposure: 0.08 }, 'vivid travel drone blue'],
  ['Coffee', '', { saturation: -0.5, warmth: 0.45, contrast: 0.15, split: 0.6, shadows: '#4a3020', highlights: '#f0d8b8' }, 'brown sepia cozy'],
  ['Flat Soft', '', { contrast: -0.45, saturation: -0.1, fade: 0.2 }, 'low contrast gentle'],
  ['Velvet Night', '', { exposure: -0.22, contrast: 0.48, saturation: -0.12, warmth: -0.18, split: 0.42, shadows: '#261b42', highlights: '#efc3ab' }, 'night violet editorial cinematic'],
  ['Silver Portrait', '', { exposure: 0.16, contrast: 0.22, saturation: -0.82, warmth: -0.1, fade: 0.1, split: 0.22, shadows: '#60758a', highlights: '#fff2de' }, 'portrait monochrome silver editorial'],
  ['Honey Kitchen', '', { exposure: 0.12, contrast: 0.12, saturation: 0.2, warmth: 0.38, split: 0.18, shadows: '#765139', highlights: '#ffe0a6' }, 'food warm honey golden'],
  ['Coastal Linen', '', { exposure: 0.2, contrast: -0.2, saturation: -0.16, warmth: 0.12, fade: 0.2, split: 0.3, shadows: '#7497a0', highlights: '#fff2d6' }, 'travel beach linen soft lifestyle'],
  ['Neon Afterhours', '', { exposure: -0.13, contrast: 0.46, saturation: 0.28, tint: 0.12, split: 0.42, shadows: '#233f81', highlights: '#fdbcc0' }, 'night city neon nightlife cyber'],
  ['Autumn Copper', '', { exposure: -0.05, contrast: 0.3, saturation: -0.16, warmth: 0.4, split: 0.42, shadows: '#4d3023', highlights: '#ffcd91' }, 'season forest autumn film brown'],
  ['Morning Porcelain', '', { exposure: 0.26, contrast: -0.22, saturation: -0.14, tint: 0.06, fade: 0.13, split: 0.25, shadows: '#9daab2', highlights: '#f6f2eb' }, 'beauty clean editorial soft bright'],
  ['Chrome Industrial', '', { exposure: -0.08, contrast: 0.42, saturation: -0.48, warmth: -0.28, fade: 0.03, split: 0.38, shadows: '#243c45', highlights: '#d6e5e9' }, 'product metallic industrial desaturated'],

];

const SOUNDS: Row[] = [
  ['Soft Whoosh', 'whoosh', { duration: 0.9, tone: 0.25 }, 'transition air swipe'],
  ['Bright Whoosh', 'whoosh', { duration: 0.6, tone: 0.75, pitch: 4 }, 'transition air fast'],
  ['Long Pass', 'whoosh', { duration: 2, tone: 0.35, pitch: -5 }, 'transition air slow'],
  ['Quick Swish', 'swish', { duration: 0.28, tone: 0.5 }, 'swipe fast text'],
  ['Deep Impact', 'impact', { duration: 2, tone: 0.25 }, 'hit boom trailer cinematic'],
  ['Punch Hit', 'impact', { duration: 0.8, tone: 0.8, pitch: 5 }, 'hit boom action'],
  ['Sub Drop', 'sub', { duration: 1.8 }, 'bass boom low'],
  ['Tension Riser', 'riser', { duration: 4, tone: 0.5 }, 'build suspense trailer'],
  ['Short Riser', 'riser', { duration: 1.5, tone: 0.75, pitch: 5 }, 'build suspense'],
  ['Power Down', 'downer', { duration: 1.4, tone: 0.5 }, 'fail fall off'],
  ['UI Click', 'click', { duration: 0.12, tone: 0.5 }, 'button interface tap'],
  ['Key Press', 'key', { duration: 0.22, tone: 0.4 }, 'typing keyboard'],
  ['Bubble Pop', 'pop', { duration: 0.2 }, 'cute text appear'],
  ['Low Pop', 'pop', { duration: 0.26, pitch: -9 }, 'text appear'],
  ['Bell Ding', 'ding', { duration: 1.6, tone: 0.5 }, 'correct idea bell'],
  ['Two Note Chime', 'chime', { duration: 1.2, tone: 0.4 }, 'notification message'],
  ['Wrong Buzz', 'buzz', { duration: 0.65, tone: 0.35 }, 'error no fail'],
  ['Data Glitch', 'glitch', { duration: 0.7, tone: 0.6 }, 'digital error tech'],
  ['Camera Shutter', 'shutter', { duration: 0.35, tone: 0.5 }, 'photo click'],
  ['Laser', 'laser', { duration: 0.5, tone: 0.6 }, 'game sci-fi'],
  ['Coin', 'coin', { duration: 0.7, tone: 0.3 }, 'game money retro'],
  ['Heartbeat', 'heartbeat', { duration: 3.8 }, 'suspense tension'],
  ['Clock Tick', 'clock', { duration: 4, tone: 0.5 }, 'time suspense countdown'],
  ['Rain Bed', 'rain', { duration: 8, tone: 0.45 }, 'ambience weather background'],
  ['Wind Bed', 'wind', { duration: 8, tone: 0.35 }, 'ambience weather background'],
  ['Vinyl Crackle', 'vinyl', { duration: 8, tone: 0.5, level: 0.5 }, 'ambience retro lofi record'],
  ['Electric Hum', 'hum', { duration: 6, tone: 0.5, level: 0.6 }, 'ambience room machine'],
  ['Fabric Sweep', 'fabric-sweep', { duration: 0.66, tone: 0.42 }, 'cloth fabric swipe soft transition'],
  ['Metal Latch', 'metal-latch', { duration: 0.48, tone: 0.68 }, 'metal mechanical clack lock'],
  ['Air Release', 'air-release', { duration: 1.1, tone: 0.45 }, 'steam hiss air pressure'],
  ['Finger Snap', 'finger-snap', { duration: 0.19, tone: 0.72 }, 'snap click tactile'],
  ['Glass Tap', 'glass-tap', { duration: 0.68, tone: 0.7 }, 'glass tap brittle contact'],
  ['Reel Advance', 'reel-advance', { duration: 0.96, tone: 0.48 }, 'film mechanical reel winding'],
  ['Paper Crumple', 'paper-crumple', { duration: 1.3, tone: 0.48 }, 'paper crinkle tactile collage'],
  ['Water Droplet', 'water-drop', { duration: 0.42, tone: 0.53 }, 'water drop splash liquid'],

];

const TITLES: Row[] = [
  ['Name Bar', 'name-bar', { line1: 'Amara Bello', line2: 'Documentary filmmaker' }, 'lower third interview'],
  ['Name Blocks', 'name-blocks', { line1: 'Jonas Reyes', line2: 'Head coach', color2: '#ffd23f' }, 'lower third interview sport'],
  ['Night Name', 'name-blocks', { line1: 'Mina Park', line2: 'Producer', color1: '#14161c', color2: '#7c5cff' }, 'lower third music'],
  ['Underline Title', 'underline', { line1: 'The Long Way Home', line2: 'A film in three parts' }, 'opening center'],
  ['Word by Word', 'word-pop', { line1: 'STOP SCROLLING', line2: 'WATCH THIS', color2: '#ffd60a' }, 'hook captions kinetic short'],
  ['Green Hook', 'word-pop', { line1: 'THREE MISTAKES', line2: 'YOU MAKE DAILY', color2: '#3dff9a' }, 'hook captions kinetic short'],
  ['Typewriter', 'typewriter', { line1: 'It started with a single email.', line2: '', font: 'Consolas' }, 'typing story text'],
  ['Outline Fill', 'outline-fill', { line1: 'BERLIN', color2: '#ffffff' }, 'location bold big'],
  ['Color Fill', 'outline-fill', { line1: 'ROUND TWO', color2: '#ff5d3a' }, 'bold big sport'],
  ['Split Slide', 'split', { line1: 'BEHIND THE SCENES', color2: '#8ec5ff' }, 'bold opening'],
  ['Jitter Title', 'jitter', { line1: 'NO SIGNAL', color2: '#ff2a6d' }, 'glitch digital tech'],
  ['Point Callout', 'callout', { line1: 'Titanium frame', line2: '42 grams lighter', color2: '#ffd23f' }, 'product label arrow tech'],
  ['Chapter Card', 'chapter', { line1: 'Finding the location', line2: '02', color2: '#ff8a5c' }, 'section number documentary'],
  ['Pull Quote', 'quote', { line1: 'We shot the whole thing before sunrise.', line2: 'Lena Fischer, director', color2: '#ffd23f' }, 'testimonial text'],
  ['Phone Notification', 'notification', { line1: 'Mum', line2: 'Did you eat today?', color2: '#34c759' }, 'message social story'],
  ['Ring Countdown', 'countdown', { line1: '', line2: '', duration: 5, color2: '#ff5d3a' }, 'timer number'],
  ['Social Handle', 'handle', { line1: '@yourname', line2: '@', color2: '#ff3d7f' }, 'follow subscribe social'],
  ['Count Up', 'counter', { line1: '10,000+', line2: 'orders shipped', color2: '#8ec5ff' }, 'number statistic business'],
  ['Progress Bar', 'progress', { line1: '', line2: '', duration: 10, color2: '#ff5d3a' }, 'timer retention short'],
  ['Editorial Strap', 'editorial-strap', { line1: 'THE WEEKEND ISSUE', line2: 'CITY GUIDE  /  VOL. 08', color1: '#f5f0e2', color2: '#26384b', font: 'Georgia' }, 'magazine fashion editorial headline'],
  ['Marker Highlight', 'marker-highlight', { line1: 'Make it count.', line2: 'Small steps, real progress', color1: '#151923', color2: '#eaff6a', font: 'Trebuchet MS' }, 'marker emphasis tutorial social text'],
  ['Location Stamp', 'location-stamp', { line1: 'ZARAGOZA', line2: 'SPAIN  /  41.65° N', color1: '#fff9ee', color2: '#f49d72' }, 'travel location timestamp documentary'],
  ['Marquee Neon', 'marquee-neon', { line1: 'AFTER HOURS', line2: 'THE NIGHT STARTS HERE', color1: '#fff2f7', color2: '#fa73ba', font: 'Arial Black' }, 'neon night event urban title'],
  ['News Bulletin', 'news-bulletin', { line1: 'City lights return', line2: 'UPDATE   •   18:30', color1: '#f7f8fa', color2: '#c42a46' }, 'news broadcast lower third'],
  ['Postcard Label', 'postcard-label', { line1: 'Hello, summer', line2: 'A little trip away', color1: '#30383a', color2: '#e9dfc6', font: 'Georgia' }, 'scrapbook travel postcard nostalgia'],
  ['Stacked Manifesto', 'stacked-manifesto', { line1: 'BUILT FOR MORE', line2: 'CREATE WITHOUT LIMITS', color1: '#f8f5ed', color2: '#a7e9d4', font: 'Arial Black' }, 'bold motion graphics opening creator'],
  ['Cinema Credit', 'cinema-credit', { line1: 'A quiet moment', line2: 'A SHORT FILM BY THE STUDIO', color1: '#f5f0dd', color2: '#d3a26b', font: 'Georgia' }, 'film opening credit elegant cinematic'],

];

/** Settings each program actually uses, so no control in the panel does nothing. */
const NO_ANGLE = new Set(['ink', 'iris', 'glitch', 'spiral']);
const NO_SCALE = new Set(['slab', 'iris', 'clock', 'flash']);
const NO_SECOND_COLOR = new Set(['scratches', 'snow', 'rain', 'vignette', 'bars', 'lines', 'screen']);
const ONE_LINE = new Set(['typewriter', 'outline-fill', 'split', 'jitter']);
const NO_LINES = new Set(['countdown', 'progress']);
const FLAT_SOUND = new Set(['sub', 'pop', 'heartbeat']);
const PERCENT = (key: string, label: string): ParamDef => range(key, label, 0, 1);

export const FONTS = ['Segoe UI', 'Bahnschrift', 'Arial Black', 'Georgia', 'Impact', 'Consolas', 'Trebuchet MS', 'Verdana'] as const;

function make(kind: EffectKind, rows: Row[], shape: (engine: string, defaults: Params) => { params: ParamDef[]; base: Params; poster: number }): Effect[] {
  return rows.map(([name, engine, defaults, tags]) => {
    const { params, base, poster } = shape(engine, defaults);
    const all: Params = { ...base, ...defaults };
    return {
      id: `${kind}/${slug(name)}`,
      name,
      kind,
      engine: engine || 'grade',
      tags: tags.split(' '),
      params,
      defaults: Object.fromEntries(params.map((param) => [param.key, all[param.key] ?? ''])),
      poster,
    };
  });
}

const OVERLAY_PARAMS: Record<string, ParamDef[]> = {
  grain: [PERCENT('amount', 'Strength'), range('scale', 'Grain size', 0.6, 3)],
  dust: [PERCENT('amount', 'Amount'), range('scale', 'Size', 0.5, 3)],
  scratches: [PERCENT('amount', 'Amount'), range('scale', 'Width', 0.5, 3)],
  leak: [PERCENT('amount', 'Brightness'), range('scale', 'Spread', 0.5, 2), range('angle', 'Side', 0, 360, 1, '°')],
  bokeh: [PERCENT('amount', 'Brightness'), range('scale', 'Size', 0.4, 2.5), PERCENT('soft', 'Blur')],
  snow: [PERCENT('amount', 'Amount'), range('scale', 'Flake size', 0.5, 3), PERCENT('soft', 'Blur')],
  rain: [PERCENT('amount', 'Amount'), range('scale', 'Length', 0.4, 2.5), range('angle', 'Slant', -40, 40, 1, '°')],
  embers: [PERCENT('amount', 'Amount'), range('scale', 'Size', 0.5, 3)],
  confetti: [PERCENT('amount', 'Amount'), range('scale', 'Size', 0.5, 2.5)],
  tape: [PERCENT('amount', 'Damage')],
  screen: [PERCENT('amount', 'Strength'), range('scale', 'Line size', 0.5, 2.5)],
  vignette: [PERCENT('amount', 'Strength'), range('scale', 'Reach', 0.7, 1.6), PERCENT('soft', 'Softness')],
  bars: [PERCENT('amount', 'Opacity'), range('scale', 'Picture ratio', 0.5, 2.8, 0.01, ':1')],
  finder: [PERCENT('amount', 'Opacity'), range('scale', 'Line weight', 0.6, 3)],
  flare: [PERCENT('amount', 'Brightness'), range('scale', 'Size', 0.5, 2.5)],
  fog: [PERCENT('amount', 'Density'), range('scale', 'Detail', 0.4, 2.5), PERCENT('soft', 'Keep to the ground'), range('angle', 'Wind', 0, 360, 1, '°')],
  sparkle: [PERCENT('amount', 'Amount'), range('scale', 'Size', 0.5, 2.5)],
  gate: [PERCENT('amount', 'Wobble'), range('scale', 'Border', 0.3, 3)],
  rays: [PERCENT('amount', 'Brightness'), range('scale', 'Detail', 0.5, 2), range('angle', 'From', 0, 360, 1, '°')],
  lines: [PERCENT('amount', 'Amount'), range('scale', 'Detail', 0.5, 2)],
  aurora: [PERCENT('amount', 'Brightness'), range('scale', 'Ribbon width', 0.5, 2), PERCENT('soft', 'Softness'), range('angle', 'Direction', 0, 360, 1, '°')],
  caustics: [PERCENT('amount', 'Brightness'), range('scale', 'Ripple scale', 0.5, 2.5), PERCENT('soft', 'Softness')],
  condensation: [PERCENT('amount', 'Density'), range('scale', 'Droplet size', 0.5, 2), PERCENT('soft', 'Softness')],
  'prism-reflections': [PERCENT('amount', 'Brightness'), range('scale', 'Spread', 0.5, 2), PERCENT('soft', 'Blur'), range('angle', 'Angle', 0, 360, 1, '°')],
  fireworks: [PERCENT('amount', 'Brightness'), range('scale', 'Burst size', 0.5, 2), PERCENT('soft', 'Glow')],
  pollen: [PERCENT('amount', 'Density'), range('scale', 'Particle size', 0.5, 2), PERCENT('soft', 'Blur')],
  'holo-waves': [PERCENT('amount', 'Brightness'), range('scale', 'Wave frequency', 0.5, 2), PERCENT('soft', 'Softness')],

};
const STILL_OVERLAYS = new Set(['grain', 'dust', 'scratches', 'bars', 'gate', 'lines']);

export const EFFECTS: readonly Effect[] = [
  ...make('transitions', TRANSITIONS, (engine) => ({
    params: [
      color('color1', 'Main color'),
      color('color2', 'Edge color'),
      range('duration', 'Length', 0.4, 3, 0.05, 's'),
      PERCENT('soft', 'Softness'),
      PERCENT('amount', 'Edge width'),
      ...(NO_SCALE.has(engine) ? [] : [range('scale', 'Detail', 0.3, 3)]),
      ...(NO_ANGLE.has(engine) ? [] : [range('angle', 'Direction', 0, 360, 1, '°')]),
      range('seed', 'Variation', 1, 50, 1),
    ],
    base: { duration: 1, soft: 0.05, amount: 0.5, scale: 1, angle: 0, seed: 1 },
    poster: 0.3,
  })),
  ...make('overlays', OVERLAYS, (engine) => ({
    params: [
      ...(engine === 'grain' ? [] : [color('color1', NO_SECOND_COLOR.has(engine) ? 'Color' : 'Main color')]),
      ...(engine === 'grain' || NO_SECOND_COLOR.has(engine) ? [] : [color('color2', 'Second color')]),
      ...(OVERLAY_PARAMS[engine] ?? []),
      range('duration', 'Loop length', 1, 12, 0.5, 's'),
      ...(STILL_OVERLAYS.has(engine) ? [] : [range('speed', 'Speed', 1, 6, 1, '×')]),
      range('seed', 'Variation', 1, 50, 1),
    ],
    base: { duration: 4, speed: 1, soft: 0.5, amount: 0.7, scale: 1, angle: 0, seed: 1 },
    poster: 0.37,
  })),
  ...make('looks', LOOKS, () => ({
    params: [
      PERCENT('strength', 'Strength'),
      range('exposure', 'Brightness', -1, 1),
      range('contrast', 'Contrast', -1, 1),
      range('saturation', 'Color', -1, 1),
      range('warmth', 'Warmth', -1, 1),
      range('tint', 'Green to pink', -1, 1),
      PERCENT('fade', 'Fade blacks'),
      color('shadows', 'Shadow color'),
      color('highlights', 'Highlight color'),
      PERCENT('split', 'Shadow and highlight mix'),
    ],
    base: { strength: 1, exposure: 0, contrast: 0, saturation: 0, warmth: 0, tint: 0, fade: 0, shadows: '#808080', highlights: '#808080', split: 0 },
    poster: 0,
  })),
  ...make('sounds', SOUNDS, (engine) => ({
    params: [
      range('duration', isLoopingSound(engine) ? 'Loop length' : 'Length', isLoopingSound(engine) ? 2 : 0.05, isLoopingSound(engine) ? 20 : 8, isLoopingSound(engine) ? 0.5 : 0.01, 's'),
      range('pitch', 'Pitch', -24, 24, 1, ' st'),
      ...(FLAT_SOUND.has(engine) ? [] : [PERCENT('tone', 'Brightness')]),
      PERCENT('level', 'Volume'),
      range('seed', 'Variation', 1, 50, 1),
    ],
    base: { duration: 1, pitch: 0, tone: 0.5, level: 1, seed: 1 },
    poster: 0,
  })),
  ...make('titles', TITLES, (engine) => ({
    params: [
      ...(NO_LINES.has(engine) ? [] : [{ key: 'line1', label: ONE_LINE.has(engine) ? 'Text' : 'First line', type: 'text' } as ParamDef]),
      ...(NO_LINES.has(engine) || ONE_LINE.has(engine) ? [] : [{ key: 'line2', label: 'Second line', type: 'text' } as ParamDef]),
      ...(engine === 'progress' ? [] : [{ key: 'font', label: 'Font', type: 'choice', options: FONTS } as ParamDef]),
      color('color1', 'Main color'),
      color('color2', 'Accent color'),
      range('duration', 'Length', 1, 15, 0.5, 's'),
      range('scale', 'Size', 0.4, 2),
    ],
    base: { font: 'Bahnschrift', color1: '#ffffff', color2: '#8ec5ff', duration: 4, scale: 1, line1: '', line2: '' },
    poster: 0.5,
  })),
];

/** The latest original recipe pack, with stable IDs for the New shelf. */
export const NEW_EFFECT_IDS: ReadonlySet<string> = new Set([
  'transitions/ripped-paper',
  'transitions/prismatic-sweep',
  'transitions/aperture-blades',
  'transitions/frost-bloom',
  'transitions/silk-fold',
  'transitions/photographic-splice',
  'transitions/ocean-foam',
  'transitions/defocus-veil',
  'transitions/radial-rush',
  'overlays/northern-lights',
  'overlays/sunlit-caustics',
  'overlays/glass-condensation',
  'overlays/prism-reflections',
  'overlays/celebration-bursts',
  'overlays/floating-pollen',
  'overlays/hologram-waves',
  'looks/velvet-night',
  'looks/silver-portrait',
  'looks/honey-kitchen',
  'looks/coastal-linen',
  'looks/neon-afterhours',
  'looks/autumn-copper',
  'looks/morning-porcelain',
  'looks/chrome-industrial',
  'sounds/fabric-sweep',
  'sounds/metal-latch',
  'sounds/air-release',
  'sounds/finger-snap',
  'sounds/glass-tap',
  'sounds/reel-advance',
  'sounds/paper-crumple',
  'sounds/water-droplet',
  'titles/editorial-strap',
  'titles/marker-highlight',
  'titles/location-stamp',
  'titles/marquee-neon',
  'titles/news-bulletin',
  'titles/postcard-label',
  'titles/stacked-manifesto',
  'titles/cinema-credit',
]);

export const effectById = (id: string): Effect | undefined => EFFECTS.find((effect) => effect.id === id);

/** Every word has to match somewhere: name, tag or kind. */
export function searchEffects(effects: readonly Effect[], query: string): Effect[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return effects.filter((effect) => {
    const text = `${effect.name} ${effect.tags.join(' ')} ${effect.kind}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
