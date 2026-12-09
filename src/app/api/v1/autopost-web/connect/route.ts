import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { authorizationUrl, connectCallbackUrl } from '@/lib/autopost/youtube-connect';
import { socialAuthorizationUrl } from '@/lib/autopost/social/oauth-api';
import { mastodonAuthorizationUrl } from '@/lib/autopost/social/mastodon-oauth';
import { threadsAuthorizationUrl } from '@/lib/autopost/social/threads-oauth';
import { pinterestAuthorizationUrl } from '@/lib/autopost/social/pinterest-oauth';
import { vimeoAuthorizationUrl } from '@/lib/autopost/social/vimeo-oauth';
import { linkedinMemberAuthorizationUrl } from '@/lib/autopost/social/linkedin-oauth';
import { studioGrantConfig, studioSocialEnabled, tiktokWebConnectOpen } from '@/lib/autopost/social/config';
import { startBlueskyAuthorization } from '@/lib/autopost/social/bluesky-oauth';
import { failureNote } from '@/lib/autopost/social/failure-note';
import { createStudioState, newStudioState } from '@/lib/autopost/studio-connection';
import { createLogger } from '@/lib/logger';
import { studioLanguages } from '@/app/autopost/market-locales';
import { rateLimit } from '@/lib/rate-limit';

const Input = z.object({
  platform: z.enum(['youtube', 'instagram', 'tiktok', 'facebook', 'bluesky', 'mastodon', 'linkedin', 'pinterest', 'threads', 'vimeo']),
  lang: z.enum(studioLanguages).optional(),
  includeSecretBoards: z.boolean().optional(),
  /** Bluesky: the handle or DID of an account on any server; without one the sign-in opens at bsky.social. */
  handle: z.string().trim().max(260).optional(),
  timezone: z.string().max(64).refine(isValidTimeZone).default('UTC'),
}).strict();

const log = createLogger('autopost-studio-connect');
const HANDLE_ERRORS = ['handle_invalid', 'handle_not_found', 'handle_mismatch', 'invalid_did', 'did_not_found'];

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const { platform, timezone, includeSecretBoards } = body.data;
  if (includeSecretBoards !== undefined && platform !== 'pinterest') return fail(400, 'invalid_input', 'Secret boards apply to Pinterest only');
  if (body.data.handle !== undefined && platform !== 'bluesky') return fail(400, 'invalid_input', 'A handle applies to Bluesky only');
  if (platform !== 'youtube' && !studioSocialEnabled(platform, user.userId)) {
    return fail(403, 'unavailable', 'This network is not available for this account yet');
  }
  if (platform === 'tiktok' && !tiktokWebConnectOpen()) {
    return fail(403, 'tiktok_web_pending', 'TikTok web sign-in opens once TikTok approves it. Connect TikTok in the phone app.');
  }
  const limit = await rateLimit({ identifier: 'studio-connect:' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  if (platform === 'bluesky') {
    // The state goes into the pushed authorization request; the verifier and the DPoP key stay here, sealed to it.
    const state = newStudioState('bluesky');
    try {
      const started = await startBlueskyAuthorization(body.data.handle || null, state);
      await createStudioState(user.userId, 'bluesky', timezone, { lang: body.data.lang, state, pending: JSON.stringify(started.pending) });
      return ok({ authorizationUrl: started.authorizationUrl });
    } catch (error) {
      // Never echo provider answers: they can hold request URIs. The note keeps only the step and status.
      log.warn('Bluesky studio sign-in could not start', { reason: failureNote(error) });
      // IdentityError carries its code as the message (checked by shape: instanceof can fail across bundles).
      if (error instanceof Error && HANDLE_ERRORS.includes(error.message)) {
        return fail(400, 'handle_not_found', 'No Bluesky account was found for this handle');
      }
      return fail(502, 'provider_error', 'Bluesky did not answer. Try again in a minute.');
    }
  }
  const state = await createStudioState(user.userId, platform, timezone, {lang:body.data.lang, includeSecretBoards});
  if (platform === 'mastodon' || platform === 'linkedin' || platform === 'pinterest' || platform === 'threads' || platform === 'vimeo') {
    const client = studioGrantConfig(platform, user.userId);
    if (!client) return fail(403, 'unavailable', 'This network is not available for this account');
    if (platform === 'threads') return ok({ authorizationUrl:threadsAuthorizationUrl(client.clientId,state) });
    if (platform === 'vimeo') return ok({ authorizationUrl: vimeoAuthorizationUrl(client.clientId, state) });
    if (platform === 'pinterest') return ok({ authorizationUrl: pinterestAuthorizationUrl(client.clientId,state,includeSecretBoards === true) });
    return ok({ authorizationUrl: platform === 'mastodon' ? mastodonAuthorizationUrl(client, state) : linkedinMemberAuthorizationUrl(client.clientId, state) });
  }
  return ok({ authorizationUrl: platform === 'youtube'
    ? authorizationUrl(state, connectCallbackUrl(), undefined, 'channel-only')
    : socialAuthorizationUrl(platform, state) });
}
