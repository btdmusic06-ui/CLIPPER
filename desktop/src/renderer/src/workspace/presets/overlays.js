// Original procedural overlays and backgrounds.
import { OVERLAY_PRESETS } from '../../lib/studio-presets/overlays.js';

export { OVERLAY_PRESETS };
export const OVERLAY_BY_ID = Object.fromEntries(OVERLAY_PRESETS.map((o) => [o.id, o]));
export const overlayCats = (() => {
  const map = { All: OVERLAY_PRESETS.map((o) => o.id) };
  for (const item of OVERLAY_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();
