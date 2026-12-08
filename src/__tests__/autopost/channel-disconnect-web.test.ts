// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ session: vi.fn(), disconnect: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: m.session }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/lib/autopost/account', () => ({ disconnectChannel: m.disconnect }));

const { POST } = await import('@/app/api/v1/autopost-web/channels/[id]/disconnect/route');
const { AutopostError } = await import('@/lib/autopost/service');
const endpoint = 'https://tubeforge.co/api/v1/autopost-web/channels/ch/disconnect';
const ctx = { params: Promise.resolve({ id: 'ch' }) };
const send = (origin = 'https://tubeforge.co') => POST(eligibleRequest(endpoint, { method: 'POST', headers: { Origin: origin } }), ctx);

beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue({ user: { id: 'owner' } });
});

it('disconnects the owner channel through the shared, audited path', async () => {
  m.disconnect.mockResolvedValue({ revoked: true, jobsRemoved: 2 });
  const res = await send();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ disconnected: true, revoked: true, jobsRemoved: 2 });
  expect(m.disconnect).toHaveBeenCalledWith(expect.objectContaining({ userId: 'owner', apiKeyId: 'studio' }), 'ch');
});

it('requires a signed-in owner on the TubeForge origin', async () => {
  expect((await send('https://example.invalid')).status).toBe(403);
  m.session.mockResolvedValueOnce(null);
  expect((await send()).status).toBe(401);
  expect(m.disconnect).not.toHaveBeenCalled();
});

it('passes on the reason when the channel cannot be removed now', async () => {
  m.disconnect.mockRejectedValue(new AutopostError(409, 'upload_in_progress', 'A video is uploading right now. Try again in a few minutes.'));
  const res = await send();
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe('upload_in_progress');
});
