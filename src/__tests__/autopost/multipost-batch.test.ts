// @vitest-environment node
/**
 * POST /api/v1/mobile/posts/batch with the queue mocked: input checks, one result per post in order, partial
 * success, a missing file and the plan `batch` limit. multipost-postgres.test.ts runs the same paths on PostgreSQL.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadJob } from '@prisma/client';

const m = vi.hoisted(() => ({
  create: vi.fn(),
  replay: vi.fn(),
  file: vi.fn(),
  subscriptions: vi.fn(async () => [] as unknown[]),
  lock: vi.fn(async () => [{ locked: 1 }]),
}));

vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => ({ userId: 'user_1', apiKeyId: 'key_1' }) }));
vi.mock('@/server/db', () => ({ db: { autopostSubscription: { findMany: m.subscriptions } } }));
vi.mock('@/lib/autopost/media', () => ({
  isFileId: (id: unknown) => typeof id === 'string' && /^[A-Za-z0-9_-]{32}$/.test(id),
  findVideo: m.file,
  videoFacts: async () => ({ durationSec: 12, hasThumb: true }),
  mediaUrl: (user: string, file: string, kind: string, ext = 'mp4') => `https://tubeforge.co/m/${user}/${file}.${kind === 'thumb' ? 'jpg' : ext}`,
  removeMediaByUrl: vi.fn(),
}));
vi.mock('@/lib/autopost/service', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/service')>(),
  createVideo: m.create,
  findVideoReplay: m.replay,
}));

const fileId = 'F'.repeat(32);
const tx = { $queryRaw: m.lock };

function job(channelId: string, id = 'post-' + channelId): UploadJob {
  return {
    id, channelId, userId: 'user_1', consumerRef: 'autopost-app', targetPlatform: 'YOUTUBE', title: 'Clip', description: null,
    privacyStatus: 'public', status: 'QUEUED', scheduledAt: null, completedAt: null, startedAt: null, createdAt: new Date(),
    metadata: { autopost: { fileId } }, videoUrl: `https://tubeforge.co/m/user_1/${fileId}.mp4`, thumbnailUrl: null,
    youtubeVideoId: null, errorMessage: null, retryCount: 0, uploadProgress: 0, tags: [],
  } as unknown as UploadJob;
}

function batch(body: unknown) {
  return new Request('https://tubeforge.co/api/v1/mobile/posts/batch', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forge-key': 'tf_devicekey' }, body: JSON.stringify(body),
  });
}

async function send(body: unknown) {
  const { POST } = await import('@/app/api/v1/mobile/posts/batch/route');
  const res = await POST(batch(body));
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  m.file.mockResolvedValue({ ext: 'mp4', size: 1000 });
  m.replay.mockResolvedValue(null);
  m.create.mockImplementation(async (_user: string, _key: string, input: { channelId: string }, _now: unknown,
    hooks: { beforeCreate?: (t: unknown) => Promise<void> }) => {
    await hooks.beforeCreate?.(tx);
    return { post: job(input.channelId), created: true };
  });
});

describe('POST /api/v1/mobile/posts/batch input', () => {
  it('rejects a bad file, no posts, more than 30 posts and a bad post before touching the queue', async () => {
    for (const body of [
      { fileId: '../x', posts: [{ channelId: 'UC1', title: 'A' }] },
      { fileId, posts: [] },
      { fileId, posts: Array.from({ length: 31 }, (_, i) => ({ channelId: 'UC' + i, title: 'A' })) },
      { fileId, posts: [{ channelId: 'UC1', title: 'A' }, { channelId: 'UC2', title: 'A', publishAt: 'tomorrow' }] },
      { fileId, posts: [{ title: 'A' }] },
    ]) {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('invalid_input');
    }
    expect(m.replay).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
  });

  it('accepts 30 posts and fills the single-route defaults', async () => {
    const posts = Array.from({ length: 30 }, (_, i) => ({ channelId: 'UC' + i, title: 'A' }));
    const res = await send({ fileId, posts });
    expect(res.status).toBe(207);
    expect(res.body.results).toHaveLength(30);
    expect(m.create).toHaveBeenCalledWith('user_1', 'key_1', expect.objectContaining({
      channelId: 'UC0', fileId, title: 'A', description: '', publishAt: 'auto', visibility: 'public',
      ext: 'mp4', size: 1000, durationSec: 12, videoUrl: `https://tubeforge.co/m/user_1/${fileId}.mp4`,
      thumbnailUrl: `https://tubeforge.co/m/user_1/${fileId}.jpg`,
    }), undefined, expect.objectContaining({ beforeCreate: expect.any(Function) }));
    // Each create holds the stored file and checks it is still there.
    expect(m.lock).toHaveBeenCalledTimes(30);
    expect(m.file).toHaveBeenCalledTimes(31);
  });
});

describe('POST /api/v1/mobile/posts/batch results', () => {
  it('returns one result per post in order, with partial success and each error code and extras', async () => {
    const { AutopostError } = await import('@/lib/autopost/service');
    const { planLimitError } = await import('@/lib/autopost/billing/entitlement');
    m.replay.mockImplementation(async (_user: string, input: { channelId: string }) => input.channelId === 'UC-old' ? job('UC-old', 'old-post') : null);
    m.create.mockImplementation(async (_user: string, _key: string, input: { channelId: string }) => {
      if (input.channelId === 'missing') throw new AutopostError(404, 'channel_not_found', 'Channel not found');
      if (input.channelId === 'x') throw planLimitError('x_posts', 'FREE', 0);
      if (input.channelId === 'threads') throw new AutopostError(400, 'caption_too_long', 'Too long', { platform: 'threads', max: 500 });
      if (input.channelId === 'broken') throw new Error('database went away');
      return { post: job(input.channelId), created: true };
    });
    const res = await send({ fileId, posts: ['UC1', 'missing', 'UC-old', 'x', 'threads', 'broken', 'UC2'].map(channelId => ({ channelId, title: 'Clip' })) });
    expect(res.status).toBe(207);
    expect(res.body.results).toEqual([
      { channelId: 'UC1', post: expect.objectContaining({ id: 'post-UC1' }) },
      { channelId: 'missing', error: { code: 'channel_not_found', message: 'Channel not found' } },
      { channelId: 'UC-old', post: expect.objectContaining({ id: 'old-post' }) },
      { channelId: 'x', error: expect.objectContaining({ code: 'plan_limit', limit: 'x_posts', plan: 'FREE', allowed: 0 }) },
      { channelId: 'threads', error: { code: 'caption_too_long', message: 'Too long', platform: 'threads', max: 500 } },
      { channelId: 'broken', error: { code: 'server_error', message: 'Could not create this post. Try again.' } },
      { channelId: 'UC2', post: expect.objectContaining({ id: 'post-UC2' }) },
    ]);
    // The replay is answered before any provider check.
    expect(m.create.mock.calls.map(call => call[2].channelId)).not.toContain('UC-old');
  });

  it('answers replays when the file is gone and reports file_missing for new channels', async () => {
    m.file.mockResolvedValue(null);
    m.replay.mockImplementation(async (_user: string, input: { channelId: string }) => input.channelId === 'UC1' ? job('UC1') : null);
    const res = await send({ fileId, posts: [{ channelId: 'UC1', title: 'Clip' }, { channelId: 'UC2', title: 'Clip' }] });
    expect(res.status).toBe(207);
    expect(res.body.results).toEqual([
      { channelId: 'UC1', post: expect.objectContaining({ id: 'post-UC1' }) },
      { channelId: 'UC2', error: { code: 'file_missing', message: 'The file was not found. Upload it again.' } },
    ]);
    expect(m.create).not.toHaveBeenCalled();
  });

  it('refuses a create when the file was released after it was probed', async () => {
    m.file.mockResolvedValueOnce({ ext: 'mp4', size: 1000 }).mockResolvedValue(null);
    const res = await send({ fileId, posts: [{ channelId: 'UC1', title: 'Clip' }] });
    expect(res.body.results).toEqual([{ channelId: 'UC1', error: expect.objectContaining({ code: 'file_missing' }) }]);
  });
});

describe('plan batch limit', () => {
  const six = { fileId, posts: Array.from({ length: 6 }, (_, i) => ({ channelId: 'UC' + i, title: 'Clip' })) };

  it('is not applied while plan limits are off', async () => {
    const res = await send(six);
    expect(res.body.results.every((r: { post?: unknown }) => r.post)).toBe(true);
    expect(m.subscriptions).not.toHaveBeenCalled();
  });

  it('lets one call hold at most the plan batch size, counting replays of an earlier try', async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'true');
    const res = await send(six);
    expect(res.status).toBe(207);
    expect(res.body.results.slice(0, 5).every((r: { post?: unknown }) => r.post)).toBe(true);
    expect(res.body.results[5]).toEqual({ channelId: 'UC5', error: {
      code: 'plan_limit', message: 'The Free plan allows 5 posts in one batch. Upgrade to add more.', limit: 'batch', plan: 'FREE', allowed: 5,
    } });

    // A retry replays the five posts and still refuses the sixth.
    m.replay.mockImplementation(async (_user: string, input: { channelId: string }) => input.channelId === 'UC5' ? null : job(input.channelId));
    m.create.mockClear();
    const retry = await send(six);
    expect(retry.body.results.map((r: { post?: unknown; error?: { code: string } }) => r.post ? 'post' : r.error?.code))
      .toEqual(['post', 'post', 'post', 'post', 'post', 'plan_limit']);
    expect(m.create).toHaveBeenCalledTimes(1);
  });

  it('does not count failed posts and follows the paid plan size', async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'true');
    const { AutopostError } = await import('@/lib/autopost/service');
    m.create.mockImplementation(async (_user: string, _key: string, input: { channelId: string }, _now: unknown,
      hooks: { beforeCreate?: (t: unknown) => Promise<void> }) => {
      if (input.channelId === 'UC0') throw new AutopostError(404, 'channel_not_found', 'Channel not found');
      await hooks.beforeCreate?.(tx);
      return { post: job(input.channelId), created: true };
    });
    const res = await send(six);
    expect(res.body.results.map((r: { post?: unknown; error?: { code: string } }) => r.post ? 'post' : r.error?.code))
      .toEqual(['channel_not_found', 'post', 'post', 'post', 'post', 'post']);

    m.subscriptions.mockResolvedValue([{ plan: 'SOLO', source: 'PROMO', status: 'active', interval: null, willRenew: false,
      periodEnd: null, trialEnd: null, updatedAt: new Date() }]);
    const solo = await send({ fileId, posts: Array.from({ length: 30 }, (_, i) => ({ channelId: 'S' + i, title: 'Clip' })) });
    expect(solo.body.results.every((r: { post?: unknown }) => r.post)).toBe(true);
  });
});

describe('POST /api/v1/mobile/posts replay key', () => {
  it('looks for an earlier post of the same file on the same channel only', async () => {
    const service = await vi.importActual<typeof import('@/lib/autopost/service')>('@/lib/autopost/service');
    const findFirst = vi.fn(async () => null);
    await service.findVideoReplay('user_1', { channelId: 'UC2', fileId, title: 'Clip', publishAt: 'auto', visibility: 'public' },
      { uploadJob: { findFirst } } as never);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user_1', consumerRef: 'autopost-app', idempotencyKey: fileId, channelId: 'UC2' },
    }));
  });
});
