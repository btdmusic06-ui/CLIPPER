import { expect, it, vi } from 'vitest';
import { forwardProxyResponse, proxyCancellation } from './proxyResponse';

it('forwards partial media range metadata and cancels the upstream stream when the consumer stops', async () => {
  const renderer = new AbortController();
  const upstream = proxyCancellation(renderer.signal);
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); },
    cancel,
  });
  const result = forwardProxyResponse(new Response(body, {
    status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '12', 'Content-Range': 'bytes 0-11/48', 'Accept-Ranges': 'bytes' },
  }), upstream);
  expect(result.status).toBe(206);
  expect(result.headers.get('content-type')).toBe('video/mp4');
  expect(result.headers.get('content-length')).toBe('12');
  expect(result.headers.get('content-range')).toBe('bytes 0-11/48');
  expect(result.headers.get('accept-ranges')).toBe('bytes');
  const reader = result.body!.getReader();
  expect((await reader.read()).value).toEqual(new Uint8Array([1, 2, 3]));
  await reader.cancel();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(upstream.signal.aborted).toBe(true);
});

it('forwards request cancellation to net.fetch signal and preserves JSON/auth response metadata', async () => {
  const renderer = new AbortController();
  const upstream = proxyCancellation(renderer.signal);
  const result = forwardProxyResponse(Response.json({ ok: true }, {
    status: 200, headers: { 'Set-Cookie': 'synthetic=only; HttpOnly', 'Cache-Control': 'no-store' },
  }), upstream);
  expect(result.status).toBe(200);
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(result.headers.get('set-cookie')).toContain('synthetic=only');
  expect(await result.json()).toEqual({ ok: true });
  const pending = proxyCancellation(renderer.signal);
  renderer.abort();
  expect(pending.signal.aborted).toBe(true);
  pending.detach();
});

it('preserves empty HEAD/204 response status and headers', () => {
  const controller = new AbortController();
  const response = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  expect(forwardProxyResponse(response, proxyCancellation(controller.signal))).toBe(response);
});
