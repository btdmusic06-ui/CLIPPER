import { protocol, net, session } from 'electron';
import { join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, statSync } from 'node:fs';
import { enginePort } from './paths';
import { forwardProxyResponse, privateApiResponse, proxyCancellation, type ProxyCancellation } from './proxyResponse';
import { logger } from './log';
import { nativeAiToken, NATIVE_AI_HEADER, isNativeStickmanPath } from './nativeAi';

const API_PREFIXES = ['/auth', '/projects', '/api', '/health', '/publishing'];

export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'app',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

function isApiPath(pathname: string): boolean {
  return API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const engineUrl = () => `http://127.0.0.1:${enginePort()}`;

async function engineCookieHeader(): Promise<string> {
  const ENGINE = engineUrl();
  const cookies = await session.defaultSession.cookies.get({ url: ENGINE });
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

async function persistEngineCookies(response: Response): Promise<boolean> {
  const ENGINE = engineUrl();
  const lines = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  let changed = false;
  for (const line of lines) {
    const parts = line.split(';').map((part) => part.trim()).filter(Boolean);
    const pair = parts[0];
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    changed = true;
    if (!value) {
      await session.defaultSession.cookies.remove(ENGINE, name);
      continue;
    }
    const details: Electron.CookiesSetDetails = {
      url: ENGINE,
      name,
      value,
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
    };
    for (const attr of parts.slice(1)) {
      const [rawKey, rawVal] = attr.split('=');
      const key = (rawKey || '').toLowerCase();
      if (key === 'path' && rawVal) details.path = rawVal;
      if (key === 'max-age' && rawVal) details.expirationDate = Math.floor(Date.now() / 1000) + Number(rawVal);
      if (key === 'httponly') details.httpOnly = true;
      if (key === 'secure') details.secure = true;
    }
    await session.defaultSession.cookies.set(details);
  }
  return changed;
}

export async function installAppProtocol(rendererRoot: string): Promise<void> {
  // Old releases may already have stored private HTTP media in Chromium's cache.
  // Clear only the HTTP cache, never cookies, IndexedDB, localStorage or projects.
  let cacheReady = false;
  const active = new Set<ProxyCancellation>();
  async function resetPrivateCache(): Promise<void> {
    cacheReady = false;
    await session.defaultSession.clearCache();
    cacheReady = true;
  }
  try { await resetPrivateCache(); }
  catch (error) { logger.error('Private HTTP cache reset failed', error); }
  const unavailable = () => privateApiResponse(Response.json({ detail: 'The private local connection needs to be restarted.' }, { status: 503 }));
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname || '/');

    if (isApiPath(pathname)) {
      if (!cacheReady) return unavailable();
      if (!enginePort()) return privateApiResponse(Response.json({ detail: 'Local engine is starting or unavailable' }, { status: 503 }));
      const target = `${engineUrl()}${pathname}${url.search}`;
      const headers = new Headers(request.headers);
      headers.delete('host');
      // Only our local protocol handler adds the nonce, and only for the BYOK routes.
      headers.delete(NATIVE_AI_HEADER);
      const nativeCloud = pathname === '/api/native/cloud-ai' || pathname.startsWith('/api/native/cloud-ai/');
      const nativeStickman = isNativeStickmanPath(pathname);
      if ((nativeCloud || nativeStickman) && url.host === 'clipper') headers.set(NATIVE_AI_HEADER, nativeAiToken);
      headers.set('origin', 'app://clipper');
      // Chromium net.fetch has its own HTTP cache. Renderer cache modes alone cannot
      // protect a private URL shared by two accounts on the same computer.
      headers.set('Cache-Control', 'no-store, no-cache, max-age=0');
      headers.set('Pragma', 'no-cache');
      const cancellation = proxyCancellation(request.signal);
      const detach = cancellation.detach;
      cancellation.detach = () => { detach(); active.delete(cancellation); };
      active.add(cancellation);
      try {
        const cookie = await engineCookieHeader();
        if (cookie) headers.set('cookie', cookie);
        const proxied = await net.fetch(target, {
          method: request.method,
          ...((nativeCloud || nativeStickman) ? { redirect: 'error' } : {}),
          headers,
          body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
          credentials: 'include',
          cache: 'no-store',
          signal: cancellation.signal,
          duplex: 'half',
        } as RequestInit);
        if (await persistEngineCookies(proxied)) {
          // A login/logout/session rotation may change which account can see a URL.
          // Cancel other in-flight private streams before returning the new session.
          for (const pending of active) {
            if (pending !== cancellation) { pending.abort(); pending.detach(); }
          }
          try { await resetPrivateCache(); }
          catch (error) {
            cancellation.abort(); cancellation.detach();
            logger.error('Private HTTP cache reset failed', error);
            return unavailable();
          }
        }
        return forwardProxyResponse(proxied, cancellation);
      } catch {
        cancellation.detach();
        cancellation.abort();
        if (request.signal.aborted) return privateApiResponse(new Response(null, { status: 499 }));
        return privateApiResponse(Response.json({ detail: 'The local CLIPEX engine could not be reached. Retry the request.' }, { status: 503 }));
      }
    }

    let relative = pathname === '/' || pathname === '' ? '/index.html' : pathname;
    const resolved = normalize(join(rendererRoot, relative));
    if (!resolved.startsWith(normalize(rendererRoot))) {
      return new Response('Forbidden', { status: 403 });
    }
    const filePath = existsSync(resolved) && statSync(resolved).isFile()
      ? resolved
      : join(rendererRoot, 'index.html');
    return net.fetch(pathToFileURL(filePath).toString());
  });
}
