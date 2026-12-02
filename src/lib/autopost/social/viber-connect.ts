/**
 * Phone app: POST /api/v1/mobile/viber/connect { token, timezone? }.
 * The channel token is checked with get_account_info, the channel webhook is pointed at us when none is set (Viber
 * refuses posts without one), and the token is stored sealed together with the super admin who signs the posts.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { tokenNetworkEnabled, viberChannelId } from './config';
import { failureNote } from './failure-note';
import { saveTokenChannel } from './token-channel';
import { getViberAccount, parseViberToken, setViberWebhook, ViberApiError, viberWebhookUrl } from './viber-api';
import { sealViberToken } from './viber-delivery';

const log = createLogger('autopost-viber-connect');
const Input = z.object({ token: z.string().max(200), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();

export async function connectViberRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!tokenNetworkEnabled('viber', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const token = parseViberToken(body.data.token);
  if (!token) return fail(400, 'viber_token_invalid', 'Paste the token from the channel info screen in Viber (Developer Tools)');

  let account;
  try { account = await getViberAccount(token); }
  catch (error) {
    log.warn('Viber token check failed', { reason: failureNote(error) });
    if (error instanceof ViberApiError && (error.status === 2 || error.status === 8 || error.httpStatus === 401)) {
      return fail(400, 'viber_token_invalid', 'Viber does not accept this token. Copy it again from Developer Tools.');
    }
    if (error instanceof ViberApiError && (error.status === 7 || error.status === 9)) {
      return fail(400, 'viber_channel_blocked', 'Viber has blocked or suspended this channel');
    }
    return fail(502, 'viber_unreachable', 'Viber did not answer. Try again in a minute.');
  }
  if (!account.superadmins.length) {
    return fail(400, 'viber_no_superadmin', 'Viber lists no super admin for this channel. Only a super admin can post through the API.');
  }

  if (!account.webhook) {
    try { await setViberWebhook(token, viberWebhookUrl()); }
    catch (error) {
      log.warn('Viber webhook could not be set', { reason: failureNote(error) });
      return fail(502, 'viber_webhook_failed', 'Viber could not reach our server to finish the setup. Try again in a minute.');
    }
  }

  const id = viberChannelId(account.accountId);
  return saveTokenChannel({
    userId: auth.userId, apiKeyId: auth.apiKeyId, id, platform: 'VIBER', network: 'Viber', title: account.name,
    thumbnail: account.icon, accessToken: sealViberToken(auth.userId, id, { token, from: account.superadmins[0] }),
    tokenType: 'channel', timezone: body.data.timezone, audit: { webhook: account.webhook ? 'kept' : 'set' },
  });
}
