/**
 * Who is a person from Russia. The mark is permanent: an AuditLog row (action ru_data.marked, target = user id) in the
 * main database, written after the person's data is in ru_data. userId stays empty so the row exists even before the
 * User row is committed (sign-up inside a transaction) and outlives the account as proof.
 */
import type { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { MarkReason, RuStore, UserFields } from './store';

export const RU_MARK_ACTION = 'ru_data.marked';
export type MainDb = Pick<PrismaClient, 'auditLog' | 'user' | 'account' | 'channel'>;

const NEGATIVE_TTL_MS = 30_000;
const known = new Set<string>();
const negative = new Map<string, number>();
const pending = new Map<string, Promise<void>>();

/** Same shape as Prisma's cuid ids: c + 24 lowercase letters and digits. */
export function newRecordId(): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = randomBytes(32);
  let id = 'c' + Date.now().toString(36).slice(-8);
  for (let i = id.length; i < 25; i++) id += alphabet[bytes[i] % 36];
  return id;
}

export function rememberRussian(userId: string): void {
  known.add(userId);
  negative.delete(userId);
}

export function forgetRussianCache(): void {
  known.clear();
  negative.clear();
  pending.clear();
}

export async function isRussianUser(main: MainDb, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  if (known.has(userId)) return true;
  const until = negative.get(userId);
  if (until && until > Date.now()) return false;
  const row = await main.auditLog.findFirst({ where: { action: RU_MARK_ACTION, target: userId }, select: { id: true } });
  if (row) {
    rememberRussian(userId);
    return true;
  }
  if (negative.size > 20_000) negative.clear();
  negative.set(userId, Date.now() + NEGATIVE_TTL_MS);
  return false;
}

async function writeMark(main: MainDb, userId: string, reason: MarkReason): Promise<void> {
  await main.auditLog.create({ data: { action: RU_MARK_ACTION, target: userId, metadata: { reason } }, select: { id: true } });
  rememberRussian(userId);
}

/** A new account created from a Russian address: its profile goes to ru_data before the User row exists. */
export async function markNewUser(main: MainDb, store: RuStore, userId: string, profile: UserFields): Promise<void> {
  await store.markUser({ userId, reason: 'ip_signup', profile, accounts: [], channels: [], access: [] });
  await writeMark(main, userId, 'ip_signup');
}

/** The main write after markNewUser failed: the account does not exist, so nothing of it may stay in ru_data. */
export async function undoNewUser(main: MainDb, store: RuStore, userId: string): Promise<void> {
  known.delete(userId);
  await store.eraseUser(userId, 'signup_not_completed').catch(() => undefined);
  await main.auditLog.deleteMany({ where: { action: RU_MARK_ACTION, target: userId } }).catch(() => undefined);
}

/**
 * An existing account gets the mark: everything it already has moves to ru_data in one transaction, then the mark is
 * written. Returns false when the account does not exist (yet).
 */
export async function markExistingUser(main: MainDb, store: RuStore, userId: string, reason: MarkReason): Promise<boolean> {
  if (await isRussianUser(main, userId)) return true;
  const running = pending.get(userId);
  if (running) {
    await running;
    return true;
  }
  const user = await main.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      name: true,
      image: true,
      accounts: { select: { provider: true, providerAccountId: true } },
      channels: { select: { id: true, platform: true, title: true, thumbnail: true } },
      auditLogs: {
        where: { OR: [{ ipAddress: { not: null } }, { userAgent: { not: null } }] },
        select: { id: true, action: true, ipAddress: true, userAgent: true, createdAt: true },
      },
    },
  });
  if (!user) return false;
  const work = (async () => {
    await store.markUser({
      userId,
      reason,
      profile: { email: user.email, name: user.name, image: user.image },
      accounts: user.accounts,
      channels: user.channels.map((c) => ({ channelId: c.id, platform: c.platform, title: c.title, thumbnail: c.thumbnail })),
      access: user.auditLogs.map((a) => ({ sourceId: a.id, action: a.action, ip: a.ipAddress, userAgent: a.userAgent, at: a.createdAt })),
    });
    await writeMark(main, userId, reason);
  })();
  pending.set(userId, work);
  try {
    await work;
  } finally {
    pending.delete(userId);
  }
  return true;
}
