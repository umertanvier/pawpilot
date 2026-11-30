import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000';
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/pricing', '/privacy', '/terms', '/support', '/sign-up'],
        disallow: [
          '/api/',
          '/dashboard',
          '/settings',
          '/welcome',
          '/pets',
          '/contacts',
          '/inbox',
          '/assistant',
          '/health',
          '/calendar',
          '/notifications',
          '/family',
          '/sitter',
          '/wallet',
          '/vet-bills',
          '/admin',
          '/invite/',
          '/share/',
          '/auth/',
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
