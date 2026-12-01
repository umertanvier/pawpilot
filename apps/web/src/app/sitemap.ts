import type { MetadataRoute } from 'next';
import { HELP_ARTICLES } from '@pawpilot/shared';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000';
  return [
    '',
    '/pricing',
    '/sign-up',
    '/help',
    ...HELP_ARTICLES.map((a) => `/help/${a.slug}`),
    '/support',
    '/privacy',
    '/terms',
  ].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: 'monthly',
  }));
}
