/**
 * The two ways a parked connection (connect-binding.ts) is claimed:
 * the bound app with its code verifier, or a tap on the confirmation page.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from './http';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { clearConfirmCookie, CodeVerifier, confirmedHere, ConnectionId, readParked, redirectTo, spendParked, verifierMatches,
  type ParkedConnection } from './connect-binding';

const log = createLogger('autopost-connect-resume');

/** Each flow loads only its own module (the YouTube one needs the Google client settings). */
async function resume(parked: ParkedConnection) {
  if (parked.flow === 'youtube') return (await import('./youtube-connect')).resumeYouTubeConnection(parked);
  return (await import('./social/connect')).resumeSocialConnection(parked);
}

const FinishInput = z.object({ connection: ConnectionId, codeVerifier: CodeVerifier }).strict();

/** POST /api/v1/auth/connect/finish: the app that started the connection claims it. */
export async function finishConnectionRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const limit = await rateLimit({ identifier: `social-connect-finish:${auth.userId}`, limit: 20, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, FinishInput);
  if (!body.ok) return body.response;
  const parked = await readParked(body.data.connection);
  if (!parked) return fail(404, 'connection_expired', 'This connection has expired. Start again.');
  // Same answer for every mismatch: it must not tell whose connection this is.
  if (!parked.challenge || parked.apiKeyId !== auth.apiKeyId || parked.userId !== auth.userId
    || !verifierMatches(body.data.codeVerifier, parked.challenge)) {
    log.warn('Connection claimed by another client', { platform: parked.platform });
    return fail(403, 'connection_mismatch', 'This connection was started on another device. Start again.');
  }
  if (!(await spendParked(parked))) return fail(404, 'connection_expired', 'This connection has expired. Start again.');
  return ok(await resume(parked));
}

/** GET /api/v1/auth/connect/confirm: the person tapped Connect or Cancel on the confirmation page. */
export async function confirmConnectionRoute(req: Request) {
  const query = new URL(req.url).searchParams;
  const id = query.get('connection') ?? '';
  const page = (status: number, text: string) => new NextResponse(text, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  const parked = await readParked(id);
  if (!parked) return page(400, 'Connection expired. Start again in the app.');
  // Bound connections finish in the app only.
  if (parked.challenge) return page(400, 'Finish connecting in the app.');
  if (query.get('decision') === 'cancel') {
    await spendParked(parked);
    return clearConfirmCookie(redirectTo(parked.returnTo, { status: 'error', reason: 'cancelled' }));
  }
  if (query.get('decision') !== 'connect' || !confirmedHere(req, id)) {
    return page(403, 'Open this connection from the confirmation page in the same browser.');
  }
  if (!(await spendParked(parked))) return page(400, 'Connection already used');
  return clearConfirmCookie(redirectTo(parked.returnTo, await resume(parked)));
}
