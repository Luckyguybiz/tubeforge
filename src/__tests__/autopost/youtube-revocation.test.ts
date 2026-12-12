import { describe, expect, it, vi } from 'vitest';
import { RuDataUnavailableError } from '@/lib/ru-data/store';
import {
  REVOCATION_AUDIT_ACTION,
  REVOKED_CHANNEL_TITLE,
  checkGoogleGrants,
  probeGoogleGrant,
} from '@/lib/autopost/youtube-revocation';

const client = { id: 'client-id', secret: 'client-secret' };

function reply(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

interface Row { id: string; userId: string; provider: string; providerAccountId: string; refresh_token: string | null }

function fakeDb(accounts: Row[], channels: { id: string; userId: string; platform: string }[]) {
  const writes = {
    account: [] as unknown[],
    channel: [] as unknown[],
    autopost: [] as unknown[],
    audit: [] as unknown[],
  };
  const pick = (rows: Row[], where: Record<string, unknown>) => rows.filter(a =>
    (!where.provider || a.provider === where.provider)
    && (!where.userId || a.userId === where.userId)
    && (!where.refresh_token || a.refresh_token !== null)
    && (!where.providerAccountId || (where.providerAccountId as { in: string[] }).in.includes(a.providerAccountId)));
  const tx = {
    account: { update: vi.fn(async (args: unknown) => { writes.account.push(args); }) },
    channel: { update: vi.fn(async (args: unknown) => { writes.channel.push(args); }) },
    autopostChannel: { updateMany: vi.fn(async (args: unknown) => { writes.autopost.push(args); }) },
    auditLog: { create: vi.fn(async (args: unknown) => { writes.audit.push(args); }) },
  };
  const db = {
    account: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => pick(accounts, where)),
    },
    channel: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string; platform: string } }) =>
        channels.find(c => c.id === where.id && c.userId === where.userId && c.platform === where.platform) ?? null),
      findMany: vi.fn(async ({ where }: { where: { userId: string; platform: string } }) =>
        channels.filter(c => c.userId === where.userId && c.platform === where.platform)),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
  };
  return { db: db as never, writes };
}

describe('probeGoogleGrant', () => {
  it('counts only invalid_grant as revoked', async () => {
    expect(await probeGoogleGrant('rt', client, reply(400, { error: 'invalid_grant' }))).toEqual({ state: 'revoked', status: 400 });
  });

  it('treats a working refresh as active', async () => {
    expect(await probeGoogleGrant('rt', client, reply(200, { access_token: 'at', expires_in: 3599 }))).toEqual({ state: 'active', status: 200 });
  });

  it('never calls a Google outage, a bad client or a network error a revocation', async () => {
    expect((await probeGoogleGrant('rt', client, reply(500, { error: 'backend_error' }))).state).toBe('unknown');
    expect((await probeGoogleGrant('rt', client, reply(401, { error: 'invalid_client' }))).state).toBe('unknown');
    expect((await probeGoogleGrant('rt', client, reply(400, { error: 'invalid_request' }))).state).toBe('unknown');
    expect((await probeGoogleGrant('rt', client, vi.fn().mockRejectedValue(new Error('offline')))).state).toBe('unknown');
  });
});

