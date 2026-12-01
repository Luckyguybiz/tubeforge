import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { checkTelegramChannel, TelegramBot, telegramChannelReference, telegramCheckFailure, telegramStudioConfig } from '@/lib/autopost/social/telegram';
import { telegramIdentity } from '@/lib/autopost/social/telegram-store';
import { saveTelegramChannel, TelegramChannelTaken } from '@/lib/autopost/social/telegram-connect';
import { isValidTimeZone } from '@/lib/autopost/time';

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = telegramStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Telegram is not available for this account yet');
  const body = await readBody(req, z.object({ channel: telegramChannelReference, timezone: z.string().max(64).refine(isValidTimeZone).default('UTC') }).strict());
  if (!body.ok) return body.response;
  const owner = await telegramIdentity(user.userId);
  if (!owner) return fail(409, 'identity_required', 'Sign in with Telegram first');
  const limit = await rateLimit({ identifier: 'telegram-channel:' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  let found;
  try {
    found = await checkTelegramChannel(new TelegramBot(config.botToken), body.data.channel, owner.id, Number(config.botId));
  } catch (error) {
    const problem = telegramCheckFailure(error);
    return fail(problem.status, problem.code, problem.message);
  }
  let accountId: string;
  try {
    accountId = await saveTelegramChannel({ userId: user.userId, ownerId: owner.id, channel: found, botId: config.botId, timezone: body.data.timezone, via: { studio: true } });
  } catch (error) {
    if (error instanceof TelegramChannelTaken) return fail(409, 'channel_taken', 'This channel is connected to another workspace');
    if (error instanceof Error && (error as { code?: string }).code === 'plan_limit') return fail(402, 'plan_limit', error.message);
    return fail(503, 'unavailable', 'Could not save the channel');
  }
  return ok({ accountId, title: found.title, username: found.username });
}
