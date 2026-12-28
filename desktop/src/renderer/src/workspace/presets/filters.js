// Deterministic color-grading filter presets (+ Original) with intensity scaling (0–100%).
// Preserves all 14 legacy preset names. Extra looks live in lib/studio-presets.

import { FILTER_EXTRAS } from '../../lib/studio-presets/filters.extra.js';
import { FILTER_WAVE2 } from '../../lib/studio-presets/filters.wave2.js';

const FILTER_BASE = [
  // --- Legacy & Featured ---
  { id: 'Original', cat: 'Featured', p: {} },
  {
    id: 'Teal night',
    cat: 'Cinematic',
    featured: true,
    p: { contrast: 1.13, saturate: 1.28, hueRotate: -10, tint: ['#0d3b46', 0.14, 'soft-light'] },
  },
  {
    id: 'Warm film',
    cat: 'Film & Analog',
    featured: true,
    p: { sepia: 0.32, contrast: 1.07, saturate: 1.3, tint: ['#f2a65a', 0.08, 'soft-light'] },
  },
  {
    id: 'Dusk',
    cat: 'Cinematic',
    featured: true,
    p: { hueRotate: -23, brightness: 0.93, saturate: 1.33, tint: ['#4b245c', 0.14, 'overlay'] },
  },
  {
    id: 'Noir',
    cat: 'B&W',
    featured: true,
    p: { grayscale: 1, contrast: 1.6, brightness: 0.85, vignette: 0.36 },
  },
  {
    id: 'City pop',
    cat: 'Vivid & Social',
    featured: true,
    p: { contrast: 1.12, saturate: 1.65, hueRotate: -14, tint: ['#ff4fa3', 0.1, 'screen'] },
  },
  {
    id: 'Vintage',
    cat: 'Film & Analog',
    featured: true,
    p: { sepia: 0.55, contrast: 0.92, brightness: 1.08, fade: 0.14 },
  },
  {
    id: 'Ocean',
    cat: 'Mood & Season',
    featured: true,
    p: { hueRotate: 15, saturate: 1.36, contrast: 0.97, tint: ['#1a759f', 0.12, 'soft-light'] },
  },
  {
    id: 'Fade',
    cat: 'Film & Analog',
    featured: true,
    p: { contrast: 0.72, brightness: 1.14, saturate: 0.8, fade: 0.22 },
  },
  {
    id: 'Golden',
    cat: 'Vivid & Social',
    featured: true,
    p: { sepia: 0.42, saturate: 1.72, brightness: 1.07, tint: ['#ffbe3b', 0.12, 'soft-light'] },
  },
  {
    id: 'Clean',
    cat: 'Portrait & Beauty',
    featured: true,
    p: { contrast: 1.04, brightness: 1.1, saturate: 0.92 },
  },
  {
    id: 'Chrome',
    cat: 'Film & Analog',
    p: { grayscale: 0.45, contrast: 1.3, saturate: 1.4 },
  },
  {
    id: 'B&W',
    cat: 'B&W',
    p: { grayscale: 1, contrast: 1.18 },
  },
  {
    id: 'Soft gray',
    cat: 'B&W',
    p: { grayscale: 1, brightness: 1.18, contrast: 0.82, fade: 0.12 },
  },
  {
    id: 'Candy',
    cat: 'Vivid & Social',
    p: { hueRotate: -42, saturate: 1.78, brightness: 1.04, tint: ['#ff85d0', 0.11, 'soft-light'] },
  },

  // --- Cinematic (10 total) ---
  {
    id: 'Teal & Orange',
    cat: 'Cinematic',
    featured: true,
    p: {
      contrast: 1.18,
      saturate: 1.24,
      hueRotate: -6,
      split: ['#0e4b5a', '#ff8c42', 0.18],
    },
  },
  {
    id: 'Blockbuster',
    cat: 'Cinematic',
    p: { contrast: 1.24, saturate: 1.18, brightness: 0.96, split: ['#102a43', '#e07a3f', 0.2], vignette: 0.24 },
  },
  {
    id: 'Bleach Bypass',
    cat: 'Cinematic',
    p: { contrast: 1.38, saturate: 0.56, brightness: 0.95, tint: ['#7b8a97', 0.12, 'overlay'] },
  },
  {
    id: 'Moody Matte',
    cat: 'Cinematic',
    p: { contrast: 0.92, brightness: 0.94, saturate: 0.82, fade: 0.18, tint: ['#22303c', 0.16, 'soft-light'] },
  },
  {
    id: 'Dramatic Dusk',
    cat: 'Cinematic',
    p: { contrast: 1.26, brightness: 0.88, saturate: 1.2, split: ['#1b1f4b', '#d95d39', 0.22], vignette: 0.3 },
  },
  {
    id: 'Anamorphic Cool',
    cat: 'Cinematic',
    p: { contrast: 1.16, saturate: 1.08, hueRotate: 12, tint: ['#1f6feb', 0.14, 'soft-light'], vignette: 0.2 },
  },
  {
    id: 'Midnight Thriller',
    cat: 'Cinematic',
    p: { contrast: 1.32, brightness: 0.84, saturate: 0.78, tint: ['#0a2540', 0.24, 'multiply'], vignette: 0.35 },
  },
  {
    id: 'Cinema Warm',
    cat: 'Cinematic',
    p: { contrast: 1.12, sepia: 0.22, saturate: 1.16, tint: ['#d4843e', 0.1, 'soft-light'], vignette: 0.18 },
  },

  // --- Film & Analog (10 total) ---
  {
    id: 'Gold 200',
    cat: 'Film & Analog',
    featured: true,
    p: { sepia: 0.24, contrast: 1.08, saturate: 1.24, brightness: 1.04, tint: ['#f6bd60', 0.12, 'soft-light'] },
  },
  {
    id: 'Lush 400',
    cat: 'Film & Analog',
    p: { contrast: 1.06, saturate: 1.18, hueRotate: 8, tint: ['#2d6a4f', 0.13, 'soft-light'], fade: 0.08 },
  },
  {
    id: 'Faded 70s',
    cat: 'Film & Analog',
    p: { sepia: 0.44, contrast: 0.86, brightness: 1.08, saturate: 0.9, fade: 0.2, tint: ['#e9c46a', 0.12, 'screen'] },
  },
  {
    id: 'Polaroid Cream',
    cat: 'Film & Analog',
    p: { sepia: 0.2, contrast: 0.94, brightness: 1.1, saturate: 0.95, fade: 0.16, tint: ['#fff1d0', 0.14, 'soft-light'] },
  },
  {
    id: 'Sepia Archive',
    cat: 'Film & Analog',
    p: { sepia: 0.82, contrast: 1.08, brightness: 0.96, vignette: 0.28 },
  },
  {
    id: 'Cross Process',
    cat: 'Film & Analog',
    p: { contrast: 1.24, saturate: 1.32, hueRotate: -16, split: ['#0f4c5c', '#e36414', 0.22] },
  },
  {
    id: 'Vintage Cyan',
    cat: 'Film & Analog',
    p: { contrast: 0.96, saturate: 0.92, hueRotate: 14, fade: 0.14, tint: ['#48bfe3', 0.15, 'soft-light'] },
  },
  {
    id: 'Portra Soft',
    cat: 'Film & Analog',
    p: { contrast: 0.97, brightness: 1.06, saturate: 1.08, sepia: 0.12, tint: ['#f7d9c4', 0.1, 'soft-light'] },
  },

  // --- Portrait & Beauty (8 total) ---
  {
    id: 'Soft Glow',
    cat: 'Portrait & Beauty',
    featured: true,
    p: { brightness: 1.08, contrast: 0.96, saturate: 1.06, tint: ['#ffd6ba', 0.12, 'screen'] },
  },
  {
    id: 'Warm Skin',
    cat: 'Portrait & Beauty',
    p: { sepia: 0.16, brightness: 1.05, saturate: 1.12, contrast: 1.03, tint: ['#f4a261', 0.08, 'soft-light'] },
  },
  {
    id: 'Clean Studio',
    cat: 'Portrait & Beauty',
    p: { brightness: 1.07, contrast: 1.09, saturate: 0.96 },
  },
  {
    id: 'Airy Pastel',
    cat: 'Portrait & Beauty',
    p: { brightness: 1.13, contrast: 0.88, saturate: 0.9, fade: 0.14, tint: ['#f9dcc4', 0.12, 'screen'] },
  },
  {
    id: 'Bronze Tan',
    cat: 'Portrait & Beauty',
    p: { sepia: 0.28, contrast: 1.1, saturate: 1.22, brightness: 0.98, tint: ['#b5651d', 0.12, 'soft-light'] },
  },
  {
    id: 'Rose Blush',
    cat: 'Portrait & Beauty',
    p: { brightness: 1.06, contrast: 1.02, saturate: 1.08, tint: ['#ff8fa3', 0.11, 'soft-light'] },
  },
  {
    id: 'Pearl Bright',
    cat: 'Portrait & Beauty',
    p: { brightness: 1.14, contrast: 1.04, saturate: 0.88, tint: ['#e0fbfc', 0.09, 'screen'] },
  },

  // --- B&W (8 total) ---
  {
    id: 'Silver Gelatin',
    cat: 'B&W',
    p: { grayscale: 1, contrast: 1.32, brightness: 1.04, vignette: 0.18 },
  },
  {
    id: 'High Contrast B&W',
    cat: 'B&W',
    p: { grayscale: 1, contrast: 1.72, brightness: 0.94 },
  },
  {
    id: 'Matte Charcoal',
    cat: 'B&W',
    p: { grayscale: 1, contrast: 0.94, brightness: 0.96, fade: 0.22 },
  },
  {
    id: 'Newspaper',
    cat: 'B&W',
    p: { grayscale: 1, sepia: 0.16, contrast: 1.44, brightness: 1.02 },
  },
  {
    id: 'Selenium',
    cat: 'B&W',
    p: { grayscale: 1, contrast: 1.26, brightness: 0.96, tint: ['#3c2f4d', 0.18, 'soft-light'] },
  },

  // --- Vivid & Social (10 total) ---
  {
    id: 'Social Pop',
    cat: 'Vivid & Social',
    featured: true,
    p: { contrast: 1.16, saturate: 1.42, brightness: 1.04 },
  },
  {
    id: 'Summer Sun',
    cat: 'Vivid & Social',
    p: { brightness: 1.1, saturate: 1.38, sepia: 0.18, tint: ['#ffd166', 0.12, 'soft-light'] },
  },
  {
    id: 'Golden Hour',
    cat: 'Vivid & Social',
    p: { brightness: 1.06, contrast: 1.08, saturate: 1.34, sepia: 0.26, tint: ['#f77f00', 0.14, 'soft-light'] },
  },
  {
    id: 'Tropical',
    cat: 'Vivid & Social',
    p: { contrast: 1.1, saturate: 1.54, hueRotate: 8, brightness: 1.05, tint: ['#06d6a0', 0.1, 'soft-light'] },
  },
  {
    id: 'Neon Night',
    cat: 'Vivid & Social',
    p: { contrast: 1.28, saturate: 1.62, hueRotate: -18, split: ['#14213d', '#ff007f', 0.22] },
  },
  {
    id: 'Cyberpunk',
    cat: 'Vivid & Social',
    p: { contrast: 1.32, saturate: 1.72, hueRotate: -26, split: ['#00b4d8', '#ff2a85', 0.24] },
  },
  {
    id: 'Vaporwave',
    cat: 'Vivid & Social',
    p: { contrast: 1.08, saturate: 1.48, hueRotate: -34, split: ['#48bfe3', '#ff70a6', 0.24], fade: 0.1 },
  },
  {
    id: 'Crisp HDR',
    cat: 'Vivid & Social',
    p: { contrast: 1.3, saturate: 1.34, brightness: 1.03 },
  },

  // --- Mood & Season (7 total) ---
  {
    id: 'Nordic Cool',
    cat: 'Mood & Season',
    p: { contrast: 1.08, saturate: 0.78, hueRotate: 12, brightness: 1.02, tint: ['#a8dadc', 0.14, 'soft-light'] },
  },
  {
    id: 'Autumn Amber',
    cat: 'Mood & Season',
    p: { contrast: 1.14, saturate: 1.26, sepia: 0.3, tint: ['#bc4749', 0.14, 'soft-light'] },
  },
  {
    id: 'Emerald Forest',
    cat: 'Mood & Season',
    p: { contrast: 1.14, saturate: 1.16, hueRotate: 14, tint: ['#1b4332', 0.18, 'soft-light'] },
  },
  {
    id: 'Twilight Purple',
    cat: 'Mood & Season',
    p: { contrast: 1.14, saturate: 1.2, hueRotate: -24, tint: ['#5a189a', 0.18, 'soft-light'] },
  },
  {
    id: 'Desert Sand',
    cat: 'Mood & Season',
    p: { sepia: 0.38, contrast: 1.08, saturate: 1.12, brightness: 1.04, tint: ['#ddb892', 0.14, 'soft-light'] },
  },
  {
    id: 'Rainy Blue',
    cat: 'Mood & Season',
    p: { contrast: 1.08, saturate: 0.72, brightness: 0.94, tint: ['#264653', 0.2, 'soft-light'] },
  },
];

