import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, screen, shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { installUpdater } from './updater';
import { installEffects } from './effects';
import type { AppInfo, DesktopPrefs } from '@shared/ipc';
import { registerAppScheme, installAppProtocol } from './protocol';
import { EngineSupervisor } from './engine';
import { ensureEngine } from './setupWindow';
import { macEngineUnavailableReason, needsSetup } from './setup';
import { initLogging, logger } from './log';
import { dataRoot, logsDir } from './paths';

registerAppScheme();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
const MAC = process.platform === 'darwin';
let quitting = false;
app.on('before-quit', () => { quitting = true; });
const ONLINE_STUDIO = 'https://clipper.chaseros.eu/studio';
const macOfflineNote = () => macEngineUnavailableReason() || 'The local Mac engine setup is not complete. Retry setup after installing native FFmpeg and ffprobe, or use CLIPEX online in your browser.';
const prefs: DesktopPrefs = { theme: 'dark' };

function createWindow(): BrowserWindow {
  const workArea = MAC ? screen.getPrimaryDisplay().workAreaSize : null;
  const width = workArea ? Math.min(1440, Math.max(640, workArea.width - 32)) : 1440;
  const height = workArea ? Math.min(920, Math.max(480, workArea.height - 32)) : 920;
  const window = new BrowserWindow({
    width, height,
    minWidth: MAC ? Math.min(960, width) : 1100,
    minHeight: MAC ? Math.min(640, height) : 720,
    backgroundColor: '#000000',
    title: 'CLIPEX Studio',
    autoHideMenuBar: !MAC,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  const devUrl = MAC && app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  if (MAC) {
    // Never let an external page acquire the trusted CLIPEX preload bridge.
    const trusted = (url: string): boolean => {
      try {
        const u = new URL(url);
        return (u.protocol === 'app:' && u.hostname === 'clipper') || Boolean(devUrl && u.origin !== 'null' && u.origin === new URL(devUrl).origin);
      } catch { return false; }
    };
    const external = (url: string): void => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch((error: unknown) => logger.warn('open external failed', error));
    };
    window.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
    window.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) { event.preventDefault(); external(url); } });
    window.on('closed', () => { if (mainWindow === window) mainWindow = null; });
  }
  if (devUrl) {
    void window.loadURL(devUrl);
  } else {
    void window.loadURL('app://clipper/index.html');
  }
  return window;
}

function installMacMenu(): void {
  if (!MAC) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Open CLIPEX Online', click: () => { void shell.openExternal(ONLINE_STUDIO); } },
      { label: 'Show Diagnostic Logs in Finder', click: () => { void shell.openPath(logsDir()); } }] },
  ]));
}

async function main(): Promise<void> {
  initLogging();
  await app.whenReady();
  nativeTheme.themeSource = 'dark';
  if (process.platform === 'win32') app.setAppUserModelId('app.clipper.desktop');
  installMacMenu();

  await installAppProtocol(join(__dirname, '..', 'renderer'));

  let localEngineReady = !app.isPackaged || await ensureEngine();
  if (quitting) return;
  if (!localEngineReady && !MAC) { app.quit(); return; }

  const engine = new EngineSupervisor();
  if (!localEngineReady) engine.unavailable(macOfflineNote());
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
  let setupInFlight: Promise<boolean> | null = null;
  ipcMain.handle('engine:restart', async () => {
    if (MAC && app.isPackaged && (!localEngineReady || await needsSetup())) {
      if (!setupInFlight) setupInFlight = ensureEngine().finally(() => { setupInFlight = null; });
      localEngineReady = await setupInFlight;
      if (!localEngineReady) return engine.unavailable(macOfflineNote());
    }
    return engine.restart();
  });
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
  if (localEngineReady) void engine.start().catch((error: unknown) => {
    logger.error('engine failed to start', error);
  });

  installUpdater(() => mainWindow);

  app.on('window-all-closed', () => { if (!MAC) app.quit(); });
  if (MAC) {
    const activate = () => {
      if (quitting) return;
      if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow();
      else { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
    };
    app.on('activate', activate);
    app.on('second-instance', activate);
  }
  app.on('before-quit', () => {
    void engine.stop();
  });
}

if (gotLock) {
  void main();
}
