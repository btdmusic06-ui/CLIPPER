import { isAbsolute, relative, resolve, sep } from 'node:path';

export function trustedRendererUrl(value: string, packaged: boolean, devUrl?: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'app:' && url.host === 'clipper' && !url.username && !url.password) return true;
    if (packaged || !devUrl) return false;
    const dev = new URL(devUrl);
    return ['http:', 'https:'].includes(dev.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(dev.hostname)
      && !dev.username && !dev.password && !url.username && !url.password && url.origin === dev.origin;
  } catch { return false; }
}

// Only the packaged shell document may exercise the privileged preload.
export function trustedRendererDocument(value: string, packaged: boolean, devUrl?: string): boolean {
  if (!trustedRendererUrl(value, packaged, devUrl)) return false;
  const url = new URL(value);
  return url.pathname === '/' || url.pathname === '/index.html';
}

export function externalBrowserUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function appRequestPath(value: string): string | null {
  if (!trustedRendererUrl(value, true)) return null;
  try {
    const path = decodeURIComponent(new URL(value).pathname || '/');
    if (!path.startsWith('/') || path.includes('\\') || path.includes('\0') || path.split('/').some(part => part === '.' || part === '..')) return null;
    return path;
  } catch { return null; }
}

export function rendererAssetPath(root: string, path: string): string | null {
  const base = resolve(root);
  const target = resolve(base, '.' + path);
  const rel = relative(base, target);
  return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) ? null : target;
}
