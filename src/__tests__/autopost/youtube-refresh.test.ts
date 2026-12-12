// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { RuDataUnavailableError } from '@/lib/ru-data/store';
import { REVOCATION_AUDIT_ACTION, REVOKED_CHANNEL_TITLE } from '@/lib/autopost/youtube-revocation';
import { EXPIRED_AUDIT_ACTION, refreshStaleYouTubeChannels } from '@/lib/autopost/youtube-refresh';

const client = { id: 'client-id', secret: 'client-secret' };
const now = new Date('2026-12-28T03:00:00Z');
const day = 86_400_000;
const OWN = 'UCownAAAAAAAAAAAAAAAAAAA';
const OTHER = 'UCotherBBBBBBBBBBBBBBBBB';

interface Account {
  id: string; userId: string; provider: string; providerAccountId: string;
  refresh_token: string | null; access_token: string | null; id_token: string | null;
}
interface Stale {
  id: string; userId: string; title: string; thumbnail: string | null; subscribers: number; updatedAt: Date;
  autopost: { channelId: string } | null; _count: { uploadJobs: number };
}

function stale(id: string, extra: Partial<Stale> = {}): Stale {
  return {
    id, userId: 'u1', title: 'Old title', thumbnail: 'https://yt3.example/old.jpg', subscribers: 10,
    updatedAt: new Date(now.getTime() - 28 * day), autopost: { channelId: id }, _count: { uploadJobs: 3 }, ...extra,
  };
}
function account(id: string, providerAccountId: string, extra: Partial<Account> = {}): Account {
  return { id, userId: 'u1', provider: 'google', providerAccountId, refresh_token: 'rt-' + id, access_token: 'at-old', id_token: null, ...extra };
}

function fakeDb(channels: Stale[], accounts: Account[]) {
  const writes: Record<string, unknown[]> = { channelUpdate: [], channelDelete: [], accountUpdate: [], accountDelete: [], autopost: [], audit: [] };
  const ops = {
    channel: {
      update: vi.fn(async (args: unknown) => { writes.channelUpdate.push(args); }),
      delete: vi.fn(async (args: unknown) => { writes.channelDelete.push(args); }),
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) =>
        channels.find(c => c.id === where.id && c.userId === where.userId) ?? null),
      findMany: vi.fn(async ({ where }: { where: { userId?: string; updatedAt?: unknown } }) =>
        where.updatedAt ? channels : channels.filter(c => c.userId === where.userId).map(c => ({ id: c.id }))),
    },
    account: {
      update: vi.fn(async (args: unknown) => { writes.accountUpdate.push(args); }),
      delete: vi.fn(async (args: unknown) => { writes.accountDelete.push(args); }),
      findFirst: vi.fn(async ({ where }: { where: { providerAccountId: string; userId: string } }) =>
        accounts.find(a => a.providerAccountId === where.providerAccountId && a.userId === where.userId) ?? null),
      findMany: vi.fn(async ({ where }: { where: { userId: string; refresh_token?: unknown; providerAccountId?: { in: string[] } } }) =>
        accounts.filter(a => a.userId === where.userId
          && (!where.refresh_token || a.refresh_token !== null)
          && (!where.providerAccountId || where.providerAccountId.in.includes(a.providerAccountId)))),
    },
    autopostChannel: { updateMany: vi.fn(async (args: unknown) => { writes.autopost.push(args); }) },
    auditLog: { create: vi.fn(async (args: unknown) => { writes.audit.push(args); }) },
  };
  const db = { ...ops, $transaction: vi.fn(async (fn: (t: typeof ops) => Promise<unknown>) => fn(ops)) };
  return { db: db as never, writes, findStale: ops.channel.findMany };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const channelItem = (id: string) => ({
  items: [{ id, snippet: { title: 'Fresh title', thumbnails: { default: { url: 'https://yt3.example/s.jpg' }, medium: { url: 'https://yt3.example/m.jpg' } } },
    statistics: { subscriberCount: '1234' } }],
});

