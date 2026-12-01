import type { MetadataRoute } from 'next';

const PRIVATE = ['/api/', '/dashboard', '/editor', '/settings', '/billing', '/admin', '/preview'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      // Meta fetches Facebook Reels from the signed media links and requires robots.txt to allow it.
      { userAgent: 'facebookexternalhit', allow: ['/', '/api/v1/mobile/media/'], disallow: PRIVATE },
    ],
    sitemap: 'https://tubeforge.co/sitemap.xml',
  };
}
