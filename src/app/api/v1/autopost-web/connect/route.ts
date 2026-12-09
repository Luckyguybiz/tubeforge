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
import { studioGrantConfig, studioSocialEnabled } from '@/lib/autopost/social/config';
import { createStudioState } from '@/lib/autopost/studio-connection';
import { studioLanguages } from '@/app/autopost/market-locales';
import { rateLimit } from '@/lib/rate-limit';

const Input = z.object({
  platform: z.enum(['youtube', 'instagram', 'tiktok', 'facebook', 'mastodon', 'linkedin', 'pinterest', 'threads', 'vimeo']),
  lang: z.enum(studioLanguages).optional(),
  includeSecretBoards: z.boolean().optional(),
  timezone: z.string().max(64).refine(isValidTimeZone).default('UTC'),
}).strict();

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const { platform, timezone, includeSecretBoards } = body.data;
  if (includeSecretBoards !== undefined && platform !== 'pinterest') return fail(400, 'invalid_input', 'Secret boards apply to Pinterest only');
  if (platform !== 'youtube' && !studioSocialEnabled(platform, user.userId)) {
    return fail(403, 'unavailable', 'This network is not available for this account yet');
  }
  const limit = await rateLimit({ identifier: 'studio-connect:' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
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