/** Google: the token endpoint answers `token`, the channels endpoint answers `channels`. */
function google(token: () => Response | Promise<Response>, channels: (url: URL) => Response = url => json(200, channelItem(url.searchParams.get('id')!))) {
  return vi.fn(async (input: string | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth2.googleapis.com') return token();
    return channels(url);
  });
}
const active = () => json(200, { access_token: 'fresh-access', expires_in: 3599 });

describe('refreshStaleYouTubeChannels', () => {
  it('reads only YouTube rows not refreshed for 27 days', async () => {
    const { db, findStale } = fakeDb([], []);
    await refreshStaleYouTubeChannels(db, client, { fetcher: google(active), now });
    expect(findStale.mock.calls[0][0]).toMatchObject({ where: { platform: 'YOUTUBE', updatedAt: { lt: new Date(now.getTime() - 27 * day) } } });
  });

  it('refreshes the name, picture and subscribers through the channel grant, with one quota unit', async () => {
    const { db, writes } = fakeDb([stale(OWN)], [account('a1', OWN), account('s1', '1234567890')]);
    const fetcher = google(active);
    const summary = await refreshStaleYouTubeChannels(db, client, { fetcher, now });

    expect(summary).toMatchObject({ stale: 1, refreshed: 1, scrubbed: 0, deleted: 0, left: 0 });
    expect(writes.channelUpdate).toEqual([{ where: { id: OWN }, data: { title: 'Fresh title', thumbnail: 'https://yt3.example/m.jpg', subscribers: 1234 } }]);
    expect(writes.audit).toEqual([]);
    const token = new URLSearchParams(fetcher.mock.calls[0][1]!.body as URLSearchParams);
    expect(token.get('refresh_token')).toBe('rt-a1');
    const list = new URL(String(fetcher.mock.calls[1][0]));
    expect(`${list.origin}${list.pathname}`).toBe('https://www.googleapis.com/youtube/v3/channels');
    expect(Object.fromEntries(list.searchParams)).toEqual({ part: 'snippet,statistics', id: OWN });
    expect(new Headers(fetcher.mock.calls[1][1]!.headers).get('authorization')).toBe('Bearer fresh-access');
  });

  it('uses the sign-in grant for a channel without its own grant, once for several channels', async () => {
    const { db, writes } = fakeDb([stale(OWN), stale(OTHER, { autopost: null })], [account('s1', '1234567890')]);
    const fetcher = google(active);
    const summary = await refreshStaleYouTubeChannels(db, client, { fetcher, now });
    expect(summary.refreshed).toBe(2);
    expect(writes.channelUpdate).toHaveLength(2);
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('oauth2')).length).toBe(1);
  });

  it('a hidden subscriber count is stored as zero', async () => {
    const { db, writes } = fakeDb([stale(OWN)], [account('a1', OWN)]);
    await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active, () => json(200, { items: [{ id: OWN,
      snippet: { title: 'T', thumbnails: {} }, statistics: { hiddenSubscriberCount: true, subscriberCount: '9' } }] })) });
    expect(writes.channelUpdate).toEqual([{ where: { id: OWN }, data: { title: 'T', thumbnail: null, subscribers: 0 } }]);
  });

  it('when Google refuses the grant, removes the tokens and the YouTube data like the revocation check', async () => {
    const { db, writes } = fakeDb([stale(OWN)], [account('a1', OWN)]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(() => json(400, { error: 'invalid_grant' })) });
    expect(summary).toMatchObject({ scrubbed: 1, refreshed: 0, deleted: 0 });
    expect(writes.accountUpdate).toEqual([{ where: { id: 'a1' }, data: { access_token: null, refresh_token: null, id_token: null, expires_at: null, scope: null } }]);
    expect(writes.channelUpdate).toEqual([{ where: { id: OWN }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } }]);
    expect(writes.autopost).toEqual([{ where: { channelId: OWN, connectionLostAt: null }, data: { connectionLostAt: now } }]);
    expect(writes.audit).toEqual([{ data: { userId: 'u1', action: REVOCATION_AUDIT_ACTION, target: 'a1', metadata: { channels: 1, reason: 'google_invalid_grant' } } }]);
  });

  it('leaves the row for the next night on a network error, an outage or a quota error', async () => {
    const cases = [
      google(() => { throw new Error('offline'); }),
      google(() => json(503, {})),
      google(active, () => json(403, { error: { errors: [{ reason: 'quotaExceeded' }] } })),
      google(active, () => json(500, {})),
      google(active, () => json(401, { error: { errors: [{ reason: 'authError' }] } })),
      google(active, () => { throw new Error('reset'); }),
    ];
    for (const fetcher of cases) {
      const { db, writes } = fakeDb([stale(OWN)], [account('a1', OWN)]);
      const summary = await refreshStaleYouTubeChannels(db, client, { fetcher, now });
      expect(summary).toMatchObject({ left: 1, refreshed: 0, scrubbed: 0, deleted: 0, overdue: 0 });
      expect(Object.values(writes).flat()).toEqual([]);
    }
  });

  it('when ru_data does not answer for one person, that row waits and the others are still done', async () => {
    const { db, writes } = fakeDb([stale(OWN, { updatedAt: new Date(now.getTime() - 31 * day) }), stale(OTHER)], [account('a1', OWN), account('a2', OTHER)]);
    const channel = (db as unknown as { channel: { update: ReturnType<typeof vi.fn> } }).channel;
    channel.update.mockRejectedValueOnce(new RuDataUnavailableError('channel'));
    const summary = await refreshStaleYouTubeChannels(db, client, { fetcher: google(active), now });
    expect(summary).toMatchObject({ stale: 2, refreshed: 1, left: 1, overdue: 1 });
    expect(writes.channelUpdate).toEqual([expect.objectContaining({ where: { id: OTHER } })]);
    channel.update.mockRejectedValueOnce(new Error('main database is down'));
    await expect(refreshStaleYouTubeChannels(db, client, { fetcher: google(active), now })).rejects.toThrow('main database is down');
  });

  it('counts rows past 30 days that could not be refreshed', async () => {
    const { db } = fakeDb([stale(OWN, { updatedAt: new Date(now.getTime() - 31 * day) })], [account('a1', OWN)]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(() => json(503, {})) });
    expect(summary).toMatchObject({ left: 1, overdue: 1 });
  });

  it.each([
    ['the channel is gone from YouTube', () => json(200, { items: [] }), 'youtube_channel_not_found'],
    ['the grant cannot read the channel', () => json(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }), 'youtube_read_scope_missing'],
  ])('scrubs the YouTube data when %s', async (_name, answer, reason) => {
    const { db, writes } = fakeDb([stale(OWN)], [account('a1', OWN)]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active, answer) });
    expect(summary).toMatchObject({ scrubbed: 1 });
    expect(writes.channelUpdate).toEqual([{ where: { id: OWN }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } }]);
    expect(writes.autopost).toEqual([{ where: { channelId: OWN, connectionLostAt: null }, data: { connectionLostAt: now } }]);
    expect(writes.audit).toEqual([{ data: { userId: 'u1', action: EXPIRED_AUDIT_ACTION, target: OWN, metadata: { reason } } }]);
    expect(writes.accountUpdate).toEqual([]);
  });

  it.each([
    ['an Auto Post schedule', { autopost: { channelId: OWN }, _count: { uploadJobs: 0 } }],
    ['upload history', { autopost: null, _count: { uploadJobs: 2 } }],
  ])('without a grant keeps a channel with %s and scrubs its YouTube data', async (_name, extra) => {
    const { db, writes } = fakeDb([stale(OWN, extra)], [account('a1', OWN, { refresh_token: null, access_token: null })]);
    const fetcher = google(active);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher });
    expect(summary).toMatchObject({ scrubbed: 1, deleted: 0 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(writes.channelDelete).toEqual([]);
    expect(writes.channelUpdate).toEqual([{ where: { id: OWN }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } }]);
    expect(writes.audit).toEqual([{ data: { userId: 'u1', action: EXPIRED_AUDIT_ACTION, target: OWN, metadata: { reason: 'no_google_grant' } } }]);
  });

  it('deletes a pure cache row of TubeForge analytics that has no grant', async () => {
    const { db, writes } = fakeDb([stale(OWN, { autopost: null, _count: { uploadJobs: 0 } })], []);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active) });
    expect(summary).toMatchObject({ deleted: 1, scrubbed: 0 });
    expect(writes.channelDelete).toEqual([{ where: { id: OWN } }]);
    expect(writes.accountDelete).toEqual([]);
  });

  it('deletes the empty Google row of a deleted cache channel with it, so no grant row is left without its channel', async () => {
    const { db, writes } = fakeDb([stale(OWN, { autopost: null, _count: { uploadJobs: 0 } })],
      [account('a1', OWN, { refresh_token: null, access_token: null })]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active) });
    expect(summary.deleted).toBe(1);
    expect(writes.channelDelete).toEqual([{ where: { id: OWN } }]);
    expect(writes.accountDelete).toEqual([{ where: { id: 'a1' } }]);
  });

  it('keeps a cache row whose own Google row still holds a token, scrubbing it instead', async () => {
    const { db, writes } = fakeDb([stale(OWN, { autopost: null, _count: { uploadJobs: 0 } })],
      [account('a1', OWN, { refresh_token: null, access_token: 'at-left' })]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active) });
    expect(summary).toMatchObject({ deleted: 0, scrubbed: 1 });
    expect(writes.channelDelete).toEqual([]);
    expect(writes.accountDelete).toEqual([]);
  });

  it('a revoked grant of a cache row removes the tokens and then the row with its emptied Google row', async () => {
    const { db, writes } = fakeDb([stale(OWN, { autopost: null, _count: { uploadJobs: 0 } })], [account('a1', OWN)]);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(() => json(400, { error: 'invalid_grant' })) });
    expect(summary).toMatchObject({ deleted: 1, scrubbed: 0 });
    expect(writes.channelDelete).toEqual([{ where: { id: OWN } }]);
    expect(writes.accountDelete).toEqual([{ where: { id: 'a1' } }]);
  });

  it('writes nothing for a row already scrubbed', async () => {
    const { db, writes } = fakeDb([stale(OWN, { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 })], []);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: google(active) });
    expect(summary).toMatchObject({ alreadyClean: 1, scrubbed: 0 });
    expect(Object.values(writes).flat()).toEqual([]);
  });

  it('a dry run writes nothing and counts the same outcomes', async () => {
    const rows = [
      stale(OWN),
      stale(OTHER, { userId: 'u2' }),
      stale('UCcacheCCCCCCCCCCCCCCCCC', { userId: 'u3', autopost: null, _count: { uploadJobs: 0 } }),
    ];
    const accounts = [account('a1', OWN), account('a2', OTHER, { userId: 'u2' })];
    const fetcher = google(() => json(200, { access_token: 'x' }));
    const tokenFor = vi.fn(async (input: string | URL, init?: RequestInit) => {
      if (String(input).includes('oauth2') && new URLSearchParams(init!.body as URLSearchParams).get('refresh_token') === 'rt-a2') {
        return json(400, { error: 'invalid_grant' });
      }
      return fetcher(input, init);
    });
    const { db, writes } = fakeDb(rows, accounts);
    const summary = await refreshStaleYouTubeChannels(db, client, { now, fetcher: tokenFor, dryRun: true });
    expect(summary).toEqual({ stale: 3, refreshed: 1, scrubbed: 1, deleted: 1, alreadyClean: 0, left: 0, overdue: 0 });
    expect(Object.values(writes).flat()).toEqual([]);
  });
});
