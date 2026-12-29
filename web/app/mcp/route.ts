import { NextRequest, NextResponse } from 'next/server';
import { readBoundedBody } from '../../lib/boundedBody';
import { offlineJsonRpc } from '../../lib/engineOffline';
import { guardPublicMcp } from '../../lib/retiredCreator';

export const dynamic = 'force-dynamic';

function apiBase() {
  return (process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
}

function offline(body: string) {
  return NextResponse.json(offlineJsonRpc(body), {
    status: 503,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function proxy(req: NextRequest) {
  const data = req.method === 'GET' ? new Uint8Array(0) : await readBoundedBody(req, 512000);
  if (data === null) return NextResponse.json({ detail: 'Upload too large.' }, { status: 413, headers: { 'Cache-Control': 'private, no-store' } });
  const body = new TextDecoder().decode(data);
  if (req.method !== 'GET') {
    const denied = guardPublicMcp(body);
    if (denied) return denied;
  }
  if (process.env.VERCEL && !process.env.CLIPPER_API_URL) return offline(body);
  try {
    const headers = new Headers();
    const auth = req.headers.get('authorization');
    if (auth) headers.set('authorization', auth);
    const type = req.headers.get('content-type');
    if (type) headers.set('content-type', type);
    const response = await fetch(`${apiBase()}/mcp`, {
      method: req.method,
      headers,
      body: req.method === 'GET' ? undefined : body,
      cache: 'no-store',
    });
    if (response.status === 502 || response.status === 503) return offline(body);
    const text = await response.text();
    return new NextResponse(text, {
      status: response.status,
      headers: {
        'Cache-Control': 'private, no-store',
        'content-type': response.headers.get('content-type') || 'application/json',
      },
    });
  } catch {
    return offline(body);
  }
}

export async function POST(req: NextRequest) {
  return proxy(req);
}

export async function GET(req: NextRequest) {
  return proxy(req);
}
