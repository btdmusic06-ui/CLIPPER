import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import { installEffects } from './effects';
import type { AppInfo, DesktopPrefs } from '@shared/ipc';
import { registerAppScheme, installAppProtocol } from './protocol';
import { EngineSupervisor } from './engine';
import { ensureEngine } from './setupWindow';
import { initLogging, logger } from './log';
import { dataRoot, logsDir } from './paths';

registerAppScheme();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
const prefs: DesktopPrefs = { theme: 'dark' };

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#000000',
    title: 'CLIPEX Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void window.loadURL(devUrl);
  } else {
    void window.loadURL('app://clipper/index.html');
  }
  return window;
}

async function main(): Promise<void> {
  initLogging();
  await app.whenReady();
  nativeTheme.themeSource = 'dark';
  app.setAppUserModelId('app.clipper.desktop');

  installAppProtocol(join(__dirname, '..', 'renderer'));

  if (app.isPackaged && !(await ensureEngine())) {
    app.quit();
    return;
  }

  const engine = new EngineSupervisor();
  const info = (): AppInfo => ({
    name: 'CLIPEX',
    version: app.getVersion(),
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node ?? '',
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    dataDir: dataRoot(),
    logsDir: logsDir(),
  });

  ipcMain.handle('app:info', () => info());
  ipcMain.handle('app:prefs', () => prefs);
  ipcMain.handle('app:set-prefs', (_event, next: Partial<DesktopPrefs>) => {
    if (next.theme === 'dark' || next.theme === 'system') prefs.theme = next.theme;
    return prefs;
  });
  ipcMain.handle('app:open-data-dir', () => shell.openPath(dataRoot()));
  ipcMain.handle('app:open-logs-dir', () => shell.openPath(logsDir()));
  ipcMain.handle('engine:status', () => engine.getStatus());
  ipcMain.handle('engine:restart', () => engine.restart());
  const pickedPaths = new Set<string>();
  const pickWithFilters = async (title: string, filters: Electron.FileFilter[]) => {
    const result = await dialog.showOpenDialog({ title, properties: ['openFile'], filters });
    if (result.canceled || !result.filePaths[0]) return null;
    const path = result.filePaths[0];
    pickedPaths.add(path);
    return { path, name: path.split(/[/\\]/).pop() ?? path };
  };
  ipcMain.handle('dialog:pick-video', () => pickWithFilters('Import video', [
    { name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] },
  ]));
  ipcMain.handle('dialog:pick-file', (_event, kind: string) => {
    if (kind === 'logo') return pickWithFilters('Choose brand logo', [{ name: 'Image', extensions: ['png', 'webp'] }]);
    if (kind === 'audio') return pickWithFilters('Choose background music', [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac'] }]);
    if (kind === 'media') return pickWithFilters('Choose media', [{ name: 'Media', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]);
    return pickWithFilters('Import video', [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]);
  });
  ipcMain.handle('fs:read-picked', async (_event, path: string) => {
    if (!pickedPaths.has(path)) throw new Error('File was not selected through the CLIPEX picker');
    const bytes = await readFile(path);
    const ext = extname(path).toLowerCase();
    const mime = ({
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.mkv': 'video/x-matroska',
      '.webm': 'video/webm',
      '.m4v': 'video/mp4',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
    } as Record<string, string>)[ext] || 'application/octet-stream';
    return { name: path.split(/[/\\]/).pop() ?? path, mime, bytes };
  });
  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) URLs can be opened');
    await shell.openExternal(url);
  });

  installEffects();

  engine.onStatus((status) => {
    mainWindow?.webContents.send('engine:status', status);
  });

  mainWindow = createWindow();
  void engine.start().catch((error: unknown) => {
    logger.error('engine failed to start', error);
  });

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = logger;

  if (app.isPackaged) {
    autoUpdater.on('error', (error: unknown) => {
      logger.warn('auto-update check failed', error);
    });
    autoUpdater.on('update-available', (updateInfo) => {
      logger.info('update available', updateInfo.version);
    });
    autoUpdater.on('update-downloaded', (updateInfo) => {
      logger.info('update downloaded; will install on quit', updateInfo.version);
    });
    setTimeout(() => {
      try {
        void autoUpdater.checkForUpdates().catch((error: unknown) => {
          logger.warn('auto-update check failed', error);
        });
      } catch (error: unknown) {
        logger.warn('auto-update check failed', error);
      }
    }, 10_000);
  }

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    void engine.stop();
  });
}

if (gotLock) {
  void main();
}
