/** Preserve streaming Range responses while propagating downstream cancellation to Chromium net.fetch. */
export interface ProxyCancellation {
  signal: AbortSignal;
  abort: () => void;
  detach: () => void;
}

export function proxyCancellation(signal: AbortSignal): ProxyCancellation {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const detach = () => signal.removeEventListener('abort', abort);
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  return { signal: controller.signal, abort, detach };
}

/** Authentication is carried by a private cookie or bearer, not by the media URL.
 * Never allow Chromium or a downstream client to reuse authorized bytes after sign-out.
 */
export function privateApiHeaders(init?: ConstructorParameters<typeof Headers>[0]): Headers {
  const headers = new Headers(init);
  headers.set('Cache-Control', 'private, no-store, max-age=0');
  const vary = (headers.get('Vary') || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!vary.includes('*')) {
    for (const value of ['Cookie', 'Authorization']) {
      if (!vary.some(existing => existing.toLowerCase() === value.toLowerCase())) vary.push(value);
    }
    headers.set('Vary', vary.join(', '));
  }
  return headers;
}

export function privateApiResponse(response: Response): Response {
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: privateApiHeaders(response.headers),
  });
}

export function forwardProxyResponse(response: Response, cancellation: ProxyCancellation): Response {
  if (!response.body) {
    cancellation.detach();
    return privateApiResponse(response);
  }
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          cancellation.detach();
          controller.close();
        } else {
          controller.enqueue(value);
        }
      } catch (error) {
        cancellation.detach();
        controller.error(error);
      }
    },
    async cancel(reason) {
      cancellation.detach();
      cancellation.abort();
      try { await reader.cancel(reason); } catch { /* upstream may already be aborted */ }
    },
  });
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: privateApiHeaders(response.headers),
  });
}
