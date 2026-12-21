import path from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = path.join(__dirname, '..');
const studioDir = path.join(repoRoot, 'desktop/src/renderer/src');
const api = process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: repoRoot,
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
    if (process.env.VERCEL && !process.env.CLIPPER_API_URL) {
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
