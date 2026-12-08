// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() }));
vi.mock('@/server/db', () => {
  const tx = { account: { findMany: m.findMany, deleteMany: m.deleteMany }, auditLog: { createMany: m.createMany } };
  return { db: { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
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

beforeEach(() => { process.env.AUTOPOST_THREADS_CLIENT_SECRET = secret; });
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

it('records an uninstall without deleting anything', async () => {
  m.findMany.mockResolvedValue([{ userId: 'u1' }]);
  const res = await call(uninstall, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.threads.deauthorized', target: 'threads:42' });
});

it('rejects a forged uninstall', async () => {
  expect((await call(uninstall, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'))).status).toBe(400);
  expect(m.createMany).not.toHaveBeenCalled();
});

it('deletes the stored grant and answers Meta with a status url and code', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1' }]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
  expect(body.url).toBe('https://tubeforge.co/delete-account?confirmation=' + body.confirmation_code);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.threads.data_deletion', target: 'threads:42' });
});

it('still confirms a deletion when nothing is stored', async () => {
  m.findMany.mockResolvedValue([]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '7' }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: null, target: 'threads:7' });
});

it('rejects a deletion request with a bad signature', async () => {
  expect((await call(remove, 'a.b')).status).toBe(400);
  expect(m.findMany).not.toHaveBeenCalled();
});
