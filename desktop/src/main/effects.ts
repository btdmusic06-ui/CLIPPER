import { app, ipcMain, nativeImage, shell, type IpcMainInvokeEvent } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { EffectApplyRequest, EffectClipRequest, EffectFileRequest } from '@shared/ipc';
import { EffectFiles, type ClipSource } from './effectFiles';
import { enginePaths } from './setup';

function ffmpegPath(): string {
  const installed = join(enginePaths().ffmpegBin, 'ffmpeg.exe');
  return existsSync(installed) ? installed : 'ffmpeg';
}

/** Handles making, dragging and showing effect files for the Effects screen. */
export function installEffects(requireSender: (event: IpcMainInvokeEvent) => void): void {
  const handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => {
    ipcMain.handle(channel, (event, ...args) => { requireSender(event); return handler(event, ...args); });
  };
  const root = process.env.CLIPPER_EFFECTS_DIR?.trim() || join(app.getPath('videos'), 'CLIPEX Effects');
  const files = new EffectFiles(root, ffmpegPath);
  const fallbackIcon = nativeImage.createFromBuffer(
    // A plain 32x32 tile, so a drag always has something to show.
    nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 0xc0), { width: 32, height: 32 }).toPNG(),
  );

  handle('effects:write', (_event, request: EffectFileRequest, bytes: Uint8Array) => files.write(request, bytes));
  handle('effects:begin', (_event, request: EffectClipRequest) => files.begin(request));
  handle('effects:frame', (_event, job: string, bytes: Uint8Array) => files.frame(job, bytes));
  handle('effects:finish', (_event, job: string) => files.finish(job));
  handle('effects:cancel', (_event, job: string) => files.cancel(job));
  handle('effects:apply', (_event, request: EffectApplyRequest, name: string, source: ClipSource) => files.apply(request, name, source));
  handle('effects:cancel-apply', () => files.cancelApply());
  handle('effects:reveal', (_event, path: string) => shell.showItemInFolder(files.owned(path)));
  handle('effects:drag', (event, path: string, picture: string) => {
    const icon = typeof picture === 'string' && picture.startsWith('data:image/png;base64,') && picture.length < 200_000
      ? nativeImage.createFromDataURL(picture)
      : fallbackIcon;
    event.sender.startDrag({ file: files.owned(path), icon: icon.isEmpty() ? fallbackIcon : icon });
  });
  app.on('before-quit', () => void files.cancelAll());
}
