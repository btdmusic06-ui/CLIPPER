// Parameterized In / Out / Combo engines for clip and layer animation.
import { ANIMATION_BY_ID } from './animations.js';

const LEGACY_IN = {
  Fade: 'fade',
  Pop: 'pop',
  Rise: 'rise',
  Drop: 'drop',
  Slide: 'slideL',
  'Slide right': 'slideR',
  Spin: 'spin',
  Zoom: 'zoom',
  Blur: 'blur',
  Flip: 'flip',
  Wipe: 'wipe',
};

const LEGACY_COMBO = {
  'Push in': 'push',
  'Pull out': 'pull',
  'Pan left': 'panL',
  'Pan right': 'panR',
  'Drift up': 'driftU',
  'Drift down': 'driftD',
  Pulse: 'pulse',
  Sway: 'sway',
  Orbit: 'orbit',
  Breath: 'breath',
  Handheld: 'handheld',
  'Snap zoom': 'snap',
};

function specOf(name) {
  if (!name || name === 'None') return null;
  if (ANIMATION_BY_ID[name]) return ANIMATION_BY_ID[name];
  if (LEGACY_IN[name]) return { engine: LEGACY_IN[name], params: { amount: 1 } };
  if (LEGACY_COMBO[name]) return { engine: LEGACY_COMBO[name], params: { amount: 1 } };
  return { engine: 'fade', params: { amount: 1 } };
}

function applyInOut(engine, hidden, state, amount) {
  const a = amount ?? 1;
  state.opacity *= 1 - hidden;
  if (engine === 'fade') return;
  if (engine === 'pop') state.scale *= 0.55 + 0.45 * (1 - hidden) + 0.22 * Math.sin(Math.PI * (1 - hidden)) * a;
  if (engine === 'zoom') state.scale *= 1 + hidden * 0.4 * a;
  if (engine === 'rise') state.y += hidden * 15 * a;
  if (engine === 'drop') state.y -= hidden * 15 * a;
  if (engine === 'slideL' || engine === 'slide') state.x -= hidden * 30 * a;
  if (engine === 'slideR') state.x += hidden * 30 * a;
  if (engine === 'spin') state.rotate += 90 * hidden * a;
  if (engine === 'flip') state.rotate += 180 * hidden * a;
  if (engine === 'wipe') state.x -= hidden * 18 * a;
  if (engine === 'blur') state.blur += 10 * hidden * a;
  if (engine === 'bounce') {
    state.y += hidden * 18 * a;
    state.scale *= 1 - hidden * 0.12 * a;
  }
  if (engine === 'elastic') state.scale *= 1 - hidden * 0.35 * a + Math.sin((1 - hidden) * Math.PI) * 0.12 * a;
  if (engine === 'swing') state.rotate += Math.sin(hidden * Math.PI) * 18 * a;
  if (engine === 'shake') state.x += Math.sin(hidden * 28) * 8 * a;
  if (engine === 'stretch') state.scale *= 1 + hidden * 0.22 * a;
  if (engine === 'flash') state.opacity *= 0.35 + 0.65 * (1 - hidden);
  if (engine === 'iris') state.scale *= 0.2 + 0.8 * (1 - hidden);
}

function applyCombo(engine, u, state, amount) {
  const a = amount ?? 1;
  if (engine === 'push') state.scale *= 1 + u * 0.14 * a;
  if (engine === 'pull') state.scale *= 1 + (1 - u) * 0.14 * a;
  if (engine === 'panL' || engine === 'panR') {
    state.scale *= 1.22;
    state.x += (engine === 'panL' ? 1 : -1) * (0.5 - u) * 20 * a;
  }
  if (engine === 'driftU') {
    state.scale *= 1.16;
    state.y += (0.5 - u) * 14 * a;
  }
  if (engine === 'driftD') {
    state.scale *= 1.16;
    state.y += (u - 0.5) * 14 * a;
  }
  if (engine === 'pulse') state.scale *= 1 + 0.04 * (1 - Math.cos(4 * Math.PI * u)) * a;
  if (engine === 'sway') {
    state.scale *= 1.13;
    state.rotate += Math.sin(Math.PI * 2 * u) * 3 * a;
  }
  if (engine === 'orbit') {
    state.scale *= 1.12;
    state.x += Math.cos(Math.PI * 2 * u) * 8 * a;
    state.y += Math.sin(Math.PI * 2 * u) * 6 * a;
  }
  if (engine === 'breath') state.scale *= 1 + 0.05 * Math.sin(Math.PI * u) * a;
  if (engine === 'handheld') {
    state.scale *= 1.08;
    state.x += Math.sin(u * 18) * 1.6 * a;
    state.y += Math.cos(u * 13) * 1.4 * a;
    state.rotate += Math.sin(u * 9) * 1.2 * a;
  }
  if (engine === 'snap') state.scale *= 1 + Math.max(0, 1 - u * 3) * 0.18 * a;
  if (engine === 'float') {
    state.y += Math.sin(u * Math.PI * 2) * 6 * a;
    state.scale *= 1.04;
  }
  if (engine === 'rock') state.rotate += Math.sin(u * Math.PI * 2) * 5 * a;
  if (engine === 'drift') {
    state.x += Math.sin(u * Math.PI * 2) * 7 * a;
    state.y += Math.cos(u * Math.PI * 2) * 4 * a;
  }
  if (engine === 'throb') state.scale *= 1 + Math.abs(Math.sin(u * Math.PI * 4)) * 0.08 * a;
}

export function applyComboAnimation(name, u, state) {
  const spec = specOf(name);
  if (!spec) return;
  applyCombo(spec.engine, u, state, spec.params?.amount);
}

export function applyInOutAnimation(name, progress, state) {
  const spec = specOf(name);
  if (!spec) return;
  const hidden = 1 - Math.max(0, Math.min(1, progress));
  if (hidden <= 0) return;
  applyInOut(spec.engine, hidden, state, spec.params?.amount);
}

export function animationEngineCoverage() {
  return ANIMATION_BY_ID;
}
