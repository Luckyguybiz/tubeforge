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
  // Grants and channel rows change only inside the callback transaction: the client outside it has spies that must stay unused.
  return { db: { ...tx, account: { findMany: m.findMany, deleteMany: m.outside }, channel: { findMany: m.channels, updateMany: m.outside },
    autopostChannel: { updateMany: m.outside }, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
const { parseThreadsSignedRequest } = await import('@/lib/autopost/social/threads-meta-callbacks');
const { POST: uninstall } = await import('@/app/api/v1/auth/threads/uninstall/route');
const { POST: remove } = await import('@/app/api/v1/auth/threads/delete/route');

const secret = 'fixture-secret';
const b64 = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function sign(data: object, key = secret) {
  const body = b64(Buffer.from(JSON.stringify(data)));
  return b64(createHmac('sha256', key).update(body).digest()) + '.' + body;
}
const call = (handler: (r: Request) => Promise<Response>, signed: string) =>
  handler(new Request('https://tubeforge.co/api/v1/auth/threads/x', { method: 'POST', body: new URLSearchParams({ signed_request: signed }) }));
const channel = (id: string, userId = 'u1') => ({ id, userId, platform: 'THREADS' });

beforeEach(() => {
  process.env.AUTOPOST_THREADS_CLIENT_SECRET = secret;
  m.links.mockResolvedValue([]);
  m.findMany.mockResolvedValue([]);
  m.channels.mockResolvedValue([]);
  m.profileUpdate.mockResolvedValue({ count: 1 });
  m.channelUpdate.mockResolvedValue({ count: 1 });
});
afterEach(() => { vi.clearAllMocks(); });

it('accepts only requests signed with the Threads app secret', () => {
  const good = sign({ algorithm: 'HMAC-SHA256', user_id: '42', issued_at: 1 });
  expect(parseThreadsSignedRequest(good, secret)).toEqual({ userId: '42' });
  expect(parseThreadsSignedRequest(sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'), secret)).toBeNull();
  expect(parseThreadsSignedRequest(good.replace(/.$/, c => (c === 'A' ? 'B' : 'A')), secret)).toBeNull();
  expect(parseThreadsSignedRequest(sign({ algorithm: 'HMAC-SHA256', user_id: 'x' }), secret)).toBeNull();
  expect(parseThreadsSignedRequest('garbage', secret)).toBeNull();
  expect(parseThreadsSignedRequest(good, '')).toBeNull();
});

it('on uninstall deletes the stored grant, clears the profile and marks the channel lost, with an audit row', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'threads:42', session_state: 'th-app' }]);
  m.channels.mockResolvedValue([channel('threads:42')]);
  const res = await call(uninstall, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ received: true });
  expect(m.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { provider: { in: ['autopost_threads'] }, providerAccountId: { in: ['threads:42'] } } }));
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'threads:42', platform: 'THREADS' }, data: { title: 'Threads account', thumbnail: null, subscribers: 0 } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'threads:42', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.outside).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({
    userId: 'u1', action: 'autopost.threads.deauthorized', target: 'threads:42', metadata: { removed: 1, channels: 1 } })]);
});

it('rejects a forged uninstall', async () => {
  expect((await call(uninstall, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'))).status).toBe(400);
  for (const spy of [m.findMany, m.deleteMany, m.createMany, m.outside]) expect(spy).not.toHaveBeenCalled();
});

it('deletes the stored grant and answers Meta with a status url and code', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'threads:42', session_state: 'th-app' }]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
  expect(body.url).toBe('https://tubeforge.co/delete-account?confirmation=' + body.confirmation_code);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.threads.data_deletion', target: 'threads:42' });
});

it('still confirms a deletion when nothing is stored', async () => {
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '7' }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({ userId: null, target: 'threads:7' })]);
});

it('rejects a deletion request with a bad signature', async () => {
  expect((await call(remove, 'a.b')).status).toBe(400);
  expect(m.findMany).not.toHaveBeenCalled();
});

it('deletes the profile name and picture from Meta in the same transaction and keeps the channel, marked for reconnect', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'threads:42', session_state: 'th-app' }]);
  m.channels.mockResolvedValue([channel('threads:42')]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(['confirmation_code', 'url']);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.profileUpdate).toHaveBeenCalledWith({ where: { id: 'threads:42', platform: 'THREADS' }, data: { title: 'Threads account', thumbnail: null, subscribers: 0 } });
  expect(m.channelUpdate).toHaveBeenCalledWith({ where: { channelId: 'threads:42', connectionLostAt: null }, data: { connectionLostAt: expect.any(Date) } });
  expect(m.outside).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0].metadata).toEqual({ confirmation: body.confirmation_code, removed: 1, channels: 1 });
});

it('records no cleaned channel when the profile had none', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', providerAccountId: 'threads:42', session_state: 'th-app' }]);
  await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(m.channelUpdate).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0].metadata).toMatchObject({ removed: 1, channels: 0 });
});

it('changes nothing for a deletion request with a forged signature', async () => {
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'invalid_signed_request' });
  for (const spy of [m.findMany, m.deleteMany, m.profileUpdate, m.channelUpdate, m.createMany, m.outside]) expect(spy).not.toHaveBeenCalled();
});
