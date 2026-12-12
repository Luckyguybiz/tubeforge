/**
 * The primary database of people from Russia (ru_data on lucky-relay, Yandex Cloud). Every write here happens before the
 * same data reaches the main database; when it fails, RuDataUnavailableError stops the action. Schema: schema.sql.
 * Connection: RU_DATA_URL, for example
 *   postgresql://ru_writer:…@158.160.219.87:5432/ru_data?sslmode=require&sslcert=/home/ubuntu/.ru-data/server.crt
 *     &sslaccept=strict&connect_timeout=5&socket_timeout=10&pool_timeout=5&connection_limit=3
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { createLogger } from '@/lib/logger';
import { parseIp } from './geo';

const log = createLogger('ru-data');
const OPERATION_LIMIT_MS = 12_000;

export class RuDataUnavailableError extends Error {
  readonly code = 'ru_data_unavailable';
  constructor(readonly operation: string, options?: { cause?: unknown }) {
    super(`ru_data ${operation} failed`, options);
    this.name = 'RuDataUnavailableError';
  }
}

/** Duck-typed: instanceof is unreliable across bundles. */
export function isRuDataUnavailable(error: unknown): error is RuDataUnavailableError {
  return !!error && typeof error === 'object' && (error as { code?: unknown }).code === 'ru_data_unavailable';
}

export function ruDataEnabled(): boolean {
  return !!process.env.RU_DATA_URL;
}

const globalForRu = globalThis as unknown as { ruDataClient?: PrismaClient };
let lastFailureAt = 0;

/** For the sign-in route: did a write to ru_data fail in the last few seconds of this process? */
export function ruDataFailedWithin(ms: number): boolean {
  return Date.now() - lastFailureAt < ms;
}

function client(): PrismaClient {
  if (!ruDataEnabled()) throw new RuDataUnavailableError('connect: RU_DATA_URL is not set');
  globalForRu.ruDataClient ??= new PrismaClient({ datasourceUrl: process.env.RU_DATA_URL, log: ['error'] });
  return globalForRu.ruDataClient;
}

/** For commands that end: the site keeps its connection open. */
export async function closeRuData(): Promise<void> {
  const open = globalForRu.ruDataClient;
  globalForRu.ruDataClient = undefined;
  await open?.$disconnect();
}

