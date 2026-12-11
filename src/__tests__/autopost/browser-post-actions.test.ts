// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from '@/app/api/v1/autopost-web/posts/[id]/route';

const mocks = vi.hoisted(() => ({
  session: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn(), move: vi.fn(), retry: vi.fn(), enabled: vi.fn(),
}));
vi.mock('@/server/auth', () => ({ auth: mocks.session }));
vi.mock('@/server/db', () => ({ db: { uploadJob: mocks } }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/lib/autopost/service', async (original) => ({
  ...await original<typeof import('@/lib/autopost/service')>(), rescheduleVideo: mocks.move, retryVideo: mocks.retry,
}));

vi.mock('@/lib/autopost/social/config', async (original) => ({
  ...await original<typeof import('@/lib/autopost/social/config')>(), studioSocialEnabled: mocks.enabled,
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
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { id: 'job', userId: 'owner', targetPlatform: { in: ['YOUTUBE', 'INSTAGRAM', 'TIKTOK', 'TELEGRAM', 'FACEBOOK', 'THREADS', 'LINKEDIN', 'PINTEREST', 'BLUESKY', 'TUMBLR', 'VK', 'OK', 'DISCORD', 'X', 'MISSKEY', 'PIXELFED', 'WORDPRESS', 'VIBER', 'GHOST', 'LINE', 'BLOGGER', 'NOSTR', 'PEERTUBE', 'LEMMY', 'MASTODON', 'SMUGMUG'] } } });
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

describe('retrying a rejected social post', () => {
  const revision = '2026-11-22T09:30:00.000Z';
  const failed = { ...job, status: 'FAILED', startedAt: new Date(revision), targetPlatform: 'TIKTOK',
    errorMessage: 'Social API rejected (unaudited_client_can_only_post_to_private_accounts)',
    metadata: {social: {platform: 'tiktok', stage: 'new'}} };
  const action = {action:'retry', revision};
  beforeEach(() => {mocks.findFirst.mockResolvedValue(failed); mocks.enabled.mockReturnValue(true);});

  it('requeues the same owned job via the shared retry service', async () => {
    mocks.retry.mockResolvedValue({...failed, status:'QUEUED', startedAt:null, errorMessage:null});
    const r = await send(action);
    expect(r.status).toBe(200);
    expect((await r.json()).post).toMatchObject({id:job.id,visibility:'private'});
    expect(mocks.retry).toHaveBeenCalledWith(failed);
  });
  it('honors platform availability', async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await send(action)).status).toBe(403);
    expect(mocks.retry).not.toHaveBeenCalled();
  });
  it.each([
    {startedAt:new Date(0)}, {startedAt:null}, {status:'QUEUED'}, {consumerRef:'external'},
    {errorMessage:'unknown_delivery: check the platform'}, {metadata:null},
    {metadata:{social:{platform:'tiktok', stage:'processing',providerId:'accepted'}}},
    {metadata:{social:{platform:'tiktok', stage:'new',remoteId:'published'}}},
    {metadata:{social:{platform:'instagram', stage:'new'}}},
  ])('rejects stale or unconfirmed failure states', async patch => {
    mocks.findFirst.mockResolvedValue({...failed,...patch});
    expect((await send(action)).status).toBe(409);
    expect(mocks.retry).not.toHaveBeenCalled();
  });
});
