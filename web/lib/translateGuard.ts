// The translate route can spend the owner's paid translation quota, so it only serves this
// site's own pages and only at a rate a person browsing can reach. The counter lives in this
// server instance; it slows abuse down but is not a billing cap.
export const TRANSLATE_BODY_LIMIT = 64 * 1024;
export const TRANSLATE_WINDOW_MS = 60_000;
export const TRANSLATE_MAX_REQUESTS = 120;
const MAX_CLIENTS = 5000;

const clients = new Map<string, { start: number; count: number }>();

function sameSite(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site !== null) return site === 'same-origin';
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The HTTP status to refuse with, or null when the request may go on. */
export function refuseTranslate(req: Request, now = Date.now()): 403 | 429 | null {
  if (!sameSite(req)) return 403;
  // Direct self-hosted requests share a window; only Vercel supplies trusted IP headers.
  const client = process.env.VERCEL === '1'
    ? req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'web'
    : 'web';
  const seen = clients.get(client);
  if (seen && now - seen.start < TRANSLATE_WINDOW_MS) {
    if (seen.count >= TRANSLATE_MAX_REQUESTS) return 429;
    seen.count += 1;
    return null;
  }
  clients.delete(client);
  if (clients.size >= MAX_CLIENTS) {
    const oldest = clients.keys().next().value;
    if (oldest !== undefined) clients.delete(oldest);
  }
  clients.set(client, { start: now, count: 1 });
  return null;
}
