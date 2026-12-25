import * as oidc from 'openid-client';

// The one origin registered as the callback with every provider app. Other domains of the
// site hand sign-in over to it (see handoff.ts). Change it only after registering
// <origin>/gpu/oauth/<provider>/callback with each provider.
function callbackOrigin(value: string | undefined) {
  try {
    const url = new URL(value?.trim() || '');
    if (url.protocol === 'https:') return url.origin;
  } catch { /* use the default */ }
  return 'https://clipper-wheat.vercel.app';
}
export const site = callbackOrigin(process.env.CLIPPER_OAUTH_ORIGIN);
const providers = {
  google: {
    issuer: 'https://accounts.google.com',
    authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    token_endpoint: 'https://oauth2.googleapis.com/token',
    jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
    scope: 'openid email',
  },
  github: {
    issuer: 'https://github.com/login/oauth',
    authorization_endpoint: 'https://github.com/login/oauth/authorize',
    token_endpoint: 'https://github.com/login/oauth/access_token',
    resource: 'https://api.github.com/user',
    scope: '',
  },
  microsoft: {
    issuer: 'https://login.microsoftonline.com/common/v2.0',
    authorization_endpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token_endpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    resource: 'https://graph.microsoft.com/v1.0/me?$select=id',
    scope: 'User.Read',
  },
  discord: {
    issuer: 'https://discord.com',
    authorization_endpoint: 'https://discord.com/oauth2/authorize',
    token_endpoint: 'https://discord.com/api/oauth2/token',
    resource: 'https://discord.com/api/v10/users/@me',
    scope: 'identify',
  },
};
export type Provider = keyof typeof providers;
export type Identity = { provider: Provider; subject: string; verified_gmail?: string };
// origin and bind are set when another domain handed this sign-in over (handoff.ts).
type Flow = {
  state: string; nonce: string; verifier: string; provider: Provider; expires: number;
  origin?: string; bind?: string;
};

function credentials(provider: Provider) {
  const name = 'CLIPPER_' + provider.toUpperCase();
  return { id: process.env[name + '_ID']?.trim(), secret: process.env[name + '_SECRET']?.trim() };
}

export function enabledProviders() {
  return (Object.keys(providers) as Provider[]).filter(provider => {
    const { id, secret } = credentials(provider);
    return id && secret;
  });
}

function config(provider: Provider) {
  const { id, secret } = credentials(provider);
  if (!id || !secret) throw new Error('Unavailable provider');
  const client = new oidc.Configuration(providers[provider], id, secret);
  if (provider === 'google') oidc.enableNonRepudiationChecks(client);
  client.timeout = 12;
  return client;
}

export async function begin(provider: Provider, back: { origin?: string; bind?: string } = {}) {
  const flow: Flow = {
    provider, state: oidc.randomState(), nonce: oidc.randomNonce(),
    verifier: oidc.randomPKCECodeVerifier(), expires: Date.now() + 600000, ...back,
  };
  const scope = providers[provider].scope;
  const url = oidc.buildAuthorizationUrl(config(provider), {
    redirect_uri: site + '/gpu/oauth/' + provider + '/callback',
    response_type: 'code', state: flow.state,
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier),
    ...(scope ? { scope } : {}),
    ...(provider === 'google' ? { nonce: flow.nonce, prompt: 'select_account' } : {}),
  });
  return { url, flow };
}

export async function finish(provider: Provider, flow: Flow, params: URLSearchParams): Promise<Identity> {
  if (flow.provider !== provider || flow.expires < Date.now() || params.get('state') !== flow.state) {
    throw new Error('Invalid sign-in state');
  }
  const client = config(provider);
  const callback = new URL(site + '/gpu/oauth/' + provider + '/callback');
  callback.search = params.toString();
  const tokens = await oidc.authorizationCodeGrant(client, callback, {
    pkceCodeVerifier: flow.verifier, expectedState: flow.state,
    ...(provider === 'google' ? { expectedNonce: flow.nonce, idTokenExpected: true } : {}),
  });
  if (provider === 'google') {
    const claims = tokens.claims();
    if (!claims?.sub) throw new Error('No Google identity');
    const email = claims.email;
    return {
      provider, subject: claims.sub,
      ...(claims.email_verified === true && typeof email === 'string' && email.toLowerCase().endsWith('@gmail.com')
        ? { verified_gmail: email } : {}),
    };
  }
  const response = await oidc.fetchProtectedResource(
    client, tokens.access_token, new URL(providers[provider].resource), 'GET', null,
    new Headers({ Accept: 'application/json', 'User-Agent': 'CLIPPER-Studio' }),
  );
  if (!response.ok) throw new Error('Unable to verify identity');
  const { id } = await response.json();
  if ((!Number.isSafeInteger(id) && typeof id !== 'string') || !id) throw new Error('No provider identity');
  return { provider, subject: String(id) };
}

export function describeProviderError(e: unknown): string {
  if (!(e instanceof Error)) return 'unknown';
  const err = e as Error & {
    code?: unknown;
    error?: unknown;
    cause?: unknown;
    response?: { status?: unknown };
  };
  const parts = [err.name];
  if (typeof err.code === 'string') parts.push(err.code);
  if (typeof err.error === 'string') parts.push('oauth=' + err.error);
  if (typeof err.response?.status === 'number') parts.push('http=' + err.response.status);
  const inner = err.cause as {
    status?: unknown;
    code?: unknown;
    cause?: { body?: { error?: unknown } };
  } | undefined;
  if (inner && typeof inner === 'object') {
    if (typeof inner.status === 'number') parts.push('http=' + inner.status);
    if (typeof inner.code === 'string' && inner.code !== err.code) parts.push(inner.code);
    const bodyErr = inner.cause?.body?.error;
    if (typeof bodyErr === 'string') parts.push('oauth=' + bodyErr);
  }
  return parts.join(' ');
}
