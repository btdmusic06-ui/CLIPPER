// Original procedural sound-effect catalog and WAV helpers.
import { AUDIO_SFX_PRESETS } from '../../lib/studio-presets/audioSfx.js';
import { makeSound, wavFile } from '../../effects/sounds';

export { AUDIO_SFX_PRESETS };
export const AUDIO_SFX_BY_ID = Object.fromEntries(AUDIO_SFX_PRESETS.map((s) => [s.id, s]));
export const audioSfxCats = (() => {
  const map = { All: AUDIO_SFX_PRESETS.map((s) => s.id) };
  for (const item of AUDIO_SFX_PRESETS) {
    if (!map[item.cat]) map[item.cat] = [];
    map[item.cat].push(item.id);
  }
  return map;
})();

const cache = new Map();

export function sfxWavFile(id) {
  const preset = AUDIO_SFX_BY_ID[id];
  if (!preset) throw new Error('Unknown sound preset');
  if (!cache.has(id)) {
    const bytes = wavFile(makeSound(preset.engine, preset.params));
    cache.set(id, new File([bytes], preset.name + '.wav', { type: 'audio/wav' }));
  }
  return cache.get(id);
}

export function sfxObjectUrl(id) {
  return URL.createObjectURL(sfxWavFile(id));
}
