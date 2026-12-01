// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/vimeo/disconnect/route';
import { eligibleRequest } from './eligible-request';

const m = vi.hoisted(() => ({ find: vi.fn(), remove: vi.fn(), audit: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: 'owner' } }) }));
vi.mock('@/server/db', () => {
  const tx = { account: { findFirst: m.find, deleteMany: m.remove }, auditLog: { create: m.audit } };
  return { db: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
const origin = 'https://tubeforge.co';
const remove = (accountId: string) => POST(eligibleRequest(origin + '/api/v1/autopost-web/vimeo/disconnect', {
  method: 'POST', headers: { origin, 'user-agent': 'fixture' }, body: JSON.stringify({ accountId }) }));
beforeEach(() => { vi.resetAllMocks(); m.audit.mockResolvedValue({}); });

it('removes only the owner grant and records the disconnection', async () => {
  m.find.mockResolvedValueOnce({ id: 'row', access_token: 'sealed' });
  m.remove.mockResolvedValueOnce({ count: 1 });
  expect((await remove('vimeo:7')).status).toBe(200);
  expect(m.remove).toHaveBeenCalledWith({ where: { userId: 'owner', provider: 'autopost_vimeo', providerAccountId: 'vimeo:7', id: 'row', access_token: 'sealed' } });
  expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'owner', action: 'autopost.vimeo.disconnect', target: 'vimeo:7', userAgent: 'fixture' }) });
});

it('rejects other account ids and does not audit an absent grant', async () => {
  expect((await remove('pinterest:7')).status).toBe(400);
  m.find.mockResolvedValueOnce(null);
  expect((await remove('vimeo:8')).status).toBe(200);
  expect(m.remove).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});
