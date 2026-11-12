import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000';
  return ['', '/pricing', '/sign-up', '/support', '/privacy', '/terms'].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: 'monthly',
  }));
}
