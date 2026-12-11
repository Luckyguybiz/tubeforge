import { appleBrowserCallback, appleStatePrefix } from '@/lib/autopost/apple-browser';
import { handlers, getLastAuthError } from '@/server/auth';
import { NextRequest, NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';
import { withRuRequest } from '@/lib/ru-data/context';
import { ruLoginErrorPath } from '@/lib/ru-data/gate';
import { ruDataFailedWithin } from '@/lib/ru-data/store';
import { STATE_PREFIX as CONNECT_STATE_PREFIX, handleConnectCallback } from '@/lib/autopost/youtube-connect';

const log = createLogger('auth-route');

/** Known Auth.js v5 actions — anything else is a bot/scanner probe */
const KNOWN_AUTH_ACTIONS = new Set([
  'signin', 'signout', 'callback', 'session', 'csrf',
  'providers', 'error', 'verify-request',
]);

/**
 * Ensure the request is a proper NextRequest with nextUrl.
 * Next.js 16 may pass different request types to route handlers,
 * and NextAuth's reqWithEnvURL() requires nextUrl.
 */
function ensureNextRequest(req: NextRequest): NextRequest {
  if (req.nextUrl) return req;
  // Wrap plain Request as NextRequest to add nextUrl
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new NextRequest(req.url, req as any);
}

/**
 * Google answers invalid_grant when the code was already used, has expired, or belongs to an earlier
 * attempt: two sign-in starts in a row leave the browser with the verifier of the second one.
 * The error store is shared by all requests, so only a fresh entry can belong to this callback.
 */
function googleRejectedGrant(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { causeDetails, time } = error as { causeDetails?: unknown; time?: unknown };
  return typeof causeDetails === 'string' && causeDetails.includes('"error":"invalid_grant"')
    && typeof time === 'string' && Date.now() - Date.parse(time) < 5_000;
}

async function wrappedHandler(req: NextRequest, method: 'GET' | 'POST') {
  // Safety: ensure AUTH_URL stays deleted even if module cache is stale
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;

  const safeReq = ensureNextRequest(req);
  const url = new URL(req.url);

  // Guard: reject unknown auth actions early to avoid Auth.js UnknownAction errors from bot probes
  const pathAfterAuth = url.pathname.replace(/^\/api\/auth\/?/, '');
  const action = pathAfterAuth.split('/')[0];
  if (action && !KNOWN_AUTH_ACTIONS.has(action)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const isCallback = url.pathname.includes('/callback/');

  // Log domain info on callbacks so we can verify cookie domain matches
  if (isCallback) {
    log.debug('Callback domain check', {
      hostname: url.hostname,
      authCookies: req.cookies.getAll().map(c => c.name).filter(n => n.includes('auth')).join(', ') || 'none',
    });
  }

  try {
    const response = await handlers[method](safeReq);

    // If callback redirected to error, intercept and show real error for debugging
    if (isCallback) {
      const location = response.headers.get('location') ?? '';
      if (location.includes('error=Configuration') || location.includes('error=InvalidCheck')) {
        // The expired Google code cannot be reused. Let Auth.js reject it before offering a fresh attempt.
        const googleCode = method === 'GET' && url.pathname === '/api/auth/callback/google'
          && url.searchParams.has('code');
        const missingGoogleVerifier = googleCode && !req.cookies.has('__Secure-authjs.pkce.code_verifier')
          && !req.cookies.has('authjs.pkce.code_verifier');
        const lastError = getLastAuthError();
        const rejectedGrant = googleCode && googleRejectedGrant(lastError);
        if (rejectedGrant) log.warn('Google rejected the sign-in code, offering a fresh attempt');
        if (missingGoogleVerifier || rejectedGrant) {
          const headers = new Headers(response.headers);
          headers.set('Location', '/login/retry');
          headers.set('Cache-Control', 'no-store');
          headers.delete('Content-Length');
          return new Response(null, { status: 303, headers });
        }
        // A person from Russia whose data could not reach ru_data: back to the login page with an explanation.
        if (ruDataFailedWithin(10_000)) {
          const destination = req.cookies.get('__Secure-authjs.callback-url')?.value ?? req.cookies.get('authjs.callback-url')?.value;
          return new Response(null, { status: 303, headers: { Location: ruLoginErrorPath(destination), 'Cache-Control': 'no-store' } });
        }
        log.error('Callback failed', {
          location,
          lastError: lastError ? JSON.stringify(lastError) : 'none',
        });

        // Never expose internal auth details to client
        return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
      }
    }

    return response;
  } catch (error) {
    log.error('Unhandled error', { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: 'Authentication service error' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return withRuRequest(req, () => handleGet(req));
}

async function handleGet(req: NextRequest) {
  // The YouTube connect flow of /api/v1/auth/youtube/start returns through
  // this registered Google redirect URI. Its state carries our own prefix and
  // HMAC; NextAuth never issues such a state, so its sign-in is unaffected.
  const url = new URL(req.url);
  if (url.pathname === '/api/auth/callback/google' && url.searchParams.get('state')?.startsWith(CONNECT_STATE_PREFIX)) {
    return handleConnectCallback(req);
  }
  return wrappedHandler(req, 'GET');
}

export async function POST(req: NextRequest) {
  return withRuRequest(req, () => handlePost(req));
}

async function handlePost(req: NextRequest) {
  if (new URL(req.url).pathname === '/api/auth/callback/apple') {
    const form = new URLSearchParams(await req.clone().text());
    if (form.get('state')?.startsWith(appleStatePrefix)) return appleBrowserCallback(form);
  }
  return wrappedHandler(req, 'POST');
}
