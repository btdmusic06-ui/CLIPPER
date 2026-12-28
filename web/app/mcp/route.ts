import { NextRequest, NextResponse } from 'next/server';
import { relayOrQueue } from '../lib/engineRelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noCache = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
};

function gatewayMode() {
  return Boolean(process.env.VERCEL && !process.env.CLIPPER_API_URL);
}

function upstream(): string {
  return (process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
}

async function proxy(req: NextRequest) {
  if (gatewayMode()) {
    const { handle } = await import('../gpu/[...path]/route');
    return handle(req, { params: Promise.resolve({ path: ['mcp'] }) });
  }
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text();
  const reply = await relayOrQueue({
    upstream: upstream(),
    path: '/mcp' + (req.nextUrl.search || ''),
    method: req.method,
    headers: req.headers,
    body,
  });
  return new NextResponse(Buffer.from(reply.body), {
    status: reply.status,
    headers: { ...noCache, 'content-type': reply.contentType },
  });
}

export { proxy as GET, proxy as POST, proxy as DELETE };
