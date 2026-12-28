import { randomBytes } from 'node:crypto';

// Per-window-app-launch credential. Only the local engine and trusted Electron
// protocol proxy receive it; the renderer never receives or controls this header.
export const nativeAiToken = randomBytes(32).toString('hex');
export const NATIVE_AI_HEADER = 'x-clipex-native-ai-token';

// Exact native Stickman status/job/artifact routes, no broad prefix grants.
export function isNativeStickmanPath(pathname: string): boolean {
  return pathname === '/api/native/stickman/status' ||
    pathname === '/api/native/stickman/jobs' ||
    /^\/api\/native\/stickman\/jobs\/[a-f0-9]{32}(?:\/media|\/keyframes\/[1-4])?$/.test(pathname);
}
