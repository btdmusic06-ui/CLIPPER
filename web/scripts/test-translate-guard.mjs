import assert from 'node:assert/strict';
import fs from 'node:fs';
import { refuseTranslate, TRANSLATE_MAX_REQUESTS, TRANSLATE_WINDOW_MS } from '../lib/translateGuard.ts';

const request = (headers) => ({ headers: new Headers(headers) });
process.env.VERCEL = '1';
const now = 1_000_000;
assert.equal(refuseTranslate(request({ 'sec-fetch-site': 'same-origin', 'x-real-ip': 'a' }), now), null);
assert.equal(refuseTranslate(request({ origin: 'https://clipex.test', host: 'clipex.test', 'x-real-ip': 'a' }), now), null);
for (const headers of [
  {},
  { host: 'clipex.test' },
  { 'sec-fetch-site': 'cross-site', origin: 'https://clipex.test', host: 'clipex.test' },
  { 'sec-fetch-site': 'same-site' },
  { origin: 'https://other.test', host: 'clipex.test' },
  { origin: 'null', host: 'clipex.test' },
]) assert.equal(refuseTranslate(request(headers), now), 403, JSON.stringify(headers));

const page = (ip) => request({ 'sec-fetch-site': 'same-origin', 'x-real-ip': ip });
for (let i = 0; i < TRANSLATE_MAX_REQUESTS; i += 1) assert.equal(refuseTranslate(page('b'), now), null);
assert.equal(refuseTranslate(page('b'), now), 429);
assert.equal(refuseTranslate(page('c'), now), null);
assert.equal(refuseTranslate(page('b'), now + TRANSLATE_WINDOW_MS), null);

delete process.env.VERCEL;
for (let i = 0; i < TRANSLATE_MAX_REQUESTS; i += 1) assert.equal(refuseTranslate(page(String(i)), now), null);
assert.equal(refuseTranslate(request({ 'sec-fetch-site': 'same-origin', 'x-forwarded-for': 'another' }), now), 429);
assert.equal(refuseTranslate(page('new'), now + TRANSLATE_WINDOW_MS), null);

// The route must refuse before it reads the body or calls a paid provider.
const route = fs.readFileSync(new URL('../app/i18n-translate/route.ts', import.meta.url), 'utf8');
const handler = route.slice(route.indexOf('export async function POST'));
assert.ok(handler.indexOf('refuseTranslate(request)') > 0);
assert.ok(handler.indexOf('refuseTranslate(request)') < handler.indexOf('readBoundedBody(request'));
assert.ok(handler.indexOf('readBoundedBody(request') < handler.indexOf('GOOGLE_TRANSLATE_API_KEY'));
assert.ok(!handler.includes('request.json()'));
console.log('translate guard checks passed');
