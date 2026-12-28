// Shared website-only guard. No browser request may activate the local Stickman creator.
const desktopNotice = 'Stickman Creator is only available in CLIPEX Desktop Studio for Windows.';
const headers = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

export function retiredCreatorResponse() {
  return Response.json({ status: 'desktop_only', detail: desktopNotice, queued: false }, { status: 410, headers });
}

// Check decoded and normalized forms; middleware sees incoming paths before fallback rewrites.
function forms(pathname: string): string[] {
  const values = [pathname];
  let value = pathname;
  for (let i = 0; i < 8; i++) {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      values.push(decoded);
      value = decoded;
    } catch { break; }
  }
  return values.flatMap((form) => {
    const basic = form.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').split(/[?#]/, 1)[0];
    const parts: string[] = [];
    for (const part of basic.split('/')) {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    }
    return [basic, '/' + parts.join('/')];
  });
}

export function isRetiredCreatorPath(pathname: string): boolean {
  return forms(pathname).some((form) => /^(?:\/gpu)?\/api\/(?:generator|native\/stickman)(?:\/|$)/.test(form));
}

export function isNoncanonicalMcpPath(pathname: string): boolean {
  return pathname !== '/mcp' && pathname !== '/gpu/mcp' && forms(pathname).some((form) => /^\/(?:gpu\/)?mcp\/?$/.test(form));
}

const retiredTools = new Set([
  'list_generation_presets', 'create_storyboard', 'generate_short', 'generate_batch',
  'get_generation_job', 'schedule_youtube_short',
  'get_job_status', 'regenerate_keyframe', 'regenerate_shot', 'get_keyframe', 'list_batches',
  'get_batch_status', 'get_generator_job', 'list_generator_presets', 'create_stickman_short',
  'generate_stickman_short', 'quote_generator', 'quote_generation', 'quote_short',
]);

export function isRetiredCreatorTool(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const normalized = name.trim().toLowerCase().replace(/[.\s\-/]+/g, '_');
  return retiredTools.has(normalized) || /(?:^|_)(?:stickman|generator)(?:_|$)/.test(normalized);
}

type RpcMessage = { id?: unknown; method?: unknown; params?: { name?: unknown } };

// Do not forward malformed requests or mixed batches containing a retired tool.
// This also prevents public offline job persistence for those calls.
export function guardPublicMcp(body: string): Response | null {
  let parsed: unknown;
  try { parsed = JSON.parse(body); }
  catch { return Response.json({ error: 'Invalid JSON-RPC request' }, { status: 400, headers }); }
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  if (messages.length === 0 || !messages.every((message) => message && typeof message === 'object' && !Array.isArray(message))) {
    return Response.json({ error: 'Invalid JSON-RPC request' }, { status: 400, headers });
  }
  if (!(messages as RpcMessage[]).every((message) => {
    if (typeof message.method === 'string') {
      return message.method !== 'tools/call' || typeof message.params?.name === 'string';
    }
    // MCP can also send a response to a server request (e.g. roots/list). It is
    // not an invocation. Preserve well-formed response messages and unrelated streams.
    return !Object.hasOwn(message, 'method') && Object.hasOwn(message, 'id') &&
      Object.hasOwn(message, 'result') !== Object.hasOwn(message, 'error');
  })) {
    return Response.json({ error: 'Invalid JSON-RPC request' }, { status: 400, headers });
  }
  const retired = (messages as RpcMessage[]).some((message) => isRetiredCreatorTool(message.method) ||
    (message.method === 'tools/call' && isRetiredCreatorTool(message.params?.name)));
  if (!retired) return null;
  const errors = (messages as RpcMessage[]).map((message) => ({
    jsonrpc: '2.0', id: message.id ?? null,
    error: { code: -32000, message: desktopNotice, data: { status: 'desktop_only', queued: false } },
  }));
  return Response.json(Array.isArray(parsed) ? errors : errors[0], { status: 410, headers });
}
