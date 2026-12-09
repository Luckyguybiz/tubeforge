// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn(), channelUpdate: vi.fn() }));
vi.mock('@/server/db', () => {
  const tx = {
    account: { findMany: m.findMany, deleteMany: m.deleteMany },
    autopostChannel: { updateMany: m.channelUpdate },
    auditLog: { createMany: m.createMany },
  };
  return { db: { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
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

beforeEach(() => {
  process.env.AUTOPOST_INSTAGRAM_APP_SECRET = secret;
  fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

it('answers the URL check Meta makes before saving it', async () => {
  expect(ping().status).toBe(200);
});

it('marks the channel for reconnect on deauthorize and passes the request on to Lucky Team unchanged', async () => {
  m.findMany.mockResolvedValue([{ userId: 'u1' }]);
  const signed = sign({ algorithm: 'HMAC-SHA256', user_id: '42' });
  const res = await call(deauthorize, signed);
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.channelUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { channelId: 'ig:42', connectionLostAt: null } }));
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.instagram.deauthorized', target: 'ig:42' });
  expect(fetchMock).toHaveBeenCalledWith('https://luckyteam.space/api/instagram/deauthorize', expect.objectContaining({ method: 'POST' }));
  expect(new URLSearchParams(fetchMock.mock.calls[0][1].body).get('signed_request')).toBe(signed);
});

it('deletes the stored Instagram token and answers Meta with a status url and code', async () => {
  m.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1' }]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }));
  const body = await res.json();
  expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
  expect(body.url).toBe('https://tubeforge.co/delete-account?confirmation=' + body.confirmation_code);
  expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } } });
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', action: 'autopost.instagram.data_deletion', target: 'ig:42' });
  expect(fetchMock).toHaveBeenCalledWith('https://luckyteam.space/api/instagram/data-deletion', expect.anything());
});

it('confirms a deletion for a person who never connected here (a Lucky Team user)', async () => {
  m.findMany.mockResolvedValue([]);
  const res = await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '7' }));
  expect(res.status).toBe(200);
  expect(m.deleteMany).not.toHaveBeenCalled();
  expect(m.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: null, target: 'ig:7' });
});

it('rejects forged requests here but still passes them on, so Lucky Team decides for itself', async () => {
  expect((await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '42' }, 'other'))).status).toBe(400);
  expect((await call(deauthorize, 'a.b')).status).toBe(400);
  expect(m.findMany).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('still answers Meta when Lucky Team is down', async () => {
  fetchMock.mockRejectedValue(new Error('down'));
  m.findMany.mockResolvedValue([]);
  expect((await call(remove, sign({ algorithm: 'HMAC-SHA256', user_id: '9' }))).status).toBe(200);
});
