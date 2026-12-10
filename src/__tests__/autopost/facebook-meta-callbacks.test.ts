// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  links: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), channels: vi.fn(), profileUpdate: vi.fn(), channelUpdate: vi.fn(),
  createMany: vi.fn(), outside: vi.fn(),
}));
vi.mock('@/server/db', () => {
  const tx = {
    account: { findMany: m.findMany, deleteMany: m.deleteMany }, auditLog: { findMany: m.links, createMany: m.createMany },
    channel: { findMany: m.channels, updateMany: m.profileUpdate }, autopostChannel: { updateMany: m.channelUpdate },
  };
  return { db: { ...tx, account: { findMany: m.findMany, deleteMany: m.outside }, channel: { findMany: m.channels, updateMany: m.outside },
    autopostChannel: { updateMany: m.outside }, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
const fetchMock = vi.fn();
const { POST: deauthorize, GET: ping } = await import('@/app/api/v1/auth/facebook/deauthorize/route');
const { POST: remove, GET: pingDelete } = await import('@/app/api/v1/auth/facebook/delete/route');

const secret = 'meta-fixture-secret';
const b64 = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function sign(data: object, key = secret) {
  const body = b64(Buffer.from(JSON.stringify(data)));
  return b64(createHmac('sha256', key).update(body).digest()) + '.' + body;
}
const call = (handler: (r: Request) => Promise<Response>, signed: string) =>
  handler(new Request('https://tubeforge.co/api/v1/auth/facebook/x', { method: 'POST', body: new URLSearchParams({ signed_request: signed }) }));
const FB_USER = '10160000000000001';

beforeEach(() => {
  process.env.AUTOPOST_META_APP_SECRET = secret;
  process.env.AUTOPOST_META_APP_ID = 'meta-app';
  process.env.AUTOPOST_INSTAGRAM_APP_ID = 'ig-app';
  m.links.mockResolvedValue([{ target: 'fb:500' }, { target: 'ig:17841400000000042' }]);
  m.findMany.mockResolvedValue([
    { id: 'a1', userId: 'u1', providerAccountId: 'fb:500', session_state: 'meta-app' },
    { id: 'a2', userId: 'u1', providerAccountId: 'ig:17841400000000042', session_state: 'meta-app' },
  ]);
  m.channels.mockResolvedValue([
    { id: 'fb:500', userId: 'u1', platform: 'FACEBOOK' },
    { id: 'ig:17841400000000042', userId: 'u1', platform: 'INSTAGRAM' },
  ]);
  m.profileUpdate.mockResolvedValue({ count: 1 });
  m.channelUpdate.mockResolvedValue({ count: 1 });
  fetchMock.mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

it('answers the URL check Meta makes before saving either address', () => {
  expect(ping().status).toBe(200);
  expect(pingDelete().status).toBe(200);
});

it('finds Pages and Instagram accounts by the app-scoped Facebook user id and deletes their data, with a status url and code', async () => {
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: FB_USER, issued_at: 1 }));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(['confirmation_code', 'url']);
  expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
  expect(body.url).toBe('https://tubeforge.co/delete-account?confirmation=' + body.confirmation_code);
  expect(m.links).toHaveBeenCalledWith({ where: { action: 'autopost.facebook.app_user', metadata: { path: ['appUserId'], equals: FB_USER } }, select: { target: true } });
  expect(m.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { provider: { in: ['autopost_facebook', 'autopost_instagram'] }, providerAccountId: { in: ['fb:500', 'ig:17841400000000042'] } } }));
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1', 'a2'] } } });
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'fb:500', platform: 'FACEBOOK' }, data: { title: 'Facebook Page', thumbnail: null, subscribers: 0 } });
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'ig:17841400000000042', platform: 'INSTAGRAM' }, data: { title: 'Instagram account', thumbnail: null, subscribers: 0 } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'fb:500', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'ig:17841400000000042', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.outside).not.toHaveBeenCalled();
  const rows = m.createMany.mock.calls[0][0].data;
  expect(rows.map((r: { target: string }) => r.target)).toEqual(['fb:500', 'ig:17841400000000042']);
  for (const row of rows) {
    expect(row).toMatchObject({ userId: 'u1', action: 'autopost.facebook.data_deletion', metadata: { confirmation: body.confirmation_code, removed: 2, channels: 2 } });
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

it('on deauthorize deletes the Page tokens and marks the channels lost, keeping an Instagram grant from the Instagram app', async () => {
  m.findMany.mockResolvedValue([
    { id: 'a1', userId: 'u1', providerAccountId: 'fb:500', session_state: 'meta-app' },
    { id: 'a2', userId: 'u1', providerAccountId: 'ig:17841400000000042', session_state: 'ig-app' },
  ]);
  m.channels.mockResolvedValue([{ id: 'fb:500', userId: 'u1', platform: 'FACEBOOK' }]);
  const res = await call(deauthorize, sign({ algorithm: 'HMAC-SHA256', user_id: FB_USER }));
  expect(await res.json()).toEqual({ received: true });
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.channels).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['fb:500'] } } }));
  expect(m.profileUpdate).toHaveBeenCalledTimes(1);
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'fb:500', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.createMany.mock.calls[0][0].data).toEqual([
    expect.objectContaining({ userId: 'u1', action: 'autopost.facebook.deauthorized', target: 'fb:500', metadata: { removed: 1, channels: 1, kept: 1 } }),
    expect.objectContaining({ userId: 'u1', action: 'autopost.facebook.deauthorized', target: 'ig:17841400000000042' }),
  ]);
});

it('records a request for a person with nothing stored and still confirms it', async () => {
  m.links.mockResolvedValue([]);
  m.findMany.mockResolvedValue([]);
  m.channels.mockResolvedValue([]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: FB_USER }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({ userId: null, action: 'autopost.facebook.data_deletion', target: 'fb-user:' + FB_USER })]);
});

it('ignores ids of other networks in the stored links', async () => {
  m.links.mockResolvedValue([{ target: 'threads:1' }, { target: 'tt:2' }, { target: null }]);
  m.findMany.mockResolvedValue([]);
  m.channels.mockResolvedValue([]);
  await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: FB_USER }));
  expect(m.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ providerAccountId: { in: [] } }) }));
});

it('changes nothing for a request not signed with the Facebook app secret', async () => {
  process.env.AUTOPOST_INSTAGRAM_APP_SECRET = 'instagram-secret';
  for (const signed of [sign({ algorithm: 'HMAC-SHA256', user_id: FB_USER }, 'instagram-secret'), 'a.b', '']) {
    const res = await call(remove, signed);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_signed_request' });
    expect((await call(deauthorize, signed)).status).toBe(400);
  }
  for (const spy of [m.links, m.findMany, m.deleteMany, m.channels, m.profileUpdate, m.channelUpdate, m.createMany, m.outside]) expect(spy).not.toHaveBeenCalled();
});
