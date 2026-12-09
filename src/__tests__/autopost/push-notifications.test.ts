// @vitest-environment node
/**
 * Phone notifications: Expo client, quiet hours, coalescing and texts, token and settings routes,
 * sending with receipts, and the hooks the delivery worker calls. The database is mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret' } }));

let authResult: unknown = { userId: 'user_1', apiKeyId: 'key_1', monthlyQuota: 1000, monthlyUsage: 0 };
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => authResult }));

const db = {
  autopostPushToken: { upsert: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
  autopostNotificationSettings: { findUnique: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
  autopostPushEvent: { createMany: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  autopostPushTicket: { createMany: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() },
  channel: { findMany: vi.fn() },
  uploadJob: { groupBy: vi.fn() },
  apiKey: { update: vi.fn() },
  auditLog: { create: vi.fn(async () => ({})) },
};
vi.mock('@/server/db', () => ({ db }));

const TOKEN = 'ExponentPushToken[abcdefghijklmnop]';
const TOKEN2 = 'ExponentPushToken[qrstuvwxyz012345]';

function req(url: string, method: string, body?: unknown) {
  return new Request(`https://tubeforge.co${url}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forge-key': 'tf_devicekey' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function event(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'ev_' + Math.random().toString(36).slice(2),
    userId: 'user_1',
    kind: 'published',
    dedupeKey: 'k',
    postId: 'job_1',
    channelId: 'UC1',
    title: 'My video',
    reason: null,
    attempts: 0,
    createdAt: new Date('2026-12-02T10:00:00Z'),
    batchId: null,
    sentAt: null,
    outcome: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  authResult = { userId: 'user_1', apiKeyId: 'key_1', monthlyQuota: 1000, monthlyUsage: 0 };
  delete process.env.EXPO_ACCESS_TOKEN;
  db.autopostPushToken.updateMany.mockResolvedValue({ count: 1 });
  db.autopostPushEvent.updateMany.mockResolvedValue({ count: 1 });
  db.autopostPushEvent.createMany.mockResolvedValue({ count: 1 });
  db.autopostPushTicket.createMany.mockResolvedValue({ count: 1 });
  db.autopostPushTicket.deleteMany.mockResolvedValue({ count: 0 });
  db.autopostPushEvent.deleteMany.mockResolvedValue({ count: 0 });
  db.autopostNotificationSettings.findUnique.mockResolvedValue(null);
  db.channel.findMany.mockResolvedValue([{ id: 'UC1', title: 'Cozy channel' }]);
});

// ───────── Expo client ─────────

describe('Expo push client', () => {
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  it('sends in chunks of 100 and keeps tickets in message order', async () => {
    const { sendExpoMessages } = await import('@/lib/autopost/push/expo');
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as unknown[];
      return json({ data: body.map((_, i) => ({ status: 'ok', id: `r${i}` })) });
    });
    const messages = Array.from({ length: 205 }, () => ({ to: TOKEN, title: 't', body: 'b' }));
    const tickets = await sendExpoMessages(messages, { fetch: fetchImpl as typeof fetch, sleep: async () => undefined });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls.map((c) => (JSON.parse(String(c[1]?.body)) as unknown[]).length)).toEqual([100, 100, 5]);
    expect(tickets).toHaveLength(205);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://exp.host/--/api/v2/push/send');
  });

  it('retries 429 with backoff and sends the access token only when configured', async () => {
    process.env.EXPO_ACCESS_TOKEN = 'expo-token';
    const { sendExpoMessages } = await import('@/lib/autopost/push/expo');
    const sleep = vi.fn(async () => undefined);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json({ errors: [{ code: 'TOO_MANY_REQUESTS' }] }, 429))
      .mockResolvedValueOnce(json({ data: [{ status: 'ok', id: 'r1' }] }));
    const tickets = await sendExpoMessages([{ to: TOKEN, title: 't', body: 'b' }], { fetch: fetchImpl, sleep });
    expect(tickets).toEqual([{ status: 'ok', id: 'r1' }]);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer expo-token' });
  });

  it('does not resend after a lost answer and marks the chunk as a failed request', async () => {
    const { sendExpoMessages, REQUEST_FAILED } = await import('@/lib/autopost/push/expo');
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const tickets = await sendExpoMessages([{ to: TOKEN, title: 't', body: 'b' }], { fetch: fetchImpl, sleep: async () => undefined });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(tickets).toEqual([{ status: 'error', details: { error: REQUEST_FAILED } }]);
  });

  it('reads receipts in chunks of 1000 and skips ids without a receipt', async () => {
    const { getExpoReceipts } = await import('@/lib/autopost/push/expo');
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const ids = (JSON.parse(String(init?.body)) as { ids: string[] }).ids;
      return json({ data: Object.fromEntries(ids.slice(0, 1).map((id) => [id, { status: 'error', details: { error: 'DeviceNotRegistered' } }])) });
    });
    const ids = Array.from({ length: 1500 }, (_, i) => `id${i}`);
    const receipts = await getExpoReceipts(ids, { fetch: fetchImpl as typeof fetch, sleep: async () => undefined });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://exp.host/--/api/v2/push/getReceipts');
    expect(Object.keys(receipts)).toEqual(['id0', 'id1000']);
  });

  it('accepts only Expo tokens', async () => {
    const { isExpoPushToken } = await import('@/lib/autopost/push/expo');
    expect(isExpoPushToken(TOKEN)).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[abcdefgh12]')).toBe(true);
    expect(isExpoPushToken('fcm:abc')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[a b]')).toBe(false);
  });
});

// ───────── quiet hours ─────────

describe('quiet hours', () => {
  it('handles a window across midnight in the person\'s time zone', async () => {
    const { inQuietHours } = await import('@/lib/autopost/push/quiet');
    const q = { start: '22:00', end: '08:00' };
    // Almaty is UTC+5.
    expect(inQuietHours(new Date('2026-12-02T18:00:00Z'), q, 'Asia/Almaty')).toBe(true); // 23:00
    expect(inQuietHours(new Date('2026-12-02T02:59:00Z'), q, 'Asia/Almaty')).toBe(true); // 07:59
    expect(inQuietHours(new Date('2026-12-02T03:00:00Z'), q, 'Asia/Almaty')).toBe(false); // 08:00
    expect(inQuietHours(new Date('2026-12-02T16:59:00Z'), q, 'Asia/Almaty')).toBe(false); // 21:59
  });

  it('handles a daytime window, a bad zone and switched off hours', async () => {
    const { inQuietHours } = await import('@/lib/autopost/push/quiet');
    expect(inQuietHours(new Date('2026-12-02T13:30:00Z'), { start: '13:00', end: '14:00' }, 'Not/AZone')).toBe(true);
    expect(inQuietHours(new Date('2026-12-02T14:00:00Z'), { start: '13:00', end: '14:00' }, 'UTC')).toBe(false);
    expect(inQuietHours(new Date('2026-12-02T13:30:00Z'), null, 'UTC')).toBe(false);
    expect(inQuietHours(new Date('2026-12-02T13:30:00Z'), { start: '13:00', end: '13:00' }, 'UTC')).toBe(false);
  });
});

// ───────── texts and coalescing ─────────

describe('composing notifications', () => {
  it('turns a burst of publications into one notification', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const events = ['A', 'B', 'C', 'D'].map((title, i) => event({ title, postId: `job_${i}` }));
    const out = composeNotifications(events, new Map([['UC1', 'Cozy']]), 'en');
    expect(out).toEqual([{ kind: 'published', title: '4 videos published', body: '“A”, “B” and 2 more', url: 'autopost://library' }]);
    const ru = composeNotifications(events, new Map(), 'ru');
    expect(ru[0].title).toBe('Вышло 4 ролика');
    expect(composeNotifications(events.slice(0, 1).concat(Array.from({ length: 20 }, () => event())), new Map(), 'ru')[0].title).toBe('Вышел 21 ролик');
  });

  it('names the post, channel and the reason of a single failure and links to the post', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const out = composeNotifications([event({ kind: 'failed', postId: 'job/1', reason: 'auth' })], new Map([['UC1', 'Cozy']]), 'ru');
    expect(out).toEqual([{
      kind: 'failed',
      title: 'Ролик не вышел',
      body: '«My video» · Cozy\nКанал отключился. Подключите его заново.',
      url: 'autopost://post/job%2F1',
    }]);
  });

  it('keeps failures and publications apart and sends several failures to the issues screen', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const out = composeNotifications(
      [event({ kind: 'failed', reason: 'network' }), event({ kind: 'failed', reason: 'rejected' }), event()],
      new Map(),
      'de',
    );
    expect(out.map((n) => [n.kind, n.url])).toEqual([['failed', 'autopost://issues'], ['published', 'autopost://post/job_1']]);
    expect(out[0].title).toBe('2 Videos wurden nicht veröffentlicht');
  });

  it('warns once per channel about stock and links to the channel', async () => {
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    const titles = new Map([['bluesky:did:plc:x', 'Sky'], ['UC2', 'Tube']]);
    const one = composeNotifications([event({ kind: 'stock_empty', channelId: 'bluesky:did:plc:x', postId: null })], titles, 'en');
    expect(one).toEqual([{ kind: 'stock', title: 'Sky has run out of videos', body: 'The channel will go quiet until you add more.', url: 'autopost://channels/bluesky%3Adid%3Aplc%3Ax' }]);
    const many = composeNotifications([
      event({ kind: 'stock_low', channelId: 'bluesky:did:plc:x', postId: null }),
      event({ kind: 'stock_low', channelId: 'UC2', postId: null }),
    ], titles, 'ru');
    expect(many).toEqual([{ kind: 'stock', title: 'Запас заканчивается', body: 'У 2 каналов роликов меньше чем на два дня: Sky, Tube.', url: 'autopost://channels' }]);
  });

  it('has every text in six languages without long dashes', async () => {
    const { PUSH_LOCALES, pushCopy, pushLocale } = await import('@/lib/autopost/push/copy');
    const { composeNotifications } = await import('@/lib/autopost/push/compose');
    expect(pushLocale('pt')).toBe('pt-BR');
    expect(pushLocale('de-AT')).toBe('de');
    expect(pushLocale('zh')).toBe('en');
    for (const locale of PUSH_LOCALES) {
      const c = pushCopy(locale);
      expect(Object.keys(c.reasons).sort()).toEqual(Object.keys(pushCopy('en').reasons).sort());
      const all = [
        ...Object.values(c.reasons), c.publishedOne, c.failedOne, c.failedManyBody, c.stockTitle, c.stockEmptyBody,
        c.publishedMany(3), c.failedMany(3), c.stockLowOne('X'), c.stockEmptyTitle('X'), c.stockMany(3, 'X'),
        ...composeNotifications([event(), event(), event({ kind: 'failed' })], new Map(), locale).flatMap((n) => [n.title, n.body]),
      ];
      for (const text of all) expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('keeps provider text out: only the reason code is used', async () => {
    const { pushReason } = await import('@/lib/autopost/push/copy');
    expect(pushReason('Social API quota (x_plan_required)')).toBe('x_plan_required');
    expect(pushReason('Social API auth')).toBe('auth');
    expect(pushReason('Metadata POST failed: HTTP 400 secret-ish provider detail')).toBe('rejected');
    expect(pushReason(null)).toBe('unknown');
  });

  it('waits the coalescing window and computes the stock runway like the app', async () => {
    const { readyToSend, runwayDays } = await import('@/lib/autopost/push/compose');
    const now = new Date('2026-12-02T10:01:00Z');
    expect(readyToSend([{ createdAt: new Date('2026-12-02T10:00:30Z') }], now)).toBe(false);
    expect(readyToSend([{ createdAt: new Date('2026-12-02T10:00:00Z') }, { createdAt: new Date('2026-12-02T10:00:59Z') }], now)).toBe(true);
    expect(runwayDays(3, 2, 7)).toBe(1.5);
    expect(runwayDays(0, 2, 7)).toBe(0);
    expect(runwayDays(4, 0, 7)).toBe(99);
  });
});

// ───────── routes ─────────

describe('POST and DELETE /api/v1/mobile/push/tokens', () => {
  it('answers 429 before auth when one phone re-sends the token in a loop', async () => {
    db.autopostPushToken.upsert.mockResolvedValue({ id: 'tok_1' });
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1' }]);
    const { POST } = await import('@/app/api/v1/mobile/push/tokens/route');
    const looping = () => {
      const request = req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'ios' });
      request.headers.set('x-forge-key', 'looping-phone');
      return request;
    };
    const statuses: number[] = [];
    for (let i = 0; i < 9; i += 1) statuses.push((await POST(looping())).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429, 429, 429]);
    expect(db.autopostPushToken.upsert).toHaveBeenCalledTimes(6);
  });

  it('registers the token for the signed-in account and its device key', async () => {
    db.autopostPushToken.upsert.mockResolvedValue({ id: 'tok_1' });
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1' }]);
    const { POST } = await import('@/app/api/v1/mobile/push/tokens/route');
    const res = await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'ios', locale: 'pt-BR', timezone: 'Asia/Almaty' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const call = db.autopostPushToken.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ token: TOKEN });
    expect(call.update).toMatchObject({ userId: 'user_1', apiKeyId: 'key_1', platform: 'ios', locale: 'pt-BR', timezone: 'Asia/Almaty', disabledAt: null });
  });

  it('moves a token registered by another account to the caller and switches it back on', async () => {
    // The phone was used by user_2, who signed out without network; now user_1 signs in on it.
    const rows = new Map<string, Record<string, unknown>>([[TOKEN, { id: 'tok_1', token: TOKEN, userId: 'user_2', apiKeyId: 'key_old', disabledAt: null }]]);
    db.autopostPushToken.upsert.mockImplementation(async ({ where, create, update }) => {
      const row = rows.get(where.token);
      const next = row ? { ...row, ...update } : { id: 'tok_new', ...create };
      rows.set(where.token, next);
      return next;
    });
    db.autopostPushToken.findMany.mockImplementation(async ({ where }) =>
      [...rows.values()].filter((r) => r.userId === where.userId && r.disabledAt === null).map((r) => ({ id: r.id })));
    const { POST } = await import('@/app/api/v1/mobile/push/tokens/route');
    expect((await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'ios' }))).status).toBe(200);
    expect(rows.get(TOKEN)).toMatchObject({ id: 'tok_1', userId: 'user_1', apiKeyId: 'key_1', disabledAt: null, disabledReason: null });
    expect(rows.size).toBe(1);
    // Notifications of user_2 no longer find this phone.
    expect([...rows.values()].filter((r) => r.userId === 'user_2')).toEqual([]);
  });

  it('switches off the oldest phones above the device limit', async () => {
    db.autopostPushToken.upsert.mockResolvedValue({ id: 'tok_0' });
    db.autopostPushToken.findMany.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ id: `tok_${i}` })));
    const { POST } = await import('@/app/api/v1/mobile/push/tokens/route');
    await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'android' }));
    expect(db.autopostPushToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['tok_10', 'tok_11'] }, disabledAt: null },
      data: expect.objectContaining({ disabledReason: 'replaced' }),
    }));
  });

  it('rejects a token that is not an Expo token and an unknown platform', async () => {
    const { POST } = await import('@/app/api/v1/mobile/push/tokens/route');
    expect((await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: 'abc', platform: 'ios' }))).status).toBe(400);
    expect((await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'web' }))).status).toBe(400);
    expect(db.autopostPushToken.upsert).not.toHaveBeenCalled();
  });

  it('needs a device key', async () => {
    authResult = NextResponse.json({ error: { code: 'invalid_api_key' } }, { status: 401 });
    const { POST, DELETE } = await import('@/app/api/v1/mobile/push/tokens/route');
    expect((await POST(req('/api/v1/mobile/push/tokens', 'POST', { token: TOKEN, platform: 'ios' }))).status).toBe(401);
    expect((await DELETE(req('/api/v1/mobile/push/tokens', 'DELETE', { token: TOKEN }))).status).toBe(401);
  });

  it('switches off only a token of the same account on sign-out', async () => {
    const { DELETE } = await import('@/app/api/v1/mobile/push/tokens/route');
    const res = await DELETE(req('/api/v1/mobile/push/tokens', 'DELETE', { token: TOKEN }));
    expect(await res.json()).toEqual({ ok: true, disabled: true });
    expect(db.autopostPushToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user_1', token: TOKEN, disabledAt: null },
      data: expect.objectContaining({ disabledReason: 'signed_out' }),
    }));
  });

  it('switches off the phones of a device key when it signs out', async () => {
    db.apiKey.update.mockResolvedValue({});
    const { POST } = await import('@/app/api/v1/mobile/auth/sign-out/route');
    expect((await POST(req('/api/v1/mobile/auth/sign-out', 'POST'))).status).toBe(200);
    expect(db.autopostPushToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { apiKeyId: 'key_1', disabledAt: null } }));
  });
});

describe('GET and PUT /api/v1/mobile/notifications/settings', () => {
  it('answers the defaults with stored false before the first save', async () => {
    const { GET } = await import('@/app/api/v1/mobile/notifications/settings/route');
    const res = await GET(req('/api/v1/mobile/notifications/settings', 'GET'));
    expect(await res.json()).toEqual({
      settings: { published: false, failed: true, stockLow: true, quietHours: null, timezone: 'UTC' },
      stored: false,
    });
  });

  it('saves a partial change with normalised quiet hours', async () => {
    db.autopostNotificationSettings.upsert.mockImplementation(async ({ create }) => ({ ...create, timezone: create.timezone ?? 'UTC' }));
    const { PUT } = await import('@/app/api/v1/mobile/notifications/settings/route');
    const res = await PUT(req('/api/v1/mobile/notifications/settings', 'PUT', { published: true, quietHours: { start: '23:00', end: '7:30' }, timezone: 'Europe/Berlin' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      settings: { published: true, failed: true, stockLow: true, quietHours: { start: '23:00', end: '07:30' }, timezone: 'Europe/Berlin' },
      stored: true,
    });
    const call = db.autopostNotificationSettings.upsert.mock.calls[0][0];
    expect(call.update).toEqual({ published: true, quietStart: '23:00', quietEnd: '07:30', timezone: 'Europe/Berlin' });
  });

  it('turns quiet hours off with null and rejects bad values', async () => {
    db.autopostNotificationSettings.upsert.mockImplementation(async ({ create }) => create);
    const { PUT } = await import('@/app/api/v1/mobile/notifications/settings/route');
    await PUT(req('/api/v1/mobile/notifications/settings', 'PUT', { quietHours: null }));
    expect(db.autopostNotificationSettings.upsert.mock.calls[0][0].update).toEqual({ quietStart: null, quietEnd: null });
    for (const body of [
      { quietHours: { start: '25:00', end: '07:00' } },
      { quietHours: { start: '07:00', end: '07:00' } },
      { timezone: 'Mars/Base' },
      { published: 'yes' },
      { unknownField: true },
    ]) {
      expect((await PUT(req('/api/v1/mobile/notifications/settings', 'PUT', body))).status).toBe(400);
    }
  });
});

// ───────── sending ─────────

describe('sending pending events', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  const okTickets = (n: number) => Array.from({ length: n }, (_, i) => ({ status: 'ok' as const, id: `r${i}` }));

  function pending(events: ReturnType<typeof event>[]) {
    db.autopostPushEvent.findMany.mockReset();
    db.autopostPushEvent.findMany
      .mockResolvedValueOnce(events) // pending of the person
      .mockResolvedValueOnce(events); // claimed batch
  }

  it('sends one notification per kind to every phone of the person, in its language', async () => {
    db.autopostNotificationSettings.findUnique.mockResolvedValue({ published: true, failed: true, stockLow: true, quietStart: null, quietEnd: null, timezone: 'UTC' });
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_ru', token: TOKEN, locale: 'ru' }, { id: 'tok_en', token: TOKEN2, locale: 'en' }]);
    pending([event(), event({ postId: 'job_2', title: 'Second' }), event({ kind: 'failed', reason: 'auth' })]);
    const send = vi.fn(async (messages: unknown[]) => okTickets(messages.length));
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('sent');
    const messages = send.mock.calls[0][0] as { to: string; title: string; data: { url: string }; channelId: string }[];
    expect(messages.map((m) => [m.to, m.title])).toEqual([
      [TOKEN, 'Ролик не вышел'], [TOKEN, 'Вышло 2 ролика'],
      [TOKEN2, 'A video did not go out'], [TOKEN2, '2 videos published'],
    ]);
    expect(messages[0].data.url).toBe('autopost://post/job_1');
    expect(messages[0].channelId).toBe('default');
    expect(db.autopostPushTicket.createMany).toHaveBeenCalledWith({
      data: [0, 1, 2, 3].map((i) => ({ id: `r${i}`, tokenId: i < 2 ? 'tok_ru' : 'tok_en', createdAt: now })),
      skipDuplicates: true,
    });
  });

  it('holds everything during quiet hours', async () => {
    db.autopostNotificationSettings.findUnique.mockResolvedValue({ published: true, failed: true, stockLow: true, quietStart: '11:00', quietEnd: '13:00', timezone: 'UTC' });
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1', token: TOKEN, locale: 'en' }]);
    pending([event({ kind: 'failed', reason: 'network' })]);
    const send = vi.fn();
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('quiet');
    expect(send).not.toHaveBeenCalled();
    expect(db.autopostPushEvent.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ batchId: expect.any(String) }) }));
  });

  it('marks events the person switched off as muted and sends nothing', async () => {
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1', token: TOKEN, locale: 'en' }]);
    pending([event()]); // publications are off by default
    const send = vi.fn();
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('muted');
    expect(send).not.toHaveBeenCalled();
    expect(db.autopostPushEvent.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { sentAt: now, outcome: 'muted' } }));
  });

  it('switches off a phone the ticket reports as not registered', async () => {
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1', token: TOKEN, locale: 'en' }]);
    pending([event({ kind: 'failed', reason: 'auth' })]);
    const send = vi.fn(async () => [{ status: 'error' as const, details: { error: 'DeviceNotRegistered' } }]);
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('failed');
    expect(db.autopostPushToken.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['tok_1'] }, disabledAt: null },
      data: { disabledAt: now, disabledReason: 'DeviceNotRegistered' },
    });
  });

  it('puts a batch back for another try when the request failed as a whole', async () => {
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1', token: TOKEN, locale: 'en' }]);
    pending([event({ kind: 'failed', reason: 'auth', attempts: 0 })]);
    const send = vi.fn(async () => [{ status: 'error' as const, details: { error: 'RequestFailed' } }]);
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('retry');
    expect(db.autopostPushEvent.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { sentAt: null, batchId: null, outcome: null, attempts: { increment: 1 } },
    }));
  });

  it('gives up after the last attempt', async () => {
    db.autopostPushToken.findMany.mockResolvedValue([{ id: 'tok_1', token: TOKEN, locale: 'en' }]);
    pending([event({ kind: 'failed', reason: 'auth', attempts: 2 })]);
    const send = vi.fn(async () => [{ status: 'error' as const, details: { error: 'RequestFailed' } }]);
    const { flushUser } = await import('@/lib/autopost/push/service');
    expect(await flushUser('user_1', now, { send, receipts: vi.fn() })).toBe('failed');
  });

  it('only sends for people whose oldest event waited the coalescing window', async () => {
    db.autopostPushEvent.findMany.mockReset();
    db.autopostPushEvent.findMany.mockResolvedValueOnce([
      { userId: 'late', createdAt: new Date(now.getTime() - 30_000) },
      { userId: 'ready', createdAt: new Date(now.getTime() - 90_000) },
    ]).mockResolvedValue([]);
    db.autopostPushToken.findMany.mockResolvedValue([]);
    const { flushPushEvents } = await import('@/lib/autopost/push/service');
    await flushPushEvents(now, { send: vi.fn(), receipts: vi.fn() });
    const users = db.autopostPushEvent.findMany.mock.calls.slice(1).map((c) => c[0].where.userId);
    expect(users).toEqual(['ready']);
    expect(db.autopostPushEvent.updateMany.mock.calls[0][0]).toMatchObject({ where: { sentAt: null }, data: { outcome: 'expired' } });
  });
});

describe('receipts', () => {
  const now = new Date('2026-12-02T12:00:00Z');

  it('switches off phones Expo no longer knows, unless they registered again later, and forgets read tickets', async () => {
    const sent = new Date('2026-12-02T11:30:00Z');
    db.autopostPushTicket.findMany.mockResolvedValue([
      { id: 'r1', tokenId: 'tok_dead', createdAt: sent },
      { id: 'r2', tokenId: 'tok_ok', createdAt: sent },
      { id: 'r3', tokenId: 'tok_wait', createdAt: sent },
    ]);
    const receipts = vi.fn(async () => ({
      r1: { status: 'error' as const, details: { error: 'DeviceNotRegistered' } },
      r2: { status: 'ok' as const },
    }));
    const { checkPushReceipts } = await import('@/lib/autopost/push/service');
    expect(await checkPushReceipts(now, { send: vi.fn(), receipts })).toEqual({ checked: 2, disabled: 1 });
    expect(receipts).toHaveBeenCalledWith(['r1', 'r2', 'r3']);
    expect(db.autopostPushToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'tok_dead', disabledAt: null, lastSeenAt: { lte: sent } },
      data: { disabledAt: now, disabledReason: 'DeviceNotRegistered' },
    });
    expect(db.autopostPushTicket.deleteMany).toHaveBeenLastCalledWith({ where: { id: { in: ['r1', 'r2'] } } });
    // Only tickets older than 15 minutes are asked.
    expect(db.autopostPushTicket.findMany.mock.calls[0][0].where.createdAt.lte).toEqual(new Date('2026-12-02T11:45:00Z'));
  });
});

// ───────── worker hooks ─────────

describe('events from the delivery worker', () => {
  const job = { id: 'job_1', userId: 'user_1', channelId: 'UC1', title: 'My video', consumerRef: 'autopost-app', retryCount: 1, startedAt: new Date(1000) };

  it('stores the reason code of a failure, never the provider message', async () => {
    db.autopostPushToken.count.mockResolvedValue(1);
    const { recordPushEvent } = await import('@/lib/autopost/push/service');
    await recordPushEvent(job, 'failed', 'Video PUT failed: HTTP 401 Unauthorized token=abc');
    expect(db.autopostPushEvent.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'user_1', kind: 'failed', dedupeKey: 'failed:job_1:1000:1', postId: 'job_1', channelId: 'UC1', title: 'My video', reason: 'auth' }],
      skipDuplicates: true,
    });
  });

  it('skips jobs of other integrations, accounts without phones and switched off kinds', async () => {
    const { recordPushEvent } = await import('@/lib/autopost/push/service');
    await recordPushEvent({ ...job, consumerRef: 'lucky-team' }, 'published');
    db.autopostPushToken.count.mockResolvedValue(0);
    await recordPushEvent(job, 'failed', 'x');
    db.autopostPushToken.count.mockResolvedValue(1);
    await recordPushEvent(job, 'published'); // off by default
    expect(db.autopostPushEvent.createMany).not.toHaveBeenCalled();
  });

  it('never throws into the worker', async () => {
    db.autopostPushToken.count.mockRejectedValue(new Error('db down'));
    const { recordPushEvent } = await import('@/lib/autopost/push/service');
    await expect(recordPushEvent(job, 'failed', 'x')).resolves.toBeUndefined();
  });
});

describe('stock check', () => {
  const settings = { slotTimes: ['12:00', '18:00'], weekdays: [0, 1, 2, 3, 4, 5, 6], postsPerDay: 2, minGapMinutes: 120, timezone: 'UTC',
    autopostEnabled: true, pausedUntil: null, connectionLostAt: null };

  beforeEach(() => {
    db.autopostPushToken.findMany.mockResolvedValue([{ userId: 'user_1' }]);
    db.autopostNotificationSettings.findMany.mockResolvedValue([]);
    db.channel.findMany.mockResolvedValue([
      { id: 'UC_low', userId: 'user_1', title: 'Low', autopost: settings },
      { id: 'UC_full', userId: 'user_1', title: 'Full', autopost: settings },
      { id: 'UC_new', userId: 'user_1', title: 'New', autopost: settings },
      { id: 'UC_paused', userId: 'user_1', title: 'Paused', autopost: { ...settings, pausedUntil: new Date('2027-01-01T00:00:00Z') } },
    ]);
    db.uploadJob.groupBy
      .mockResolvedValueOnce([{ channelId: 'UC_low', _count: { _all: 3 } }, { channelId: 'UC_full', _count: { _all: 10 } }])
      .mockResolvedValueOnce([{ channelId: 'UC_low', _count: { _all: 5 } }, { channelId: 'UC_full', _count: { _all: 5 } }, { channelId: 'UC_paused', _count: { _all: 5 } }]);
  });

  it('warns about channels under two days of videos once per local day', async () => {
    const { scanStockLow } = await import('@/lib/autopost/push/service');
    await scanStockLow(new Date('2026-12-02T12:00:00Z'));
    expect(db.autopostPushEvent.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'user_1', kind: 'stock_low', dedupeKey: 'stock:UC_low:2026-12-02', channelId: 'UC_low', title: 'Low' }],
      skipDuplicates: true,
    });
  });

  it('waits until the local morning', async () => {
    const { scanStockLow } = await import('@/lib/autopost/push/service');
    expect(await scanStockLow(new Date('2026-12-02T06:00:00Z'))).toEqual({ events: 0 });
    expect(db.autopostPushEvent.createMany).not.toHaveBeenCalled();
  });
});
