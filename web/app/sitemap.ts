import type { MetadataRoute } from 'next';
import { getPublicSitemapSpecs, SITE_ORIGIN } from '../lib/seo';

const BUILD_DATE = new Date();

export default function sitemap(): MetadataRoute.Sitemap {
  return getPublicSitemapSpecs().map((entry) => ({
    url: `${SITE_ORIGIN}${entry.path}`,
    lastModified: BUILD_DATE,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
