import { contextBridge, ipcRenderer } from 'electron';
import type { ClipperBridge, IpcEventName, IpcEvents } from '@shared/ipc';

const EVENTS: ReadonlyArray<IpcEventName> = ['engine:status', 'app:notice', 'app:update-status'];

const bridge: ClipperBridge = {
  info: () => ipcRenderer.invoke('app:info'),
  updateStatus: () => ipcRenderer.invoke('app:update-status'),
  checkForUpdates: () => ipcRenderer.invoke('app:update-check'),
  installUpdate: () => ipcRenderer.invoke('app:update-install'),
  prefs: () => ipcRenderer.invoke('app:prefs'),
  setPrefs: (next) => ipcRenderer.invoke('app:set-prefs', next),
  openDataDir: () => ipcRenderer.invoke('app:open-data-dir'),
  openLogsDir: () => ipcRenderer.invoke('app:open-logs-dir'),
  engineStatus: () => ipcRenderer.invoke('engine:status'),
  restartEngine: () => ipcRenderer.invoke('engine:restart'),
  pickVideo: () => ipcRenderer.invoke('dialog:pick-video'),
  pickFile: (kind) => ipcRenderer.invoke('dialog:pick-file', kind),
  readPickedFile: (path) => ipcRenderer.invoke('fs:read-picked', path),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  on(event, listener) {
    if (!EVENTS.includes(event)) {
      throw new Error(`Unknown event channel: ${String(event)}`);
    }
    const wrapped = (_event: Electron.IpcRendererEvent, payload: IpcEvents[typeof event]): void => {
      listener(payload);
    };
    ipcRenderer.on(event, wrapped as never);
    return () => {
      ipcRenderer.removeListener(event, wrapped as never);
    };
  },
};

contextBridge.exposeInMainWorld('clipper', Object.freeze(bridge));
