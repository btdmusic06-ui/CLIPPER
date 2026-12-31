import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function syncWorkspaceAssets() {
  const desktop = fileURLToPath(new URL('../', import.meta.url));
  const source = resolve(desktop, '../web/public');
  const target = resolve(desktop, 'src/renderer/public');
  const media = resolve(target, 'media');
  const brand = resolve(target, 'brand');
  mkdirSync(media, { recursive: true });
  mkdirSync(brand, { recursive: true });
  copyFileSync(resolve(source, 'workspace.css'), resolve(target, 'workspace.css'));
  cpSync(resolve(source, 'media/workspace'), resolve(media, 'workspace'), { recursive: true });
  // Keep Desktop Studio brand icons synced with the approved purple split-X assets in web/public/brand.
  const brandAssets = [
    'apple-touch-icon.png',
    'clipper-lockup.png',
    'clipper-mark.png',
    'clipper-stacked.png',
    'favicon-16.png',
    'favicon-32.png',
    'favicon.ico',
    'icon-192.png',
    'icon-512.png',
  ];
  for (const name of brandAssets) copyFileSync(resolve(source, 'brand', name), resolve(brand, name));
  // Clean only the two retired built-in assets from previous renderer build output.
  for (const retired of ['neon-hours.mp3', 'tokyo-rain.mp3']) rmSync(resolve(media, 'workspace', retired), { force: true });
  const samples = ['feat-broll','creator-vertical','feat-cooking','sol-advertiser','sol-real-estate','clipper-v2','feat-podcast-duo','sol-livestream'];
  for (const id of samples) for (const suffix of ['.mp4','-poster.jpg'])
    copyFileSync(resolve(source, 'media', id+suffix), resolve(media, id+suffix));
}
syncWorkspaceAssets();
