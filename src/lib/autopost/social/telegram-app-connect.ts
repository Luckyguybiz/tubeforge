import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { allowedReturn, openToken, sealToken } from './security';

/** The app opens this page in the system browser; Telegram returns to it. */
export const TELEGRAM_CONNECT_PAGE = '/autopost/telegram/connect';
/** Time to sign in, add the bot to the channel and come back. */
export const TELEGRAM_CONNECT_MINUTES = 30;

const prefix = 'autopost-telegram-app:';
const State = z.object({
  userId: z.string().min(1), apiKeyId: z.string().min(1),
  returnTo: z.string().refine(allowedReturn), timezone: z.string().max(64),
});
export type TelegramAppState = z.infer<typeof State>;
const digest = (state: string) => createHash('sha256').update(state).digest('hex');
export const telegramState = z.string().regex(/^[a-f0-9]{64}$/);

export async function startTelegramAppConnection(input: TelegramAppState) {
  const data = State.parse(input);
  const state = randomBytes(32).toString('hex');
  const token = digest(state);
  const expires = new Date(Date.now() + TELEGRAM_CONNECT_MINUTES * 60_000);
  await db.verificationToken.create({ data: { token, expires, identifier: prefix + sealToken(JSON.stringify(data), 'telegram-app:' + token) } });
  const page = new URL(TELEGRAM_CONNECT_PAGE, process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co');
  page.searchParams.set('state', state);
  return { authorizationUrl: page.toString(), expiresAt: expires.toISOString() };
}

/** Reads the request without spending it, so a failed channel check can be tried again. */
export async function readTelegramAppConnection(state: string) {
  const token = digest(telegramState.parse(state));
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(prefix) || row.expires <= new Date()) return null;
  try {
    const data = State.parse(JSON.parse(openToken(row.identifier.slice(prefix.length), 'telegram-app:' + token)));
    const key = await db.apiKey.findFirst({ where: { id: data.apiKeyId, userId: data.userId, revokedAt: null }, select: { id: true } });
    return key ? { ...data, token, identifier: row.identifier } : null;
  } catch { return null; }
}

export async function finishTelegramAppConnection(read: { token: string; identifier: string }) {
  const used = await db.verificationToken.deleteMany({ where: { token: read.token, identifier: read.identifier } });
  return used.count === 1;
}

export function appReturn(returnTo: string, params: Record<string, string>) {
  const url = new URL(returnTo);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.toString();
}
