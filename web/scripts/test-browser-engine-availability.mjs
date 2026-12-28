import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBrowserEngine } from '../app/lib/browserEngineAvailability.ts';

test('healthy anonymous request uses the existing route and does not send cookies or cache health', async () => {
  const probe = async (url, init) => {
    assert.equal(url, '/health');
    assert.equal(init.method, 'GET');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    return Response.json({status:'ok'});
  };
  assert.equal(await checkBrowserEngine(probe), 'ready');
});

test('connection failures, proxy outage, and non-health content show outage guidance', async () => {
  for (const response of [
    new Response('Bad Gateway', {status:502}),
    new Response('Unavailable', {status:503}),
    new Response('Not found', {status:404}),
    new Response('<html>Cached static page</html>', {status:200}),
    Response.json({status:'busy'}),
  ]) {
    assert.equal(await checkBrowserEngine(async () => response), 'unavailable');
  }
  assert.equal(await checkBrowserEngine(async () => { throw new Error('network error'); }), 'unavailable');
});

test('auth errors preserve the existing sign-in flow', async () => {
  for (const status of [401,403]) {
    assert.equal(await checkBrowserEngine(async () => new Response(null,{status})), 'auth-required');
  }
});

test('a hanging connection is bounded and aborted', async () => {
  let signal;
  const result = await checkBrowserEngine(async (_url, init) => {
    signal = init.signal;
    return new Promise(() => {});
  }, 10);
  assert.equal(result,'unavailable');
  assert(signal.aborted);
});

test('cancellation and a fresh retry do not reuse cached outage state', async () => {
  const controller = new AbortController();
  const pending = checkBrowserEngine(async () => new Promise(() => {}), 1000, controller.signal);
  controller.abort();
  assert.equal(await pending, 'unavailable');
  assert.equal(await checkBrowserEngine(async () => Response.json({status:'ok'})), 'ready');
});
