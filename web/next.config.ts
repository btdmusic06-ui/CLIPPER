import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.join(__dirname, '..');
const studioDir = path.join(repoRoot, 'desktop/src/renderer/src');
const api = process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000';
// Gateway mode: on Vercel without CLIPPER_API_URL, the engine routes go to /gpu, which reaches the
// PC through the queue for approved accounts only. Otherwise they go straight to the engine.
const gateway = Boolean(process.env.VERCEL && !process.env.CLIPPER_API_URL);
// Public deployments are desktop-only until the owner explicitly enables browser processing.
// Local development keeps the existing browser editor, with an explicit override in either direction.
const webStudioEnabled = process.env.CLIPEX_WEB_STUDIO === '1' ||
  (process.env.NODE_ENV === 'development' && process.env.CLIPEX_WEB_STUDIO !== '0');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: repoRoot,
  // Built in, so the Studio follows the same mode as the rewrites below (see app/studio/page.tsx).
  env: { CLIPPER_GATEWAY: gateway ? '1' : '', CLIPPER_WEB_STUDIO_ENABLED: webStudioEnabled ? '1' : '0' },
  experimental: {
    middlewareClientMaxBodySize: '4096mb',
  },
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      '@studio': studioDir,
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@studio': studioDir,
    };
    config.resolve.modules = [
      path.join(__dirname, 'node_modules'),
      'node_modules',
    ];
    // Shared editor CSS is text for its shadow root, never site-global CSS.
    const cssRules = config.module.rules.find((rule: { oneOf?: unknown[] }) => Array.isArray(rule?.oneOf));
    if (!cssRules) throw new Error('Cannot locate Next CSS rules for the shared workspace');
    cssRules.oneOf.unshift({
      // Only these two explicitly shared workspace stylesheets are imported
      // as strings, not injected into the site's global stylesheet pipeline.
      resource: [
        path.join(__dirname, 'public', 'workspace.css'),
        path.join(studioDir, 'workspace', 'gaming-split.css'),
      ],
      resourceQuery: /^\?raw$/,
      type: 'asset/source',
    });
    return config;
  },
  async headers() {
    const privateApiNoStore = [
      { key: 'Cache-Control', value: 'private, no-store' },
      { key: 'CDN-Cache-Control', value: 'no-store' },
      { key: 'Vercel-CDN-Cache-Control', value: 'no-store' },
    ];
    const privateNoStore = [...privateApiNoStore, { key: 'Referrer-Policy', value: 'no-referrer' }];
    return [
      { source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      ] },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'clipper-wheat.vercel.app' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      ...['/health', '/auth/:path*', '/projects/:path*', '/api/:path*', '/publishing/:path*', '/gpu/:path*', '/mcp'].map(
        (source) => ({ source, headers: privateApiNoStore }),
      ),
      { source: '/auth/qr/:path*', headers: privateNoStore },
      { source: '/auth/session', headers: privateNoStore },
      { source: '/pair/:path*', headers: [...privateNoStore, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/login', headers: [...privateApiNoStore, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/signup', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/forgot-password', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/reset-password', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/account/:path*', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/admin', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/studio', headers: [...privateApiNoStore, { key: 'X-Robots-Tag', value: 'noindex, follow' }] },
      {
        source: '/media/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/brand/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/features/ai-producer',
        destination: '/ai-producer',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    if (gateway) {
      return ['health', 'auth/:path*', 'api/:path*', 'projects/:path*', 'publishing'].map(
        (source) => ({ source: '/' + source, destination: '/gpu/' + source }),
      );
    }
    return [
      { source: '/auth/:path*', destination: `${api}/auth/:path*` },
      { source: '/projects', destination: `${api}/projects` },
      { source: '/projects/:path*', destination: `${api}/projects/:path*` },
      { source: '/api/:path*', destination: `${api}/api/:path*` },
      { source: '/health', destination: `${api}/health` },
      // AI apps (Claude, ChatGPT and others) sign in and call CLIPPER here.
      { source: '/mcp', destination: `${api}/mcp` },
      { source: '/oauth/:path*', destination: `${api}/oauth/:path*` },
      { source: '/.well-known/:path(oauth-.*)', destination: `${api}/.well-known/:path` },
      { source: '/.well-known/:path(oauth-.*)/mcp', destination: `${api}/.well-known/:path/mcp` },
      { source: '/publishing', destination: `${api}/publishing` },
      { source: '/publishing/:path*', destination: `${api}/publishing/:path*` },
    ];
  },
};

export default nextConfig;
