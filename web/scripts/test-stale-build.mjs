import assert from 'node:assert/strict';
import test from 'node:test';
import { isStaleBuildError, claimStaleBuildReload, STALE_BUILD_RELOAD_KEY } from '../app/lib/staleBuild.ts';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test('a missing code file from an older website version counts as a stale build', () => {
  const webpack = new Error('Loading chunk 9504 failed.\n(error: https://clipper.chaseros.eu/_next/static/chunks/9504.41e2aaab8709f246.js)');
  webpack.name = 'ChunkLoadError';
  assert.equal(isStaleBuildError(webpack), true);
  assert.equal(isStaleBuildError(new Error('Loading chunk 9504 failed.')), true);
  assert.equal(isStaleBuildError(new Error('Loading CSS chunk 312 failed.')), true);
  assert.equal(isStaleBuildError(new TypeError('Failed to fetch dynamically imported module: https://x/a.js')), true);
  assert.equal(isStaleBuildError(new TypeError('Importing a module script failed.')), true);
});

test('ordinary errors are not treated as a stale build', () => {
  assert.equal(isStaleBuildError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isStaleBuildError(new Error('The upload failed (HTTP 500).')), false);
  assert.equal(isStaleBuildError(null), false);
  assert.equal(isStaleBuildError(undefined), false);
});

test('the page reloads once by itself, not over and over', () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  assert.equal(claimStaleBuildReload(storage, now), true);
  assert.equal(storage.getItem(STALE_BUILD_RELOAD_KEY), String(now));
  // The reload came back with the same error within a minute: stop and let the person choose.
  assert.equal(claimStaleBuildReload(storage, now + 5_000), false);
  // A later update gets its own automatic reload.
  assert.equal(claimStaleBuildReload(storage, now + 5 * 60_000), true);
});

test('without storage it never reloads by itself, so it cannot loop', () => {
  const blocked = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.equal(claimStaleBuildReload(blocked, 1), false);
  assert.equal(claimStaleBuildReload(null, 1), false);
});
