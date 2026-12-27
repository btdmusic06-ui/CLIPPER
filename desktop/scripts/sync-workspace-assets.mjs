import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function syncWorkspaceAssets() {
  const desktop = fileURLToPath(new URL('../', import.meta.url));
  const source = resolve(desktop, '../web/public');
  const target = resolve(desktop, 'src/renderer/public');
  const media = resolve(target, 'media');
  mkdirSync(media, { recursive: true });
  copyFileSync(resolve(source, 'workspace.css'), resolve(target, 'workspace.css'));
  cpSync(resolve(source, 'media/workspace'), resolve(media, 'workspace'), { recursive: true });
  // Clean only the two retired built-in assets from previous renderer build output.
  for (const retired of ['neon-hours.mp3', 'tokyo-rain.mp3']) rmSync(resolve(media, 'workspace', retired), { force: true });
  const samples = ['feat-broll','creator-vertical','feat-cooking','sol-advertiser','sol-real-estate','clipper-v2','feat-podcast-duo','sol-livestream'];
  for (const id of samples) for (const suffix of ['.mp4','-poster.jpg'])
    copyFileSync(resolve(source, 'media', id+suffix), resolve(media, id+suffix));
}
syncWorkspaceAssets();