export const FILTER_PRESETS = [...FILTER_BASE, ...FILTER_EXTRAS, ...FILTER_WAVE2];

export const FILTER_BY_ID = Object.fromEntries(FILTER_PRESETS.map((f) => [f.id, f]));

const lerp = (a, b, k) => a + (b - a) * k;

/**
 * Build deterministic CSS filter string for a preset scaled by intensity (0..100).
 */
export function filterCss(id, intensity = 100) {
  const preset = FILTER_BY_ID[id];
  if (!preset || id === 'Original') return 'none';
  const k = Math.max(0, Math.min(1, Number(intensity ?? 100) / 100));
  if (k <= 0.001) return 'none';
  const p = preset.p;
  const parts = [];
  if (p.grayscale) parts.push('grayscale(' + (p.grayscale * k).toFixed(3) + ')');
  if (p.sepia) parts.push('sepia(' + (p.sepia * k).toFixed(3) + ')');
  if (p.contrast !== undefined) parts.push('contrast(' + lerp(1, p.contrast, k).toFixed(3) + ')');
  if (p.brightness !== undefined) parts.push('brightness(' + lerp(1, p.brightness, k).toFixed(3) + ')');
  if (p.saturate !== undefined) parts.push('saturate(' + lerp(1, p.saturate, k).toFixed(3) + ')');
  if (p.hueRotate) parts.push('hue-rotate(' + (p.hueRotate * k).toFixed(1) + 'deg)');
  return parts.join(' ') || 'none';
}

