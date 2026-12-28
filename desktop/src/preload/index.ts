import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ClipperBridge, IpcEventName, IpcEvents } from '@shared/ipc';

const EVENTS: ReadonlyArray<IpcEventName> = ['engine:status', 'app:notice', 'app:update-status'];

const bridge: ClipperBridge = {
  assistantReview: {
    start: clips => ipcRenderer.invoke('review:start', clips),
    status: () => ipcRenderer.invoke('review:status'),
    pair: (code, approve) => ipcRenderer.invoke('review:pair',code,approve),
    decide: (id, approve) => ipcRenderer.invoke('review:decide',id,approve),
    stop: () => ipcRenderer.invoke('review:stop'),
  },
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
  translate: (texts, target) => ipcRenderer.invoke('i18n:translate', texts, target),
  effects: {
    write: (request, bytes) => ipcRenderer.invoke('effects:write', request, bytes),
    begin: (request) => ipcRenderer.invoke('effects:begin', request),
    frame: (job, bytes) => ipcRenderer.invoke('effects:frame', job, bytes),
    finish: (job) => ipcRenderer.invoke('effects:finish', job),
    cancel: (job) => ipcRenderer.invoke('effects:cancel', job),
    apply: async (request, clip) => {
      // A file from disk has a path; a clip downloaded inside the app does not, so its bytes are sent.
      const path = webUtils.getPathForFile(clip);
      const source = path ? { path } : { bytes: new Uint8Array(await clip.arrayBuffer()) };
      return ipcRenderer.invoke('effects:apply', request, clip.name, source);
    },
    cancelApply: () => ipcRenderer.invoke('effects:cancel-apply'),
    reveal: (path) => ipcRenderer.invoke('effects:reveal', path),
    drag: (path, picture) => ipcRenderer.invoke('effects:drag', path, picture),
  },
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
