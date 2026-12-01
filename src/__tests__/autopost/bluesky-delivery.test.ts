// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

const m = vi.hoisted(() => ({
  access: vi.fn(), assertCurrent: vi.fn(), limits: vi.fn(), upload: vi.fn(), job: vi.fn(), create: vi.fn(), find: vi.fn(), aspect: vi.fn(),
  file: '',
}));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/bluesky-session', () => ({ blueskyAccess: m.access }));
vi.mock('@/lib/autopost/social/bluesky-video', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/bluesky-video')>(),
  checkUploadLimits: m.limits, uploadVideo: m.upload, videoJob: m.job, createPost: m.create, findPost: m.find, videoAspect: m.aspect,
}));

const { advanceBlueskyDelivery } = await import('@/lib/autopost/social/bluesky-delivery');
const { AtprotoHttpError } = await import('@/lib/autopost/social/atproto-net');

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const blob = { $type: 'blob' as const, ref: { $link: 'bafkreiexamplevideocid0000000000000000' }, mimeType: 'video/mp4', size: 11 };
const job = (title = 'Morning routine #shorts', description: string | null = 'Day one') =>
  ({ userId: 'owner', channelId: 'bluesky:' + DID, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'bluesky', stage: 'new', ...initial } as Delivery;
  const saved: Delivery[] = [];
  const save = vi.fn(async (next: Delivery) => { state = JSON.parse(JSON.stringify(next)); saved.push(state); });
  return { saved, save, get state() { return state; }, step: (j = job()) => advanceBlueskyDelivery(state, j, save) };
}

