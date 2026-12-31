// The Studio must learn gateway mode from the build, not from the hostname.
// Gateway mode (VERCEL set, CLIPPER_API_URL unset) sends /auth, /api and friends to /gpu, where only
// approved accounts reach the PC through the queue. Direct mode sends them straight to the engine,
// so every domain gets the full Studio. Run: node web/scripts/gateway-check.mjs (Node 22.18+).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(web, '..');
// next.config.ts is written for Next's CommonJS loader; give it the __dirname it expects.
globalThis.__dirname = web;

async function load(name, env) {
  const saved = { VERCEL: process.env.VERCEL, CLIPPER_API_URL: process.env.CLIPPER_API_URL };
  delete process.env.VERCEL;
  delete process.env.CLIPPER_API_URL;
  Object.assign(process.env, env);
  try {
    const config = (await import(`../next.config.ts?${name}`)).default;
    return { flag: config.env?.CLIPPER_GATEWAY, rewrites: await config.rewrites() };
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const cases = [
  ['gateway', { VERCEL: '1' }, true],
  ['direct', { VERCEL: '1', CLIPPER_API_URL: 'https://engine.example.test' }, false],
  ['local', {}, false],
];
for (const [name, env, gateway] of cases) {
  const { flag, rewrites } = await load(name, env);
  assert.equal(flag, gateway ? '1' : '', `${name}: CLIPPER_GATEWAY`);
  const auth = rewrites.find((rule) => rule.source.startsWith('/auth'));
  assert.ok(auth, `${name}: /auth rewrite`);
  assert.equal(auth.destination.startsWith('/gpu/'), gateway, `${name}: /auth goes to ${auth.destination}`);
}
console.log('next.config gateway flag matches the rewrites');

// The web Studio page hands the build's mode to the Studio; the desktop app never sets it.
const entry = readFileSync(path.join(web, 'app/studio/BrowserStudioEntry.tsx'), 'utf8');
assert.match(entry, /const gateway = process\.env\.CLIPPER_GATEWAY === '1';/, 'studio entry reads the build flag');
assert.match(entry, /<StudioLaunch [^>]*gateway=\{gateway\}/, 'studio entry passes the build flag');
const splash = readFileSync(path.join(repo, 'desktop/src/renderer/src/components/StartSplash.tsx'), 'utf8');
assert.match(splash, /<Studio [^>]*gateway=\{gateway\}/, 'StudioLaunch passes gateway on');

// No renderer code may guess the mode from where the page is served.
const renderer = path.join(repo, 'desktop/src/renderer/src');
const walk = (dir) => readdirSync(dir).flatMap((entry) => {
  const full = path.join(dir, entry);
  return statSync(full).isDirectory() ? walk(full) : /\.tsx?$/.test(entry) ? [full] : [];
});
const guesses = walk(renderer).filter((file) => /hostname\s*[!=]==?\s*['"]clipper-wheat/.test(readFileSync(file, 'utf8')));
assert.deepEqual(guesses.map((file) => path.relative(repo, file)), [], 'renderer keys behaviour on the wheat hostname');
console.log('Studio takes gateway mode from the build');
