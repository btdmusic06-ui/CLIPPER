import { NextRequest, NextResponse } from 'next/server';
import { offlineHealth } from './engineOffline';

function apiBase() {
  return (process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
}

export async function proxyGenerator(req: NextRequest, enginePath: string, init?: { method?: string; body?: BodyInit | null }) {
  const headers = new Headers();
  for (const name of ['cookie', 'authorization', 'content-type']) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const method = init?.method || req.method;
  try {
    const response = await fetch(`${apiBase()}${enginePath}`, {
      method,
      headers,
      body: init?.body !== undefined ? init.body : (method === 'GET' || method === 'HEAD' ? undefined : await req.arrayBuffer()),
      cache: 'no-store',
    });
    if (response.status === 502 || response.status === 503) {
      return NextResponse.json(offlineHealth(), { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
    }
    return new NextResponse(await response.arrayBuffer(), {
      status: response.status,
      headers: {
        'Cache-Control': 'private, no-store',
        'content-type': response.headers.get('content-type') || 'application/octet-stream',
      },
    });
  } catch {
    return NextResponse.json(offlineHealth(), { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
