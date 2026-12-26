import { app, ipcMain, nativeImage, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { EffectApplyRequest, EffectClipRequest, EffectFileRequest } from '@shared/ipc';
import { EffectFiles, type ClipSource } from './effectFiles';
import { logger } from './log';
import { enginePaths } from './setup';

function ffmpegPath(): string {
  const installed = join(enginePaths().ffmpegBin, 'ffmpeg.exe');
  return existsSync(installed) ? installed : 'ffmpeg';
}

/** Handles making, dragging and showing effect files for the Effects screen. */
export function installEffects(): void {
  const root = process.env.CLIPPER_EFFECTS_DIR?.trim() || join(app.getPath('videos'), 'CLIPEX Effects');
  const files = new EffectFiles(root, ffmpegPath);
  const fallbackIcon = nativeImage.createFromBuffer(
    // A plain 32x32 tile, so a drag always has something to show.
    nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 0xc0), { width: 32, height: 32 }).toPNG(),
  );

  ipcMain.handle('effects:write', (_event, request: EffectFileRequest, bytes: Uint8Array) => files.write(request, bytes));
  ipcMain.handle('effects:begin', (_event, request: EffectClipRequest) => files.begin(request));
  ipcMain.handle('effects:frame', (_event, job: string, bytes: Uint8Array) => files.frame(job, bytes));
  ipcMain.handle('effects:finish', (_event, job: string) => files.finish(job));
  ipcMain.handle('effects:cancel', (_event, job: string) => files.cancel(job));
  ipcMain.handle('effects:apply', (_event, request: EffectApplyRequest, name: string, source: ClipSource) => files.apply(request, name, source));
  ipcMain.handle('effects:cancel-apply', () => files.cancelApply());
  ipcMain.handle('effects:reveal', (_event, path: string) => shell.showItemInFolder(files.owned(path)));
  ipcMain.on('effects:drag', (event, path: string, picture: string) => {
    try {
      const icon = typeof picture === 'string' && picture.startsWith('data:image/png;base64,') && picture.length < 200_000
        ? nativeImage.createFromDataURL(picture)
        : fallbackIcon;
      event.sender.startDrag({ file: files.owned(path), icon: icon.isEmpty() ? fallbackIcon : icon });
    } catch (error) {
      logger.error('effect drag failed', error);
      event.sender.send('app:notice', { kind: 'error', message: error instanceof Error ? error.message : 'Could not drag that effect' });
    }
  });
  app.on('before-quit', () => void files.cancelAll());
}
