/** Explicit Hosted Studio BYOK block helper.
 *
 * Hosted Studio currently has no independently verified multi-tenant auth and
 * encrypted server-side key vault outside the owner PC gateway. Rather than
 * exposing pretend UI or routing customer keys through the owner PC queue,
 * hosted BYOK endpoints are explicitly blocked.
 */

export const HOSTED_BYOK_NO_CACHE_HEADERS: Record<string, string> = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Cookie, Authorization, Origin',
};

export const HOSTED_BYOK_BLOCKED_PAYLOAD = {
  available: false,
  blocked: true,
  mode: 'hosted' as const,
  detail:
    'Hosted Studio BYOK is explicitly blocked. Secure server-side per-account key execution independent of the owner PC is not enabled in this hosted deployment. Use CLIPEX Windows Desktop for OS-encrypted per-account AI Director and Premium Video (Higgsfield) keys.',
};

export function isCloudAiPath(rawPath: string): boolean {
  let normalized = rawPath;
  try {
    normalized = decodeURIComponent(rawPath);
  } catch {
    return true;
  }
  const lower = normalized.toLowerCase().replace(/\/{2,}/g, '/');
  return (
    lower === '/api/native/cloud-ai' ||
    lower.startsWith('/api/native/cloud-ai/') ||
    lower === '/api/hosted/cloud-ai' ||
    lower.startsWith('/api/hosted/cloud-ai/')
  );
}