async function run<T>(operation: string, work: (db: PrismaClient) => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(client()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${OPERATION_LIMIT_MS} ms`)), OPERATION_LIMIT_MS);
      }),
    ]);
  } catch (error) {
    lastFailureAt = Date.now();
    if (isRuDataUnavailable(error)) throw error;
    // Only the operation and the error class go to the log: no personal data.
    log.error('ru_data write failed', { operation, error: error instanceof Error ? error.name : 'unknown' });
    throw new RuDataUnavailableError(operation, { cause: error });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type MarkReason = 'ip_signup' | 'ip_signin' | 'ip_request' | 'vk' | 'ok' | 'manual';
export type UserFields = { email?: string | null; name?: string | null; image?: string | null };
export type ChannelFields = { platform?: string | null; title?: string | null; thumbnail?: string | null };
export type AccessEntry = { sourceId?: string | null; action: string; ip?: string | null; userAgent?: string | null; at?: Date };

function cleanIp(ip: string | null | undefined): string | null {
  return ip && parseIp(ip) ? ip.trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '') : null;
}

function accessInsert(userId: string, entry: AccessEntry): Prisma.Sql {
  return Prisma.sql`INSERT INTO ru_access_log (source_id, user_id, action, ip, user_agent, at)
    VALUES (${entry.sourceId ?? null}, ${userId}, ${entry.action}, ${cleanIp(entry.ip)}::inet,
      ${entry.userAgent?.slice(0, 300) ?? null}, ${entry.at ?? new Date()})
    ON CONFLICT (source_id) DO NOTHING`;
}

function setList(fields: Record<string, string | null | undefined>): Prisma.Sql[] {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([column, value]) => Prisma.sql`${Prisma.raw(column)} = ${value ?? null}`);
}

export const ruStore = {
  async ping(): Promise<void> {
    await run('ping', (db) => db.$queryRaw`SELECT 1`);
  },

  /** First write of a person: the profile and everything already connected, in one transaction. */
  async markUser(input: {
    userId: string;
    reason: MarkReason;
    profile: UserFields;
    accounts: { provider: string; providerAccountId: string }[];
    channels: ({ channelId: string } & ChannelFields)[];
    access: AccessEntry[];
  }): Promise<void> {
    const { userId, profile } = input;
    await run('mark', (db) => db.$transaction([
      db.$executeRaw`INSERT INTO ru_user (user_id, mark_reason, email, name, image)
        VALUES (${userId}, ${input.reason}, ${profile.email ?? null}, ${profile.name ?? null}, ${profile.image ?? null})
        ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, image = EXCLUDED.image, updated_at = now()`,
      ...input.accounts.map((a) => db.$executeRaw`INSERT INTO ru_account (provider, provider_account_id, user_id)
        VALUES (${a.provider}, ${a.providerAccountId}, ${userId})
        ON CONFLICT (provider, provider_account_id) DO UPDATE SET user_id = EXCLUDED.user_id`),
      ...input.channels.map((c) => db.$executeRaw`INSERT INTO ru_channel (channel_id, user_id, platform, title, thumbnail)
        VALUES (${c.channelId}, ${userId}, ${c.platform ?? null}, ${c.title ?? null}, ${c.thumbnail ?? null})
        ON CONFLICT (channel_id) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
          title = EXCLUDED.title, thumbnail = EXCLUDED.thumbnail, updated_at = now()`),
      ...input.access.map((entry) => db.$executeRaw(accessInsert(userId, entry))),
    ]));
  },

  async updateUser(userId: string, fields: UserFields): Promise<void> {
    const sets = setList(fields);
    if (!sets.length) return;
    await run('user', (db) => db.$executeRaw`UPDATE ru_user SET ${Prisma.join(sets, ', ')}, updated_at = now() WHERE user_id = ${userId}`);
  },

  async upsertAccount(userId: string, provider: string, providerAccountId: string): Promise<void> {
    await run('account', (db) => db.$executeRaw`INSERT INTO ru_account (provider, provider_account_id, user_id)
      VALUES (${provider}, ${providerAccountId}, ${userId})
      ON CONFLICT (provider, provider_account_id) DO UPDATE SET user_id = EXCLUDED.user_id`);
  },

  async deleteAccounts(keys: { provider: string; providerAccountId: string }[]): Promise<void> {
    if (!keys.length) return;
    await run('account-delete', (db) => db.$transaction(keys.map((k) => db.$executeRaw`DELETE FROM ru_account
      WHERE provider = ${k.provider} AND provider_account_id = ${k.providerAccountId}`)));
  },

  async upsertChannel(userId: string, channelId: string, fields: ChannelFields): Promise<void> {
    const sets = setList(fields);
    await run('channel', (db) => db.$executeRaw`INSERT INTO ru_channel (channel_id, user_id, platform, title, thumbnail)
      VALUES (${channelId}, ${userId}, ${fields.platform ?? null}, ${fields.title ?? null}, ${fields.thumbnail ?? null})
      ON CONFLICT (channel_id) DO UPDATE SET user_id = EXCLUDED.user_id${sets.length ? Prisma.sql`, ${Prisma.join(sets, ', ')}` : Prisma.empty}, updated_at = now()`);
  },

  async deleteChannels(channelIds: string[]): Promise<void> {
    if (!channelIds.length) return;
    await run('channel-delete', (db) => db.$executeRaw`DELETE FROM ru_channel WHERE channel_id IN (${Prisma.join(channelIds)})`);
  },

  async logAccess(userId: string, entries: AccessEntry[]): Promise<void> {
    if (!entries.length) return;
    await run('access', (db) => db.$transaction(entries.map((entry) => db.$executeRaw(accessInsert(userId, entry)))));
  },

  /** Erasure: everything of the person goes, only the identifier and the time stay as proof. */
  async eraseUser(userId: string, reason: string): Promise<void> {
    await run('erase', (db) => db.$transaction([
      db.$executeRaw`DELETE FROM ru_user WHERE user_id = ${userId}`,
      db.$executeRaw`INSERT INTO ru_erasure (user_id, reason) VALUES (${userId}, ${reason})
        ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason, erased_at = now()`,
    ]));
  },
};

export type RuStore = typeof ruStore;
