import { randomBytes } from 'node:crypto';

// Per-window-app-launch credential. Only the local engine and trusted Electron
// protocol proxy receive it; the renderer never receives or controls this header.
export const nativeAiToken = randomBytes(32).toString('hex');
export const NATIVE_AI_HEADER = 'x-clipex-native-ai-token';

/** Strip untrusted renderer headers everywhere; inject only on the established
 * BYOK subtree and exact native local-media paths, never a new prefix. */
export function attachNativeAiHeader(headers: Headers, pathname: string, host: string): boolean {
  headers.delete(NATIVE_AI_HEADER);
  const protectedPath = pathname === '/api/native/cloud-ai' || pathname.startsWith('/api/native/cloud-ai/') ||
    pathname === '/api/native/faceless/soundtrack-jobs' || pathname === '/api/native/faceless-caption-preview' ||
    pathname === '/api/native/gaming-projects';
  if (protectedPath && host === 'clipper') headers.set(NATIVE_AI_HEADER, nativeAiToken);
  return protectedPath;
}
