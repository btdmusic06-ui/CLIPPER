import { randomBytes } from 'node:crypto';

// Per-window-app-launch credential. Only the local engine and trusted Electron
// protocol proxy receive it; the renderer never receives or controls this header.
export const nativeAiToken = randomBytes(32).toString('hex');
export const NATIVE_AI_HEADER = 'x-clipex-native-ai-token';
