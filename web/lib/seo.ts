export const SITE_ORIGIN = 'https://clipper.chaseros.eu';
export const SITE_NAME = 'CLIPEX';
const WEB_STUDIO_ENABLED = process.env.CLIPPER_WEB_STUDIO_ENABLED === '1';
export const DEFAULT_TITLE = 'CLIPEX — Free AI Video Clipping Studio for Windows' + (WEB_STUDIO_ENABLED ? ' & Web' : '');
export const DEFAULT_DESCRIPTION =
  'CLIPEX is a free local AI video clipping studio and short-form video editor for Windows' + (WEB_STUDIO_ENABLED ? ' and the web' : '') + '. Turn long recordings into captioned vertical clips for YouTube Shorts, TikTok, and Reels with Faster-Whisper, active-speaker reframing, and up to 4K export.';
export const DEFAULT_OG_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: DEFAULT_TITLE,
} as const;

export function buildPublicMetadata(input: {
  title: string;
  description: string;
  path: string;
  ogTitle?: string;
}) {
  const fullTitle = input.ogTitle ?? `${input.title} | ${SITE_NAME}`;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      type: 'website' as const,
      siteName: SITE_NAME,
      locale: 'en_US',
      url: input.path,
      title: fullTitle,
      description: input.description,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: fullTitle,
      description: input.description,
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}

export const AI_PRODUCER_SLUGS = [
  'how-it-works',
  'presets',
  'revisions',
  'reference-style',
  'api',
] as const;

export const BUSINESS_SLUGS = [
  'api',
  'catalog-search',
  'teams',
  'security',
  'contact',
] as const;

export const FEATURE_SLUGS = [
  'clip-anything',
  'ai-b-roll',
  'editor',
  'ai-dubbing',
  'captions',
  'scheduler',
  'export-xml',
  'thumbnails',
  'ai-reframe',
  'brand-templates',
  'workspace',
  'enhance-speech',
  'api',
  'mcp',
  'gallery',
] as const;

export const SOLUTION_SLUGS = [
  'creators',
  'podcasters',
  'advertisers',
  'real-estate',
  'media',
  'agencies',
  'church',
  'marketers',
  'livestreamers',
  'ecommerce',
] as const;

export const RESOURCE_SLUGS = [
  'customer-stories',
  'blog',
  'learning-center',
  'help-center',
  'changelog',
] as const;

export const ROBOTS_DISALLOW_PATHS: string[] = [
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
];

export interface SitemapSpec {
  path: string;
  changeFrequency: 'weekly' | 'monthly';
  priority: number;
}

/**
 * Returns all public, indexable routes on clipper.chaseros.eu.
 * Excludes duplicate /features/ai-producer (308 -> /ai-producer), /download/windows,
 * and private/auth/app-shell/API routes.
 */
export function getPublicSitemapSpecs(): SitemapSpec[] {
  const entries: SitemapSpec[] = [
    { path: '/', changeFrequency: 'weekly', priority: 1.0 },
    { path: '/download', changeFrequency: 'weekly', priority: 0.95 },
    { path: '/ai-producer', changeFrequency: 'weekly', priority: 0.9 },
    { path: '/create', changeFrequency: 'weekly', priority: 0.9 },
    { path: '/pricing', changeFrequency: 'weekly', priority: 0.85 },
    { path: '/business', changeFrequency: 'weekly', priority: 0.85 },
    ...AI_PRODUCER_SLUGS.map((slug) => ({
      path: `/ai-producer/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...BUSINESS_SLUGS.map((slug) => ({
      path: `/business/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),
    ...FEATURE_SLUGS.map((slug) => ({
      path: `/features/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...SOLUTION_SLUGS.map((slug) => ({
      path: `/solutions/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...RESOURCE_SLUGS.map((slug) => ({
      path: `/resources/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),
    { path: '/privacy', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/terms', changeFrequency: 'monthly', priority: 0.4 },
  ];
  return entries;
}

export function buildRobotsConfig() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ROBOTS_DISALLOW_PATHS,
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}

/**
 * Serializes JSON-LD safely for embedding inside a <script type="application/ld+json"> tag.
 * Escapes HTML-significant characters so closing script tags or HTML injection are impossible.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
