/**
 * Russia first: a Prisma query extension in front of every write to User, Account, Channel and AuditLog. For a person
 * from Russia the personal part of the write (email, name, picture, sign-in and connected account identifiers, channel
 * names and pictures, IP and browser) goes to ru_data first; only then does the main database get its copy. If ru_data
 * does not answer, RuDataUnavailableError stops the write and the main database stays untouched.
 * Deletion goes the same way: ru_data first. Everything else (tokens, posts, files, counters) is left alone.
 * Disabled without RU_DATA_URL: then the extension is not installed at all (see src/server/db/index.ts).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Prisma, type PrismaClient } from '@prisma/client';
import { currentRuRequest, type RuRequest } from './context';
import { isRussianUser, markExistingUser, markNewUser, newRecordId, undoNewUser, type MainDb } from './marks';
import { ruStore, type ChannelFields, type RuStore, type UserFields } from './store';

export type RuDeps = { main: MainDb; store: RuStore; request: () => RuRequest | undefined };
export type RuWrite = { model: string; operation: string; args: any; query: (args: any) => Promise<any> };

const WRITES = new Set(['create', 'createMany', 'createManyAndReturn', 'upsert', 'update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany']);
const MODELS = new Set(['User', 'Account', 'Channel', 'AuditLog']);
const USER_FIELDS = ['email', 'name', 'image'] as const;
const CHANNEL_FIELDS = ['platform', 'title', 'thumbnail'] as const;
const ACCOUNT_KEYS = ['provider', 'providerAccountId', 'userId'] as const;

function scalar(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value && 'set' in value) {
    const set = (value as { set: unknown }).set;
    return typeof set === 'string' ? set : set === null ? null : undefined;
  }
  return undefined;
}

function pick<K extends string>(data: any, fields: readonly K[]): Partial<Record<K, string | null>> {
  const out: Partial<Record<K, string | null>> = {};
  if (!data || typeof data !== 'object') return out;
  for (const field of fields) {
    const value = scalar(data[field]);
    if (value !== undefined) out[field] = value;
  }
  return out;
}

const empty = (o: object) => Object.keys(o).length === 0;

function ownerOf(data: any): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  if (typeof data.userId === 'string') return data.userId;
  const connected = data.user?.connect?.id;
  return typeof connected === 'string' ? connected : undefined;
}

function rows(data: any): any[] {
  return Array.isArray(data) ? data : data ? [data] : [];
}

async function russianIds(deps: RuDeps, ids: (string | null | undefined)[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const id of new Set(ids)) if (id && (await isRussianUser(deps.main, id))) out.add(id);
  return out;
}

async function createUser(deps: RuDeps, data: any): Promise<{ data: any; createdId?: string }> {
  if (!deps.request()?.russian) return { data };
  const id = typeof data?.id === 'string' ? data.id : newRecordId();
  await markNewUser(deps.main, deps.store, id, pick(data, USER_FIELDS) as UserFields);
  return { data: { ...data, id }, createdId: id };
}

async function withUndo(deps: RuDeps, createdIds: string[], work: () => Promise<any>): Promise<any> {
  try {
    return await work();
  } catch (error) {
    for (const id of createdIds) await undoNewUser(deps.main, deps.store, id);
    throw error;
  }
}

async function userWrite(deps: RuDeps, { operation, args, query }: RuWrite): Promise<any> {
  const { main, store } = deps;
  switch (operation) {
    case 'create': {
      const { data, createdId } = await createUser(deps, args.data);
      return withUndo(deps, createdId ? [createdId] : [], () => query({ ...args, data }));
    }
    case 'createMany':
    case 'createManyAndReturn': {
      const created: string[] = [];
      const data: any[] = [];
      for (const row of rows(args.data)) {
        const next = await createUser(deps, row);
        if (next.createdId) created.push(next.createdId);
        data.push(next.data);
      }
      return withUndo(deps, created, () => query({ ...args, data }));
    }
    case 'upsert': {
      const existing = await main.user.findUnique({ where: args.where, select: { id: true } });
      if (!existing) {
        const { data, createdId } = await createUser(deps, args.create);
        return withUndo(deps, createdId ? [createdId] : [], () => query({ ...args, create: data }));
      }
      if (deps.request()?.russian) await markExistingUser(main, store, existing.id, 'ip_signin');
      const fields = pick(args.update, USER_FIELDS);
      if (!empty(fields) && (await isRussianUser(main, existing.id))) await store.updateUser(existing.id, fields);
      return query(args);
    }
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn': {
      const fields = pick(args.data, USER_FIELDS);
      if (empty(fields)) return query(args);
      const targets = operation === 'update'
        ? [await main.user.findUnique({ where: args.where, select: { id: true } })]
        : await main.user.findMany({ where: args.where, select: { id: true } });
      for (const id of await russianIds(deps, targets.map((t) => t?.id))) await store.updateUser(id, fields);
      return query(args);
    }
    case 'delete':
    case 'deleteMany': {
      const targets = operation === 'delete'
        ? [await main.user.findUnique({ where: args.where, select: { id: true } })]
        : await main.user.findMany({ where: args.where, select: { id: true } });
      for (const id of await russianIds(deps, targets.map((t) => t?.id))) await store.eraseUser(id, 'account_deleted');
      return query(args);
    }
  }
  return query(args);
}

async function accountWrite(deps: RuDeps, { operation, args, query }: RuWrite): Promise<any> {
  const { main, store } = deps;
  const select = { userId: true, provider: true, providerAccountId: true } as const;
  switch (operation) {
    case 'create':
    case 'createMany':
    case 'createManyAndReturn': {
      const list = rows(args.data);
      const russian = await russianIds(deps, list.map(ownerOf));
      for (const row of list) {
        const owner = ownerOf(row);
        if (owner && russian.has(owner) && row.provider && row.providerAccountId) {
          await store.upsertAccount(owner, row.provider, row.providerAccountId);
        }
      }
      return query(args);
    }
    case 'upsert': {
      const existing = await main.account.findUnique({ where: args.where, select });
      const owner = existing?.userId ?? ownerOf(args.create);
      const provider = existing?.provider ?? args.create?.provider;
      const providerAccountId = existing?.providerAccountId ?? args.create?.providerAccountId;
      if (owner && provider && providerAccountId && (await isRussianUser(main, owner))) {
        await store.upsertAccount(owner, provider, providerAccountId);
      }
      return query(args);
    }
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn': {
      const keys = pick(args.data, ACCOUNT_KEYS);
      if (empty(keys)) return query(args);
      const before = operation === 'update'
        ? [await main.account.findUnique({ where: args.where, select })].filter(Boolean)
        : await main.account.findMany({ where: args.where, select });
      const russian = await russianIds(deps, before.flatMap((b) => [b!.userId, keys.userId]));
      for (const row of before) {
        const owner = keys.userId ?? row!.userId;
        if (!russian.has(row!.userId) && !russian.has(owner)) continue;
        await store.deleteAccounts([{ provider: row!.provider, providerAccountId: row!.providerAccountId }]);
        if (russian.has(owner)) {
          await store.upsertAccount(owner, keys.provider ?? row!.provider, keys.providerAccountId ?? row!.providerAccountId);
        }
      }
      return query(args);
    }
    case 'delete':
    case 'deleteMany': {
      const before = operation === 'delete'
        ? [await main.account.findUnique({ where: args.where, select })].filter(Boolean)
        : await main.account.findMany({ where: args.where, select });
      const russian = await russianIds(deps, before.map((b) => b!.userId));
      const gone = before.filter((b) => russian.has(b!.userId)).map((b) => ({ provider: b!.provider, providerAccountId: b!.providerAccountId }));
      if (gone.length) await store.deleteAccounts(gone);
      return query(args);
    }
  }
  return query(args);
}

async function channelWrite(deps: RuDeps, { operation, args, query }: RuWrite): Promise<any> {
  const { main, store } = deps;
  const select = { id: true, userId: true } as const;
  // A VK or OK profile is a Russian network account: its owner is marked before the channel is written.
  const markForNetwork = async (owner: string | undefined, platform: unknown) => {
    const network = scalar(platform);
    if (owner && network === 'VK') await markExistingUser(main, store, owner, 'vk');
    if (owner && network === 'OK') await markExistingUser(main, store, owner, 'ok');
  };
  switch (operation) {
    case 'create':
    case 'createMany':
    case 'createManyAndReturn': {
      const list = rows(args.data);
      for (const row of list) await markForNetwork(ownerOf(row), row.platform);
      const russian = await russianIds(deps, list.map(ownerOf));
      for (const row of list) {
        const owner = ownerOf(row);
        if (owner && russian.has(owner) && typeof row.id === 'string') {
          await store.upsertChannel(owner, row.id, pick(row, CHANNEL_FIELDS) as ChannelFields);
        }
      }
      return query(args);
    }
    case 'upsert': {
      const existing = await main.channel.findUnique({ where: args.where, select });
      const owner = existing?.userId ?? ownerOf(args.create);
      const channelId = existing?.id ?? args.create?.id ?? args.where?.id;
      if (!existing) await markForNetwork(owner, args.create?.platform);
      if (owner && typeof channelId === 'string' && (await isRussianUser(main, owner))) {
        const fields = existing ? pick(args.update, CHANNEL_FIELDS) : pick(args.create, CHANNEL_FIELDS);
        await store.upsertChannel(owner, channelId, fields as ChannelFields);
      }
      return query(args);
    }
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn': {
      const fields = pick(args.data, CHANNEL_FIELDS);
      if (empty(fields)) return query(args);
      const before = operation === 'update'
        ? [await main.channel.findUnique({ where: args.where, select })].filter(Boolean)
        : await main.channel.findMany({ where: args.where, select });
      const russian = await russianIds(deps, before.map((b) => b!.userId));
      for (const row of before) if (russian.has(row!.userId)) await store.upsertChannel(row!.userId, row!.id, fields as ChannelFields);
      return query(args);
    }
    case 'delete':
    case 'deleteMany': {
      const before = operation === 'delete'
        ? [await main.channel.findUnique({ where: args.where, select })].filter(Boolean)
        : await main.channel.findMany({ where: args.where, select });
      const russian = await russianIds(deps, before.map((b) => b!.userId));
      const gone = before.filter((b) => russian.has(b!.userId)).map((b) => b!.id);
      if (gone.length) await store.deleteChannels(gone);
      return query(args);
    }
  }
  return query(args);
}

async function auditWrite(deps: RuDeps, { operation, args, query }: RuWrite): Promise<any> {
  if (operation !== 'create' && operation !== 'createMany' && operation !== 'createManyAndReturn') return query(args);
  const list = rows(args.data);
  const withAccess = list.filter((row) => ownerOf(row) && (row.ipAddress || row.userAgent));
  if (!withAccess.length) return query(args);
  const russian = await russianIds(deps, withAccess.map(ownerOf));
  if (!russian.size) return query(args);
  const data = list.map((row) => {
    const owner = ownerOf(row);
    return owner && russian.has(owner) && (row.ipAddress || row.userAgent) && typeof row.id !== 'string' ? { ...row, id: newRecordId() } : row;
  });
  for (const owner of russian) {
    const entries = data.filter((row) => ownerOf(row) === owner && (row.ipAddress || row.userAgent));
    await deps.store.logAccess(owner, entries.map((row) => ({
      sourceId: row.id,
      action: String(row.action ?? ''),
      ip: typeof row.ipAddress === 'string' ? row.ipAddress : null,
      userAgent: typeof row.userAgent === 'string' ? row.userAgent : null,
    })));
  }
  return query({ ...args, data: Array.isArray(args.data) ? data : data[0] });
}

/** The whole decision, separate from Prisma so tests can drive it with plain objects. */
export function handleRuWrite(deps: RuDeps, write: RuWrite): Promise<any> {
  if (!MODELS.has(write.model) || !WRITES.has(write.operation)) return write.query(write.args);
  switch (write.model) {
    case 'User': return userWrite(deps, write);
    case 'Account': return accountWrite(deps, write);
    case 'Channel': return channelWrite(deps, write);
    default: return auditWrite(deps, write);
  }
}

/** Installs the extension on the main client. The result keeps the PrismaClient type: only writes change. */
export function withRuData(base: PrismaClient): PrismaClient {
  const deps: RuDeps = { main: base, store: ruStore, request: currentRuRequest };
  return base.$extends(Prisma.defineExtension({
    name: 'ru-data',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return handleRuWrite(deps, { model, operation, args, query });
        },
      },
    },
  })) as unknown as PrismaClient;
}
