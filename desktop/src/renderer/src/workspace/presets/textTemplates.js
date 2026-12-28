// Original multi-element text lockups.
import { TEXT_TEMPLATE_PRESETS } from '../../lib/studio-presets/textTemplates.js';

export { TEXT_TEMPLATE_PRESETS };
export const TEXT_TEMPLATE_BY_ID = Object.fromEntries(TEXT_TEMPLATE_PRESETS.map((t) => [t.id, t]));
export const textTemplateCats = (() => {
  const map = { All: TEXT_TEMPLATE_PRESETS.map((t) => t.id) };
  for (const item of TEXT_TEMPLATE_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();
