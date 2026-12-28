import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FALLBACK_RELEASE,
  LATEST_API_URL,
  LATEST_YML_URL,
  formatBytes,
  formatReleaseDate,
  getLatestRelease,
  isAllowedReleaseUrl,
  parseGithubReleasePayload,
  parseLatestYml,
} from '../lib/latestRelease.ts';
import {
  AI_PRODUCER_SLUGS,
  BUSINESS_SLUGS,
  FEATURE_SLUGS,
  RESOURCE_SLUGS,
  SITE_ORIGIN,
  SOLUTION_SLUGS,
  buildRobotsConfig,
  getPublicSitemapSpecs,
  serializeJsonLd,
} from '../lib/seo.ts';
import { AI_PRODUCER_NAV, BUSINESS_NAV, FEATURES, RESOURCES, SOLUTIONS } from '../app/lib/catalog.ts';

const SAMPLE_LATEST_YML = `version: 1.0.33
files:
  - url: CLIPPER-Setup-1.0.33.exe
    sha512: 2EEUqWmHsDz1U5fhn1soHMgp9TVjKAcVNa6aulMbK6EAkkCPf9rol2pohQRikDCQcAaXC56IcCb66mFxt02M+A==
    size: 122601001
path: CLIPPER-Setup-1.0.33.exe
sha512: 2EEUqWmHsDz1U5fhn1soHMgp9TVjKAcVNa6aulMbK6EAkkCPf9rol2pohQRikDCQcAaXC56IcCb66mFxt02M+A==
releaseDate: '2026-12-26T23:13:07.919Z'
`;

test('parseLatestYml parses valid electron-builder latest.yml and builds allowlisted URL', () => {
  const parsed = parseLatestYml(SAMPLE_LATEST_YML);
  assert(parsed);
  assert.equal(parsed.version, '1.0.33');
  assert.equal(parsed.tag, 'v1.0.33');
  assert.equal(parsed.setupFilename, 'CLIPPER-Setup-1.0.33.exe');
  assert.equal(
    parsed.setupUrl,
    'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
  );
  assert.equal(parsed.setupSizeBytes, 122601001);
  assert.equal(parsed.releaseDate, '2026-12-26T23:13:07.919Z');
});

test('parseLatestYml rejects unsafe filenames, path traversal, and bad versions', () => {
  assert.equal(parseLatestYml('version: 1.0.33\npath: ../evil.exe\n'), null);
  assert.equal(parseLatestYml('version: 1.0.33\npath: https://evil.example/a.exe\n'), null);
  assert.equal(parseLatestYml('version: 1.0.33\npath: script.ps1\n'), null);
  assert.equal(parseLatestYml('version: ../bad\npath: CLIPPER-Setup-1.0.33.exe\n'), null);
  assert.equal(parseLatestYml(''), null);
});

test('isAllowedReleaseUrl strictly blocks open-redirect candidates', () => {
  assert(
    isAllowedReleaseUrl(
      'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
    ),
  );
  for (const bad of [
    'http://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
    'https://evil.example/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
    'https://github.com/other-user/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
    'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/../../other/evil.exe',
    'https://user:pass@github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.33/CLIPPER-Setup-1.0.33.exe',
    'javascript:alert(1)',
    'not-a-url',
  ]) {
    assert.equal(isAllowedReleaseUrl(bad), false, `Expected rejected URL: ${bad}`);
  }
});

test('parseGithubReleasePayload rejects untrusted download URLs and parses valid assets', () => {
  const rejected = parseGithubReleasePayload({
    tag_name: 'v1.0.34',
    assets: [
      {
        name: 'CLIPPER-Setup-1.0.34.exe',
        size: 123456,
        browser_download_url: 'https://evil.example/CLIPPER-Setup-1.0.34.exe',
      },
    ],
  });
  assert.equal(rejected, null);

  const valid = parseGithubReleasePayload({
    tag_name: 'v1.0.34',
    published_at: '2026-12-28T10:00:00Z',
    assets: [
      {
        name: 'CLIPPER-Setup-1.0.34.exe',
        size: 123000000,
        digest: 'sha256:' + 'a'.repeat(64),
        browser_download_url:
          'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.34/CLIPPER-Setup-1.0.34.exe',
      },
      {
        name: 'CLIPPER-1.0.34-portable.exe',
        size: 112000000,
        digest: 'sha256:' + 'b'.repeat(64),
        browser_download_url:
          'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.34/CLIPPER-1.0.34-portable.exe',
      },
    ],
  });
  assert(valid);
  assert.equal(valid.version, '1.0.34');
  assert.equal(valid.setupSha256, 'a'.repeat(64));
  assert.equal(valid.portableSha256, 'b'.repeat(64));
  assert.equal(valid.portableFilename, 'CLIPPER-1.0.34-portable.exe');
});

test('getLatestRelease uses latest.yml without touching GitHub API for redirects', async () => {
  const called = [];
  const fakeFetch = async (url) => {
    called.push(String(url));
    return new Response(SAMPLE_LATEST_YML, { status: 200 });
  };
  const info = await getLatestRelease({ fetchImpl: fakeFetch, includeApiDetails: false });
  assert.deepEqual(called, [LATEST_YML_URL]);
  assert.equal(info.version, '1.0.33');
  assert.equal(info.source, 'latest-yml');
  assert(isAllowedReleaseUrl(info.setupUrl));
});

