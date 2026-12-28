import { PollingQueueClient } from '@vercel/queue';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { guardPublicMcp, isNoncanonicalMcpPath, isRetiredCreatorPath, retiredCreatorResponse } from '../../../lib/retiredCreator';
import {
  acceptHandoff, allowedOrigins, beginHandoff, bindCookie, loginCookies, originOf, receiveIdentity, returnIdentity, sealer,
} from '../handoff';
import { begin, describeProviderError, enabledProviders, finish, site, type Identity, type Provider } from '../providers';

function isMcpRelayPath(pathname: string) {
  return pathname === '/mcp';
}

function offlinePayload(queued: boolean) {
  return { status: 'engine_offline' as const, queued };
}

// The domains sign-in may start on and return to (see handoff.ts).
const signinOrigins = allowedOrigins(process.env.CLIPPER_SIGNIN_ORIGINS, site);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
export const preferredRegion = 'iad1';

const cookie = '__Host-clipper_gpu';
const flowCookie = '__Host-clipper_flow';
const pendingCookie = '__Host-clipper_link';
const secure = { httpOnly: true, secure: true, path: '/', sameSite: 'lax' as const };
const topic = 'clipper-gpu-v1';
const noCache = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  Vary: 'Cookie, Authorization',
};
const key = Buffer.from(process.env.CLIPPER_GPU_KEY?.trim() || '', 'hex');
type Context = { params: Promise<{ path: string[] }> };
type Reply = {
  status: number; headers: Record<string, string>; login?: string;
  body: string; more?: boolean;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: noCache });
}

const sealed = sealer(key);
const { seal, open } = sealed;

async function worker(req: NextRequest, queue: PollingQueueClient) {
  const auth = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + key.toString('hex'));
  if (req.method !== 'POST' || auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    return json({ detail: 'Unauthorized' }, 401);
  }
  const { action, id, index, reply } = await req.json();
  if (action === 'poll') {
    const messages: unknown[] = [];
    await queue.receive(topic, 'lilchaser', (s) => {
      const job = open(String(s), topic);
      // Do not hand previously queued website creator requests to a returning PC.
      // Existing unrelated jobs retain their current expiry and dispatch behavior.
      if (typeof job.path !== 'string' || isRetiredCreatorPath(job.path) || isNoncanonicalMcpPath(job.path)) return;
      if (job.path === '/mcp' && job.method === 'POST') {
        if (typeof job.body !== 'string' || guardPublicMcp(Buffer.from(job.body, 'base64').toString('utf8'))) return;
      }
      if (job.expires > Date.now()) messages.push(job);
    }, { limit: 3 });
    return json(messages);
  }
  if (action !== 'reply' || !/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(index)) {
    return json({ detail: 'Invalid reply' }, 400);
  }
  const name = 'reply-' + id + '-' + index;
  await queue.send(name, seal(reply, name), { retentionSeconds: 60, idempotencyKey: name });
  return json({ ok: true });
}

async function waitForPart(queue: PollingQueueClient, id: string, index: number, until: number) {
  const name = 'reply-' + id + '-' + index;
  const results: Reply[] = [];
  let delay = 80;
  while (Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, delay));
    await queue.receive(name, 'web', s => { results.push(open(String(s), name)); });
    if (results.length) return results[0]!;
    delay = Math.min(delay + 60, 300);
  }
  throw new Error('Worker timeout');
}

const allowed = [
  /^GET \/(health|auth\/(session|me)|api\/capabilities|publishing|projects)$/,
  /^POST \/auth\/(login|logout)$/,
  /^GET \/api\/video-gen\/(status|jobs(\/[a-f0-9]{32}(\/media)?)?)$/,
  /^POST \/api\/video-gen\/jobs(\/[a-f0-9]{32}\/(cancel|open-in-editor))?$/,
  /^DELETE \/api\/video-gen\/jobs\/[a-f0-9]{32}$/,
  /^GET \/api\/openmotion\/(status|styles|jobs(\/[a-f0-9]{32}(\/(media|package))?)?)$/,
  /^POST \/api\/openmotion\/(analyze-reference|jobs(\/[a-f0-9]{32}\/cancel)?)$/,
  /^GET \/projects\/[a-f0-9]{32}(\/(clips|transcript|revisions|poster|clips\/1\/download))?$/,
  /^GET \/api\/(voice-studio\/voices|cutout\/status)$/,
  /^POST \/api\/(voice-studio\/speak|cutout)$/,
  /^POST \/mcp$/,
];
// Signed-in requests to these paths may carry more than the default 4 KB body.
const bodyLimits: Record<string, number> = {
  '/api/video-gen/jobs': 4200000,
  '/api/cutout': 4200000,
  '/api/voice-studio/speak': 64000,
};

