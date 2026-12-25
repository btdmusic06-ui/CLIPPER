// Checks provider sign-in started on a domain other than the registered callback domain.
// Run with Node 23.6+ (or 22.18+): node web/scripts/handoff-check.mjs. Needs no npm install.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  acceptHandoff, beginHandoff, bindCookie, engineCookie, loginCookies, originOf, receiveIdentity, returnIdentity, sealer,
} from '../app/gpu/handoff.ts';

const s = sealer(randomBytes(32));
const site = 'https://clipper-wheat.vercel.app';
const here = 'https://clipper.chaseros.eu';
const identity = { provider: 'google', subject: '1234567890' };

// Host header -> origin. Only plain domain names count.
assert.equal(originOf('clipper.chaseros.eu'), here);
assert.equal(originOf('Clipper.Chasory.com'), 'https://clipper.chasory.com');
for (const bad of ['', null, undefined, 'localhost', 'evil.com/x', 'a.com:443', 'a..b', '-a.com', 'a.com@b.com', 'a b.com']) {
  assert.equal(originOf(bad), null, String(bad));
}

// Full round trip: chaseros -> wheat (provider callback) -> back to chaseros.
const start = beginHandoff(s, 'google', here, site);
assert.equal(start.url.origin, site);
assert.equal(start.url.pathname, '/gpu/oauth/google');
const back = acceptHandoff(s, 'google', start.url.searchParams.get('from'));
assert.equal(back.origin, here);
const ret = returnIdentity(s, 'google', identity, back);
assert.equal(ret.origin, here);
assert.equal(ret.pathname, '/gpu/oauth/google/callback');
const handoff = ret.searchParams.get('handoff');
assert.deepEqual(receiveIdentity(s, 'google', handoff, start.cookie, here), identity);
console.log('handoff round trip passed');

// The result only signs in the browser that started, for that provider and domain.
const otherBrowser = beginHandoff(s, 'google', here, site).cookie;
assert.throws(() => receiveIdentity(s, 'google', handoff, otherBrowser, here), /Invalid sign-in handoff/);
assert.throws(() => receiveIdentity(s, 'google', handoff, '', here));
assert.throws(() => receiveIdentity(s, 'github', handoff, start.cookie, here), /Invalid sign-in handoff/);
assert.throws(() => receiveIdentity(s, 'google', handoff, start.cookie, 'https://clipper.chasory.com'), /Invalid sign-in handoff/);
assert.throws(() => acceptHandoff(s, 'github', start.url.searchParams.get('from')), /Invalid sign-in handoff/);

// Values are bound to their purpose and to this deployment's key.
assert.throws(() => acceptHandoff(s, 'google', start.cookie));
assert.throws(() => receiveIdentity(s, 'google', start.url.searchParams.get('from'), start.cookie, here));
assert.throws(() => receiveIdentity(s, 'google', s.seal({ identity, provider: 'google', origin: here, bind: 'x', expires: Date.now() + 1e5 }, bindCookie), start.cookie, here));
const stranger = sealer(randomBytes(32));
assert.throws(() => acceptHandoff(s, 'google', beginHandoff(stranger, 'google', here, site).url.searchParams.get('from')));
assert.throws(() => acceptHandoff(s, 'google', s.seal({ origin: 'https://evil.example/x', bind: 'b', provider: 'google', expires: Date.now() + 1e5 }, 'clipper-handoff-start')), /Invalid sign-in handoff/);

// Expiry.
const realNow = Date.now;
try {
  Date.now = () => realNow() + 121000;
  assert.throws(() => receiveIdentity(s, 'google', handoff, start.cookie, here), /Invalid sign-in handoff/);
  Date.now = () => realNow() + 601000;
  assert.throws(() => acceptHandoff(s, 'google', start.url.searchParams.get('from')), /Invalid sign-in handoff/);
} finally { Date.now = realNow; }
console.log('handoff rejection checks passed');

// A worker login is "<approval>.<engine session>". With direct rewrites (CLIPPER_API_URL) the
// engine reads only clipper_session, so a provider sign-in must set it as well.
const token = 'Abc_def-123456789012345678901234567890abcd';
const login = 'a'.repeat(32) + '.' + token;
const gateway = loginCookies(s, '__Host-clipper_gpu', login, false);
assert.deepEqual(gateway.map(c => c.name), ['__Host-clipper_gpu']);
assert.equal(s.open(gateway[0].value, '__Host-clipper_gpu'), login);
const direct = loginCookies(s, '__Host-clipper_gpu', login, true);
assert.deepEqual(direct.map(c => c.name), ['__Host-clipper_gpu', engineCookie]);
assert.equal(direct[1].value, token);
for (const bad of ['', 'nodot', '.' + token, 'a'.repeat(32) + '.short', 'a'.repeat(32) + '.bad;cookie=' + token]) {
  assert.throws(() => loginCookies(s, '__Host-clipper_gpu', bad, true), /Invalid login/, bad);
}
console.log('login cookie checks passed');
