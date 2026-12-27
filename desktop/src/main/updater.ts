import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import electronUpdater from 'electron-updater';
import type { UpdateStatus } from '@shared/ipc';
import { logger } from './log';
import { packagedAutoUpdates } from './platform';

export function installUpdater(getWindow: () => BrowserWindow | null, platform = process.platform): void {
  const enabled = packagedAutoUpdates(platform, app.isPackaged);
  // Mac test artifacts have no trusted distribution signature or update feed.
  // Do not even instantiate MacUpdater for them.
  const autoUpdater = enabled ? electronUpdater.autoUpdater : null;
  let status: UpdateStatus = {
    phase: enabled ? 'idle' : 'unavailable',
    currentVersion: app.getVersion(),
    ...(platform === 'darwin' ? { unavailableReason: 'Automatic updates are unavailable in this Mac test build.' } : {}),
  };
  let checkInFlight: Promise<unknown> | null = null;
  let installInFlight = false;
  const setStatus = (next: Omit<UpdateStatus, 'currentVersion'>): void => {
    status = { currentVersion: app.getVersion(), ...next };
    const window = getWindow();
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('app:update-status', status);
  };
  const requireMainWindow = (event: IpcMainInvokeEvent): BrowserWindow => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame) {
      throw new Error('Untrusted updater request');
    }
    return window;
  };
  const check = async (): Promise<UpdateStatus> => {
    if (!autoUpdater || checkInFlight || ['checking', 'downloading', 'ready', 'installing'].includes(status.phase)) return status;
    setStatus({ phase: 'checking' });
    try {
      checkInFlight = autoUpdater.checkForUpdates();
      await checkInFlight;
    } catch (error) {
      logger.warn('auto-update check failed', error);
      if (status.phase !== 'ready') setStatus({ phase: 'error' });
    } finally {
      checkInFlight = null;
    }
    return status;
  };
  ipcMain.handle('app:update-status', (event) => {
    requireMainWindow(event);
    return status;
  });
  ipcMain.handle('app:update-check', (event) => {
    requireMainWindow(event);
    return check();
  });
  ipcMain.handle('app:update-install', async (event) => {
    const window = requireMainWindow(event);
    if (!autoUpdater || status.phase !== 'ready' || installInFlight) return status;
    installInFlight = true;
    try {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Install CLIPEX update',
        message: 'Restart CLIPEX to install the downloaded update?',
        detail: 'Save your edits and finish any active exports first. The app will close and reopen.',
        buttons: ['Restart & install', 'Later'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (response === 0 && status.phase === 'ready') {
        setStatus({ phase: 'installing', availableVersion: status.availableVersion });
        autoUpdater.quitAndInstall(false, true);
      }
    } catch (error) {
      logger.warn('auto-update install failed', error);
      setStatus({ phase: 'error' });
    } finally {
      installInFlight = false;
    }
    return status;
  });

  if (!autoUpdater) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = logger;
  autoUpdater.on('checking-for-update', () => setStatus({ phase: 'checking' }));
  autoUpdater.on('update-available', (info) => setStatus({ phase: 'downloading', availableVersion: info.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => setStatus({ phase: 'current' }));
  autoUpdater.on('download-progress', (progress) => {
    setStatus({ phase: 'downloading', availableVersion: status.availableVersion,
      percent: Number.isFinite(progress.percent) ? Math.min(100, Math.max(0, Math.round(progress.percent))) : 0 });
  });
  autoUpdater.on('update-downloaded', (info) => setStatus({ phase: 'ready', availableVersion: info.version, percent: 100 }));
  autoUpdater.on('error', (error) => {
    logger.warn('auto-update error', error);
    if (status.phase !== 'ready') setStatus({ phase: 'error' });
  });
  setTimeout(() => { void check(); }, 10_000);
}