describe('checkGoogleGrants', () => {
  const now = new Date('2026-12-10T03:30:00Z');

  it('removes tokens and YouTube data of a channel whose access was removed, and keeps the rest', async () => {
    const { db, writes } = fakeDb(
      [
        { id: 'a1', userId: 'u1', provider: 'google', providerAccountId: 'UCrevokedAAAAAAAAAAAAAAA', refresh_token: 'rt-gone' },
        { id: 'a2', userId: 'u1', provider: 'google', providerAccountId: 'UCactiveBBBBBBBBBBBBBBBB', refresh_token: 'rt-ok' },
      ],
      [{ id: 'UCrevokedAAAAAAAAAAAAAAA', userId: 'u1', platform: 'YOUTUBE' }, { id: 'UCactiveBBBBBBBBBBBBBBBB', userId: 'u1', platform: 'YOUTUBE' }],
    );
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const token = new URLSearchParams(init.body as URLSearchParams).get('refresh_token');
      return token === 'rt-gone'
        ? new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
        : new Response(JSON.stringify({ access_token: 'at' }), { status: 200 });
    });

    const summary = await checkGoogleGrants(db, client, { fetcher, now });

    expect(summary).toEqual({ checked: 2, active: 1, revoked: 1, unknown: 0, channelsCleaned: 1, waiting: 0 });
    expect(writes.account).toEqual([{ where: { id: 'a1' }, data: { access_token: null, refresh_token: null, id_token: null, expires_at: null, scope: null } }]);
    expect(writes.channel).toEqual([{ where: { id: 'UCrevokedAAAAAAAAAAAAAAA' }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } }]);
    expect(writes.autopost).toEqual([{ where: { channelId: 'UCrevokedAAAAAAAAAAAAAAA', connectionLostAt: null }, data: { connectionLostAt: now } }]);
    expect(writes.audit).toEqual([{ data: { userId: 'u1', action: REVOCATION_AUDIT_ACTION, target: 'a1', metadata: { channels: 1, reason: 'google_invalid_grant' } } }]);
  });

  it('for the sign-in grant cleans only channels that have no grant of their own', async () => {
    const { db, writes } = fakeDb(
      [
        { id: 's1', userId: 'u1', provider: 'google', providerAccountId: '1234567890', refresh_token: 'rt-gone' },
        { id: 'a2', userId: 'u1', provider: 'google', providerAccountId: 'UCownDDDDDDDDDDDDDDDDDDD', refresh_token: null },
      ],
      [{ id: 'UCviaSignInCCCCCCCCCCCCC', userId: 'u1', platform: 'YOUTUBE' }, { id: 'UCownDDDDDDDDDDDDDDDDDDD', userId: 'u1', platform: 'YOUTUBE' }],
    );
    // The account with its own grant has no refresh token here, so only the sign-in grant is probed.
    const summary = await checkGoogleGrants(db, client, { fetcher: reply(400, { error: 'invalid_grant' }), now });

    expect(summary.channelsCleaned).toBe(1);
    expect(writes.channel).toEqual([{ where: { id: 'UCviaSignInCCCCCCCCCCCCC' }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } }]);
  });

  it('a channel grant whose channel is gone cleans nothing else', async () => {
    const { db, writes } = fakeDb(
      [{ id: 'a1', userId: 'u1', provider: 'google', providerAccountId: 'UCgoneFFFFFFFFFFFFFFFFFF', refresh_token: 'rt' }],
      [{ id: 'UCotherGGGGGGGGGGGGGGGGG', userId: 'u1', platform: 'YOUTUBE' }],
    );
    const summary = await checkGoogleGrants(db, client, { fetcher: reply(400, { error: 'invalid_grant' }) });
    expect(summary.channelsCleaned).toBe(0);
    expect(writes.channel).toEqual([]);
    expect(writes.account).toHaveLength(1);
  });

  it('when ru_data does not answer for one person, the other revoked grants are still cleaned', async () => {
    const { db, writes } = fakeDb(
      [
        { id: 'a1', userId: 'u1', provider: 'google', providerAccountId: 'UCrussiaAAAAAAAAAAAAAAAA', refresh_token: 'rt-1' },
        { id: 'a2', userId: 'u2', provider: 'google', providerAccountId: 'UCelsewhereBBBBBBBBBBBBB', refresh_token: 'rt-2' },
      ],
      [
        { id: 'UCrussiaAAAAAAAAAAAAAAAA', userId: 'u1', platform: 'YOUTUBE' },
        { id: 'UCelsewhereBBBBBBBBBBBBB', userId: 'u2', platform: 'YOUTUBE' },
      ],
    );
    const transaction = (db as unknown as { $transaction: ReturnType<typeof vi.fn> }).$transaction;
    transaction.mockRejectedValueOnce(new RuDataUnavailableError('channel'));
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
    const summary = await checkGoogleGrants(db, client, { fetcher, now });
    expect(summary).toMatchObject({ checked: 2, revoked: 2, channelsCleaned: 1, waiting: 1 });
    expect(writes.channel).toEqual([expect.objectContaining({ where: { id: 'UCelsewhereBBBBBBBBBBBBB' } })]);
    transaction.mockRejectedValueOnce(new Error('main database is down'));
    await expect(checkGoogleGrants(db, client, { fetcher, now })).rejects.toThrow('main database is down');
  });

  it('writes nothing on a dry run or when Google is down', async () => {
    const rows: Row[] = [{ id: 'a1', userId: 'u1', provider: 'google', providerAccountId: 'UCxEEEEEEEEEEEEEEEEEEEEE', refresh_token: 'rt' }];
    const channels = [{ id: 'UCxEEEEEEEEEEEEEEEEEEEEE', userId: 'u1', platform: 'YOUTUBE' }];

    const dry = fakeDb(rows, channels);
    expect(await checkGoogleGrants(dry.db, client, { dryRun: true, fetcher: reply(400, { error: 'invalid_grant' }) }))
      .toEqual({ checked: 1, active: 0, revoked: 1, unknown: 0, channelsCleaned: 1, waiting: 0 });
    expect(dry.writes).toEqual({ account: [], channel: [], autopost: [], audit: [] });

    const down = fakeDb(rows, channels);
    expect((await checkGoogleGrants(down.db, client, { fetcher: reply(503, {}) })).unknown).toBe(1);
    expect(down.writes).toEqual({ account: [], channel: [], autopost: [], audit: [] });
  });
});
