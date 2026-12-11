import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { bloggerConfig, blueskyEnabled, grantChannelPlatform, instanceEnabled, smugmugConfig, socialEnabled, socialPlatform, studioChannelGrant, studioGrantConfig, tumblrConfig,
  vkConfig, okConfig, wordpressConfig, xConfig, type InstancePlatform } from './config';
import { InstanceError } from './instance-net';
import { IdentityError } from './atproto-identity';
import { createLogger } from '@/lib/logger';
import { failureNote } from './failure-note';
import { allowedReturn } from './security';
import { completeSocialConnection, startSocialConnection } from './connect';
import { completeStudioGrant } from './studio-grant';
import { isStudioState } from '../studio-connection';
import { rateLimit } from '@/lib/rate-limit';
import { xConnectRefusal } from '../billing/x-quota';
import { CodeChallenge, unboundConnectMode, updateRequired } from '../connect-binding';

/** codeChallenge binds the connection to this app (connect-binding.ts); apps up to 1.2.6 do not send it. */
const Input = z.object({ redirectUri: z.string().refine(allowedReturn), timezone: z.string().refine(isValidTimeZone).default('UTC'),
  codeChallenge: CodeChallenge.optional() }).strict();
/** Bluesky may start from the person's handle (any PDS); without one it opens the bsky.social sign-in. */
const BlueskyInput = Input.extend({ handle: z.string().trim().max(260).nullish() }).strict();
/** Misskey, Pixelfed and Mastodon start from the server the person types: misskey.io, https://pixelfed.social and so on. */
const InstanceInput = Input.extend({ instance: z.string().trim().min(1).max(300) }).strict();
const INSTANCE_NAMES: Record<InstancePlatform, { name: string; example: string }> = {
  misskey: { name: 'Misskey', example: 'misskey.io' }, pixelfed: { name: 'Pixelfed', example: 'pixelfed.social' },
  mastodon: { name: 'Mastodon', example: 'mastodon.social' },
};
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
  if (!body.data.codeChallenge && unboundConnectMode() === 'off') return updateRequired();
  try {
    return ok(await startSocialConnection({ platform: 'bluesky', userId: auth.userId, apiKeyId: auth.apiKeyId,
      returnTo: body.data.redirectUri, timezone: body.data.timezone, challenge: body.data.codeChallenge }, body.data.handle || null));
  } catch (error) {
    // Never echo provider answers: they can hold request URIs. The note keeps only the step and status.
    log.warn('Bluesky sign-in could not start', { reason: failureNote(error) });
    if (error instanceof IdentityError && ['handle_invalid', 'handle_not_found', 'handle_mismatch', 'invalid_did', 'did_not_found'].includes(error.message)) {
      return fail(400, 'handle_not_found', 'No Bluesky account was found for this handle');
    }
    return fail(502, 'provider_error', 'Bluesky did not answer. Try again in a minute.');
  }
}

/**
 * Phone app: start connecting a Misskey, Pixelfed or Mastodon account on the server the person names. No released app knows these
 * networks, so they start bound only (codeChallenge), unless AUTOPOST_UNBOUND_CONNECT=allow.
 */
export async function startInstanceConnectRoute(req: Request, platform: InstancePlatform) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!instanceEnabled(platform, auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, InstanceInput);
  if (!body.ok) return body.response;
  if (!body.data.codeChallenge && unboundConnectMode() !== 'allow') return updateRequired();
  const { name, example } = INSTANCE_NAMES[platform];
  try {
    return ok(await startSocialConnection({ platform, userId: auth.userId, apiKeyId: auth.apiKeyId, returnTo: body.data.redirectUri,
      timezone: body.data.timezone, challenge: body.data.codeChallenge }, body.data.instance));
  } catch (error) {
    // The note keeps the step and status only: hosts typed by the person are not logged.
    log.warn('Instance sign-in could not start', { platform, reason: failureNote(error) });
    if (error instanceof InstanceError) {
      if (error.reason === 'instance_invalid') return fail(400, 'instance_invalid', `Enter the server address, for example ${example}`);
      if (error.reason === 'instance_not_found') return fail(400, 'instance_not_found', 'No server was found at this address');
      return fail(400, 'instance_unsupported', `This server does not run ${name} or does not accept apps`);
    }
    return fail(502, 'provider_error', 'The server did not answer. Try again in a minute.');
  }
}

/** Phone app: start connecting a network channel. */
export async function startConnectRoute(req: Request, platform: string) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const grant = grantChannelPlatform(platform);
  if (!grant && !socialPlatform(platform) && platform !== 'tumblr' && platform !== 'vk' && platform !== 'ok' && platform !== 'x' && platform !== 'wordpress'
    && platform !== 'blogger' && platform !== 'smugmug') {
    return fail(404, 'unsupported', 'Unknown network');
  }
  const enabled = platform === 'tumblr' ? tumblrConfig(auth.userId) !== null
    : platform === 'vk' ? vkConfig(auth.userId) !== null
    : platform === 'ok' ? okConfig(auth.userId) !== null
    : platform === 'x' ? xConfig(auth.userId) !== null
    : platform === 'wordpress' ? wordpressConfig(auth.userId) !== null
    : platform === 'blogger' ? bloggerConfig(auth.userId) !== null
    : platform === 'smugmug' ? smugmugConfig(auth.userId) !== null
    : grant ? studioGrantConfig(platform, auth.userId) !== null : socialEnabled(platform, auth.userId);
  if (!enabled) return fail(503, 'not_configured', 'This network is not available for this account yet');
  // X is paid per request, so Free gets the paywall instead of the sign-in (402 plan_limit, limit 'x').
  const refusal = platform === 'x' ? await xConnectRefusal(auth.userId) : null;
  if (refusal) return fail(refusal.status, refusal.code, refusal.message, refusal.extra);
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  // X codes live 30 seconds, too short for the confirmation page, and apps without the binding have no X: bound only.
  // WordPress.com, SmugMug and OK are newer than the binding, so no app starts them unbound either (an OK code also
  // lives only two minutes).
  if (!body.data.codeChallenge && (unboundConnectMode() === 'off'
    || ((platform === 'x' || platform === 'wordpress' || platform === 'smugmug' || platform === 'ok') && unboundConnectMode() !== 'allow'))) {
    return updateRequired();
  }
  const input: Parameters<typeof startSocialConnection>[0] = { platform, userId: auth.userId, apiKeyId: auth.apiKeyId, returnTo: body.data.redirectUri,
    timezone: body.data.timezone, challenge: body.data.codeChallenge };
  if (platform !== 'smugmug') return ok(await startSocialConnection(input));
  // SmugMug hands out the request token at the start, so its answer can fail here.
  try {
    return ok(await startSocialConnection(input));
  } catch (error) {
    log.warn('SmugMug sign-in could not start', { reason: failureNote(error) });
    return fail(502, 'provider_error', 'SmugMug did not answer. Try again in a minute.');
  }
}

/** One provider callback serves both the studio grant and the phone channel; the state tells them apart. */
export function grantCallbackRoute(req: Request, platform: 'threads' | 'linkedin' | 'pinterest') {
  const state = new URL(req.url).searchParams.get('state');
  // Threads studio sign-ins become channels like the phone ones (completeSocialConnection); the others stay studio grants.
  return isStudioState(state, platform) && !studioChannelGrant(platform) ? completeStudioGrant(req, platform) : completeSocialConnection(req, platform);
}
