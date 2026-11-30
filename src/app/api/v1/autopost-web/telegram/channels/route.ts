import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { checkTelegramChannel, TelegramBot, TelegramError, telegramStudioConfig } from '@/lib/autopost/social/telegram';
import { sealChannel, TELEGRAM_CHANNEL_PROVIDER, telegramIdentity } from '@/lib/autopost/social/telegram-store';

/** Accepts @name, t.me/name or the numeric channel ID. */
const reference = z.string().trim().max(200).transform(raw => {
  const link = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/([A-Za-z][A-Za-z0-9_]{3,31})\/?$/);
  if (link) return '@' + link[1];
  if (/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(raw)) return '@' + raw;
  return raw;
}).pipe(z.string().regex(/^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{1,16})$/, 'Enter the channel as @name or a t.me link'));

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = telegramStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Telegram is not available for this account yet');
  const body = await readBody(req, z.object({ channel: reference }).strict());
  if (!body.ok) return body.response;
  const owner = await telegramIdentity(user.userId);
  if (!owner) return fail(409, 'identity_required', 'Sign in with Telegram first');
  const limit = await rateLimit({ identifier: 'telegram-channel:' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  let found;
  try {
    found = await checkTelegramChannel(new TelegramBot(config.botToken), body.data.channel, owner.id, Number(config.botId));
  } catch (error) {
    if (!(error instanceof TelegramError)) return fail(502, 'provider_error', 'Could not check the channel with Telegram');
    if (error.kind === 'not_found') return fail(404, 'channel_not_found', 'Add the bot to the channel first, then check the channel name');
    if (error.message.includes('owner_not_admin')) return fail(403, 'not_channel_admin', 'Only an administrator who can post in this channel can connect it');
    if (error.message.includes('bot_not_admin') || error.kind === 'forbidden') return fail(409, 'bot_not_admin', 'Make the bot an administrator with permission to post messages');
    if (error.message.includes('not_a_channel')) return fail(400, 'not_a_channel', 'Only Telegram channels can be connected');
    if (error.kind === 'rate_limited') return fail(429, 'rate_limited', 'Try again later');
    return fail(502, 'provider_error', 'Could not check the channel with Telegram');
  }
  const providerAccountId = 'telegram:' + found.chatId;
  const access_token = sealChannel(user.userId, providerAccountId, { ...found, ownerId: owner.id });
  try {
    await db.$transaction(async tx => {
      const key = { provider_providerAccountId: { provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId } };
      const taken = await tx.account.findUnique({ where: key, select: { userId: true } });
      if (taken && taken.userId !== user.userId) throw new Error('channel_taken');
      await tx.account.upsert({ where: key,
        create: { userId: user.userId, type: 'oauth', provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId, access_token, token_type: 'bot', session_state: config.botId },
        update: { access_token, session_state: config.botId },
      });
      await tx.auditLog.create({ data: { userId: user.userId, action: 'autopost.telegram.connect', target: providerAccountId, metadata: { via: 'studio' } } });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof Error && error.message === 'channel_taken') return fail(409, 'channel_taken', 'This channel is connected to another workspace');
    return fail(503, 'unavailable', 'Could not save the channel');
  }
  return ok({ accountId: providerAccountId, title: found.title, username: found.username });
}
