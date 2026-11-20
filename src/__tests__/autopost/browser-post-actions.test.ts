// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from '@/app/api/v1/autopost-web/posts/[id]/route';

const mocks = vi.hoisted(() => ({
  session: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn(), move: vi.fn(),
}));
vi.mock('@/server/auth', () => ({ auth: mocks.session }));
vi.mock('@/server/db', () => ({ db: { uploadJob: mocks } }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/lib/autopost/service', async (original) => ({
  ...await original<typeof import('@/lib/autopost/service')>(), rescheduleVideo: mocks.move,
}));

const originalTime = '2026-12-01T09:00:00.000Z';
const job = {
  id: 'job', userId: 'owner', channelId: 'channel', title: 'Video', status: 'QUEUED',
  scheduledAt: new Date(originalTime), createdAt: new Date(), consumerRef: 'autopost-app',
  targetPlatform: 'YOUTUBE', privacyStatus: 'private', metadata: null,
};
function send(body: Record<string, unknown>, origin = 'https://tubeforge.co') {
  return PATCH(eligibleRequest('https://tubeforge.co/api/v1/autopost-web/posts/job', {
    method: 'PATCH', headers: { Origin: origin }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: 'job' }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user: { id: 'owner' } });
  mocks.findFirst.mockResolvedValue(job);
});

describe('browser post actions', () => {
  it('checks origin and ownership before modifying a job', async () => {
    const action = { action: 'cancel', expectedAt: originalTime };
    expect((await send(action, 'https://other.example')).status).toBe(403);
    expect(mocks.findFirst).not.toHaveBeenCalled();
    mocks.findFirst.mockResolvedValue(null);
    expect((await send(action)).status).toBe(404);
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { id: 'job', userId: 'owner', targetPlatform: { in: ['YOUTUBE', 'INSTAGRAM', 'TIKTOK'] } } });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('rejects stale schedules, changed status and other job sources', async () => {
    const action = { action: 'cancel', expectedAt: originalTime };
    expect((await send({ ...action, expectedAt: null })).status).toBe(409);
    mocks.findFirst.mockResolvedValueOnce({ ...job, status: 'UPLOADING' });
    expect((await send(action)).status).toBe(409);
    mocks.findFirst.mockResolvedValueOnce({ ...job, consumerRef: null });
    expect((await send(action)).status).toBe(409);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('checks the expected time atomically and returns the cancelled job', async () => {
    mocks.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mocks.findUniqueOrThrow.mockResolvedValue({ ...job, status: 'CANCELLED', scheduledAt: null });
    const action = { action: 'cancel', expectedAt: originalTime };
    expect((await send(action)).status).toBe(409);
    const result = await send(action);
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job', status: 'QUEUED', scheduledAt: job.scheduledAt },
    }));
    expect((await result.json()).post.status).toBe('cancelled');
  });

  it('passes a future time to the shared scheduling rules', async () => {
    const at = '2026-12-04T09:00:00.000Z';
    mocks.move.mockResolvedValue({ ...job, scheduledAt: new Date(at) });
    const result = await send({ action: 'reschedule', expectedAt: originalTime, at });
    expect(mocks.move).toHaveBeenCalledWith(job, at);
    expect((await result.json()).post.publishAt).toBe(at);
  });
});
