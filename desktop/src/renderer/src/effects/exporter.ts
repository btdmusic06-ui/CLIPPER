import type { EffectFormat, EffectsBridge } from '@shared/ipc';
import { cubeFile } from './looks';
import { EffectRenderer, frameCount, framePosition } from './render';
import { makeSound, wavFile } from './sounds';
import { outputSize, settingsHash, type Effect, type OutputSpec, type Params } from './types';

/** Raise this when a recipe changes how it draws, so older files are not reused for it. */
const RECIPE_VERSION = 1;

export const effectsBridge = (): EffectsBridge | undefined => window.clipper?.effects;
export const isRendered = (effect: Effect): boolean => effect.kind !== 'looks' && effect.kind !== 'sounds';

export function fileKey(effect: Effect, params: Params, output: OutputSpec): string {
  return settingsHash([RECIPE_VERSION, effect.kind, effect.engine, params, isRendered(effect) ? output : null]);
}

export interface MakeOptions {
  effect: Effect;
  params: Params;
  output: OutputSpec;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/** Makes the finished file, or returns the one already made from these exact settings. */
export async function makeEffectFile({ effect, params, output, signal, onProgress }: MakeOptions): Promise<string> {
  const bridge = effectsBridge();
  if (!bridge) throw new Error('Open CLIPEX for Windows to save effects.');
  const format: EffectFormat = effect.kind === 'looks' ? 'cube' : effect.kind === 'sounds' ? 'wav' : 'mov';
  const request = { name: effect.name, kind: effect.kind, hash: fileKey(effect, params, output), format };
  if (effect.kind === 'looks') return bridge.write(request, new TextEncoder().encode(cubeFile(effect.name, params)));
  if (effect.kind === 'sounds') return bridge.write(request, wavFile(makeSound(effect.engine, params)));

  const { width, height } = outputSize(output);
  const frames = frameCount(params, output.fps);
  const started = await bridge.begin({ ...request, width, height, fps: output.fps, frames });
  if ('path' in started) return started.path;
  let renderer: EffectRenderer | null = null;
  try {
    renderer = new EffectRenderer();
    for (let frame = 0; frame < frames; frame += 1) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const pixels = renderer.pixels({ effect, params, frame, frames, t: framePosition(effect, frame, frames) }, width, height);
      await bridge.frame(started.job, pixels);
      onProgress?.(frame + 1, frames);
    }
    return await bridge.finish(started.job);
  } catch (error) {
    await bridge.cancel(started.job).catch(() => undefined);
    throw error;
  } finally {
    renderer?.dispose();
  }
}

/** Electron wraps errors from the main process; people should only see the message. */
export function plainError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
