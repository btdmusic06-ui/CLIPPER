import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const QUEUEABLE = new Set(['generate_short', 'generate_batch', 'schedule_youtube_short', 'create_storyboard']);

export function offlineHealth() {
  return { status: 'engine_offline', queued: true };
}

export function offlineJsonRpc(body: string, queued: boolean) {
  let id: unknown = null;
  try {
    const msg = JSON.parse(body) as { id?: unknown };
    id = msg.id ?? null;
  } catch {
    id = null;
  }
  return {
    jsonrpc: '2.0',
    id,
    result: {
      content: [{ type: 'text', text: JSON.stringify({ status: 'engine_offline', queued }) }],
      isError: false,
    },
  };
}

export function queueableTool(body: string): string | null {
  try {
    const msg = JSON.parse(body) as { method?: string; params?: { name?: string } };
    if (msg.method !== 'tools/call') return null;
    const name = msg.params?.name || '';
    return QUEUEABLE.has(name) ? name : null;
  } catch {
    return null;
  }
}

export function persistOfflineJob(body: string, dir = process.env.CLIPPER_OFFLINE_QUEUE || ''): boolean {
  const tool = queueableTool(body);
  if (!tool) return false;
  const folder = dir || path.join(process.cwd(), '.data', 'mcp-offline');
  try {
    mkdirSync(folder, { recursive: true });
    const file = path.join(folder, 'queue.json');
    let items: unknown[] = [];
    try {
      items = JSON.parse(readFileSync(file, 'utf8')) as unknown[];
      if (!Array.isArray(items)) items = [];
    } catch {
      items = [];
    }
    items.push({ tool, body, queued_at: new Date().toISOString() });
    writeFileSync(file, JSON.stringify(items, null, 2));
    return true;
  } catch {
    return false;
  }
}
