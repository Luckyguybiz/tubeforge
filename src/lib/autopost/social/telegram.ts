import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/** Bot API cloud limit for files sent by the bot itself. */
export const TELEGRAM_VIDEO_LIMIT = 50 * 1024 * 1024;
export const TELEGRAM_CAPTION_LIMIT = 1024;
export const TELEGRAM_LOGIN_MAX_AGE = 600;

const token = z.string().regex(/^\d{1,20}:[A-Za-z0-9_-]{30,64}$/);
export const telegramChannelId = z.string().regex(/^tg:-100\d{1,16}$/);
export const telegramChannelKey = (chatId: number) => 'tg:' + chatId;
/** Accepts @name, t.me/name or the numeric channel ID. */
export const telegramChannelReference = z.string().trim().max(200).transform(raw => {
  const link = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/([A-Za-z][A-Za-z0-9_]{3,31})\/?$/);
  if (link) return '@' + link[1];
  if (/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(raw)) return '@' + raw;
  return raw;
}).pipe(z.string().regex(/^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{1,16})$/, 'Enter the channel as @name or a t.me link'));

export const telegramUserAccount = (id: number) => 'tguser:' + id;

function isTester(userId: string) {
  return (process.env.AUTOPOST_SOCIAL_TEST_USER_IDS ?? '').split(',').some(id => id.trim() === userId);
}

/** Telegram stays limited to listed testers until it is opened to everyone. */
export function telegramStudioConfig(userId: string) {
  const parsed = token.safeParse(process.env.AUTOPOST_TELEGRAM_BOT_TOKEN ?? '');
  if (!userId || !parsed.success || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  if (!isTester(userId) && process.env.AUTOPOST_TELEGRAM_PUBLIC !== 'true') return null;
  return { botToken: parsed.data, botId: parsed.data.split(':')[0] };
}

/** Scheduled deliveries keep working for channels connected while access was open. */
export function telegramBotConfig() {
  const parsed = token.safeParse(process.env.AUTOPOST_TELEGRAM_BOT_TOKEN ?? '');
  return parsed.success ? { botToken: parsed.data, botId: parsed.data.split(':')[0] } : null;
}

export type TelegramLogin = { id: number; name: string; username: string | null };
const loginData = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  first_name: z.string().min(1).max(256), last_name: z.string().max(256).optional(),
  username: z.string().regex(/^[A-Za-z0-9_]{1,64}$/).optional(), photo_url: z.string().max(2048).optional(),
  auth_date: z.number().int().positive(), hash: z.string().regex(/^[a-f0-9]{64}$/),
});
const signedFields = z.record(z.string().regex(/^[a-z_]{1,32}$/), z.union([z.string().max(4096), z.number(), z.boolean()]));

/** Decodes the tgAuthResult fragment and checks Telegram's signature. */
export function verifyTelegramLogin(encoded: string, botToken: string, now = Date.now(), maxAge = TELEGRAM_LOGIN_MAX_AGE): TelegramLogin {
  if (!/^[A-Za-z0-9_\-+/=]{20,4096}$/.test(encoded)) throw new Error('Invalid Telegram login');
  let raw: unknown;
  try { raw = JSON.parse(Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); }
  catch { throw new Error('Invalid Telegram login'); }
  // Telegram signs every field it sends, including ones this service does not use.
  const fields = signedFields.parse(raw);
  const data = loginData.parse(fields);
  const check = Object.entries(fields).filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(data.hash, 'hex'))) throw new Error('Invalid Telegram login');
  const age = Math.floor(now / 1000) - data.auth_date;
  if (age > maxAge || age < -60) throw new Error('Telegram login expired');
  return { id: data.id, name: [data.first_name, data.last_name].filter(Boolean).join(' '), username: data.username ?? null };
}

/** The bot never writes to the person, so the sign-in asks for no request_access right (Bot Developer ToS 4.3). */
export function telegramLoginUrl(botId: string, returnTo: string) {
  const url = new URL('https://oauth.telegram.org/auth');
  url.search = new URLSearchParams({
    bot_id: botId, origin: new URL(returnTo).origin, return_to: returnTo,
  }).toString();
  return url.toString();
}

export class TelegramError extends Error {
  constructor(readonly kind: 'rejected' | 'forbidden' | 'not_found' | 'rate_limited' | 'network', readonly definite: boolean, detail = '') {
    super('Telegram ' + kind + (detail ? ' (' + detail.slice(0, 80) + ')' : ''));
    this.name = 'TelegramError';
  }
}

const chat = z.object({ id: z.number().int(), type: z.string(), title: z.string().max(256).optional(), username: z.string().max(64).optional() });
const member = z.object({ status: z.string(), can_post_messages: z.boolean().optional(), user: z.object({ id: z.number().int() }) });
const message = z.object({ message_id: z.number().int().positive(), chat: z.object({ id: z.number().int() }) });

