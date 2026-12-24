interface ClipperBridge {
  openDataDir: () => Promise<void>;
  openLogsDir: () => Promise<void>;
  engineStatus: () => Promise<{ state: string }>;
  restartEngine: () => Promise<unknown>;
  pickVideo: () => Promise<{ path: string; name: string } | null>;
  pickFile: (kind: 'video' | 'logo' | 'audio' | 'media') => Promise<{ path: string; name: string } | null>;
  readPickedFile: (path: string) => Promise<{ name: string; mime: string; bytes: Uint8Array }>;
  openExternal: (url: string) => Promise<void>;
  on: (event: 'engine:status' | 'app:notice', listener: (payload: { state: string }) => void) => () => void;
}

interface Window {
  clipper?: ClipperBridge;
}
