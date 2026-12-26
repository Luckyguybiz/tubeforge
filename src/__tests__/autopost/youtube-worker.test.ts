// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/cron/youtube-upload-processor/route';

const mock = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  accountLookup: vi.fn(),
  openMedia: vi.fn(),
  removeMedia: vi.fn(),
  webhook: vi.fn(),
  deferQuota: vi.fn(),
  dnsLookup: vi.fn(),
}));

vi.mock('@/server/db', () => {
  const db = {
    uploadJob: { findFirst: mock.findFirst, findMany: mock.findMany, findUnique: mock.findUnique, updateMany: mock.updateMany },
    account: { findFirst: mock.accountLookup },
    // The media release locks its file in a transaction.
    $queryRaw: async () => [{ locked: 1 }],
    $transaction: async (work: (tx: unknown) => unknown) => work(db),
  };
  return { db };
});
vi.mock('@/lib/autopost/service', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/service')>(),
  deferForQuota: mock.deferQuota,
}));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('node:dns/promises', () => ({ lookup: mock.dnsLookup }));
vi.mock('@/lib/autopost/media', () => ({ openLocalMedia: mock.openMedia, removeMediaByUrl: mock.removeMedia }));
vi.mock('@/lib/autopost/social/worker', () => ({ processSocialQueue: async () => ({ processed: 0 }) }));
vi.mock('@/server/routers/webhook', () => ({ deliverWebhooks: mock.webhook }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ info: vi.fn() }) }));

const verificationJob = {
  id: 'job1', userId: 'owner1', channelId: 'channel1', title: 'Test', videoUrl: 'https://tubeforge.co/media/clip.mp4',
  targetPlatform: 'YOUTUBE', consumerRef: 'autopost-app', status: 'UPLOADING',
  youtubeVideoId: 'video1', privacyStatus: 'public', startedAt: new Date(), metadata: null,
};