/** The bot token stays in the request path only and is never put into errors or logs. */
export class TelegramBot {
  constructor(private readonly botToken: string, private readonly fetcher: typeof fetch = fetch) {
    token.parse(botToken);
  }

  private async call(method: string, body: URLSearchParams | FormData, mutating = false, timeout = 20_000): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher('https://api.telegram.org/bot' + this.botToken + '/' + method, {
        method: 'POST', body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      });
    } catch { throw new TelegramError('network', !mutating); }
    let raw: { ok?: unknown; result?: unknown; error_code?: unknown; description?: unknown };
    try { raw = await response.json(); }
    catch { throw new TelegramError('network', !mutating && response.status < 500); }
    if (raw.ok === true) return raw.result;
    const code = typeof raw.error_code === 'number' ? raw.error_code : response.status;
    const detail = typeof raw.description === 'string' ? raw.description : '';
    if (code === 429) throw new TelegramError('rate_limited', true, detail);
    if (code === 403 || code === 401) throw new TelegramError('forbidden', true, detail);
    if (code === 400 && /chat not found|user not found|member not found/i.test(detail)) throw new TelegramError('not_found', true, detail);
    if (code >= 500) throw new TelegramError('network', !mutating, detail);
    throw new TelegramError('rejected', true, detail);
  }

  async chat(reference: string) {
    if (!/^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{1,16})$/.test(reference)) throw new TelegramError('not_found', true);
    return chat.parse(await this.call('getChat', new URLSearchParams({ chat_id: reference })));
  }

  async member(chatId: number, userId: number) {
    return member.parse(await this.call('getChatMember', new URLSearchParams({ chat_id: String(chatId), user_id: String(userId) })));
  }

  async sendVideo(chatId: number, video: Blob, filename: string, caption: string) {
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set('video', video, filename);
    form.set('supports_streaming', 'true');
    if (caption) form.set('caption', caption);
    const sent = message.parse(await this.call('sendVideo', form, true, 300_000));
    if (sent.chat.id !== chatId) throw new TelegramError('network', false, 'unexpected chat');
    return sent.message_id;
  }
}

export type TelegramChannel = { chatId: number; title: string; username: string | null };

/** The person must run the channel and the bot must be allowed to post in it. */
export async function checkTelegramChannel(bot: Pick<TelegramBot, 'chat' | 'member'>, reference: string, ownerId: number, botId: number): Promise<TelegramChannel> {
  const found = await bot.chat(reference);
  if (found.type !== 'channel' || !String(found.id).startsWith('-100')) throw new TelegramError('rejected', true, 'not_a_channel');
  const owner = await bot.member(found.id, ownerId);
  const ownerCanPost = owner.status === 'creator' || (owner.status === 'administrator' && owner.can_post_messages === true);
  if (owner.user.id !== ownerId || !ownerCanPost) throw new TelegramError('forbidden', true, 'owner_not_admin');
  const self = await bot.member(found.id, botId);
  if (self.user.id !== botId || self.status !== 'administrator' || self.can_post_messages !== true) throw new TelegramError('forbidden', true, 'bot_not_admin');
  return { chatId: found.id, title: found.title ?? found.username ?? String(found.id), username: found.username ?? null };
}

/** One wording for every place that connects a channel. */
export function telegramCheckFailure(error: unknown): { status: number; code: string; message: string } {
  if (!(error instanceof TelegramError)) return { status: 502, code: 'provider_error', message: 'Could not check the channel with Telegram' };
  if (error.kind === 'not_found') return { status: 404, code: 'channel_not_found', message: 'Add the bot to the channel first, then check the channel name' };
  if (error.message.includes('owner_not_admin')) return { status: 403, code: 'not_channel_admin', message: 'Only an administrator who can post in this channel can connect it' };
  if (error.message.includes('not_a_channel')) return { status: 400, code: 'not_a_channel', message: 'Only Telegram channels can be connected' };
  if (error.message.includes('bot_not_admin') || error.kind === 'forbidden') return { status: 409, code: 'bot_not_admin', message: 'Make the bot an administrator with permission to post messages' };
  if (error.kind === 'rate_limited') return { status: 429, code: 'rate_limited', message: 'Try again later' };
  return { status: 502, code: 'provider_error', message: 'Could not check the channel with Telegram' };
}

export function telegramPermalink(username: string | null, messageId: number) {
  return username && /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username) ? 'https://t.me/' + username + '/' + messageId : null;
}

let cachedBotName: { token: string; name: string } | null = null;
/** Public bot username for the "add as administrator" link. */
export async function telegramBotName(botToken: string, fetcher: typeof fetch = fetch) {
  if (cachedBotName?.token === botToken) return cachedBotName.name;
  const response = await fetcher('https://api.telegram.org/bot' + botToken + '/getMe', { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
  const raw = z.object({ ok: z.literal(true), result: z.object({ username: z.string().regex(/^[A-Za-z0-9_]{5,64}$/) }) }).parse(await response.json());
  cachedBotName = { token: botToken, name: raw.result.username };
  return raw.result.username;
}
