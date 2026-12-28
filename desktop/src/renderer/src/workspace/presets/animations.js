// Original clip/layer animations. Extra catalog lives in lib/studio-presets.
import { ANIMATION_PRESETS } from '../../lib/studio-presets/animations.js';

export { ANIMATION_PRESETS };

export const ANIMATION_BY_ID = Object.fromEntries(ANIMATION_PRESETS.map((a) => [a.id, a]));

export const animationCats = (() => {
  const map = { In: [], Out: [], Combo: [] };
  for (const item of ANIMATION_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();

export const animationIns = ['None', ...ANIMATION_PRESETS.filter((a) => a.cat === 'In' && a.id !== 'None').map((a) => a.id)];
export const animationOuts = ['None', ...ANIMATION_PRESETS.filter((a) => a.cat === 'Out').map((a) => a.id)];
export const animationCombos = ['None', ...ANIMATION_PRESETS.filter((a) => a.cat === 'Combo').map((a) => a.id)];
