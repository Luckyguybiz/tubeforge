// @vitest-environment node
/**
 * «Tell me when it opens»: saving the request, the list of awaited networks, and the notification
 * that goes out once a network opens. The database is an in-memory audit log.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret' } }));

let authResult: unknown;
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => authResult }));

interface Row { userId: string | null; action: string; target: string | null; createdAt: Date }
let rows: Row[] = [];
let clock = Date.parse('2026-12-10T10:00:00Z');
const stamp = () => new Date((clock += 1000));
let devices: string[] = [];

const db = {
  auditLog: {
    findMany: vi.fn(async ({ where }: { where: { userId?: unknown; action: { in: string[] } } }) =>
      rows
        .filter((r) => where.action.in.includes(r.action) && (typeof where.userId !== 'string' || r.userId === where.userId))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())),
    create: vi.fn(async ({ data }: { data: Omit<Row, 'createdAt'> }) => {
      rows.push({ ...data, createdAt: stamp() });
      return {};
    }),
    createMany: vi.fn(async ({ data }: { data: Omit<Row, 'createdAt'>[] }) => {
      for (const d of data) rows.push({ ...d, createdAt: stamp() });
      return { count: data.length };
    }),
  },
  autopostPushToken: {
    findMany: vi.fn(async ({ where }: { where: { userId?: { in: string[] } } }) =>
      devices.filter((id) => !where.userId || where.userId.in.includes(id)).map((userId) => ({ userId }))),
  },
  autopostPushEvent: {
    createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
    updateMany: vi.fn(async () => ({ count: 0 })),
    findMany: vi.fn(async () => []),
    deleteMany: vi.fn(async () => ({ count: 0 })),
  },
  autopostPushTicket: { deleteMany: vi.fn(async () => ({ count: 0 })), findMany: vi.fn(async () => []) },
  autopostNotificationSettings: { findMany: vi.fn(async () => []) },
  channel: { findMany: vi.fn(async () => []) },
};
vi.mock('@/server/db', () => ({ db }));

const FLAGS = ['AUTOPOST_DISCORD_PUBLIC', 'AUTOPOST_BLUESKY_PUBLIC', 'AUTOPOST_TIKTOK_PUBLIC', 'AUTOPOST_INSTAGRAM_DIRECT_PUBLIC',
  'AUTOPOST_INSTAGRAM_PUBLIC', 'AUTOPOST_VIBER_PUBLIC'];

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  rows = [];
  devices = [];
  authResult = { userId: 'user_1', apiKeyId: 'key_1', monthlyQuota: 1000, monthlyUsage: 0 };
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'user_tester');
  for (const flag of FLAGS) vi.stubEnv(flag, '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function req(method: 'GET' | 'POST', body?: unknown) {
  return new Request('https://tubeforge.co/api/v1/mobile/platforms/interest', {
    method,
    headers: { 'content-type': 'application/json', 'x-forge-key': 'tf_devicekey' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const route = () => import('@/app/api/v1/mobile/platforms/interest/route');
const asked = () => rows.filter((r) => r.action === 'autopost.platform.interest');
const told = () => rows.filter((r) => r.action === 'autopost.platform.interest_told');

describe('POST and GET /api/v1/mobile/platforms/interest', () => {
  it('saves a request for a closed network once and lists it', async () => {
    const { GET, POST } = await route();
    const first = await POST(req('POST', { platform: 'discord' }));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ platform: 'discord', saved: true });
    expect((await POST(req('POST', { platform: ' Discord ' }))).status).toBe(200);
    expect(asked()).toEqual([expect.objectContaining({ userId: 'user_1', target: 'discord' })]);
    const list = await GET(req('GET'));
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ platforms: ['discord'] });
    expect(list.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps the requests of different people apart', async () => {
    const { GET, POST } = await route();
    await POST(req('POST', { platform: 'discord' }));
    authResult = { userId: 'user_2', apiKeyId: 'key_2', monthlyQuota: 1000, monthlyUsage: 0 };
    expect(await (await GET(req('GET'))).json()).toEqual({ platforms: [] });
    await POST(req('POST', { platform: 'tiktok' }));
    expect(await (await GET(req('GET'))).json()).toEqual({ platforms: ['tiktok'] });
  });

  it('answers 409 for a network that is already open and stores nothing', async () => {
    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', 'true');
    const { POST } = await route();
    const youtube = await POST(req('POST', { platform: 'youtube' }));
    expect(youtube.status).toBe(409);
    expect((await youtube.json()).error.code).toBe('already_open');
    expect((await POST(req('POST', { platform: 'discord' }))).status).toBe(409);
    expect(rows).toHaveLength(0);
  });

  it('treats a tester like a person for whom the network is open', async () => {
    authResult = { userId: 'user_tester', apiKeyId: 'key_t', monthlyQuota: 1000, monthlyUsage: 0 };
    const { POST } = await route();
    expect((await POST(req('POST', { platform: 'discord' }))).status).toBe(409);
  });

  it('refuses an unknown network, a broken body and a call without a key', async () => {
    const { GET, POST } = await route();
    const unknown = await POST(req('POST', { platform: 'myspace' }));
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error.code).toBe('invalid_input');
    expect((await POST(req('POST', {}))).status).toBe(400);
    expect((await POST(req('POST', { platform: 'x'.repeat(41) }))).status).toBe(400);
    const broken = await POST(new Request('https://tubeforge.co/api/v1/mobile/platforms/interest', { method: 'POST', body: '{' }));
    expect((await broken.json()).error.code).toBe('invalid_json');
    authResult = NextResponse.json({ error: { code: 'invalid_api_key', message: 'Sign in again' } }, { status: 401 });
    expect((await POST(req('POST', { platform: 'discord' }))).status).toBe(401);
    expect((await GET(req('GET'))).status).toBe(401);
    expect(rows).toHaveLength(0);
  });

  it('stops listing a network that opened in the meantime', async () => {
    const closed = await route();
    await closed.POST(req('POST', { platform: 'discord' }));
    await closed.POST(req('POST', { platform: 'tiktok' }));
    vi.resetModules();
    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', 'true');
    const { GET } = await route();
    expect(await (await GET(req('GET'))).json()).toEqual({ platforms: ['tiktok'] });
  });

  it('limits one account to thirty requests a minute', async () => {
    const { POST } = await route();
    let last = 200;
    for (let i = 0; i < 31; i += 1) last = (await POST(req('POST', { platform: 'discord' }))).status;
    expect(last).toBe(429);
    expect(asked()).toHaveLength(1);
  });
});

describe('telling people that a network opened', () => {
  async function ask(userId: string, platform: string) {
    const { saveInterest } = await import('@/lib/autopost/platform-interest');
    expect(await saveInterest(userId, platform)).toBe('saved');
  }

  async function open(flag: string) {
    vi.resetModules();
    vi.stubEnv(flag, 'true');
    return import('@/lib/autopost/platform-interest');
  }

  it('does nothing while the network stays closed', async () => {
    await ask('user_1', 'discord');
    devices = ['user_1'];
    const { scanOpenedNetworks } = await import('@/lib/autopost/platform-interest');
    expect(await scanOpenedNetworks()).toEqual({ events: 0 });
    expect(db.autopostPushEvent.createMany).not.toHaveBeenCalled();
    expect(told()).toHaveLength(0);
  });

  it('queues one notification per person once the network opens and never repeats it', async () => {
    await ask('user_1', 'discord');
    await ask('user_2', 'discord');
    await ask('user_2', 'tiktok');
    devices = ['user_1', 'user_2'];
    const { scanOpenedNetworks } = await open('AUTOPOST_DISCORD_PUBLIC');
    expect(await scanOpenedNetworks()).toEqual({ events: 2 });
    const { data } = db.autopostPushEvent.createMany.mock.calls[0][0] as { data: { userId: string; kind: string; dedupeKey: string; title: string }[] };
    expect(data.map((e) => [e.userId, e.kind, e.title])).toEqual([['user_1', 'network_open', 'discord'], ['user_2', 'network_open', 'discord']]);
    expect(data[0].dedupeKey).toMatch(/^network_open:discord:user_1:\d+$/);
    expect(new Set(data.map((e) => e.dedupeKey)).size).toBe(2);
    expect(told().map((r) => [r.userId, r.target])).toEqual([['user_1', 'discord'], ['user_2', 'discord']]);
    expect(await scanOpenedNetworks()).toEqual({ events: 0 });
    expect(db.autopostPushEvent.createMany).toHaveBeenCalledTimes(1);
  });

  it('keeps a person without a phone waiting until a phone appears', async () => {
    await ask('user_1', 'discord');
    const { scanOpenedNetworks } = await open('AUTOPOST_DISCORD_PUBLIC');
    expect(await scanOpenedNetworks()).toEqual({ events: 0 });
    expect(told()).toHaveLength(0);
    devices = ['user_1'];
    expect(await scanOpenedNetworks()).toEqual({ events: 1 });
    expect(told()).toHaveLength(1);
  });

  it('counts a new request after the network closed again', async () => {
    await ask('user_1', 'discord');
    devices = ['user_1'];
    const opened = await open('AUTOPOST_DISCORD_PUBLIC');
    expect(await opened.scanOpenedNetworks()).toEqual({ events: 1 });
    vi.resetModules();
    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', '');
    const closed = await import('@/lib/autopost/platform-interest');
    expect(await closed.waitingNetworks('user_1')).toEqual([]);
    expect(await closed.saveInterest('user_1', 'discord')).toBe('saved');
    expect(await closed.waitingNetworks('user_1')).toEqual(['discord']);
    expect(asked()).toHaveLength(2);
    const again = await open('AUTOPOST_DISCORD_PUBLIC');
    expect(await again.scanOpenedNetworks()).toEqual({ events: 1 });
    const keys = db.autopostPushEvent.createMany.mock.calls.map((call) => (call[0] as { data: { dedupeKey: string }[] }).data[0].dedupeKey);
    expect(new Set(keys).size).toBe(2);
  });

  it('runs with the phone notifications of the delivery worker', async () => {
    await ask('user_1', 'discord');
    devices = ['user_1'];
    vi.resetModules();
    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', 'true');
    const { resetPushMaintenance, runPushTick } = await import('@/lib/autopost/push/service');
    resetPushMaintenance();
    const result = await runPushTick(new Date('2026-12-10T12:00:00Z'), { send: vi.fn(async () => []), receipts: vi.fn(async () => ({})) });
    expect(result.networks).toEqual({ events: 1 });
  });
});

describe('the notification about an opened network', () => {
  const event = (title: string) => ({
    id: 'ev_' + title, kind: 'network_open', postId: null, channelId: null, title, reason: null, createdAt: new Date('2026-12-10T10:00:00Z'),
  });

  it('names the network and leads to the channels of the app', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const [one] = composeNotifications([event('tiktok')], new Map(), 'en');
    expect(one).toEqual({ kind: 'network_open', title: 'TikTok is now open', body: 'Connect your account and start scheduling videos.', url: 'autopost://channels' });
    const [ru] = composeNotifications([event('instagram')], new Map(), 'ru');
    expect(ru.title).toBe('Можно подключать Instagram');
    const [many] = composeNotifications([event('tiktok'), event('instagram'), event('tiktok')], new Map(), 'ru');
    expect(many.title).toBe('Открылись новые сети');
    expect(many.body).toBe('TikTok, Instagram. Подключите каналы и ставьте ролики в расписание.');
  });

  it('goes out even when every other notification is switched off', async () => {
    const { wants } = await import('@/lib/autopost/push/compose');
    const off = { published: false, failed: false, stockLow: false, quietHours: null, timezone: 'UTC' };
    expect(wants(off, 'network_open')).toBe(true);
    expect(wants(off, 'failed')).toBe(false);
    expect(wants(off, 'something_else')).toBe(false);
  });

  it('has a name for every network of the list and a text in every language', async () => {
    const { NETWORK_TITLES, PUSH_LOCALES, pushCopy } = await import('@/lib/autopost/push/copy');
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const { platformList, PUBLIC_VISITOR } = await import('@/lib/autopost/platform-list');
    expect(Object.keys(NETWORK_TITLES).sort()).toEqual(platformList(PUBLIC_VISITOR).map((p) => p.platform).sort());
    for (const locale of PUSH_LOCALES) {
      const c = pushCopy(locale);
      const texts = [
        c.networkOpenOne('TikTok'), c.networkOpenBody, c.networkOpenMany, c.networkOpenManyBody('TikTok, Instagram'),
        ...composeNotifications([event('tiktok'), event('vk')], new Map(), locale).flatMap((n) => [n.title, n.body]),
      ];
      for (const text of texts) {
        expect(text.trim().length).toBeGreaterThan(5);
        expect(text).not.toMatch(/[–—]/);
      }
      expect(c.networkOpenOne('TikTok')).toContain('TikTok');
      expect(c.networkOpenManyBody('TikTok, Instagram')).toContain('TikTok, Instagram');
    }
  });
});
