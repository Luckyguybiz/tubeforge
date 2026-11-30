import { z } from 'zod';
import { db } from '@/server/db';
import { openToken, sealToken } from './security';

export const TELEGRAM_USER_PROVIDER = 'autopost_telegram_user';
export const TELEGRAM_CHANNEL_PROVIDER = 'autopost_telegram';

const identity = z.object({ id: z.number().int().positive(), name: z.string().max(520), username: z.string().nullable() });
const channel = z.object({ chatId: z.number().int(), title: z.string().max(256), username: z.string().nullable(), ownerId: z.number().int().positive() });
export type StoredTelegramIdentity = z.infer<typeof identity>;
export type StoredTelegramChannel = z.infer<typeof channel>;

const identityContext = (userId: string, accountId: string) => userId + ':telegram_user:' + accountId + ':access';
const channelContext = (userId: string, accountId: string) => userId + ':telegram:' + accountId + ':access';

export function sealIdentity(userId: string, accountId: string, value: StoredTelegramIdentity) {
  return sealToken(JSON.stringify(identity.parse(value)), identityContext(userId, accountId));
}
export function sealChannel(userId: string, accountId: string, value: StoredTelegramChannel) {
  return sealToken(JSON.stringify(channel.parse(value)), channelContext(userId, accountId));
}

/** Rows that fail to decrypt or parse are treated as absent instead of trusted. */
export function openIdentity(userId: string, row: { providerAccountId: string; access_token: string | null }) {
  try {
    const value = identity.parse(JSON.parse(openToken(row.access_token ?? '', identityContext(userId, row.providerAccountId))));
    return row.providerAccountId === 'tguser:' + value.id ? value : null;
  } catch { return null; }
}
export function openChannel(userId: string, row: { providerAccountId: string; access_token: string | null }) {
  try {
    const value = channel.parse(JSON.parse(openToken(row.access_token ?? '', channelContext(userId, row.providerAccountId))));
    return row.providerAccountId === 'telegram:' + value.chatId ? value : null;
  } catch { return null; }
}

export async function telegramIdentity(userId: string) {
  const row = await db.account.findFirst({ where: { userId, provider: TELEGRAM_USER_PROVIDER },
    select: { providerAccountId: true, access_token: true }, orderBy: { providerAccountId: 'asc' } });
  return row ? openIdentity(userId, row) : null;
}