/**
 * Draw deterministic canvas tint / split-tone / matte-fade / vignette overlays for a filter preset.
 */
export function drawFilterOverlay(ctx, w, h, id, intensity = 100) {
  const preset = FILTER_BY_ID[id];
  if (!preset || id === 'Original') return;
  const k = Math.max(0, Math.min(1, Number(intensity ?? 100) / 100));
  if (k <= 0.001) return;
  const p = preset.p;
  if (p.tint) {
    const [color, alpha, mode] = p.tint;
    ctx.save();
    ctx.globalCompositeOperation = mode || 'soft-light';
    ctx.globalAlpha = alpha * k;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (p.split) {
    const [shadowColor, hiColor, alpha] = p.split;
    ctx.save();
    const grad = ctx.createLinearGradient(0, h, w, 0);
    grad.addColorStop(0, shadowColor);
    grad.addColorStop(1, hiColor);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = alpha * k;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (p.fade) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighten';
    ctx.globalAlpha = p.fade * k;
    ctx.fillStyle = '#242228';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (p.vignette) {
    ctx.save();
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,' + (p.vignette * k).toFixed(3) + ')');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

export const lookups = Object.fromEntries(FILTER_PRESETS.map((f) => [f.id, filterCss(f.id, 100)]));

export const filterCats = (() => {
  const map = {
    Featured: FILTER_PRESETS.filter((f) => f.featured).map((f) => f.id),
    Cinematic: [],
    'Film & Analog': [],
    'Portrait & Beauty': [],
    'B&W': [],
    'Vivid & Social': [],
    'Mood & Season': [],
    Retro: [],
    'Food & Product': [],
  };
  for (const f of FILTER_PRESETS) {
    if (f.id === 'Original') continue;
    if (!map[f.cat]) map[f.cat] = [];
    map[f.cat].push(f.id);
  }
  return map;
})();
