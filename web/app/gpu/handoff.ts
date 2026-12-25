import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Each provider app accepts one callback address (`site` in providers.ts), but the site is
// also served on other domains. Sign-in starts on the domain the browser is on, runs on
// `site`, and the verified identity comes back to the first domain. A cookie set there when
// sign-in started binds the result to that browser, so the link alone signs no one in.
// No relative imports: web/scripts/*-check.mjs load this file directly with Node.

export const bindCookie = '__Host-clipper_bind';
export const engineCookie = 'clipper_session';
const startPurpose = 'clipper-handoff-start';
const identityPurpose = 'clipper-handoff-identity';
const host = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

// Bind ciphertext to its purpose so a cookie cannot be used as a queue message.
export function sealer(key: Buffer) {
  return {
    seal(value: unknown, purpose: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(purpose));
      const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
    },
    open(value: string, purpose: string) {
      const data = Buffer.from(value, 'base64url');
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
      cipher.setAAD(Buffer.from(purpose));
      cipher.setAuthTag(data.subarray(12, 28));
      return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString());
    },
  };
}
type Sealer = ReturnType<typeof sealer>;

/** The https origin for a request's Host header, or null if it is not a plain domain name. */
export function originOf(name: string | null | undefined) {
  const clean = (name || '').trim().toLowerCase();
  return host.test(clean) ? 'https://' + clean : null;
}

function invalid(): never {
  throw new Error('Invalid sign-in handoff');
}

/** On another domain: the cookie that binds this browser, and where to sign in instead. */
export function beginHandoff(s: Sealer, provider: string, origin: string, site: string) {
  const bind = randomBytes(16).toString('base64url');
  const expires = Date.now() + 600000;
  const url = new URL(site + '/gpu/oauth/' + provider);
  url.searchParams.set('from', s.seal({ origin, bind, provider, expires }, startPurpose));
  return { url, cookie: s.seal({ bind, provider, expires }, bindCookie) };
}

/** On `site`: where to return the identity, from the `from` value beginHandoff made. */
export function acceptHandoff(s: Sealer, provider: string, from: string) {
  const back = s.open(from, startPurpose);
  if (back.provider !== provider || !(back.expires > Date.now()) || typeof back.bind !== 'string' ||
      typeof back.origin !== 'string' || originOf(back.origin.slice('https://'.length)) !== back.origin) invalid();
  return { origin: back.origin as string, bind: back.bind as string };
}

/** On `site`, after the provider check: the first domain's callback, carrying the identity. */
export function returnIdentity(s: Sealer, provider: string, identity: unknown, back: { origin: string; bind: string }) {
  const url = new URL(back.origin + '/gpu/oauth/' + provider + '/callback');
  url.searchParams.set('handoff', s.seal(
    { identity, provider, origin: back.origin, bind: back.bind, expires: Date.now() + 120000 }, identityPurpose,
  ));
  return url;
}

/** On the first domain: the identity, if it was sent for this browser, provider and domain. */
export function receiveIdentity(s: Sealer, provider: string, handoff: string, cookie: string, origin: string) {
  const back = s.open(handoff, identityPurpose);
  const mine = s.open(cookie, bindCookie);
  const now = Date.now();
  if (back.provider !== provider || mine.provider !== provider || back.origin !== origin ||
      !(back.expires > now) || !(mine.expires > now) || typeof mine.bind !== 'string' || back.bind !== mine.bind) invalid();
  return back.identity;
}

/**
 * Cookies for a worker login ("<approval>.<engine session token>").
 * With CLIPPER_API_URL set, next.config sends /auth and the rest of Studio straight to the
 * engine, which reads only its own session cookie, so the session must go there too.
 */
export function loginCookies(s: Sealer, gatewayCookie: string, login: string, direct: boolean) {
  const cookies = [{ name: gatewayCookie, value: s.seal(login, gatewayCookie) }];
  if (direct) {
    const dot = login.indexOf('.');
    const token = login.slice(dot + 1);
    if (dot < 1 || !/^[\w-]{20,200}$/.test(token)) throw new Error('Invalid login');
    cookies.push({ name: engineCookie, value: token });
  }
  return cookies;
}
