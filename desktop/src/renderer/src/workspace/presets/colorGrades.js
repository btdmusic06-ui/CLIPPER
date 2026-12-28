// Original one-click color grading presets.
import { COLOR_GRADE_PRESETS } from '../../lib/studio-presets/colorGrades.js';

export { COLOR_GRADE_PRESETS };
export const COLOR_GRADE_BY_ID = Object.fromEntries(COLOR_GRADE_PRESETS.map((g) => [g.id, g]));
export const colorGradeCats = (() => {
  const map = { All: COLOR_GRADE_PRESETS.map((g) => g.id) };
  for (const item of COLOR_GRADE_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();