function redirect(path: string | URL, base: string) {
  const res = NextResponse.redirect(new URL(path, base), 303);
  res.headers.set('Cache-Control', 'private, no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  for (const name of [flowCookie, pendingCookie, bindCookie]) res.cookies.set(name, '', { ...secure, maxAge: 0 });
  return res;
}

function signIn(response: NextResponse, login: string) {
  for (const { name, value } of loginCookies(sealed, cookie, login, Boolean(process.env.CLIPPER_API_URL))) {
    response.cookies.set(name, value, { ...secure, maxAge: 7 * 86400 });
  }
}

async function handle(req: NextRequest, ctx: Context) {
  let path = '/' + (await ctx.params).path.join('/');
  if (isRetiredCreatorPath(path) || isNoncanonicalMcpPath(path)) return retiredCreatorResponse();
  if (path === '/mcp' && req.method === 'POST') {
    const denied = guardPublicMcp(await req.clone().text());
    if (denied) return denied;
  }
  if (key.length !== 32) {
    if (isMcpRelayPath(path)) return json(offlinePayload(false), 503);
    return json({ detail: 'GPU bridge unavailable' }, 503);
  }
  const oauth = path.startsWith('/oauth/');
  const callback = oauth && path.endsWith('/callback');
  // Host is the domain the browser is on. Any domain attached to the project reaches this route,
  // even one nobody owns yet, so only allowed domains are trusted with a sign-in result.
  const here = originOf(req.headers.get('host'), signinOrigins) || site;
  let home = here;
  let queuedRelay = false;
  try {
    const queue = new PollingQueueClient({ region: 'iad1' });
    if (path === '/worker') return await worker(req, queue);
    if (path === '/providers' && req.method === 'GET') return json(enabledProviders());
    let identity: Identity | undefined;
    if (oauth) {
      const provider = path.split('/')[2] as Provider;
      if (req.method !== 'GET' || !enabledProviders().includes(provider) ||
          path !== '/oauth/' + provider + (callback ? '/callback' : '')) return json({}, 404);
      const params = req.nextUrl.searchParams;
      if (!callback) {
        // Providers redirect only to the callback on `site`, so other domains sign in there.
        if (here !== site) {
          const handoff = beginHandoff(sealed, provider, here, site);
          const response = NextResponse.redirect(handoff.url, 303);
          response.headers.set('Cache-Control', 'private, no-store');
          response.cookies.set(bindCookie, handoff.cookie, { ...secure, maxAge: 600 });
          return response;
        }
        const from = params.get('from');
        const { flow, url } = await begin(provider, from ? acceptHandoff(sealed, provider, from, signinOrigins) : {});
        const response = NextResponse.redirect(url, 303);
        response.headers.set('Cache-Control', 'private, no-store');
        response.cookies.set(flowCookie, seal(flow, flowCookie), { ...secure, maxAge: 600 });
        response.cookies.set(pendingCookie, '', { ...secure, maxAge: 0 });
        return response;
      }
      const handoff = params.get('handoff');
      if (handoff) {
        identity = receiveIdentity(sealed, provider, handoff, req.cookies.get(bindCookie)?.value || '', here) as Identity;
      } else {
        const flow = open(req.cookies.get(flowCookie)?.value || '', flowCookie);
        home = flow.origin || here;
        identity = await finish(provider, flow, params);
        if (home !== here) return redirect(returnIdentity(sealed, provider, identity, flow), here);
      }
      path = '/auth/login';
    }
    const relay = isMcpRelayPath(path);
    if (!relay && req.method !== 'GET' && req.headers.get('origin') !== here) {
      return json({ detail: 'Use the production Studio to submit requests.' }, 403);
    }
    if (path === '/auth/register') return json({ detail: 'Access is by approval only. Ask the owner to provision your account locally.' }, 403);
    const method = callback ? 'POST' : req.method;
    if (!allowed.some(pattern => pattern.test(method + ' ' + path))) {
      return json({ detail: 'This feature is only available in local Studio.' }, 404);
    }
    let token = '';
    try { token = open(req.cookies.get(cookie)?.value || '', cookie); } catch { /* signed out */ }
    const bearer = (req.headers.get('authorization') || '').toLowerCase().startsWith('bearer ');
    if (!token && path === '/auth/session') return json({ authenticated: false, account: null });
    if (!token && path !== '/health' && path !== '/auth/login' && !(relay && bearer)) {
      return json({ detail: 'Sign in with an approved account.' }, 401);
    }
    const type = req.headers.get('content-type') || '';
    if (path === '/auth/login' && !callback && !type.startsWith('application/json')) return json({}, 415);
    const data = callback ? Buffer.alloc(0) : Buffer.from(await req.arrayBuffer());
    const bodyCap = bodyLimits[path] || (relay ? 512000 : 4096);
    if (data.length > (token || relay ? bodyCap : 4096)) {
      return json({ detail: 'Upload too large.' }, 413);
    }
    if (!callback && path === '/auth/login' && req.headers.has('x-clipper-link')) {
      try {
        const pending = open(req.cookies.get(pendingCookie)?.value || '', pendingCookie);
        if (pending.expires < Date.now() || pending.identity.provider !== req.headers.get('x-clipper-link')) {
          throw new Error('Invalid link');
        }
        identity = pending.identity;
      } catch {
        return json({ detail: 'Connection expired. Start provider sign-in again.' }, 400);
      }
    }
    const id = randomBytes(16).toString('hex');
    const expires = Date.now() + (relay ? 86400000 : 18000);
    const message = {
      id, expires, method, path, token, type, body: data.toString('base64'), identity,
      authorization: req.headers.get('authorization') || '',
      variant: req.nextUrl.searchParams.get('variant') || 'output',
      range: req.headers.get('range') || '',
      ip: req.headers.get('x-real-ip') || 'web',
    };
    await queue.send(topic, seal(message, topic), { retentionSeconds: relay ? 86400 : 60, idempotencyKey: id });
    queuedRelay = relay;
    const first = await waitForPart(queue, id, 0, path === '/health' ? expires : Date.now() + (relay ? 25000 : 65000));
    if (callback && identity) {
      if (first.status === 409) {
        const response = redirect('/login?link=' + identity.provider + '&next=/studio%3Ftool%3Dvideo-gen', here);
        response.cookies.set(pendingCookie, seal({ identity, expires: Date.now() + 600000 }, pendingCookie),
          { ...secure, maxAge: 600 });
        return response;
      }
      if (!first.login || first.status !== 200) return redirect('/login?oauth=denied', here);
      const response = redirect('/studio?tool=video-gen', here);
      signIn(response, first.login);
      return response;
    }
    const headers = new Headers(noCache);
    for (const [k,v] of Object.entries(first.headers)) {
      if (['content-type','content-range','accept-ranges','content-disposition'].includes(k)) headers.set(k,v);
    }
    let index = 0;
    const stream = new ReadableStream({
      async pull(controller) {
        const part = index ? await waitForPart(queue, id, index, Date.now() + 20000) : first;
        index++;
        controller.enqueue(Buffer.from(part.body, 'base64'));
        if (!part.more) controller.close();
      },
    });
    const response = new NextResponse(first.status === 204 ? null : stream, { status: first.status, headers });
    if (path === '/auth/login' && first.login && first.status === 200) {
      response.cookies.set(pendingCookie, '', { ...secure, maxAge: 0 });
      signIn(response, first.login);
    } else if (path === '/auth/logout' || first.status === 401) {
      response.cookies.set(cookie, '', { path: '/', secure: true, httpOnly: true, maxAge: 0 });
    }
    return response;
  } catch (e) {
    console.error('GPU request failed', describeProviderError(e));
    if (oauth) return redirect('/login?oauth=failed', home);
    if (isMcpRelayPath(path)) {
      return json(offlinePayload(queuedRelay), 200);
    }
    return json({ detail: 'The GPU worker is offline or busy. Please try again shortly.' }, 503);
  }
}

export { handle as GET, handle as POST, handle as DELETE };
