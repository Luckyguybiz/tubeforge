// @vitest-environment node
/**
 * «Access ends soon»: which grants get a warning and when, the texts of the notification,
 * and the end date the app receives with the channel. The database is mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret' } }));

const NOW = new Date('2026-12-10T12:00:00Z');
const sec = (date: Date) => Math.floor(date.getTime() / 1000);
const inDays = (days: number) => sec(NOW) + Math.round(days * 86400);

interface Grant { userId: string; provider: string; providerAccountId: string; expires_at: number | null; access_token: string | null }
let grants: Grant[] = [];
let devices: string[] = [];
let channels: { id: string; userId: string; autopost: { connectionLostAt: Date | null } | null }[] = [];

const db = {
  account: {
    findMany: vi.fn(async ({ where }: { where: { provider: { in: string[] }; expires_at: { gt: number; lte: number } } }) =>
      grants.filter((g) => where.provider.in.includes(g.provider) && g.access_token !== null
        && g.expires_at !== null && g.expires_at > where.expires_at.gt && g.expires_at <= where.expires_at.lte)),
  },
  autopostPushToken: {
    findMany: vi.fn(async ({ where }: { where: { userId?: { in: string[] } } }) =>
      devices.filter((id) => !where.userId || where.userId.in.includes(id)).map((userId) => ({ userId }))),
  },
  channel: {
    findMany: vi.fn(async ({ where }: { where: { userId?: { in: string[] }; id?: { in: string[] } } }) =>
      channels.filter((c) => (!where.userId || where.userId.in.includes(c.userId)) && (!where.id || where.id.in.includes(c.id)))),
  },
  autopostPushEvent: {
    createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
    updateMany: vi.fn(async () => ({ count: 0 })),
    findMany: vi.fn(async () => []),
    deleteMany: vi.fn(async () => ({ count: 0 })),
  },
  autopostPushTicket: { deleteMany: vi.fn(async () => ({ count: 0 })), findMany: vi.fn(async () => []) },
  autopostNotificationSettings: { findMany: vi.fn(async () => []) },
  auditLog: { findMany: vi.fn(async () => []) },
  uploadJob: { groupBy: vi.fn(async () => []) },
};
vi.mock('@/server/db', () => ({ db }));

const LI = 'urn:li:person:abc';
const grant = (over: Partial<Grant> = {}): Grant => ({
  userId: 'user_1', provider: 'autopost_linkedin', providerAccountId: LI, expires_at: inDays(5), access_token: 'sealed', ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  grants = [];
  devices = ['user_1'];
  channels = [{ id: LI, userId: 'user_1', autopost: { connectionLostAt: null } }];
});

const queued = () => (db.autopostPushEvent.createMany.mock.calls[0]?.[0] as { data: Record<string, unknown>[] } | undefined)?.data ?? [];

describe('which warning is due', () => {
  it('warns a week and a day before the end, and never after it', async () => {
    const { accessStage } = await import('@/lib/autopost/access-ending');
    expect(accessStage(inDays(8), NOW)).toBeNull();
    expect(accessStage(inDays(7), NOW)).toBe('week');
    expect(accessStage(inDays(1.5), NOW)).toBe('week');
    expect(accessStage(inDays(1), NOW)).toBe('day');
    expect(accessStage(inDays(0.01), NOW)).toBe('day');
    expect(accessStage(inDays(0), NOW)).toBeNull();
    expect(accessStage(inDays(-3), NOW)).toBeNull();
  });

  it('gives an end date only for a network we cannot renew', async () => {
    const { accessEndsAt } = await import('@/lib/autopost/access-ending');
    expect(accessEndsAt({ provider: 'autopost_linkedin', expires_at: inDays(5) })?.toISOString()).toBe('2026-12-15T12:00:00.000Z');
    expect(accessEndsAt({ provider: 'autopost_linkedin', expires_at: null })).toBeNull();
    expect(accessEndsAt({ provider: 'autopost_threads', expires_at: inDays(5) })).toBeNull();
    expect(accessEndsAt({ provider: 'google', expires_at: inDays(0.04) })).toBeNull();
  });
});

describe('scanning the grants', () => {
  it('queues one warning for a LinkedIn profile that ends within a week', async () => {
    grants = [grant()];
    const { scanAccessEnding } = await import('@/lib/autopost/access-ending');
    expect(await scanAccessEnding(NOW)).toEqual({ events: 1 });
    expect(queued()).toEqual([{
      userId: 'user_1', kind: 'access_ending', dedupeKey: `access_ending:${LI}:${inDays(5)}:week`, channelId: LI, title: 'linkedin', reason: 'week',
    }]);
    expect(db.autopostPushEvent.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
  });

  it('uses another key on the last day, so the second warning is not swallowed by the first', async () => {
    grants = [grant({ expires_at: inDays(0.5) })];
    const { scanAccessEnding } = await import('@/lib/autopost/access-ending');
    await scanAccessEnding(NOW);
    expect(queued()[0]).toMatchObject({ reason: 'day', dedupeKey: `access_ending:${LI}:${inDays(0.5)}:day` });
  });

  it('leaves alone what is far away, already over, renewed by us, removed or lost', async () => {
    const { scanAccessEnding } = await import('@/lib/autopost/access-ending');
    grants = [
      grant({ expires_at: inDays(20) }),
      grant({ expires_at: inDays(-1) }),
      grant({ expires_at: null }),
      grant({ provider: 'autopost_threads', providerAccountId: 'threads:1' }),
      grant({ providerAccountId: 'urn:li:person:removed' }),
      grant({ userId: 'user_2', providerAccountId: 'urn:li:person:lost' }),
      grant({ userId: 'user_3', providerAccountId: 'urn:li:person:nophone' }),
      grant({ access_token: null }),
    ];
    devices = ['user_1', 'user_2'];
    channels = [
      { id: 'urn:li:person:lost', userId: 'user_2', autopost: { connectionLostAt: new Date('2026-12-01T00:00:00Z') } },
      { id: 'urn:li:person:nophone', userId: 'user_3', autopost: { connectionLostAt: null } },
      { id: 'threads:1', userId: 'user_1', autopost: { connectionLostAt: null } },
    ];
    expect(await scanAccessEnding(NOW)).toEqual({ events: 0 });
    expect(db.autopostPushEvent.createMany).not.toHaveBeenCalled();
  });

  it('never warns a person about a channel of somebody else with the same id', async () => {
    grants = [grant({ userId: 'user_2' })];
    devices = ['user_2'];
    const { scanAccessEnding } = await import('@/lib/autopost/access-ending');
    expect(await scanAccessEnding(NOW)).toEqual({ events: 0 });
  });

  it('runs with the phone notifications of the delivery worker', async () => {
    grants = [grant()];
    const { resetPushMaintenance, runPushTick } = await import('@/lib/autopost/push/service');
    resetPushMaintenance();
    const result = await runPushTick(NOW, { send: vi.fn(async () => []), receipts: vi.fn(async () => ({})) });
    expect(result.access).toEqual({ events: 1 });
  });
});

describe('the warning itself', () => {
  const event = (over: Record<string, unknown> = {}) => ({
    id: 'ev_' + Math.random().toString(36).slice(2), kind: 'access_ending', postId: null, channelId: LI, title: 'linkedin', reason: 'week',
    createdAt: NOW, ...over,
  });
  const titles = new Map([[LI, 'Jane Doe'], ['urn:li:person:two', 'Studio page']]);

  it('names the network and the channel and leads to the channel', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const [week] = composeNotifications([event()], titles, 'en');
    expect(week.kind).toBe('access_ending');
    expect(week.title).toBe('LinkedIn access ends soon');
    expect(week.body).toBe('Jane Doe\nThe channel disconnects in a week: the network grants access for a limited time. Reconnect it so your videos keep going out.');
    expect(week.url).toBe('autopost://channels/' + encodeURIComponent(LI));
    const [ru] = composeNotifications([event({ reason: 'day' })], new Map(), 'ru');
    expect(ru.title).toBe('Доступ LinkedIn скоро закончится');
    expect(ru.body).toBe('Завтра канал отключится. Подключите его заново сегодня, чтобы ролики вышли по расписанию.');
  });

  it('keeps the nearest deadline when both warnings of a channel wait together', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const out = composeNotifications([event({ reason: 'day' }), event()], titles, 'en');
    expect(out).toHaveLength(1);
    expect(out[0].body).toContain('disconnects tomorrow');
  });

  it('turns several channels into one warning', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const [many] = composeNotifications([event(), event({ channelId: 'urn:li:person:two' })], titles, 'en');
    expect(many.title).toBe('Channel access ends soon');
    expect(many.body).toBe('Jane Doe, Studio page\nReconnect them so your videos keep going out.');
    expect(many.url).toBe('autopost://channels');
  });

  it('follows the switch of failure notifications', async () => {
    const { wants } = await import('@/lib/autopost/push/compose');
    const base = { published: false, stockLow: false, quietHours: null, timezone: 'UTC' };
    expect(wants({ ...base, failed: true }, 'access_ending')).toBe(true);
    expect(wants({ ...base, failed: false }, 'access_ending')).toBe(false);
  });

  it('has the texts in six languages without long dashes', async () => {
    const { PUSH_LOCALES, pushCopy } = await import('@/lib/autopost/push/copy');
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    for (const locale of PUSH_LOCALES) {
      const c = pushCopy(locale);
      const texts = [
        c.accessEndingTitle('LinkedIn'), c.accessEndingWeek, c.accessEndingDay, c.accessEndingManyTitle, c.accessEndingManyBody,
        ...composeNotifications([event(), event({ channelId: 'urn:li:person:two', reason: 'day' })], titles, locale).flatMap((n) => [n.title, n.body]),
      ];
      for (const text of texts) {
        expect(text.trim().length).toBeGreaterThan(10);
        expect(text).not.toMatch(/[–—]/);
      }
      expect(c.accessEndingTitle('LinkedIn')).toContain('LinkedIn');
    }
  });
});

describe('the end date in the channel list of the app', () => {
  it('is part of every channel and null unless given', async () => {
    const { presentChannel } = await import('@/lib/autopost/present');
    const c = { id: LI, title: 'Jane Doe', thumbnail: null, subscribers: 0, platform: 'LINKEDIN', createdAt: NOW } as never;
    const s = {
      channelId: LI, slotTimes: ['12:00'], weekdays: [0, 1, 2, 3, 4, 5, 6], postsPerDay: 1, minGapMinutes: 120, timezone: 'UTC',
      autopostEnabled: true, pausedUntil: null, connectionLostAt: null, createdAt: NOW, updatedAt: NOW,
    } as never;
    const x = { connection: 'ok' as const, stockCount: 0, scheduledCount: 0, failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null, lastPublishedAt: null };
    expect(presentChannel(c, s, x, NOW).accessEndsAt).toBeNull();
    expect(presentChannel(c, s, { ...x, accessEndsAt: new Date('2026-12-15T12:00:00Z') }, NOW).accessEndsAt).toBe('2026-12-15T12:00:00.000Z');
  });
});
