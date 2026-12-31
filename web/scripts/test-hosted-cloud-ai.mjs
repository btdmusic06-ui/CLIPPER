// Verifies Hosted Studio explicitly blocks BYOK routes and never queues customer keys to the owner PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helperPath = path.join(root, 'app', 'lib', 'hostedCloudAi.ts');
const gpuRoutePath = path.join(root, 'app', 'gpu', '[...path]', 'route.ts');
const hostedRoutePath = path.join(root, 'app', 'api', 'hosted', 'cloud-ai', '[[...path]]', 'route.ts');
const nativeWebRoutePath = path.join(root, 'app', 'api', 'native', 'cloud-ai', '[[...path]]', 'route.ts');

const helperSrc = fs.readFileSync(helperPath, 'utf8');
const gpuSrc = fs.readFileSync(gpuRoutePath, 'utf8');
const hostedSrc = fs.readFileSync(hostedRoutePath, 'utf8');
const nativeWebSrc = fs.readFileSync(nativeWebRoutePath, 'utf8');
// Verify each route's actual import resolves to the same guard module on disk.
for (const [routePath, routeSrc] of [[gpuRoutePath, gpuSrc], [hostedRoutePath, hostedSrc], [nativeWebRoutePath, nativeWebSrc]]) {
  const match = routeSrc.match(/from\s+['"]([^'"]*\/hostedCloudAi)['"]/);
  assert.ok(match, `Expected hosted guard import in ${routePath}`);
  assert.equal(path.resolve(path.dirname(routePath), `${match[1]}.ts`), helperPath);
}

// Extract pure isCloudAiPath logic from hostedCloudAi.ts by running with node --experimental-strip-types or inline check
const { isCloudAiPath, HOSTED_BYOK_BLOCKED_PAYLOAD } = await import(new URL('../app/lib/hostedCloudAi.ts', import.meta.url));

for (const blockedPath of [
  '/api/native/cloud-ai',
  '/api/native/cloud-ai/video/key',
  '/api/native/cloud-ai/video/jobs',
  '/api/native/%63loud-ai/video/key',
  '//api/native/cloud-ai',
  '/api/hosted/cloud-ai',
  '/api/hosted/cloud-ai/keys',
  '/api/native/cloud-ai/%E0%A4%A',
]) {
  assert.equal(isCloudAiPath(blockedPath), true, `Expected blocked path: ${blockedPath}`);
}

for (const safePath of ['/health', '/api/capabilities', '/api/video-gen/status', '/projects']) {
  assert.equal(isCloudAiPath(safePath), false, `Unexpected block on path: ${safePath}`);
}

assert.equal(HOSTED_BYOK_BLOCKED_PAYLOAD.available, false);
assert.equal(HOSTED_BYOK_BLOCKED_PAYLOAD.blocked, true);
assert.equal(HOSTED_BYOK_BLOCKED_PAYLOAD.mode, 'hosted');

assert.ok(gpuSrc.includes('isCloudAiPath(path)'), 'GPU gateway must explicitly block cloud-ai requests');
assert.ok(gpuSrc.includes('isCloudAiPath(job.path)'), 'GPU worker poll must never forward cloud-ai jobs to owner PC');
assert.ok(hostedSrc.includes('status: 501'), 'Hosted cloud-ai route must return 501');
assert.ok(nativeWebSrc.includes('status: 403'), 'Web native cloud-ai route must return 403');
assert.ok(helperSrc.includes('private, no-store'), 'Hosted BYOK responses must set private, no-store');

console.log('hosted-cloud-ai checks passed');
