import { createHash, randomBytes } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { findVideo, isFileId, localPathFromUrl, mediaUrl } from '@/lib/autopost/media';
import { openToken, sealToken } from '@/lib/autopost/social/security';
import {
  checkTelegramChannel, TELEGRAM_CAPTION_LIMIT, TELEGRAM_VIDEO_LIMIT, TelegramBot, TelegramError,
  telegramChannelId, telegramPermalink, telegramStudioConfig,
} from '@/lib/autopost/social/telegram';
import { openChannel, TELEGRAM_CHANNEL_PROVIDER, telegramIdentity } from '@/lib/autopost/social/telegram-store';

const caption = z.string().refine(text => Array.from(text).length <= TELEGRAM_CAPTION_LIMIT, 'Caption is too long');
const saved = z.object({ fileId: z.string().refine(isFileId), caption });
const input = z.discriminatedUnion('step', [
  z.object({ step: z.literal('prepare'), accountId: telegramChannelId, fileId: z.string().refine(isFileId), caption }).strict(),
  z.object({ step: z.literal('publish'), accountId: telegramChannelId, ticket: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true) }).strict(),
]);
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const prefix = 'autopost-telegram-video:';
const types: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = await readBody(req, input);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const config = telegramStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Telegram is not available for this account yet');
  const owner = { userId: user.userId, provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId: body.accountId, session_state: config.botId };
  const grant = await db.account.findFirst({ where: owner, select: { id: true, providerAccountId: true, access_token: true } });
  const channel = grant && openChannel(user.userId, grant);
  if (!grant || !channel) return fail(409, 'channel_lost', 'Connect the Telegram channel again');
  const identity = await telegramIdentity(user.userId);
  if (!identity) return fail(409, 'identity_required', 'Sign in with Telegram again');
  const bot = new TelegramBot(config.botToken);
  const context = user.userId + ':telegram:' + body.accountId + ':' + grant.id;

  // Rights can change at any time in Telegram. Check them before every step.
  try {
    await checkTelegramChannel(bot, String(channel.chatId), identity.id, Number(config.botId));
  } catch (error) {
    if (error instanceof TelegramError && error.kind !== 'network' && error.kind !== 'rate_limited') {
      return fail(409, 'channel_lost', 'Check that you and the bot are still administrators of the channel');
    }
    return fail(502, 'provider_error', 'Could not check the channel with Telegram');
  }

  if (body.step === 'prepare') {
    const limit = await rateLimit({ identifier: 'telegram-prepare:' + user.userId, limit: 10, window: 600 });
    if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
    const file = await findVideo(user.userId, body.fileId);
    if (!file) return fail(404, 'file_missing', 'Video unavailable');
    if (file.size > TELEGRAM_VIDEO_LIMIT) return fail(413, 'telegram_video_too_large', 'Telegram bots can send videos up to 50 MB');
    const ticket = randomBytes(32).toString('hex');
    const token = digest(ticket);
    const identifier = prefix + sealToken(JSON.stringify({ fileId: body.fileId, caption: body.caption }), context + ':' + token);
    await db.verificationToken.create({ data: { identifier, token, expires: new Date(Date.now() + 30 * 60_000) } });
    return ok({ status: 'ready', ticket });
  }

  const token = digest(body.ticket);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(prefix) || row.expires <= new Date()) return fail(409, 'ticket_unavailable', 'Check the channel before posting again');
  let data: z.infer<typeof saved>;
  try { data = saved.parse(JSON.parse(openToken(row.identifier.slice(prefix.length), context + ':' + token))); }
  catch { return fail(400, 'invalid_ticket', 'Wrong channel or request'); }
  const file = await findVideo(user.userId, data.fileId);
  const path = file && localPathFromUrl(mediaUrl(user.userId, data.fileId, 'video', file.ext));
  if (!file || !path) return fail(404, 'file_missing', 'Video unavailable');
  if (file.size > TELEGRAM_VIDEO_LIMIT) return fail(413, 'telegram_video_too_large', 'Telegram bots can send videos up to 50 MB');
  const video = await openAsBlob(path, { type: types[file.ext] ?? 'video/mp4' });

  // Telegram has no idempotency key. The ticket is spent before the only outbound send.
  const used = await db.verificationToken.deleteMany({ where: { token, identifier: row.identifier, expires: { gt: new Date() } } });
  if (used.count !== 1) return fail(409, 'ticket_unavailable', 'Check the channel before posting again');
  try {
    const messageId = await bot.sendVideo(channel.chatId, video, 'video.' + (types[file.ext] ? file.ext : 'mp4'), data.caption);
    await db.auditLog.create({ data: { userId: user.userId, action: 'autopost.telegram.publish', target: body.accountId, metadata: { messageId } } }).catch(() => undefined);
    return ok({ status: 'published', postId: String(messageId), permalink: telegramPermalink(channel.username, messageId) });
  } catch (error) {
    if (error instanceof TelegramError && error.definite) return fail(422, 'telegram_rejected', 'Telegram did not accept this video');
    return fail(502, 'unknown_delivery', 'Check the channel before posting again');
  }
}
