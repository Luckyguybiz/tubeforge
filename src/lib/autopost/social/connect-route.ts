import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { grantChannelPlatform, socialEnabled, socialPlatform, studioGrantConfig } from './config';
import { allowedReturn } from './security';
import { completeSocialConnection, startSocialConnection } from './connect';
import { completeStudioGrant } from './studio-grant';
import { isStudioState } from '../studio-connection';
import { rateLimit } from '@/lib/rate-limit';

const Input = z.object({ redirectUri: z.string().refine(allowedReturn), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();

/** Phone app: start connecting a network channel. */
export async function startConnectRoute(req: Request, platform: string) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const grant = grantChannelPlatform(platform);
  if (!grant && !socialPlatform(platform)) return fail(404, 'unsupported', 'Unknown network');
  const enabled = grant ? studioGrantConfig(platform, auth.userId) !== null : socialEnabled(platform, auth.userId);
  if (!enabled) return fail(503, 'not_configured', 'This network is not available for this account yet');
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
