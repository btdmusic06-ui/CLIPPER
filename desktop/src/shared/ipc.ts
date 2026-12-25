export type EngineState = 'stopped' | 'starting' | 'ready' | 'error';

export interface EngineStatus {
  state: EngineState;
  baseUrl: string;
  pid: number | null;
  error: string | null;
  health: Record<string, unknown> | null;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
  isPackaged: boolean;
  dataDir: string;
  logsDir: string;
}

export interface DesktopPrefs {
  theme: 'dark' | 'system';
}

export type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'ready' | 'current' | 'error' | 'unavailable' | 'installing';
export interface UpdateStatus {
  phase: UpdatePhase;
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
}
export type IpcEventName = 'engine:status' | 'app:notice' | 'app:update-status';

export interface IpcEvents {
  'engine:status': EngineStatus;
  'app:update-status': UpdateStatus;
  'app:notice': { kind: 'info' | 'error'; message: string };
}

export interface PickedFile {
  path: string;
  name: string;
}

export interface FileBytes {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export interface ClipperBridge {
  info: () => Promise<AppInfo>;
  updateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: () => Promise<UpdateStatus>;
  installUpdate: () => Promise<UpdateStatus>;
  prefs: () => Promise<DesktopPrefs>;
  setPrefs: (next: Partial<DesktopPrefs>) => Promise<DesktopPrefs>;
  openDataDir: () => Promise<void>;
  openLogsDir: () => Promise<void>;
  engineStatus: () => Promise<EngineStatus>;
  restartEngine: () => Promise<EngineStatus>;
  pickVideo: () => Promise<PickedFile | null>;
  pickFile: (kind: 'video' | 'logo' | 'audio' | 'media') => Promise<PickedFile | null>;
  readPickedFile: (path: string) => Promise<FileBytes>;
  openExternal: (url: string) => Promise<void>;
  on: <K extends IpcEventName>(event: K, listener: (payload: IpcEvents[K]) => void) => () => void;
}

declare global {
  interface Window {
    clipper?: ClipperBridge;
  }
}
