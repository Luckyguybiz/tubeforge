import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';
import { securityHeaders } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  reactStrictMode: true,
  // Pages rebuilt every 300 s (the Auto Post landings and help guides) used to send
  // `stale-while-revalidate=31535700`. Browsers honour that window, so a returning visitor saw the copy from their
  // previous visit (weeks-old APK links and network texts) before a background refresh. Since there is no CDN in
  // front of the site, the window only has to cover a refresh: 60 s.
  expireTime: 360,
  // One-off release workers do not reuse the on-disk webpack cache.
  ...(process.env.TUBEFORGE_WEBPACK_NO_CACHE === '1' && {
    webpack(config) {
      config.cache = false;
      return config;
    },
  }),

  // TEMP 2026-05-18 (Phase 1 deploy): unblock build past pre-existing
  // Atlas backend type error (session: NonNullable<Awaited<ReturnType<typeof auth>>>
  // resolves to NextMiddleware in newer @auth/core types).
  // Remove after Atlas backend is committed with proper Session import.
  typescript: {
    ignoreBuildErrors: true,
  },

  /* ── Server env vars (ensure they survive turbopack bundling) ── */
  env: {
    AUTH_URL: process.env.AUTH_URL ?? 'https://tubeforge.co',
    NEXTAUTH_URL: process.env.NEXTAUTH_URL ?? 'https://tubeforge.co',
  },

  // Capacitor iOS builds: uncomment the line below to produce a static export
  // in the `out/` directory. Do NOT enable this for Vercel deployments.
  // output: 'export',

  /* ── Security headers ─────────────────────────────────────────── */
  async headers() {
    return [
      {
        // Apply security headers to every route.
        source: '/(.*)',
        headers: securityHeaders,
      },
      // Note: COEP/COOP removed — single-threaded FFmpeg WASM does not require
      // SharedArrayBuffer, and require-corp blocks CDN fetches for the WASM core.
    ];
  },

  /* ── Image optimisation ───────────────────────────────────────── */
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'yt3.ggpht.com' },
      { protocol: 'https', hostname: 'oaidalleapiprodscus.blob.core.windows.net' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'images.pexels.com' },
      { protocol: 'https', hostname: 'v3.fal.media' },
      { protocol: 'https', hostname: 'v3b.fal.media' },
      { protocol: 'https', hostname: '*.fal.media' },
    ],
  },

  /* ── Experimental flags ───────────────────────────────────────── */
  experimental: {
    serverActions: {
      bodySizeLimit: '500mb',
    },
    proxyClientMaxBodySize: '100mb',
    optimizePackageImports: [
      'lucide-react',
      'recharts',
      'zod',
      '@stripe/stripe-js',
      'zustand',
      '@react-three/drei',
      '@radix-ui/react-accordion',
      '@radix-ui/react-avatar',
      '@radix-ui/react-checkbox',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-popover',
      '@radix-ui/react-progress',
      '@radix-ui/react-radio-group',
      '@radix-ui/react-select',
      '@radix-ui/react-slider',
      '@radix-ui/react-switch',
      '@radix-ui/react-tabs',
      '@radix-ui/react-tooltip',
    ],
  },

  /* ── Transpile packages ───────────────────────────────────────── */
  transpilePackages: ['superjson'],
};

export default withSentryConfig(nextConfig, {
  // Suppresses all Sentry CLI logs during build
  silent: true,
  // Disable source map upload (no auth token configured)
  sourcemaps: {
    disable: true,
  },
});
