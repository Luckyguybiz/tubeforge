/**
 * Phone app: POST /api/v1/mobile/line/connect { channelAccessToken, timezone? }.
 * The token is checked with GET /v2/bot/info and stored sealed; the channel is the Official Account, named after it.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { lineChannelId, tokenNetworkEnabled } from './config';
import { failureNote } from './failure-note';
import { LineApiError, parseLineToken, readLineBot } from './line-api';
import { sealLineToken } from './line-delivery';
import { saveTokenChannel } from './token-channel';

const log = createLogger('autopost-line-connect');
const Input = z.object({ channelAccessToken: z.string().max(1000), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();

export async function connectLineRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!tokenNetworkEnabled('line', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const token = parseLineToken(body.data.channelAccessToken);
  if (!token) {
    return fail(400, 'line_token_invalid', 'Paste the long-lived channel access token from the Messaging API tab in LINE Developers Console');
  }

  let bot;
  try { bot = await readLineBot(token); }
  catch (error) {
    log.warn('LINE token check failed', { reason: failureNote(error) });
    if (error instanceof LineApiError && (error.status === 401 || error.status === 403)) {
      return fail(400, 'line_token_invalid', 'LINE does not accept this token. Issue it again in LINE Developers Console.');
    }
    return fail(502, 'line_unreachable', 'LINE did not answer. Try again in a minute.');
  }

  const id = lineChannelId(bot.userId);
  return saveTokenChannel({
    userId: auth.userId, apiKeyId: auth.apiKeyId, id, platform: 'LINE', network: 'LINE', title: bot.displayName,
    thumbnail: bot.pictureUrl, accessToken: sealLineToken(auth.userId, id, token), tokenType: 'channel_access_token',
    timezone: body.data.timezone, audit: bot.basicId ? { basicId: bot.basicId } : {},
  });
}