const tick = () => GET(new Request('https://tubeforge.co/api/cron/youtube-upload-processor', {
  headers: { Authorization: 'Bearer test-cron' },
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('CRON_SECRET', 'test-cron');
  mock.updateMany.mockResolvedValue({ count: 1 });
  mock.accountLookup.mockResolvedValue({ id: 'account1', access_token: 'test-token', expires_at: null });
  mock.dnsLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('YouTube mobile upload confirmation queue', () => {
  it.each([
    ['public', 'COMPLETED', 'job.completed'],
    ['private', 'FAILED', 'job.failed'],
  ])('reads only the existing video and handles observed visibility %s', async (privacyStatus, terminal, event) => {
    mock.findMany.mockResolvedValueOnce([verificationJob]).mockResolvedValueOnce([]);
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      items: [{ id: 'video1', snippet: { channelId: 'channel1' }, status: { uploadStatus: 'processed', privacyStatus } }],
    }));
    vi.stubGlobal('fetch', fetcher);

    expect((await tick()).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('GET');
    expect(mock.openMedia).not.toHaveBeenCalled();
    expect(mock.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: terminal }),
    }));
    expect(mock.webhook).toHaveBeenCalledWith('owner1', event, expect.objectContaining({ jobId: 'job1' }));
    expect(mock.removeMedia).toHaveBeenCalledTimes(terminal === 'COMPLETED' ? 1 : 0);
  });

  it('keeps the confirmed video source for a second unfinished or restorable job', async () => {
    mock.findMany.mockResolvedValueOnce([verificationJob]).mockResolvedValueOnce([]);
    mock.findFirst.mockResolvedValue({ id: 'later-job' });
    vi.stubGlobal('fetch', async () => Response.json({
      items: [{ id: 'video1', snippet: { channelId: 'channel1' }, status: { uploadStatus: 'processed', privacyStatus: 'public' } }],
    }));
    expect((await tick()).status).toBe(200);
    expect(mock.findFirst).toHaveBeenCalledWith({
      where: { id: { not: 'job1' }, videoUrl: verificationJob.videoUrl,
        OR: [{ status: { not: 'COMPLETED' } }, { targetPlatform: { in: ['VIBER', 'LINE'] } }] }, select: { id: true },
    });
    expect(mock.removeMedia).not.toHaveBeenCalled();
    expect(mock.webhook).toHaveBeenCalledTimes(1);
  });
  it.each(['POST','PUT'])('defers a rejected %s when the structured daily quota reason follows a long message', async method => {
    mock.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'job1' }]);
    mock.findUnique.mockResolvedValue({ ...verificationJob, youtubeVideoId: null, tags: [], retryCount: 0 });
    mock.openMedia.mockResolvedValue({ size: 1, contentType: 'video/mp4', open: () => new ReadableStream() });
    mock.deferQuota.mockResolvedValue(true);
    const response = Response.json({ error: { message: 'Detailed YouTube API error. '.repeat(12), errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
    const fetcher = vi.fn<typeof fetch>();
    if (method === 'PUT') fetcher.mockResolvedValueOnce(new Response(null, { headers: { location: 'https://www.googleapis.com/upload/session' } }));
    vi.stubGlobal('fetch', fetcher.mockResolvedValueOnce(response));
    expect((await tick()).status).toBe(200);
    expect(mock.deferQuota).toHaveBeenCalledWith(expect.objectContaining({ id: 'job1' }), expect.stringContaining('quotaExceeded'));
    expect(mock.webhook).not.toHaveBeenCalled();
    expect(mock.removeMedia).not.toHaveBeenCalled();
  });

  it('uses the provider reason when a non-quota error message mentions quotaExceeded', async () => {
    mock.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'job1' }]);
    mock.findUnique.mockResolvedValue({ ...verificationJob, youtubeVideoId: null, tags: [], retryCount: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      error: { message: 'Invalid title: quotaExceeded', errors: [{ reason: 'invalidTitle' }] },
    }, { status: 400 })));
    expect((await tick()).status).toBe(200);
    expect(mock.deferQuota).not.toHaveBeenCalled();
    expect(mock.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });

  it('persists the accepted ID before sending a completion webhook or removing its file', async () => {
    mock.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'job1' }]);
    mock.findUnique.mockResolvedValue({ ...verificationJob, youtubeVideoId: null, tags: [] });
    mock.openMedia.mockResolvedValue({
      size: 1,
      contentType: 'video/mp4',
      open: () => new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1])); controller.close(); } }),
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { headers: { location: 'https://www.googleapis.com/upload/session' } }))
      .mockResolvedValueOnce(Response.json({ id: 'video1' }));
    vi.stubGlobal('fetch', fetcher);

    expect((await tick()).status).toBe(200);
    expect(fetcher.mock.calls.map(call => call[1]?.method)).toEqual(['POST', 'PUT']);
    const transfer = fetcher.mock.calls[1][1];
    expect(new Headers(transfer?.headers).get('authorization')).toBe('Bearer test-token');
    expect(transfer?.redirect).toBe('error');
    expect(mock.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'job1', status: 'UPLOADING' }),
      data: expect.objectContaining({ youtubeVideoId: 'video1', uploadProgress: 100 }),
    }));
    expect(mock.updateMany.mock.lastCall?.[0]?.data?.status).toBeUndefined();
    expect(mock.webhook).not.toHaveBeenCalled();
    expect(mock.removeMedia).not.toHaveBeenCalled();
  });

  it('falls back to GET content-type when HEAD omits it or fails on a remote videoUrl', async () => {
    mock.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'job_remote_ct' }]);
    mock.findUnique.mockResolvedValue({
      ...verificationJob,
      id: 'job_remote_ct',
      consumerRef: null,
      videoUrl: 'https://cdn.example.org/clip.mp4',
      youtubeVideoId: null,
      tags: [],
      retryCount: 0,
    });
    mock.openMedia.mockResolvedValue(null);

    const bytes = new Uint8Array([1, 2, 3, 4]);
    const fetcher = vi.fn<typeof fetch>()
      // 1. Metadata POST
      .mockResolvedValueOnce(new Response(null, { headers: { location: 'https://www.googleapis.com/upload/session-ct' } }))
      // 2. HEAD fails (405 Method Not Allowed)
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      // 3. GET supplies content-type and valid content-length
      .mockResolvedValueOnce(new Response(bytes, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': '4' },
      }))
      // 4. Single PUT to YouTube
      .mockResolvedValueOnce(Response.json({ id: 'yt_remote_ct' }));
    vi.stubGlobal('fetch', fetcher);

    expect((await tick()).status).toBe(200);
    expect(fetcher.mock.calls.map(c => c[1]?.method)).toEqual(['POST', 'HEAD', 'GET', 'PUT']);
    const putHeaders = new Headers(fetcher.mock.calls[3]?.[1]?.headers);
    expect(putHeaders.get('content-type')).toBe('video/mp4');
    expect(putHeaders.get('content-length')).toBe('4');
    expect(mock.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'job_remote_ct', status: 'UPLOADING' }),
      data: expect.objectContaining({ status: 'COMPLETED', youtubeVideoId: 'yt_remote_ct' }),
    }));
  });

  it('treats non-numeric or zero Content-Length as unknown size and uploads chunked without NaN', async () => {
    mock.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'job_remote_nan' }]);
    mock.findUnique.mockResolvedValue({
      ...verificationJob,
      id: 'job_remote_nan',
      consumerRef: null,
      videoUrl: 'https://cdn.example.org/stream.mp4',
      youtubeVideoId: null,
      tags: [],
      retryCount: 0,
    });
    mock.openMedia.mockResolvedValue(null);

    const bodyStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([10, 20, 30, 40]));
        controller.close();
      },
    });
    const fetcher = vi.fn<typeof fetch>()
      // 1. Metadata POST
      .mockResolvedValueOnce(new Response(null, { headers: { location: 'https://www.googleapis.com/upload/session-nan' } }))
      // 2. HEAD returns malformed Content-Length
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'content-length': 'not-a-number' } }))
      // 3. GET returns zero Content-Length
      .mockResolvedValueOnce(new Response(bodyStream, {
        status: 200,
        headers: { 'content-type': 'video/quicktime', 'content-length': '0' },
      }))
      // 4. Chunked PUT to YouTube
      .mockResolvedValueOnce(Response.json({ id: 'yt_remote_nan' }));
    vi.stubGlobal('fetch', fetcher);

    expect((await tick()).status).toBe(200);
    expect(fetcher.mock.calls.map(c => c[1]?.method)).toEqual(['POST', 'HEAD', 'GET', 'PUT']);
    const putHeaders = new Headers(fetcher.mock.calls[3]?.[1]?.headers);
    expect(putHeaders.get('content-type')).toBe('video/quicktime');
    expect(putHeaders.get('content-length')).toBe('4');
    expect(putHeaders.get('content-range')).toBe('bytes 0-3/4');
    expect(putHeaders.get('content-range')).not.toContain('NaN');
    expect(mock.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'job_remote_nan', status: 'UPLOADING' }),
      data: expect.objectContaining({ status: 'COMPLETED', youtubeVideoId: 'yt_remote_nan' }),
    }));
  });
});