test('getLatestRelease does not attach stale fallback checksum when another version comes from latest.yml and API is rate-limited', async () => {
  const newerYml = SAMPLE_LATEST_YML.replaceAll('1.0.33', '1.0.34');
  const fakeFetch = async (url) => {
    if (String(url) === LATEST_YML_URL) return new Response(newerYml, { status: 200 });
    if (String(url) === LATEST_API_URL) return new Response('rate limited', { status: 403 });
    throw new Error('unexpected url');
  };
  const info = await getLatestRelease({ fetchImpl: fakeFetch, includeApiDetails: true });
  assert.equal(info.version, '1.0.34');
  assert.equal(
    info.setupUrl,
    'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.34/CLIPPER-Setup-1.0.34.exe',
  );
  assert.equal(info.setupSha256, null);
  assert.equal(info.portableUrl, null);
});

test('getLatestRelease falls back cleanly to verified v1.0.38 (never v1.0.5) when offline', async () => {
  const failingFetch = async () => {
    throw new Error('network down');
  };
  const info = await getLatestRelease({ fetchImpl: failingFetch, includeApiDetails: true });
  assert.equal(info.source, 'fallback');
  assert.equal(info.version, FALLBACK_RELEASE.version);
  assert.equal(info.version, '1.0.38');
  assert.equal(info.setupSha256, '428ee698d74d5b848a8af03ad8a3cc7133ed59420ba063a93ae0ab23ab13fcd1');
  assert.equal(info.portableSha256, 'be9a34dfa32cde63e18c2c2901b8b783c016a75da1a7166d1ec8ffb393897bb0');
  assert(!info.setupUrl.includes('v1.0.5'));
  assert(isAllowedReleaseUrl(info.setupUrl));
});

test('formatBytes and formatReleaseDate format values cleanly', () => {
  assert.equal(formatBytes(122601001), '116.9 MB');
  assert.equal(formatBytes(111631724), '106.5 MB');
  assert.equal(formatBytes(null), null);
  assert.equal(formatBytes(0), null);
  assert.equal(formatReleaseDate('2026-12-26T23:24:53Z'), '2026-12-26');
  assert.equal(formatReleaseDate('not-a-date'), null);
});

test('sitemap emits exact 47 unique public URLs and matches catalog slugs without duplicates or private paths', () => {
  const specs = getPublicSitemapSpecs();
  const paths = specs.map((s) => s.path);
  const uniquePaths = new Set(paths);

  assert.equal(paths.length, 47);
  assert.equal(uniquePaths.size, 47);
  assert.ok(!paths.includes('/create'));

  // Catalog parity check
  assert.deepEqual(
    [...FEATURE_SLUGS],
    FEATURES.filter((f) => f.slug !== 'ai-producer').map((f) => f.slug),
  );
  assert.deepEqual([...SOLUTION_SLUGS], SOLUTIONS.map((s) => s.slug));
  assert.deepEqual([...RESOURCE_SLUGS], RESOURCES.map((r) => r.slug));
  assert.deepEqual(
    [...AI_PRODUCER_SLUGS],
    AI_PRODUCER_NAV.filter((x) => x.slug !== '').map((x) => x.slug),
  );
  assert.deepEqual(
    [...BUSINESS_SLUGS],
    BUSINESS_NAV.filter((x) => x.slug !== '').map((x) => x.slug),
  );

  // Forbidden paths must never appear in sitemap
  for (const forbidden of [
    '/features/ai-producer',
    '/download/windows',
    '/studio',
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password',
    '/account/billing',
    '/admin',
    '/pair/test',
    '/gpu/health',
  ]) {
    assert(!uniquePaths.has(forbidden), `Forbidden path found in sitemap: ${forbidden}`);
  }
});

test('robots config allows root, disallows private/API paths, and points to canonical sitemap', () => {
  const cfg = buildRobotsConfig();
  assert.equal(cfg.sitemap, `${SITE_ORIGIN}/sitemap.xml`);
  assert.equal(cfg.host, SITE_ORIGIN);
  assert.equal(cfg.rules[0].allow, '/');
  for (const requiredDisallow of [
    '/api/',
    '/auth/',
    '/gpu/',
    '/projects/',
    '/oauth/',
    '/mcp',
    '/publishing',
    '/admin',
    '/account/',
    '/pair/',
    '/forgot-password',
    '/reset-password',
  ]) {
    assert(
      cfg.rules[0].disallow.includes(requiredDisallow),
      `Missing disallow rule: ${requiredDisallow}`,
    );
  }
});

test('serializeJsonLd escapes HTML-significant characters to prevent script breakout', () => {
  const serialized = serializeJsonLd({ name: '</script><img src=x onerror=1>&' });
  assert(!serialized.includes('<'));
  assert(!serialized.includes('>'));
  assert(!serialized.includes('&'));
  assert.equal(JSON.parse(serialized).name, '</script><img src=x onerror=1>&');
});
