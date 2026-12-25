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

export function forwardProxyResponse(response: Response, cancellation: ProxyCancellation): Response {
  if (!response.body) {
    cancellation.detach();
    return response;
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
    headers: response.headers,
  });
}
