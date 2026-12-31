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

export type EffectFormat = 'mov' | 'mp4' | 'wav' | 'cube';

export interface EffectFileRequest {
  name: string;
  kind: string;
  /** Identifies the exact settings, so the same settings reuse the same file. */
  hash: string;
  format: EffectFormat;
}

export interface EffectClipRequest extends EffectFileRequest {
  width: number;
  height: number;
  fps: number;
  frames: number;
}

export interface EffectApplyRequest {
  /** A finished effect file. */
  effect: string;
  kind: string;
  width: number;
  height: number;
  /** When the effect begins, in seconds. Looks and overlays always cover the whole clip. */
  start: number;
}

/** Makes effect files in Videos/CLIPEX Effects and drags them into other programs. */
export interface EffectsBridge {
  write: (request: EffectFileRequest, bytes: Uint8Array) => Promise<string>;
  begin: (request: EffectClipRequest) => Promise<{ path: string } | { job: string }>;
  frame: (job: string, bytes: Uint8Array) => Promise<void>;
  finish: (job: string) => Promise<string>;
  cancel: (job: string) => Promise<void>;
  /** Makes a new video from the clip with the effect on it. The clip itself is not changed. */
  apply: (request: EffectApplyRequest, clip: File) => Promise<string>;
  cancelApply: () => Promise<void>;
  reveal: (path: string) => Promise<void>;
  drag: (path: string, picture: string) => Promise<void>;
}

export interface ClipperBridge {
  assistantReview?: import('./assistantReview').ReviewBridge;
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
  /** Translates short UI labels from English into a target language code in the main process. */
  translate?: (texts: string[], target: string) => Promise<string[]>;
  /** Missing in Windows apps from before Effects. */
  effects?: EffectsBridge;
  on: <K extends IpcEventName>(event: K, listener: (payload: IpcEvents[K]) => void) => () => void;
}

declare global {
  interface Window {
    clipper?: ClipperBridge;
  }
}
