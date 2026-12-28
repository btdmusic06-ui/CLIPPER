// Original clip-to-clip transitions. Extra engines live in lib/studio-presets.
// Preserves all legacy transition names for full draft compatibility.

import { TRANSITION_EXTRAS } from '../../lib/studio-presets/transitions.extra.js';
import { TRANSITION_WAVE2 } from '../../lib/studio-presets/transitions.wave2.js';

const TRANSITION_BASE = [
  // --- Basic & Fade ---
  { id: 'Dissolve', cat: 'Basic & Fade', trending: true, cls: 'dissolve' },
  { id: 'Fade black', cat: 'Basic & Fade', trending: true, cls: 'fade-black' },
  { id: 'Fade white', cat: 'Basic & Fade', trending: true, cls: 'fade-white' },
  { id: 'Dip Sepia', cat: 'Basic & Fade', cls: 'fade-black' },
  { id: 'Luma Fade', cat: 'Basic & Fade', cls: 'dissolve' },

  // --- Light & Flash ---
  { id: 'Flash', cat: 'Light & Flash', trending: true, cls: 'flash' },
  { id: 'Light leak', cat: 'Light & Flash', trending: true, cls: 'light-leak' },
  { id: 'Additive Burn', cat: 'Light & Flash', trending: true, cls: 'flash' },
  { id: 'Lens Flash', cat: 'Light & Flash', cls: 'fade-white' },
  { id: 'Neon Flash', cat: 'Light & Flash', cls: 'glitch' },

  // --- Slide & Push ---
  { id: 'Slide left', cat: 'Slide & Push', trending: true, cls: 'slide-left' },
  { id: 'Slide right', cat: 'Slide & Push', cls: 'slide-left' },
  { id: 'Slide up', cat: 'Slide & Push', trending: true, cls: 'slide-up' },
  { id: 'Slide down', cat: 'Slide & Push', cls: 'slide-up' },
  { id: 'Push', cat: 'Slide & Push', trending: true, cls: 'push' },
  { id: 'Push right', cat: 'Slide & Push', cls: 'push' },
  { id: 'Push up', cat: 'Slide & Push', cls: 'slide-up' },
  { id: 'Push down', cat: 'Slide & Push', cls: 'slide-up' },

  // --- Wipe & Shape ---
  { id: 'Wipe', cat: 'Wipe & Shape', trending: true, cls: 'wipe' },
  { id: 'Wipe right', cat: 'Wipe & Shape', cls: 'wipe' },
  { id: 'Wipe up', cat: 'Wipe & Shape', cls: 'slide-up' },
  { id: 'Wipe down', cat: 'Wipe & Shape', cls: 'slide-up' },
  { id: 'Diagonal Wipe', cat: 'Wipe & Shape', trending: true, cls: 'wipe' },
  { id: 'Barn Door H', cat: 'Wipe & Shape', cls: 'wipe' },
  { id: 'Barn Door V', cat: 'Wipe & Shape', cls: 'slide-up' },
  { id: 'Circle', cat: 'Wipe & Shape', trending: true, cls: 'circle' },
  { id: 'Iris Close', cat: 'Wipe & Shape', cls: 'circle' },
  { id: 'Diamond Wipe', cat: 'Wipe & Shape', trending: true, cls: 'circle' },
  { id: 'Clock Sweep', cat: 'Wipe & Shape', trending: true, cls: 'circle' },
  { id: 'Split Open', cat: 'Wipe & Shape', cls: 'wipe' },

  // --- Zoom & Spin ---
  { id: 'Zoom', cat: 'Zoom & Spin', trending: true, cls: 'zoom' },
  { id: 'Zoom out', cat: 'Zoom & Spin', cls: 'zoom' },
  { id: 'Zoom punch', cat: 'Zoom & Spin', trending: true, cls: 'zoom' },
  { id: 'Spin', cat: 'Zoom & Spin', trending: true, cls: 'zoom' },
  { id: 'Swirl', cat: 'Zoom & Spin', cls: 'zoom' },
  { id: 'Flip H', cat: 'Zoom & Spin', cls: 'push' },

  // --- Glitch & Retro ---
  { id: 'Glitch', cat: 'Glitch & Retro', trending: true, cls: 'glitch' },
  { id: 'RGB Split Cut', cat: 'Glitch & Retro', trending: true, cls: 'glitch' },
  { id: 'Shake', cat: 'Glitch & Retro', cls: 'shake' },
  { id: 'Pixelate', cat: 'Glitch & Retro', cls: 'glitch' },

  // --- Blur & Wave ---
  { id: 'Blur', cat: 'Blur & Wave', trending: true, cls: 'blur' },
  { id: 'Focus', cat: 'Blur & Wave', cls: 'focus' },
  { id: 'Whip Blur', cat: 'Blur & Wave', cls: 'blur' },
  { id: 'Ripple Wave', cat: 'Blur & Wave', cls: 'blur' },
];

export const TRANSITION_PRESETS = [...TRANSITION_BASE, ...TRANSITION_EXTRAS, ...TRANSITION_WAVE2];

export const TRANSITION_BY_ID = Object.fromEntries(TRANSITION_PRESETS.map((t) => [t.id, t]));

export const transitionCats = (() => {
  const map = {
    Trending: TRANSITION_PRESETS.filter((t) => t.trending).map((t) => t.id),
    Retro: TRANSITION_PRESETS.filter((t) => t.cat === 'Glitch & Retro' || t.retro).map((t) => t.id),
    'Basic & Fade': [],
    'Light & Flash': [],
    'Slide & Push': [],
    'Wipe & Shape': [],
    'Zoom & Spin': [],
    'Glitch & Retro': [],
    'Blur & Wave': [],
  };
  for (const t of TRANSITION_PRESETS) {
    if (!map[t.cat]) map[t.cat] = [];
    if (!map[t.cat].includes(t.id)) map[t.cat].push(t.id);
  }
  return map;
})();
