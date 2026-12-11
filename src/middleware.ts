import { marketLocales, marketPath, marketDemoPath, marketLang } from './app/autopost/market-locales';
import { isSignedInPage } from './lib/signed-in-pages';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/* ------------------------------------------------------------------ */
/*  Edge-level IP rate limiting                                       */
/*                                                                    */
/*  The Edge Runtime keeps a single long-lived instance per region,   */
/*  so an in-memory Map here is significantly more effective than     */
/*  one inside a serverless function (which cold-starts frequently).  */
/*                                                                    */
/*  This is still best-effort — Vercel may recycle edge instances at  */
/*  any time. For strict guarantees, migrate to @upstash/ratelimit.   */
/* ------------------------------------------------------------------ */

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/** IP -> sliding-window counter */
const rateLimitMap = new Map<string, RateLimitEntry>();
/** Separate stricter rate limit map for auth endpoints */
const authRateLimitMap = new Map<string, RateLimitEntry>();

/** Requests allowed per window per IP (page navigations + API calls) */
const RATE_LIMIT_MAX = 600;
/** Auth endpoint: stricter limit (30 requests per minute — OAuth flow uses ~5 req per attempt) */
const AUTH_RATE_LIMIT_MAX = 30;
/** Window duration in ms (1 minute) */
const RATE_LIMIT_WINDOW_MS = 60_000;
/** Purge stale entries every N calls to keep the Map bounded */
const CLEANUP_INTERVAL = 1_000;
/** Entries older than this are eligible for purge */
const STALE_THRESHOLD_MS = 5 * 60_000; // 5 minutes
/** Maximum number of entries per rate-limit map to prevent memory exhaustion */
const MAX_ENTRIES = 10_000;

let callCounter = 0;

/**
 * Emergency cleanup when a map exceeds MAX_ENTRIES.
 * First removes expired entries, then drops the oldest 50%.
 */
function emergencyCleanup(map: Map<string, RateLimitEntry>): void {
  const now = Date.now();

  // Step 1: remove expired entries
  for (const [key, entry] of map) {
    if (now >= entry.resetAt) {
      map.delete(key);
    }
  }

  // Step 2: if still >= MAX_ENTRIES, drop the oldest half
  if (map.size >= MAX_ENTRIES) {
    const entries = [...map.entries()].sort(
      (a, b) => a[1].resetAt - b[1].resetAt,
    );
    const toDelete = Math.ceil(entries.length * 0.5);
    for (let i = 0; i < toDelete; i++) {
      map.delete(entries[i][0]);
    }
  }
}

/**
 * Returns `true` if the request is within the rate limit for the given IP.
 * Returns `false` (should 429) when the IP has exceeded the allowed
 * requests within the current window.
 *
 * @param ip - Client IP address
 * @param map - Which rate limit map to use
 * @param max - Maximum requests per window
 */
