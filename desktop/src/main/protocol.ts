import { protocol, net, session } from 'electron';
import { join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, statSync } from 'node:fs';
import { enginePort } from './paths';
import { forwardProxyResponse, proxyCancellation } from './proxyResponse';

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

async function persistEngineCookies(response: Response): Promise<void> {
  const ENGINE = engineUrl();
  const lines = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const line of lines) {
    const parts = line.split(';').map((part) => part.trim()).filter(Boolean);
    const pair = parts[0];
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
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
}

export function installAppProtocol(rendererRoot: string): void {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname || '/');

    if (isApiPath(pathname)) {
      if (!enginePort()) return new Response(JSON.stringify({ detail: 'Local engine is starting or unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      const target = `${engineUrl()}${pathname}${url.search}`;
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.set('origin', 'app://clipper');
      const cancellation = proxyCancellation(request.signal);
      try {
        const cookie = await engineCookieHeader();
        if (cookie) headers.set('cookie', cookie);
        const proxied = await net.fetch(target, {
          method: request.method,
          headers,
          body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
          credentials: 'include',
          signal: cancellation.signal,
          duplex: 'half',
        } as RequestInit);
        await persistEngineCookies(proxied);
        return forwardProxyResponse(proxied, cancellation);
      } catch {
        cancellation.detach();
        cancellation.abort();
        if (request.signal.aborted) return new Response(null, { status: 499 });
        return Response.json({ detail: 'The local CLIPEX engine could not be reached. Retry the request.' }, { status: 503 });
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
