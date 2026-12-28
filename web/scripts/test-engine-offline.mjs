import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isGeneratorRelayPath, offlinePayload, relayOrQueue, writeQueueFile } from '../app/lib/engineRelay.ts';

test('relay paths cover mcp and generator routes', () => {
  assert.equal(isGeneratorRelayPath('/mcp'), true);
  assert.equal(isGeneratorRelayPath('/api/generator/presets'), true);
  assert.equal(isGeneratorRelayPath('/projects'), false);
  assert.deepEqual(offlinePayload(true), { status: 'engine_offline', queued: true });
});

test('a 502 from the engine becomes queued JSON instead of a raw gateway error', async () => {
  const calls = [];
  const reply = await relayOrQueue({
    upstream: 'http://127.0.0.1:8000',
    path: '/mcp',
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer test', 'content-type': 'application/json' }),
    body: '{"jsonrpc":"2.0"}',
    fetchImpl: async (url) => {
      calls.push(String(url));
      return new Response('Bad Gateway', { status: 502 });
    },
    enqueue: async (job) => {
      calls.push(job.path);
      return { queued: true, job_id: 'abc' };
    },
  });
  assert.equal(reply.status, 200);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(reply.body)), {
    status: 'engine_offline',
    queued: true,
    job_id: 'abc',
  });
  assert.ok(calls.includes('/mcp'));
});

test('a healthy engine is proxied and binary frames stay intact', async () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const reply = await relayOrQueue({
    upstream: 'http://127.0.0.1:8000',
    path: '/api/generator/jobs/aa/frames/0',
    method: 'GET',
    headers: new Headers(),
    fetchImpl: async (url) => {
      if (String(url).endsWith('/health')) return Response.json({ status: 'ok' });
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    },
    enqueue: async () => {
      throw new Error('healthy engine must not queue');
    },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.contentType, 'image/png');
  assert.deepEqual([...reply.body], [...png]);
});

test('queue files are written atomically for the local engine to drain', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'clipex-queue-'));
  const result = await writeQueueFile(dir, {
    id: 'a'.repeat(32),
    method: 'POST',
    path: '/api/generator/batches',
    body: { concepts: [] },
    headers: { authorization: 'Bearer test' },
    status: 'queued',
  });
  assert.equal(result.queued, true);
  const names = await readdir(dir);
  assert.deepEqual(names, ['a'.repeat(32) + '.json']);
  const saved = JSON.parse(await readFile(path.join(dir, names[0]), 'utf8'));
  assert.equal(saved.path, '/api/generator/batches');
});
