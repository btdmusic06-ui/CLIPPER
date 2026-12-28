import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.join(__dirname, '..');
const studioDir = path.join(repoRoot, 'desktop/src/renderer/src');
const api = process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000';
// Gateway mode: on Vercel without CLIPPER_API_URL, the engine routes go to /gpu, which reaches the
// PC through the queue for approved accounts only. Otherwise they go straight to the engine.
const gateway = Boolean(process.env.VERCEL && !process.env.CLIPPER_API_URL);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: repoRoot,
  // Built in, so the Studio follows the same mode as the rewrites below (see app/studio/page.tsx).
  env: { CLIPPER_GATEWAY: gateway ? '1' : '' },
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
    // The shared editor uses Vite's ?raw convention to inject its stylesheet
    // inside a shadow root. Import that one file as text before Next's normal
    // CSS loaders; don't extract its rules into the surrounding site.
    const cssRules = config.module.rules.find((rule: { oneOf?: unknown[] }) => Array.isArray(rule?.oneOf));
    if (!cssRules) throw new Error('Cannot locate Next CSS rules for the shared workspace');
    cssRules.oneOf.unshift({
      resource: path.join(__dirname, 'public', 'workspace.css'),
      resourceQuery: /^\?raw$/,
      type: 'asset/source',
    });
    return config;
  },
  async headers() {
    return [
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
