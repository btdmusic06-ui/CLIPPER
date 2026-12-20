import { PollingQueueClient } from '@vercel/queue';
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
export const preferredRegion = 'iad1';

const origin = 'https://clipper-wheat.vercel.app';
const cookie = '__Host-clipper_gpu';
const topic = 'clipper-gpu-v1';
const noCache = { 'Cache-Control': 'private, no-store' };
const key = Buffer.from(process.env.CLIPPER_GPU_KEY?.trim() || '', 'hex');
type Context = { params: Promise<{ path: string[] }> };
type Reply = {
  status: number; headers: Record<string, string>; login?: string;
  body: string; more?: boolean;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: noCache });
}

// Bind ciphertext to its purpose so a cookie cannot be used as a queue message.
function seal(value: unknown, purpose: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
}

function open(value: string, purpose: string) {
  const data = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(purpose));
  cipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString());
}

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
  let delay = 200;
  while (Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, delay));
    await queue.receive(name, 'web', s => { results.push(open(String(s), name)); });
    if (results.length) return results[0]!;
    delay = Math.min(delay + 150, 1000);
  }
  throw new Error('Worker timeout');
}

const allowed = [
  /^GET \/(health|auth\/(session|me)|api\/capabilities|publishing|projects)$/,
  /^POST \/auth\/(login|logout)$/,
  /^GET \/api\/video-gen\/(status|jobs(\/[a-f0-9]{32}(\/media)?)?)$/,
  /^POST \/api\/video-gen\/jobs(\/[a-f0-9]{32}\/(cancel|open-in-editor))?$/,
  /^DELETE \/api\/video-gen\/jobs\/[a-f0-9]{32}$/,
  /^GET \/projects\/[a-f0-9]{32}(\/(clips|transcript|revisions|poster|clips\/1\/download))?$/,
];

async function handle(req: NextRequest, ctx: Context) {
  if (key.length !== 32) return json({ detail: 'GPU bridge unavailable' }, 503);
  const path = '/' + (await ctx.params).path.join('/');
  try {
    const queue = new PollingQueueClient({ region: 'iad1' });
    if (path === '/worker') return await worker(req, queue);
    if (req.method !== 'GET' && req.headers.get('origin') !== origin) {
      return json({ detail: 'Use the production Studio to submit requests.' }, 403);
    }
    if (path === '/auth/register') return json({ detail: 'Access is by approval only. Ask the owner to provision your account locally.' }, 403);
    if (!allowed.some(pattern => pattern.test(req.method + ' ' + path))) {
      return json({ detail: 'This feature is only available in local Studio.' }, 404);
    }
    let token = '';
    try { token = open(req.cookies.get(cookie)?.value || '', cookie); } catch { /* signed out */ }
    if (!token && path === '/auth/session') return json({ authenticated: false, account: null });
    if (!token && path !== '/health' && path !== '/auth/login') {
      return json({ detail: 'Sign in with an approved account.' }, 401);
    }
    const type = req.headers.get('content-type') || '';
    if (path === '/auth/login' && !type.startsWith('application/json')) return json({}, 415);
    const data = Buffer.from(await req.arrayBuffer());
    if (data.length > (path === '/api/video-gen/jobs' && token ? 4200000 : 4096)) {
      return json({ detail: 'Upload too large.' }, 413);
    }
    const id = randomBytes(16).toString('hex');
    const expires = Date.now() + 18000;
    const message = {
      id, expires, method: req.method, path, token, type, body: data.toString('base64'),
      variant: req.nextUrl.searchParams.get('variant') || 'output',
      range: req.headers.get('range') || '',
      ip: req.headers.get('x-real-ip') || 'web',
    };
    await queue.send(topic, seal(message, topic), { retentionSeconds: 60, idempotencyKey: id });
    const first = await waitForPart(queue, id, 0, path === '/health' ? expires : Date.now() + 65000);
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
      response.cookies.set(cookie, seal(first.login, cookie), {
        httpOnly: true, secure: true, path: '/', sameSite: 'lax', maxAge: 7 * 86400,
      });
    } else if (path === '/auth/logout' || first.status === 401) {
      response.cookies.set(cookie, '', { path: '/', secure: true, httpOnly: true, maxAge: 0 });
    }
    return response;
  } catch (e) {
    console.error('GPU request failed', e instanceof Error ? e.name : 'unknown');
    return json({ detail: 'The GPU worker is offline or busy. Please try again shortly.' }, 503);
  }
}

export { handle as GET, handle as POST, handle as DELETE };
