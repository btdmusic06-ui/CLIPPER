// Original mask and frame presets.
import { MASK_PRESETS } from '../../lib/studio-presets/masks.js';

export { MASK_PRESETS };
export const MASK_BY_ID = Object.fromEntries(MASK_PRESETS.map((m) => [m.id, m]));
export const maskCats = (() => {
  const map = { All: MASK_PRESETS.map((m) => m.id) };
  for (const item of MASK_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();
