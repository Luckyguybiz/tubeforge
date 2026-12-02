import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { blueskyEnabled, grantChannelPlatform, socialEnabled, socialPlatform, studioGrantConfig, tumblrConfig, vkConfig,
  xConfig } from './config';
import { IdentityError } from './atproto-identity';
import { createLogger } from '@/lib/logger';
import { failureNote } from './failure-note';
import { allowedReturn } from './security';
import { completeSocialConnection, startSocialConnection } from './connect';
import { completeStudioGrant } from './studio-grant';
import { isStudioState } from '../studio-connection';
import { rateLimit } from '@/lib/rate-limit';
import { xConnectRefusal } from '../billing/x-quota';

const Input = z.object({ redirectUri: z.string().refine(allowedReturn), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();
/** Bluesky may start from the person's handle (any PDS); without one it opens the bsky.social sign-in. */
const BlueskyInput = Input.extend({ handle: z.string().trim().max(260).nullish() }).strict();
const log = createLogger('autopost-social-connect');

/** Phone app: start connecting a Bluesky account through atproto OAuth. */
export async function startBlueskyConnectRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!blueskyEnabled(auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, BlueskyInput);
  if (!body.ok) return body.response;
  try {
    return ok(await startSocialConnection({ platform: 'bluesky', userId: auth.userId, apiKeyId: auth.apiKeyId,
      returnTo: body.data.redirectUri, timezone: body.data.timezone }, body.data.handle || null));
  } catch (error) {
    // Never echo provider answers: they can hold request URIs. The note keeps only the step and status.
    log.warn('Bluesky sign-in could not start', { reason: failureNote(error) });
    if (error instanceof IdentityError && ['handle_invalid', 'handle_not_found', 'handle_mismatch', 'invalid_did', 'did_not_found'].includes(error.message)) {
      return fail(400, 'handle_not_found', 'No Bluesky account was found for this handle');
    }
    return fail(502, 'provider_error', 'Bluesky did not answer. Try again in a minute.');
  }
}

/** Phone app: start connecting a network channel. */
export async function startConnectRoute(req: Request, platform: string) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const grant = grantChannelPlatform(platform);
  if (!grant && !socialPlatform(platform) && platform !== 'tumblr' && platform !== 'vk' && platform !== 'x') {
    return fail(404, 'unsupported', 'Unknown network');
  }
  const enabled = platform === 'tumblr' ? tumblrConfig(auth.userId) !== null
    : platform === 'vk' ? vkConfig(auth.userId) !== null
    : platform === 'x' ? xConfig(auth.userId) !== null
    : grant ? studioGrantConfig(platform, auth.userId) !== null : socialEnabled(platform, auth.userId);
  if (!enabled) return fail(503, 'not_configured', 'This network is not available for this account yet');
  // X is paid per request, so Free gets the paywall instead of the sign-in (402 plan_limit, limit 'x').
  const refusal = platform === 'x' ? await xConnectRefusal(auth.userId) : null;
  if (refusal) return fail(refusal.status, refusal.code, refusal.message, refusal.extra);
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  return ok(await startSocialConnection({ platform, userId: auth.userId, apiKeyId: auth.apiKeyId, returnTo: body.data.redirectUri, timezone: body.data.timezone }));
}

/** One provider callback serves both the studio grant and the phone channel; the state tells them apart. */
export function grantCallbackRoute(req: Request, platform: 'threads' | 'linkedin' | 'pinterest') {
  const state = new URL(req.url).searchParams.get('state');
  return isStudioState(state, platform) ? completeStudioGrant(req, platform) : completeSocialConnection(req, platform);
}
