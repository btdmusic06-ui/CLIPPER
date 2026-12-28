import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPending, parseManifest, sampleConcepts, toRfc3339 } from '../app/create/batchPlan.ts';

test('sample manifest has 30 concepts and batch 1 is the first three pending rows', () => {
  const concepts = sampleConcepts(30);
  assert.equal(concepts.length, 30);
  assert.equal(concepts[0].id, '01');
  assert.equal(concepts[29].id, '30');
  assert.deepEqual(nextPending(concepts, 3).map((item) => item.id), ['01', '02', '03']);
  concepts[0].status = 'done';
  assert.deepEqual(nextPending(concepts, 3).map((item) => item.id), ['02', '03', '04']);
});

test('manifest JSON loads lanes and publish time becomes RFC 3339', () => {
  const concepts = parseManifest(JSON.stringify({
    concepts: [{ id: '01', lane: 'lessons', title: 'Share', hook: 'One cookie.', takeaway: 'Share it.' }],
  }));
  assert.equal(concepts[0].lane, 'lessons');
  assert.match(toRfc3339('2026-12-29T07:00'), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});
