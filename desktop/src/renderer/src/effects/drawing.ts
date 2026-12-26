import { useEffect, useState } from 'react';
import { EffectRenderer, frameCount } from './render';
import { makeSound, type Sound } from './sounds';
import { num, settingsHash, type Effect, type Params } from './types';

/** One renderer for as long as the component is on screen, replaced if the graphics card resets. */
export function useRenderer(): { renderer: EffectRenderer | null; problem: string } {
  const [renderer, setRenderer] = useState<EffectRenderer | null>(null);
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    let made: EffectRenderer;
    try {
      made = new EffectRenderer();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Previews are not available on this PC.');
      return undefined;
    }
    const lost = (): void => {
      if (live) window.setTimeout(() => live && setRound((value) => value + 1), 500);
    };
    made.canvas.addEventListener('webglcontextlost', lost);
    setRenderer(made);
    return () => {
      live = false;
      made.canvas.removeEventListener('webglcontextlost', lost);
      made.dispose();
      setRenderer(null);
    };
  }, [round]);
  return { renderer, problem };
}

/** Position in a looping preview. Transitions and titles pause briefly between plays. */
export function previewTime(effect: Effect, params: Params, seconds: number): { t: number; frame: number; frames: number } {
  const duration = num(params, 'duration', 1);
  const frames = frameCount(params, 30);
  const rest = effect.kind === 'overlays' ? 0 : 0.7;
  const at = seconds % (duration + rest);
  const t = Math.min(1, at / duration);
  return { t, frame: Math.min(frames - 1, Math.floor(t * frames)), frames };
}

/** A few recent sounds, so moving a slider or hovering does not make the same one twice. */
const sounds = new Map<string, Sound>();
export function soundFor(effect: Effect, params: Params): Sound {
  const key = settingsHash([effect.engine, params]);
  let sound = sounds.get(key);
  if (!sound) {
    sound = makeSound(effect.engine, params);
    sounds.set(key, sound);
    if (sounds.size > 6) sounds.delete(sounds.keys().next().value!);
  }
  return sound;
}

export function drawWave(canvas: HTMLCanvasElement, sound: Sound, color: string, played = 1): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  const { width, height } = canvas;
  c.clearRect(0, 0, width, height);
  c.fillStyle = color;
  const step = 5;
  const bars = Math.floor(width / step);
  const each = sound.left.length / bars;
  for (let i = 0; i < bars; i += 1) {
    let peak = 0;
    for (let at = Math.floor(i * each); at < (i + 1) * each; at += 3) peak = Math.max(peak, Math.abs(sound.left[at] ?? 0), Math.abs(sound.right[at] ?? 0));
    const h = Math.max(2, peak * height * 0.86);
    c.globalAlpha = i / bars <= played ? 1 : 0.3;
    c.fillRect(i * step, (height - h) / 2, step - 2, h);
  }
  c.globalAlpha = 1;
}
