import { effectsBridge } from '../effects/exporter';
import { outputSize, type OutputSpec } from '../effects/types';
import { JetCanyon } from './jetCanyon';
import { sceneFrames, sceneKey, type SceneSettings } from './settings';

export interface RenderOptions {
  settings: SceneSettings;
  output: OutputSpec;
  signal: AbortSignal;
  onProgress: (share: number) => void;
}

/** Renders the scene to an MP4, or returns the one already made from these exact settings. */
export async function renderScene({ settings, output, signal, onProgress }: RenderOptions): Promise<string> {
  const bridge = effectsBridge();
  if (!bridge) throw new Error('Open CLIPEX for Windows to save 3D scenes.');
  const { width, height } = outputSize(output);
  const frames = sceneFrames(settings.duration, output.fps);
  const started = await bridge.begin({ name: 'Jet canyon', kind: 'scenes', hash: sceneKey(settings, output), format: 'mp4', width, height, fps: output.fps, frames });
  if ('path' in started) return started.path;
  let scene: JetCanyon | null = null;
  try {
    scene = new JetCanyon(settings);
    scene.resize(width, height);
    scene.reset();
    for (let frame = 0; frame < frames; frame += 1) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (frame) scene.advance(1 / output.fps);
      await bridge.frame(started.job, scene.pixels());
      onProgress((frame + 1) / frames);
    }
    return await bridge.finish(started.job);
  } catch (error) {
    await bridge.cancel(started.job).catch(() => undefined);
    throw error;
  } finally {
    scene?.dispose();
  }
}