function checkRateLimit(
  ip: string,
  map: Map<string, RateLimitEntry> = rateLimitMap,
  max: number = RATE_LIMIT_MAX,
): boolean {
  const now = Date.now();

  // Periodic cleanup of stale entries
  callCounter++;
  if (callCounter >= CLEANUP_INTERVAL) {
    callCounter = 0;
    const cutoff = now - STALE_THRESHOLD_MS;
    for (const [key, entry] of rateLimitMap) {
      if (entry.resetAt < cutoff) {
        rateLimitMap.delete(key);
      }
    }
    for (const [key, entry] of authRateLimitMap) {
      if (entry.resetAt < cutoff) {
        authRateLimitMap.delete(key);
      }
    }
  }

  // Emergency cleanup if the map exceeds the size cap
  if (map.size >= MAX_ENTRIES) {
    emergencyCleanup(map);
  }

  const entry = map.get(ip);

  if (!entry || now > entry.resetAt) {
    // No record or window expired — start a fresh window
    map.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  entry.count++;
  return entry.count <= max;
}

/* ------------------------------------------------------------------ */
/*  Security headers                                                   */
/* ------------------------------------------------------------------ */
// NOTE: Security headers (CSP, HSTS, X-Frame-Options, Permissions-Policy,
// X-Content-Type-Options, Referrer-Policy, etc.) are applied once via
// next.config.ts `headers()` using src/lib/security-headers.ts.
// Do NOT duplicate them here — middleware headers stack with config headers,
// causing browsers to receive each header twice.

/** Create a NextResponse.next() — security headers applied by next.config.ts. */
function nextWithSecurityHeaders() {
  return NextResponse.next();
}

/* ------------------------------------------------------------------ */
/*  Auth.js v5 session cookie names                                   */
/* ------------------------------------------------------------------ */
const SESSION_COOKIE_NAMES = [
  'authjs.session-token',
  '__Secure-authjs.session-token',
  // Legacy next-auth v4 names (fallback during migration)
  'next-auth.session-token',
  '__Secure-next-auth.session-token',
];

/* ------------------------------------------------------------------ */
/*  Middleware                                                         */
/* ------------------------------------------------------------------ */

/**
 * Lightweight middleware that:
 *  1. Rate-limits requests by IP at the edge layer.
 *  2. Checks for the session cookie directly (instead of using the
 *     `auth()` wrapper, which requires Prisma / Node runtime).
 */
export default function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Static assets — let through immediately (no rate-limit cost)
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/gen/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/images/') ||
    pathname === '/sw.js' ||
    pathname === '/manifest.json' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    /\.\w{2,5}$/.test(pathname)
  ) {
    return nextWithSecurityHeaders();
  }

  // --- IP extraction (used for auth rate limiting only) ---
  const ip =
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';

  // NOTE: Global IP rate limiting removed — was causing false 429 for normal usage.
  // API-level rate limiting (per-user, per-endpoint) is enforced in tRPC/route handlers.

  // --- Stricter rate limiting for auth endpoints only (brute-force protection) ---
  // Removed analytics features (YouTube ToS compliance — Apr 2026)
  // /shorts-analytics, /tiktok-analytics, /analytics no longer exist.
  // Redirect to home so legacy bookmarks don't hit auth-gated 404.
  if (
    pathname === "/shorts-analytics" ||
    pathname === "/tiktok-analytics" ||
    pathname === "/analytics"
  ) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  // Renamed tool URLs (May 2026 — compliance: drop "YouTube X" branded slugs)
  // 301 permanent redirects preserve SEO ranking on rename.
  const TOOL_REDIRECTS: Record<string, string> = {
    "/tools/youtube-money-calculator": "/tools/revenue-calculator",
    "/tools/youtube-title-generator": "/tools/ai-title-generator",
    "/tools/youtube-tag-generator": "/tools/ai-tag-generator",
    "/tools/youtube-description-generator": "/tools/ai-description-generator",
    "/tools/youtube-thumbnail-size": "/tools/thumbnail-size-guide",
    "/tools/youtube-downloader": "/tools/video-inspector",
    // December 2026: TikTok Content Sharing Guidelines forbid tools that download TikTok videos
    // or strip its watermark. The page is retired; the API route answers 410.
    "/tools/tiktok-downloader": "/tools",
    // December 2026: the old TubeForge status page showed "Database: Outage" under "All Systems Operational" (the
    // health answer no longer reports the database) and statuses it never checked. The Auto Post status page
    // checks the studio, the queue and every network.
    "/status": "/autopost/en/status",
  };
  const redirectTo = TOOL_REDIRECTS[pathname];
  if (redirectTo) {
    return NextResponse.redirect(new URL(redirectTo, req.url), 301);
  }

  // Exclude /api/auth/session from rate limit — session checks are frequent
  // and not a brute-force vector (they just read the JWT cookie).
  if (pathname.startsWith('/api/auth/') && pathname !== '/api/auth/session') {
    if (!checkRateLimit(ip, authRateLimitMap, AUTH_RATE_LIMIT_MAX)) {
      return new NextResponse('Too Many Requests', {
        status: 429,
        headers: {
          'Retry-After': '60',
          'Content-Type': 'text/plain',
        },
      });
    }
  }

  // Log API requests (not static assets) — structured JSON for log aggregation
  if (pathname.startsWith('/api/')) {
    console.log(JSON.stringify({
      type: 'request',
      method: req.method,
      path: pathname,
      ip: ip,
      ua: req.headers.get('user-agent')?.substring(0, 50),
      ts: new Date().toISOString(),
    }));
  }

  // Public routes that don't require auth
  const publicPaths = [
    '/',
    '/login',
    '/register',
    '/pricing',
    '/blog',
    '/about',
    '/autopost',
    '/contact',
    '/help',
    '/compare',
    '/vpn',
    '/free-tools',
    '/api/free-tools',
    '/api/auth',
    '/api/cron',
    '/api/v1',
    '/docs',
    '/api/stripe/webhook',
    '/api/webhooks',
    '/api/health',
    '/api/analytics/vitals',
    '/api/free-tools',
    '/privacy',
    '/terms',
    '/support',
    '/delete-account',
    '/dpa',
    '/sla',
    '/security',
    '/free-tools',
    '/tools',
    '/changelog',
    '/status',
    '/gallery',
    '/api-docs',
    '/features',
    '/oferta',
  ];
  const isPublic = pathname === '/api/contact' || publicPaths.some(
    (p) => pathname === p || pathname.startsWith(p + '/'),
  );

  if (isPublic) {
    const response = nextWithSecurityHeaders();
    if (pathname.startsWith('/autopost')) {
      const pagePath = pathname.replace(/\/$/, '');
      const locale = marketLocales.find(code => pagePath === marketPath(code) || pagePath === marketDemoPath(code));
      if (locale) response.headers.set('Content-Language', marketLang(locale));
    }
    return response;
  }

  // Check for session cookie (Auth.js v5 uses different names in dev vs prod)
  const hasSession = SESSION_COOKIE_NAMES.some((name) => {
    const cookie = req.cookies.get(name);
    return cookie && cookie.value.length > 0;
  });

  if (!hasSession) {
    // A page that does not exist answers 404 for everyone. Only the signed-in pages send a guest to the login page;
    // before, any mistyped address led to the login form and then to "page not found" after signing in.
    if (!pathname.startsWith('/api/') && !isSignedInPage(pathname)) {
      return nextWithSecurityHeaders();
    }
    // API routes: return JSON 401 instead of redirect (fetch can't follow redirects to HTML)
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }
    // Page routes: redirect to login
    const loginUrl = new URL('/login', req.url);
    // Prevent open redirect: only allow internal paths (starting with / but not //)
    const safeCallback =
      pathname.startsWith('/') && !pathname.startsWith('//')
        ? pathname
        : '/dashboard';
    loginUrl.searchParams.set('callbackUrl', safeCallback);
    return NextResponse.redirect(loginUrl);
  }

  return nextWithSecurityHeaders();
}

export const config = {
  // Large uploads skip the middleware: it would buffer the body (proxyClientMaxBodySize).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/tools/video-translate|api/tools/mp4-to-gif|api/v1/mobile/uploads|api/v1/autopost-web/uploads).*)'],
};
