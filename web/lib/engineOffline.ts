export function offlineHealth() {
  return { status: 'engine_offline', queued: false };
}

export function offlineJsonRpc(body: string) {
  let id: unknown = null;
  try {
    const msg = JSON.parse(body) as { id?: unknown };
    id = msg.id ?? null;
  } catch { /* malformed input */ }
  return {
    jsonrpc: '2.0', id,
    error: { code: -32000, message: 'Engine offline. No job was queued.', data: offlineHealth() },
  };
}
