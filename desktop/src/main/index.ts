import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell, type IpcMainInvokeEvent } from 'electron';
import { externalBrowserUrl, trustedRendererDocument } from './desktopSecurity';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { installUpdater } from './updater';
import { installEffects } from './effects';
import { installAssistantReview } from './assistantIpc';
import { translateTexts } from './translator';
import type { AppInfo, DesktopPrefs } from '@shared/ipc';
import { registerAppScheme, installAppProtocol } from './protocol';
import { EngineSupervisor, browserStudioRequested } from './engine';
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

  const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  const trusted = (url: string) => trustedRendererDocument(url, app.isPackaged, devUrl);
  // Third-party pages must never inherit the privileged desktop preload.
  const openBrowser = (url: string) => {
    const external = externalBrowserUrl(url);
    if (external) void shell.openExternal(external).catch(error => logger.warn('External browser could not be opened', error));
  };
  window.webContents.setWindowOpenHandler(({ url }) => { openBrowser(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (event, url) => {
    if (!trusted(url)) { event.preventDefault(); openBrowser(url); }
  });
  window.webContents.on('will-redirect', (event, url) => { if (!trusted(url)) event.preventDefault(); });
  if (devUrl && trusted(devUrl)) {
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

  await installAppProtocol(join(__dirname, '..', 'renderer'));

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

  const requireSender = (event: IpcMainInvokeEvent) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
        event.senderFrame !== mainWindow.webContents.mainFrame ||
        !trustedRendererDocument(event.senderFrame?.url ?? '', app.isPackaged, process.env.ELECTRON_RENDERER_URL)) {
      throw new Error('Untrusted desktop request');
    }
  };
  const handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => {
    ipcMain.handle(channel, (event, ...args) => { requireSender(event); return handler(event, ...args); });
  };
  handle('app:info', () => info());
  handle('app:prefs', () => prefs);
  handle('app:set-prefs', (_event, next: Partial<DesktopPrefs>) => {
    if (next.theme === 'dark' || next.theme === 'system') prefs.theme = next.theme;
    return prefs;
  });
  handle('app:open-data-dir', () => shell.openPath(dataRoot()));
  handle('app:open-logs-dir', () => shell.openPath(logsDir()));
  handle('engine:status', () => engine.getStatus());
  handle('engine:restart', () => engine.restart());
  const pickedPaths = new Set<string>();
  const pickWithFilters = async (title: string, filters: Electron.FileFilter[]) => {
    const result = await dialog.showOpenDialog({ title, properties: ['openFile'], filters });
    if (result.canceled || !result.filePaths[0]) return null;
    const path = result.filePaths[0];
    pickedPaths.add(path);
    return { path, name: path.split(/[/\\]/).pop() ?? path };
  };
  handle('dialog:pick-video', () => pickWithFilters('Import video', [
    { name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] },
  ]));
  handle('dialog:pick-file', (_event, kind: string) => {
    if (kind === 'logo') return pickWithFilters('Choose brand logo', [{ name: 'Image', extensions: ['png', 'webp'] }]);
    if (kind === 'audio') return pickWithFilters('Choose background music', [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac'] }]);
    if (kind === 'media') return pickWithFilters('Choose media', [{ name: 'Media', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]);
    return pickWithFilters('Import video', [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]);
  });
  handle('fs:read-picked', async (_event, path: string) => {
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
  handle('shell:open-external', async (_event, url: string) => {
    const target = externalBrowserUrl(url);
    if (!target) throw new Error('Only http(s) URLs without embedded credentials can be opened');
    await shell.openExternal(target);
  });
  handle('i18n:translate', async (_event, texts: unknown, target: unknown) => translateTexts(texts, target));

  installEffects(requireSender);
  installAssistantReview(() => mainWindow);

  let browserOpened = false;
  engine.onStatus((status) => {
    mainWindow?.webContents.send('engine:status', status);
    if (!browserOpened && browserStudioRequested() && status.state === 'ready' && /^http:\/\/127[.]0[.]0[.]1:[0-9]+$/.test(status.baseUrl)) {
      browserOpened = true;
      void shell.openExternal(status.baseUrl + '/local-studio/').catch(error => logger.warn('Local browser could not be opened',error));
    }
  });

  mainWindow = createWindow();
  void engine.start().catch((error: unknown) => {
    logger.error('engine failed to start', error);
  });

  installUpdater(() => mainWindow);

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    void engine.stop();
  });
}

if (gotLock) {
  void main();
}
