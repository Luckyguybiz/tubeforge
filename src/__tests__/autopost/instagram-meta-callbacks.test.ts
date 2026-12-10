// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  links: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), channels: vi.fn(), profileUpdate: vi.fn(), channelUpdate: vi.fn(),
  createMany: vi.fn(), outside: vi.fn(),
}));
vi.mock('@/server/db', () => {
  const tx = {
    account: { findMany: m.findMany, deleteMany: m.deleteMany },
    channel: { findMany: m.channels, updateMany: m.profileUpdate },
    autopostChannel: { updateMany: m.channelUpdate },
    auditLog: { findMany: m.links, createMany: m.createMany },
  };
  // Grants and channel rows change only inside the callback transaction: the client outside it has spies that must stay unused.
  return { db: { ...tx, account: { findMany: m.findMany, deleteMany: m.outside }, channel: { findMany: m.channels, updateMany: m.outside },
    autopostChannel: { updateMany: m.outside }, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
const fetchMock = vi.fn();
const { POST: deauthorize, GET: ping } = await import('@/app/api/v1/auth/instagram/deauthorize/route');
const { POST: remove } = await import('@/app/api/v1/auth/instagram/delete/route');

const secret = 'instagram-fixture-secret';
const b64 = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function sign(data: object, key = secret) {
  const body = b64(Buffer.from(JSON.stringify(data)));
  return b64(createHmac('sha256', key).update(body).digest()) + '.' + body;
}
const call = (handler: (r: Request) => Promise<Response>, signed: string) =>
  handler(new Request('https://tubeforge.co/api/v1/auth/instagram/x', { method: 'POST', body: new URLSearchParams({ signed_request: signed }) }));
const PRO = '17841400000000042';
const channel = (id: string, userId = 'u1') => ({ id, userId, platform: 'INSTAGRAM' });

beforeEach(() => {
  process.env.AUTOPOST_INSTAGRAM_APP_SECRET = secret;
  process.env.AUTOPOST_INSTAGRAM_APP_ID = 'ig-app';
  process.env.AUTOPOST_META_APP_ID = 'meta-app';
  fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
  m.links.mockResolvedValue([]);
  m.findMany.mockResolvedValue([]);
  m.channels.mockResolvedValue([]);
  m.profileUpdate.mockResolvedValue({ count: 1 });
  m.channelUpdate.mockResolvedValue({ count: 1 });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

it('answers the URL check Meta makes before saving it', async () => {
  expect(ping().status).toBe(200);
});

it('on deauthorize deletes the token, clears the name and picture and marks the channel lost, and passes the request on unchanged', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:42', session_state: 'ig-app' }]);
  m.channels.mockResolvedValue([channel('ig:42')]);
  const signed = sign({ algorithm: 'HMAC-SHA256', user_id: '42' });
  const res = await call(deauthorize, signed);
  expect(res.status).toBe(200);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'ig:42', platform: 'INSTAGRAM' }, data: { title: 'Instagram account', thumbnail: null, subscribers: 0 } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'ig:42', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.outside).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({
    userId: 'u1', action: 'autopost.instagram.deauthorized', target: 'ig:42', metadata: { removed: 1, channels: 1 } })]);
  expect(fetchMock).toHaveBeenCalledWith('https://luckyteam.space/api/instagram/deauthorize', expect.objectContaining({ method: 'POST' }));
  expect(new URLSearchParams(fetchMock.mock.calls[0][1].body).get('signed_request')).toBe(signed);
});

it('finds the channel by the app-scoped id Instagram sends, stored at connect next to the account id', async () => {
  m.links.mockResolvedValue([{ target: 'ig:' + PRO }]);
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:' + PRO, session_state: 'ig-app' }]);
  m.channels.mockResolvedValue([channel('ig:' + PRO)]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '26000000000000001' }));
  const body = await res.json();
  expect(m.links).toHaveBeenCalledWith({ where: { action: 'autopost.instagram.app_user', metadata: { path: ['appUserId'], equals: '26000000000000001' } }, select: { target: true } });
  expect(m.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { provider: { in: ['autopost_instagram'] }, providerAccountId: { in: ['ig:26000000000000001', 'ig:' + PRO] } } }));
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.profileUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ig:' + PRO, platform: 'INSTAGRAM' } }));
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({
    userId: 'u1', action: 'autopost.instagram.data_deletion', target: 'ig:' + PRO, metadata: { confirmation: body.confirmation_code, removed: 1, channels: 1 } })]);
});

it('on deauthorize keeps a working grant that the Facebook app issued for the same account', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:42', session_state: 'meta-app' }]);
  m.channels.mockResolvedValue([channel('ig:42')]);
  await call(deauthorize, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.profileUpdate).not.toHaveBeenCalled();
  expect(m.channelUpdate).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', target: 'ig:42', metadata: { removed: 0, channels: 0, kept: 1 } });
});

it('deletes the stored Instagram token and answers Meta with a status url and code', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:42', session_state: 'ig-app' }]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
  expect(body.url).toBe('https://tubeforge.co/delete-account?confirmation=' + body.confirmation_code);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.instagram.data_deletion', target: 'ig:42' });
  expect(fetchMock).toHaveBeenCalledWith('https://luckyteam.space/api/instagram/data-deletion', expect.anything());
});

it('a deletion request deletes every grant of the account, whichever of our Meta apps issued it', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:42', session_state: 'meta-app' }]);
  m.channels.mockResolvedValue([channel('ig:42')]);
  await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.profileUpdate).toHaveBeenCalled();
});

it('confirms a deletion for a person who never connected here (a Lucky Team user)', async () => {
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '7' }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({ userId: null, target: 'ig:7' })]);
});

it('never passes on, and changes nothing for, an unsigned or badly signed request', async () => {
  const forged = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'));
  expect(forged.status).toBe(400);
  expect(await forged.json()).toEqual({ error: 'invalid_signed_request' });
  expect((await call(deauthorize, 'a.b')).status).toBe(400);
  expect((await call(deauthorize, '')).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  for (const spy of [m.links, m.findMany, m.deleteMany, m.channels, m.profileUpdate, m.channelUpdate, m.createMany, m.outside]) expect(spy).not.toHaveBeenCalled();
});

it('still answers Meta when Lucky Team is down', async () => {
  fetchMock.mockRejectedValue(new Error('down'));
  expect((await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '9' }))).status).toBe(200);
});

it('deletes the account name and picture in the same transaction and keeps the channel, marked for reconnect', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'ig:42', session_state: 'ig-app' }]);
  m.channels.mockResolvedValue([channel('ig:42')]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(['confirmation_code', 'url']);
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'ig:42', platform: 'INSTAGRAM' }, data: { title: 'Instagram account', thumbnail: null, subscribers: 0 } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'ig:42', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.outside).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0].metadata).toEqual({ confirmation: body.confirmation_code, removed: 1, channels: 1 });
});

it('clears the profile of a channel whose token is already gone, and records no channel when there is none', async () => {
  m.channels.mockResolvedValueOnce([channel('ig:42')]);
  await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(m.profileUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ig:42', platform: 'INSTAGRAM' } }));
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', metadata: { removed: 0, channels: 1 } });
  vi.clearAllMocks();
  await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '7' }));
  expect(m.profileUpdate).not.toHaveBeenCalled();
  expect(m.channelUpdate).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0].metadata).toMatchObject({ removed: 0, channels: 0 });
});
