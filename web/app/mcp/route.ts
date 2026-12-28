import { NextRequest, NextResponse } from 'next/server';
import { offlineJsonRpc, persistOfflineJob } from '../../lib/engineOffline';

export const dynamic = 'force-dynamic';

function apiBase() {
  return (process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
}

function offline(body: string) {
  const queued = persistOfflineJob(body);
  return NextResponse.json(offlineJsonRpc(body, queued), {
    status: 200,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function proxy(req: NextRequest) {
  const body = req.method === 'GET' ? '' : await req.text();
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
