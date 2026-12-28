export type BrowserEngineAvailability = 'ready' | 'auth-required' | 'unavailable';

/**
 * Anonymous, bounded check of the existing same-origin health endpoint.
 * Neither an auth decision nor a promise that a browser job will succeed.
 */
export async function checkBrowserEngine(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5000,
  signal?: AbortSignal,
): Promise<BrowserEngineAvailability> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  let resolveAbort: () => void = () => {};
  const abandoned = new Promise<BrowserEngineAvailability>((resolve) => {
    resolveAbort = () => resolve('unavailable');
  });
  controller.signal.addEventListener('abort', resolveAbort, { once: true });
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, timeoutMs);
  async function probe(): Promise<BrowserEngineAvailability> {
    if (controller.signal.aborted) return 'unavailable';
    try {
      const response = await fetchImpl('/health', {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });
      // An auth/access requirement is not an engine outage. Let the existing
      // Studio handle sign-in and authorization, never reinterpret its policy.
      if (response.status === 401 || response.status === 403) return 'auth-required';
      if (!response.ok) return 'unavailable';
      const health: unknown = await response.json();
      return health && typeof health === 'object' && 'status' in health && health.status === 'ok'
        ? 'ready'
        : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }
  try {
    return await Promise.race([probe(), abandoned]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', resolveAbort);
  }
}