beforeEach(() => {
  vi.clearAllMocks();
  const dir = mkdtempSync(join(tmpdir(), 'bsky-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.access.mockResolvedValue({ did: DID, accessToken: 'at', session: { pds: 'https://pds.example.com' }, assertCurrent: m.assertCurrent });
  m.assertCurrent.mockResolvedValue(undefined);
  m.limits.mockResolvedValue(undefined);
  m.aspect.mockResolvedValue({ width: 1080, height: 1920 });
});

describe('scheduled delivery to Bluesky', () => {
  it('checks the daily limit, saves the step, then uploads to the video service', async () => {
    m.upload.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_CREATED' });
    const d = run();
    await d.step();
    expect(m.limits).toHaveBeenCalledWith(expect.anything(), 11);
    expect(d.saved.map(s => s.stage)).toEqual(['initializing', 'processing']);
    expect(d.saved[0]).toMatchObject({ aspectRatio: { width: 1080, height: 1920 } });
    expect(d.state).toMatchObject({ stage: 'processing', providerId: 'job-1' });
    expect(m.upload.mock.calls[0][2]).toBe('mp4');
  });

  it('refuses a caption over 300 graphemes before anything is sent', async () => {
    const d = run();
    await expect(d.step(job('x'.repeat(290), 'y'.repeat(20)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(m.limits).not.toHaveBeenCalled();
    expect(d.saved).toHaveLength(0);
  });

  it('counts an emoji with a skin tone as one character', async () => {
    m.upload.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_CREATED' });
    await run().step(job('👍🏽'.repeat(300), null));
    expect(m.upload).toHaveBeenCalled();
  });

  it('stops when Bluesky has no uploads left today, without starting the upload', async () => {
    const { SocialApiError } = await import('@/lib/autopost/social/api');
    m.limits.mockRejectedValue(new SocialApiError('rejected', false, false, 'bluesky_daily_limit'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ providerCode: 'bluesky_daily_limit', retryable: false });
    expect(d.saved).toHaveLength(0);
    expect(m.upload).not.toHaveBeenCalled();
  });

  it('a failed upload starts over, because nothing is public yet', async () => {
    m.upload.mockRejectedValue(new Error('socket hang up'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(d.state.stage).toBe('new');
  });

  it('waits while the video is processed and reports a failed job', async () => {
    m.job.mockResolvedValueOnce({ jobId: 'job-1', state: 'JOB_STATE_ENCODING' });
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString() });
    await d.step();
    expect(d.state.stage).toBe('processing');
    expect(Date.parse(d.state.nextCheckAt!)).toBeGreaterThan(Date.now());
    expect(m.create).not.toHaveBeenCalled();
    m.job.mockResolvedValueOnce({ jobId: 'job-1', state: 'JOB_STATE_FAILED', failureCode: 'encoding_failure' });
    await expect(d.step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'bluesky_encoding_failure' });
  });

  it('saves the post key before creating the post, then publishes under that key', async () => {
    m.job.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_COMPLETED', blob });
    m.create.mockImplementation(async (_a: unknown, key: string) => ({ uri: `at://${DID}/app.bsky.feed.post/${key}`, cid: 'c' }));
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString(), aspectRatio: { width: 9, height: 16 } });
    await d.step();
    const publishing = d.saved.find(s => s.stage === 'publishing')!;
    expect(publishing).toMatchObject({ media: blob, recordKey: expect.stringMatching(/^[234567a-z]{13}$/) });
    expect(m.assertCurrent).toHaveBeenCalled();
    const [, key, record] = m.create.mock.calls[0];
    expect(key).toBe(publishing.recordKey);
    expect(record).toMatchObject({ $type: 'app.bsky.feed.post', text: 'Morning routine #shorts\n\nDay one',
      embed: { $type: 'app.bsky.embed.video', video: blob, aspectRatio: { width: 9, height: 16 } },
      facets: [{ index: { byteStart: 16, byteEnd: 23 }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'shorts' }] }] });
    expect(d.state).toMatchObject({ stage: 'published', remoteId: `at://${DID}/app.bsky.feed.post/${key}`,
      externalUrl: `https://bsky.app/profile/${DID}/post/${key}` });
  });

  it('never resends a post whose answer was lost: it looks the saved key up instead', async () => {
    m.job.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_COMPLETED', blob });
    m.create.mockRejectedValue(new Error('socket hang up'));
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString() });
    await expect(d.step()).rejects.toMatchObject({ code: 'network', retryable: false, uncertain: true });
    expect(d.state.stage).toBe('publishing');
    const key = d.state.recordKey!;

    m.find.mockResolvedValueOnce(null);
    await expect(d.step()).rejects.toMatchObject({ providerCode: 'unknown_delivery', uncertain: true });
    expect(m.find).toHaveBeenCalledWith('https://pds.example.com', DID, key);

    m.find.mockResolvedValueOnce({ uri: `at://${DID}/app.bsky.feed.post/${key}`, value: { embed: { video: blob } } });
    await d.step();
    expect(m.create).toHaveBeenCalledTimes(1);
    expect(d.state).toMatchObject({ stage: 'published', externalUrl: `https://bsky.app/profile/${DID}/post/${key}` });
  });

  it('a post found under the key with another video is not taken as ours', async () => {
    m.find.mockResolvedValue({ uri: 'at://x', value: { embed: { video: { ...blob, ref: { $link: 'bafkreiothervideo000000000000000000' } } } } });
    const d = run({ stage: 'publishing', providerId: 'job-1', media: blob, recordKey: '3abcdefghijkl' });
    await expect(d.step()).rejects.toMatchObject({ providerCode: 'unknown_delivery' });
  });

  it('a definite refusal of the post starts over and may be retried by the owner', async () => {
    m.job.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_COMPLETED', blob });
    m.create.mockRejectedValue(new AtprotoHttpError(400, 'InvalidRecord', 'createRecord'));
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString() });
    await expect(d.step()).rejects.toMatchObject({ code: 'rejected', uncertain: false, providerCode: 'bluesky_InvalidRecord' });
    expect(d.state).toEqual(expect.objectContaining({ stage: 'new' }));
    expect(d.state.providerId).toBeUndefined();
    expect(d.state.recordKey).toBeUndefined();
  });

  it('a rate limited post keeps the processed video for the next attempt', async () => {
    m.job.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_COMPLETED', blob });
    m.create.mockRejectedValue(new AtprotoHttpError(429, 'RateLimitExceeded', 'createRecord'));
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString() });
    await expect(d.step()).rejects.toMatchObject({ code: 'quota', retryable: true, uncertain: false });
    expect(d.state).toMatchObject({ stage: 'processing', providerId: 'job-1', media: blob });
    expect(d.state.recordKey).toBeUndefined();
  });

  it('does not post on a session replaced while the video was processed', async () => {
    const { SocialApiError } = await import('@/lib/autopost/social/api');
    m.job.mockResolvedValue({ jobId: 'job-1', state: 'JOB_STATE_COMPLETED', blob });
    m.assertCurrent.mockRejectedValue(new SocialApiError('auth'));
    const d = run({ stage: 'processing', providerId: 'job-1', startedAt: new Date().toISOString() });
    await expect(d.step()).rejects.toMatchObject({ code: 'auth' });
    expect(m.create).not.toHaveBeenCalled();
    expect(d.state.stage).toBe('processing');
  });
});
