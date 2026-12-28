import { NextResponse } from 'next/server';
import { offlineHealth } from '../../lib/engineOffline';

export const dynamic = 'force-dynamic';

function apiBase() {
  return (process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
}

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const response = await fetch(`${apiBase()}/health`, { cache: 'no-store' });
    if (response.status === 502 || response.status === 503) {
      return NextResponse.json(offlineHealth(), { status: 200, headers });
    }
    const text = await response.text();
    return new NextResponse(text, {
      status: response.status,
      headers: { ...headers, 'content-type': response.headers.get('content-type') || 'application/json' },
    });
  } catch {
    return NextResponse.json(offlineHealth(), { status: 200, headers });
  }
}
