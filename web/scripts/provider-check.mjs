import assert from 'node:assert/strict';
import { begin, describeProviderError, finish, enabledProviders, site } from '../app/gpu/providers.ts';

const providers = ['google', 'github', 'microsoft', 'discord'];
for (const name of providers) {
  const variable = 'CLIPPER_' + name.toUpperCase();
  process.env[variable + '_ID'] = 'client-fixture';
  process.env[variable + '_SECRET'] = 'secret-fixture';
}
assert.deepEqual(enabledProviders(), providers);
for (const provider of providers) {
  const { url, flow } = await begin(provider);
  assert.equal(url.searchParams.get('redirect_uri'), site + '/gpu/oauth/' + provider + '/callback');
  assert.equal(url.searchParams.get('state'), flow.state);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const params = new URLSearchParams({ code: 'example-code', state: flow.state });
  await assert.rejects(() => finish(provider, flow, new URLSearchParams('state=mismatch')), /Invalid sign-in state/);
  await assert.rejects(() => finish(provider, { ...flow, expires: 0 }, params), /Invalid sign-in state/);
  await assert.rejects(() => finish(provider, { ...flow, provider: 'other' }, params), /Invalid sign-in state/);
  const original = globalThis.fetch;
  try {
    let count = 0;
    globalThis.fetch = async (input, init) => {
      count++;
      if (count === 1) {
        const form = new URLSearchParams(init.body);
        assert.equal(form.get('code_verifier'), flow.verifier);
        assert.equal(form.get('redirect_uri'), url.searchParams.get('redirect_uri'));
        return Response.json({ access_token: 'fixture', token_type: 'Bearer' });
      }
      assert.equal(new Headers(init.headers).get('authorization')?.toLowerCase(), 'bearer fixture');
      return Response.json({ id: 123 });
    };
    if (provider === 'google') {
      // Google must reject a token response that omits its signed ID token.
      await assert.rejects(() => finish(provider, flow, params));
      assert.equal(count, 1);
    } else {
      assert.deepEqual(await finish(provider, flow, params), { provider, subject: '123' });
      assert.equal(count, 2);
    }
  } finally { globalThis.fetch = original; }
  console.log(provider, 'flow checks passed');
}

{
  const { flow } = await begin('github');
  const params = new URLSearchParams({ code: 'example-code', state: flow.state });
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({
      error: 'incorrect_client_credentials',
      error_description: 'bad',
    });
    let summary = '';
    await assert.rejects(() => finish('github', flow, params), (err) => {
      summary = describeProviderError(err);
      return true;
    });
    assert.ok(summary.includes('OAUTH_INVALID_RESPONSE'), summary);
    assert.ok(summary.includes('oauth=incorrect_client_credentials'), summary);
    assert.ok(!summary.includes('secret-fixture'), summary);
    console.log('github error diagnostic check passed:', summary);
  } finally { globalThis.fetch = original; }
}

{
  const { flow } = await begin('github');
  const original = globalThis.fetch;
  try {
    let count = 0;
    globalThis.fetch = async () => {
      count++;
      if (count === 1) return Response.json({ access_token: 'fixture', token_type: 'Bearer' });
      return Response.json({ id: 123 });
    };
    assert.deepEqual(
      await finish('github', flow, new URLSearchParams({
        code: 'example-code',
        state: flow.state,
        iss: 'https://github.com/login/oauth',
      })),
      { provider: 'github', subject: '123' },
    );
    assert.equal(count, 2);
    await assert.rejects(
      () => finish('github', flow, new URLSearchParams({
        code: 'example-code',
        state: flow.state,
        iss: 'https://github.com',
      })),
      (err) => describeProviderError(err).includes('OAUTH_INVALID_RESPONSE'),
    );
    assert.equal(count, 2);
    console.log('github RFC 9207 issuer checks passed');
  } finally { globalThis.fetch = original; }
}
