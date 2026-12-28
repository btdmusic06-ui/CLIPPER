// Original visual effects with intensity and speed support.
// Preserves all legacy effect names. Extra engines live in lib/studio-presets.

import { EFFECT_EXTRAS } from '../../lib/studio-presets/effects.extra.js';
import { EFFECT_WAVE2 } from '../../lib/studio-presets/effects.wave2.js';

const EFFECT_BASE = [
  // --- Color & Optics ---
  { id: 'Chromatic', cat: 'Color & Optics', trending: true, thumbCss: 'hue-rotate(55deg) contrast(1.18)', speed: true },
  { id: 'Prism Split', cat: 'Color & Optics', trending: true, thumbCss: 'saturate(1.5) hue-rotate(-30deg)', speed: true },
  { id: 'Bloom', cat: 'Color & Optics', trending: true, thumbCss: 'brightness(1.32) saturate(1.25)', speed: false },
  { id: 'Vignette', cat: 'Color & Optics', trending: true, thumbCss: 'contrast(1.38) brightness(0.86)', speed: false },
  { id: 'Blur', cat: 'Color & Optics', trending: true, thumbCss: 'blur(2.5px)', speed: false },
  { id: 'Tilt Shift', cat: 'Color & Optics', thumbCss: 'contrast(1.15) saturate(1.2)', speed: false },
  { id: 'Radial Blur', cat: 'Color & Optics', thumbCss: 'blur(1.4px) contrast(1.15)', speed: false },
  { id: 'Sharpen', cat: 'Color & Optics', thumbCss: 'contrast(1.35) saturate(1.1)', speed: false },
  { id: 'Posterize', cat: 'Color & Optics', thumbCss: 'contrast(1.65) saturate(1.55)', speed: false },
  { id: 'Halftone', cat: 'Color & Optics', thumbCss: 'contrast(1.45) grayscale(0.35)', speed: false },
  { id: 'Solarize', cat: 'Color & Optics', thumbCss: 'invert(0.75) hue-rotate(150deg) contrast(1.3)', speed: false },
  { id: 'Invert', cat: 'Color & Optics', thumbCss: 'invert(1)', speed: false },
  { id: 'B&W', cat: 'Color & Optics', thumbCss: 'grayscale(1) contrast(1.15)', speed: false },
  { id: 'Duotone Cyan', cat: 'Color & Optics', thumbCss: 'grayscale(1) sepia(0.7) hue-rotate(155deg) saturate(2)', speed: false },
  { id: 'Duotone Sunset', cat: 'Color & Optics', thumbCss: 'grayscale(1) sepia(0.8) hue-rotate(-25deg) saturate(2.2)', speed: false },
  { id: 'Color Flash', cat: 'Color & Optics', thumbCss: 'saturate(2) hue-rotate(90deg)', speed: true },
  { id: 'Exposure Pulse', cat: 'Color & Optics', thumbCss: 'brightness(1.42) contrast(1.1)', speed: true },

  // --- Retro & Film ---
  { id: 'VHS', cat: 'Retro & Film', trending: true, thumbCss: 'sepia(0.32) saturate(0.75) contrast(1.16)', speed: true },
  { id: 'CRT Scanlines', cat: 'Retro & Film', trending: true, thumbCss: 'contrast(1.24) saturate(0.85)', speed: true },
  { id: 'Film Grain', cat: 'Retro & Film', trending: true, thumbCss: 'contrast(1.1) sepia(0.14)', speed: true },
  { id: 'Vintage Dust', cat: 'Retro & Film', thumbCss: 'sepia(0.42) contrast(0.95)', speed: true },
  { id: 'Film Flicker', cat: 'Retro & Film', thumbCss: 'sepia(0.22) brightness(1.12)', speed: true },
  { id: 'Sepia Pulse', cat: 'Retro & Film', thumbCss: 'sepia(0.72) contrast(1.06)', speed: true },
  { id: 'Camcorder HUD', cat: 'Retro & Film', trending: true, thumbCss: 'contrast(1.15) saturate(0.9)', speed: true },
  { id: 'Super 8 Gate', cat: 'Retro & Film', thumbCss: 'sepia(0.35) contrast(1.18)', speed: true },
  { id: 'Pixelate', cat: 'Retro & Film', thumbCss: 'contrast(1.5)', speed: false },

  // --- Motion & Zoom ---
  { id: 'Shake', cat: 'Motion & Zoom', trending: true, thumbCss: 'blur(0.8px) contrast(1.12)', speed: true },
  { id: 'Pulse', cat: 'Motion & Zoom', trending: true, thumbCss: 'contrast(1.26)', speed: true },
  { id: 'Ken Burns', cat: 'Motion & Zoom', thumbCss: 'contrast(1.08) saturate(1.1)', speed: true },
  { id: 'Beat Bounce', cat: 'Motion & Zoom', thumbCss: 'contrast(1.22) brightness(1.08)', speed: true },
  { id: 'Handheld', cat: 'Motion & Zoom', thumbCss: 'contrast(1.05)', speed: true },
  { id: 'Zoom Punch', cat: 'Motion & Zoom', thumbCss: 'contrast(1.2) saturate(1.15)', speed: true },

  // --- Light & Glow ---
  { id: 'Dream', cat: 'Light & Glow', trending: true, thumbCss: 'brightness(1.26) saturate(1.3)', speed: false },
  { id: 'Soft glow', cat: 'Light & Glow', trending: true, thumbCss: 'brightness(1.36) blur(0.6px)', speed: false },
  { id: 'Flash', cat: 'Light & Glow', thumbCss: 'brightness(1.65)', speed: true },
  { id: 'Strobe', cat: 'Light & Glow', thumbCss: 'brightness(1.8) contrast(1.3)', speed: true },
  { id: 'Light Leak', cat: 'Light & Glow', trending: true, thumbCss: 'sepia(0.35) saturate(1.55) brightness(1.12)', speed: true },
  { id: 'Lens Flare', cat: 'Light & Glow', thumbCss: 'brightness(1.22) contrast(1.12)', speed: true },

  // --- Atmosphere & Particles ---
  { id: 'Bokeh', cat: 'Atmosphere & Particles', trending: true, thumbCss: 'brightness(1.14) saturate(1.2)', speed: true },
  { id: 'Rain', cat: 'Atmosphere & Particles', thumbCss: 'saturate(0.78) brightness(0.92)', speed: true },
  { id: 'Snow', cat: 'Atmosphere & Particles', thumbCss: 'brightness(1.08) saturate(0.85)', speed: true },
  { id: 'Confetti', cat: 'Atmosphere & Particles', thumbCss: 'saturate(1.4) brightness(1.05)', speed: true },
  { id: 'Sparkles', cat: 'Atmosphere & Particles', trending: true, thumbCss: 'brightness(1.18) saturate(1.2)', speed: true },
  { id: 'Embers', cat: 'Atmosphere & Particles', thumbCss: 'contrast(1.18) sepia(0.24)', speed: true },

  // --- Frame & Split ---
  { id: 'Cinema Bars', cat: 'Frame & Split', trending: true, thumbCss: 'contrast(1.18)', speed: false },
  { id: 'Mirror X', cat: 'Frame & Split', thumbCss: 'contrast(1.1)', speed: false },
  { id: 'Kaleidoscope', cat: 'Frame & Split', thumbCss: 'saturate(1.3) contrast(1.15)', speed: true },
  { id: 'Split Echo', cat: 'Frame & Split', thumbCss: 'contrast(1.15) saturate(1.2)', speed: true },
  { id: 'Camera Frame', cat: 'Frame & Split', thumbCss: 'contrast(1.12)', speed: false },
];

export const EFFECT_PRESETS = [...EFFECT_BASE, ...EFFECT_EXTRAS, ...EFFECT_WAVE2];

export const EFFECT_BY_ID = Object.fromEntries(EFFECT_PRESETS.map((e) => [e.id, e]));

export const effectCats = (() => {
  const map = {
    Trending: EFFECT_PRESETS.filter((e) => e.trending).map((e) => e.id),
    Retro: EFFECT_PRESETS.filter((e) => e.retro || e.cat === 'Retro' || e.cat === 'Retro & Film').map((e) => e.id),
    'Color & Optics': [],
    'Retro & Film': [],
    'Motion & Zoom': [],
    'Light & Glow': [],
    'Atmosphere & Particles': [],
    'Frame & Split': [],
  };
  for (const e of EFFECT_PRESETS) {
    if (!map[e.cat]) map[e.cat] = [];
    if (!map[e.cat].includes(e.id)) map[e.cat].push(e.id);
  }
  return map;
})();
