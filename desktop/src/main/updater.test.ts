import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import { installUpdater } from './updater';

const mocks = vi.hoisted(() => ({
  app: { isPackaged: true, getVersion: () => '1.0.9' },
  handlers: new Map<string, (...args: any[]) => any>(),
  events: new Map<string, (...args: any[]) => any>(),
  checkForUpdates: vi.fn(async () => null),
  quitAndInstall: vi.fn(),
  prompt: vi.fn(async () => ({ response: 1 })),
  send: vi.fn(),
}));
vi.mock('electron', () => ({
  app: mocks.app,
  ipcMain: { handle: (name: string, handler: (...args: any[]) => any) => mocks.handlers.set(name, handler) },
  dialog: { showMessageBox: mocks.prompt },
}));
vi.mock('electron-updater', () => ({
  default: {
    autoUpdater: {
      on: (name: string, handler: (...args: any[]) => any) => mocks.events.set(name, handler),
      checkForUpdates: mocks.checkForUpdates,
      quitAndInstall: mocks.quitAndInstall,
    },
  },
}));
vi.mock('./log', () => ({ logger: { warn: vi.fn() } }));
const frame = {};
const contents = { mainFrame: frame, send: mocks.send, isDestroyed: () => false };
const window = { webContents: contents, isDestroyed: () => false } as unknown as BrowserWindow;
const sender = { sender: contents, senderFrame: frame };
const call = (name: string, event = sender) => mocks.handlers.get(name)!(event);
const event = (name: string, value?: unknown) => mocks.events.get(name)!(value);
beforeEach(() => {
  vi.useFakeTimers();
  mocks.handlers.clear();
  mocks.events.clear();
  vi.clearAllMocks();
  mocks.app.isPackaged = true;
  mocks.prompt.mockResolvedValue({ response: 1 });
});
afterEach(() => vi.useRealTimers());

describe('in-app updater', () => {
  it('only accepts the main window and returns current version', () => {
    installUpdater(() => window, 'win32');
    expect(call('app:update-status')).toEqual({ phase: 'idle', currentVersion: '1.0.9' });
    expect(() => call('app:update-status', { sender: {} as typeof contents, senderFrame: frame })).toThrow();
    expect(() => call('app:update-check', { sender: contents, senderFrame: {} })).toThrow();
  });
  it('coalesces duplicate checks and updates download progress', async () => {
    installUpdater(() => window, 'win32');
    await Promise.all([call('app:update-check'), call('app:update-check')]);
    expect(mocks.checkForUpdates).toHaveBeenCalledTimes(1);
    event('update-available', { version: '1.0.10' });
    event('download-progress', { percent: 123 });
    expect(call('app:update-status')).toMatchObject({ phase: 'downloading', currentVersion: '1.0.9', availableVersion: '1.0.10', percent: 100 });
    await call('app:update-install');
    expect(mocks.quitAndInstall).not.toHaveBeenCalled();
    event('update-downloaded', { version: '1.0.10' });
    expect(call('app:update-status')).toMatchObject({ phase: 'ready' });
  });
  it('requires explicit native confirmation for restart and installs once', async () => {
    installUpdater(() => window, 'win32');
    event('update-downloaded', { version: '1.0.10' });
    await call('app:update-install');
    expect(mocks.prompt).toHaveBeenCalledWith(window, expect.objectContaining({ defaultId: 1, cancelId: 1 }));
    expect(mocks.quitAndInstall).not.toHaveBeenCalled();
    mocks.prompt.mockResolvedValue({ response: 0 });
    await call('app:update-install');
    await call('app:update-install');
    expect(mocks.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(mocks.quitAndInstall).toHaveBeenCalledWith(false, true);
    expect(call('app:update-status')).toMatchObject({ phase: 'installing' });
  });
  it('does not check for updates in unpackaged builds', async () => {
    mocks.app.isPackaged = false;
    installUpdater(() => window, 'win32');
    const s = await call('app:update-check');
    expect(s.phase).toBe('unavailable');
    expect(mocks.checkForUpdates).not.toHaveBeenCalled();
  });
  it('keeps test Mac builds permanently off the Windows and unsigned Mac update channels', async () => {
    installUpdater(() => window, 'darwin');
    expect(call('app:update-status')).toMatchObject({ phase: 'unavailable', unavailableReason: expect.stringContaining('Mac test build') });
    await call('app:update-check');
    await call('app:update-install');
    await vi.advanceTimersByTimeAsync(20000);
    expect(mocks.events.size).toBe(0);
    expect(mocks.checkForUpdates).not.toHaveBeenCalled();
    expect(mocks.quitAndInstall).not.toHaveBeenCalled();
  });
  it('reports an up-to-date release without manual install', () => {
    installUpdater(() => window, 'win32');
    event('update-not-available');
    expect(call('app:update-status')).toMatchObject({ phase: 'current' });
  });
});
