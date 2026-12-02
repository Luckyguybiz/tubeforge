// @vitest-environment node
/** Scheduled delivery to a Mastodon channel on its own server, its limits, statistics and disconnecting it. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadJob } from '@prisma/client';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; id_token: string | null;
  session_state: string | null };
type Reply = { status: number; body: unknown };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), request: vi.fn(),
  apps: { findUnique: vi.fn() }, file: '', jobs: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn() }, channelFind: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 's', AUTH_GOOGLE_ID: 'c', AUTH_GOOGLE_SECRET: 'g' } }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, autopostInstanceApp: m.apps, uploadJob: m.jobs, channel: { findFirst: m.channelFind },
    $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/media')>(), localPathFromUrl: () => m.file,
}));
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(), instanceRequest: m.request,
}));

const { advanceMastodonInstanceDelivery, mastodonCounts, revokeMastodonGrant } = await import('@/lib/autopost/social/mastodon-instance-delivery');
const { prepareSocialPost } = await import('@/lib/autopost/social/new-post');
const { createVideo, editVideo } = await import('@/lib/autopost/service');
const { channelLimits } = await import('@/lib/autopost/social/instance-limits');
const { sealProfile } = await import('@/lib/autopost/social/instance-profile');
const { sealToken } = await import('@/lib/autopost/social/security');

const HOST = 'mastodon.online';
const CHANNEL = `mastodon:113456789012345678@${HOST}`;
const CLIENT_SECRET = 'mastodon-client-secret-0123456789';
const PROFILE = { host: HOST, clientId: 'mst-client-1', textMax: 500, videoBytes: 100_000_000, types: ['video/mp4', 'video/webm'] };
const job = (title = 'Morning routine #shorts', description: string | null = 'Day one\n\nSee you #Tomorrow') =>
  ({ id: 'job-1', userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'mastodon', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; } };
}
function server(routes: Record<string, Reply[]>) {
  m.request.mockImplementation(async (host: string, path: string) => {
    const queue = routes[`${host}${path}`];
    const reply = queue && (queue.length > 1 ? queue.shift()! : queue[0]);
    if (!reply) throw new Error('unexpected request ' + path);
    return { status: reply.status, headers: {}, body: Buffer.from(JSON.stringify(reply.body)) };
  });
}
const json = (status: number, value: unknown): Reply => ({ status, body: value });
const sent = (path: string) => m.request.mock.calls.filter(([, p]) => p === path).map(([, , init]) => init);
const profile = (patch: object = {}) => sealProfile('owner', 'mastodon', CHANNEL, { ...PROFILE, ...patch });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_MASTODON_MOBILE_PUBLIC', '');
  const dir = mkdtempSync(join(tmpdir(), 'mastodon-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.row = { id: 'acc', access_token: sealToken('mst-at', `owner:mastodon:${CHANNEL}:access`), refresh_token: null, expires_at: null,
    session_state: 'mst-client-1', id_token: profile() };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  m.apps.findUnique.mockResolvedValue({ id: 'app-1', network: 'mastodon', host: HOST, clientId: 'mst-client-1',
    clientSecret: sealToken(CLIENT_SECRET, `instance-app:mastodon:${HOST}`), redirectUri: 'https://tubeforge.co/api/v1/auth/mastodon/callback' });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('Mastodon delivery', () => {
  it('uploads the video, waits while the server processes it, then posts a public status with an Idempotency-Key', async () => {
    server({
      [`${HOST}/api/v2/media`]: [json(202, { id: '1100', type: 'video', url: null })],
      [`${HOST}/api/v1/media/1100`]: [json(206, { id: '1100', url: null }), json(200, { id: '1100', url: 'https://files.mastodon.online/v.mp4' })],
      [`${HOST}/api/v1/statuses`]: [json(200, { id: '113500000000000001', url: `https://${HOST}/@anna/113500000000000001` })],
    });
    const d = run();
    const first = await advanceMastodonInstanceDelivery(d.state, job(), d.save);
    expect(first).toMatchObject({ stage: 'processing', providerId: '1100' });
    expect(first.nextCheckAt).toBeTruthy();
    const upload = sent('/api/v2/media')[0];
    expect(upload.headers.Authorization).toBe('Bearer mst-at');
    expect(upload.headers['Content-Type']).toMatch(/^multipart\/form-data; boundary=/);
    const form = await (upload.body as Blob).text();
    expect(form).toContain('name="file"; filename="video.mp4"');
    expect(form).toContain('video-bytes');
    expect(sent('/api/v1/statuses')).toHaveLength(0);

    const waiting = await advanceMastodonInstanceDelivery(d.state, job(), d.save);
    expect(waiting).toMatchObject({ stage: 'processing', providerId: '1100' });
    expect(sent('/api/v1/statuses')).toHaveLength(0);

    const done = await advanceMastodonInstanceDelivery(d.state, job(), d.save);
    expect(done).toMatchObject({ stage: 'published', remoteId: '113500000000000001', externalUrl: `https://${HOST}/@anna/113500000000000001` });
    expect(d.stages).toEqual(['processing', 'processing', 'processing', 'publishing', 'published']);
    const status = sent('/api/v1/statuses')[0];
    expect(status.headers).toMatchObject({ Authorization: 'Bearer mst-at', 'Content-Type': 'application/json', 'Idempotency-Key': 'autopost-job-1' });
    expect(JSON.parse(status.body as string)).toEqual({ status: 'Morning routine #shorts\n\nDay one\n\nSee you #Tomorrow', media_ids: ['1100'],
      visibility: 'public' });
  });

  it('posts at once when the upload is already processed, and keeps a link only to the channel server', async () => {
    server({
      [`${HOST}/api/v2/media`]: [json(200, { id: '1101', url: 'https://files.mastodon.online/v.mp4' })],
      [`${HOST}/api/v1/statuses`]: [json(200, { id: '9', url: 'https://elsewhere.example/@anna/9' })],
    });
    const d = run();
    expect(await advanceMastodonInstanceDelivery(d.state, job(), d.save)).toMatchObject({ stage: 'published', remoteId: '9', externalUrl: null });
    expect(m.request.mock.calls.map(([host]) => host)).toEqual([HOST, HOST]);
  });

  it('checks the server caption, format and size limits before uploading', async () => {
    m.row!.id_token = profile({ textMax: 20 });
    // Flags and emoji with a skin tone count once, as Mastodon counts them: 18 + 2 = 20.
    const fits = job('x'.repeat(16), '\u{1F1F0}\u{1F1FF}\u{1F44D}\u{1F3FD}');
    server({ [`${HOST}/api/v2/media`]: [json(200, { id: '1', url: 'https://x' })], [`${HOST}/api/v1/statuses`]: [json(200, { id: '2' })] });
    await expect(advanceMastodonInstanceDelivery(run().state, fits, vi.fn())).resolves.toMatchObject({ stage: 'published' });
    m.request.mockClear();
    await expect(advanceMastodonInstanceDelivery(run().state, job('x'.repeat(17), '\u{1F1F0}\u{1F1FF}\u{1F44D}\u{1F3FD}'), vi.fn()))
      .rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    m.row!.id_token = profile({ types: ['video/webm'] });
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ providerCode: 'mastodon_video_format' });
    m.row!.id_token = profile({ videoBytes: 5 });
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ providerCode: 'mastodon_video_too_large' });
    expect(m.request).not.toHaveBeenCalled();
  });

  it('maps refusals of the upload by their reason, a token refusal, and the rate limit', async () => {
    for (const [reply, code] of [
      [json(422, { error: 'Validation failed: File file size must be less than 99 MB' }), 'mastodon_video_too_large'],
      [json(422, { error: 'Validation failed: File content type is invalid' }), 'mastodon_video_format'],
      [json(413, {}), 'mastodon_video_too_large'],
      [json(403, { error: 'This action is not allowed' }), 'mastodon_forbidden'],
    ] as const) {
      server({ [`${HOST}/api/v2/media`]: [reply] });
      const d = run();
      await expect(advanceMastodonInstanceDelivery(d.state, job(), d.save)).rejects.toMatchObject({ code: 'rejected', providerCode: code, uncertain: false });
      expect(d.stages).toEqual([]);
    }
    server({ [`${HOST}/api/v2/media`]: [json(429, {})] });
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ code: 'quota', retryable: true });
    // Mastodon tokens have no refresh token: a refused one means a new sign-in.
    server({ [`${HOST}/api/v2/media`]: [json(401, { error: 'The access token is invalid' })] });
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ code: 'auth' });
    server({ [`${HOST}/api/v1/media/7`]: [json(422, { error: 'Processing failed' })] });
    await expect(advanceMastodonInstanceDelivery(run({ stage: 'processing', providerId: '7', nextCheckAt: new Date().toISOString(),
      startedAt: new Date().toISOString() }).state, job(), vi.fn())).rejects.toMatchObject({ providerCode: 'mastodon_video_format' });
  });

  it('never resends a status whose answer was lost, and keeps the media after a definite refusal', async () => {
    server({ [`${HOST}/api/v1/statuses`]: [json(502, {})] });
    const lost = run({ stage: 'processing', providerId: '1100' });
    await expect(advanceMastodonInstanceDelivery(lost.state, job(), lost.save)).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(lost.state.stage).toBe('publishing');
    await expect(advanceMastodonInstanceDelivery(lost.state, job(), lost.save)).rejects.toMatchObject({ uncertain: true });
    expect(sent('/api/v1/statuses')).toHaveLength(1);

    server({ [`${HOST}/api/v1/statuses`]: [json(422, { error: 'Validation failed: Text character limit of 500 exceeded' })] });
    const refused = run({ stage: 'processing', providerId: '1100' });
    await expect(advanceMastodonInstanceDelivery(refused.state, job(), refused.save)).rejects.toMatchObject({ providerCode: 'caption_too_long', uncertain: false });
    expect(refused.state).toMatchObject({ stage: 'processing', providerId: '1100' });
  });

  it('renews an expiring token of a compatible server under the row lock', async () => {
    m.row = { ...m.row!, refresh_token: sealToken('mst-rt', `owner:mastodon:${CHANNEL}:refresh`), expires_at: Math.floor(Date.now() / 1000) + 60 };
    server({
      [`${HOST}/oauth/token`]: [json(200, { access_token: 'mst-at-2', refresh_token: 'mst-rt-2', expires_in: 7_776_000 })],
      [`${HOST}/api/v2/media`]: [json(200, { id: '1', url: 'https://x' })],
      [`${HOST}/api/v1/statuses`]: [json(200, { id: '2' })],
    });
    await advanceMastodonInstanceDelivery(run().state, job(), vi.fn());
    expect(m.lock).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(new URLSearchParams(sent('/oauth/token')[0].body as string))).toMatchObject({ grant_type: 'refresh_token',
      refresh_token: 'mst-rt', client_id: 'mst-client-1', client_secret: CLIENT_SECRET });
    expect(sent('/api/v2/media')[0].headers.Authorization).toBe('Bearer mst-at-2');
    expect(m.row!.access_token).not.toContain('mst-at-2');
  });

  it('stops when the channel names another server or client than its grant, or Mastodon is closed again', async () => {
    m.row!.id_token = sealProfile('owner', 'mastodon', CHANNEL, { ...PROFILE, host: 'evil.example.com' });
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ code: 'auth' });
    m.row!.id_token = profile();
    m.row!.session_state = 'other-client';
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    await expect(advanceMastodonInstanceDelivery(run().state, job(), vi.fn())).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    expect(m.request).not.toHaveBeenCalled();
  });

  it('becomes a public Mastodon delivery when a post is created', async () => {
    await expect(prepareSocialPost('owner', { id: CHANNEL, platform: 'MASTODON' }, { title: 't', description: '', visibility: 'public', durationSec: 10 }))
      .resolves.toEqual({ platform: 'mastodon', stage: 'new' });
    await expect(prepareSocialPost('owner', { id: CHANNEL, platform: 'MASTODON' }, { title: 't', description: '', visibility: 'private', durationSec: 10 }))
      .rejects.toMatchObject({ providerCode: 'public_only' });
  });
});

describe('Mastodon limits when a post is created or edited', () => {
  const edit = (patch: { description: string }) => editVideo(({ id: 'job1', userId: 'owner', channelId: CHANNEL, status: 'QUEUED',
    targetPlatform: 'MASTODON', title: 'Title', description: null }) as unknown as UploadJob, patch);
  beforeEach(() => {
    m.jobs.updateMany.mockResolvedValue({ count: 1 });
    m.jobs.findUniqueOrThrow.mockResolvedValue({ id: 'job1' });
  });

  it('uses the server caption limit in graphemes and names it in caption_too_long', async () => {
    m.row!.id_token = profile({ textMax: 1000 });
    // "Title" + blank line + 993 = 1000; flags count once each.
    await expect(edit({ description: '\u{1F1F0}\u{1F1FF}'.repeat(993) })).resolves.toBeTruthy();
    await expect(edit({ description: 'x'.repeat(994) })).rejects.toMatchObject({ status: 400, code: 'caption_too_long',
      extra: { platform: 'mastodon', max: 1000 } });
    m.findFirst.mockResolvedValue(null);
    await expect(edit({ description: 'x'.repeat(494) })).rejects.toMatchObject({ extra: { platform: 'mastodon', max: 500 } });
  });

  it('refuses a file the server does not take: mastodon_video_too_large and mastodon_video_format', async () => {
    m.channelFind.mockResolvedValue({ id: CHANNEL, userId: 'owner', platform: 'MASTODON' });
    const create = (ext: string, size: number) => createVideo('owner', null, { channelId: CHANNEL, title: 'Title', description: '', fileId: 'f'.repeat(32),
      publishAt: 'auto', visibility: 'public', ext, size } as never);
    await expect(create('mp4', 100_000_001)).rejects.toMatchObject({ status: 400, code: 'mastodon_video_too_large',
      extra: { platform: 'mastodon', maxBytes: 100_000_000 } });
    await expect(create('mov', 10)).rejects.toMatchObject({ status: 400, code: 'mastodon_video_format', extra: { platform: 'mastodon' } });
    expect(await channelLimits('owner', CHANNEL, 'MASTODON')).toEqual({ network: 'mastodon', textMax: 500, fileBytes: 100_000_000,
      graphemes: true, types: ['video/mp4', 'video/webm'] });
  });
});

describe('Mastodon statistics and disconnecting', () => {
  it('reads favourites, replies and followers, skips a deleted post and never views', async () => {
    server({
      [`${HOST}/api/v1/accounts/verify_credentials`]: [json(200, { id: '113456789012345678', followers_count: 42 })],
      [`${HOST}/api/v1/statuses/1`]: [json(200, { id: '1', favourites_count: 5, replies_count: 2, reblogs_count: 1 })],
      [`${HOST}/api/v1/statuses/2`]: [json(404, { error: 'Record not found' })],
    });
    const result = await mastodonCounts('owner', CHANNEL, ['1', '2', '../x']);
    expect(result.followers).toBe(42);
    expect(result.reconnect).toBe(false);
    expect([...result.media]).toEqual([['1', { views: null, likes: 5, comments: 2 }]]);
    expect(m.request.mock.calls.map(([, path]) => path)).not.toContain('/api/v1/statuses/../x');

    server({ [`${HOST}/api/v1/accounts/verify_credentials`]: [json(401, {})] });
    expect((await mastodonCounts('owner', CHANNEL, ['1'])).reconnect).toBe(true);
  });

  it('revokes the token on the channel server with our client there', async () => {
    server({ [`${HOST}/oauth/revoke`]: [json(200, {})] });
    expect(await revokeMastodonGrant('owner', CHANNEL, m.row!)).toBe(true);
    const revoke = sent('/oauth/revoke')[0];
    expect(Object.fromEntries(new URLSearchParams(revoke.body as string))).toEqual({ client_id: 'mst-client-1', client_secret: CLIENT_SECRET, token: 'mst-at' });
    server({ [`${HOST}/oauth/revoke`]: [json(403, {})] });
    expect(await revokeMastodonGrant('owner', CHANNEL, m.row!)).toBe(false);
    m.apps.findUnique.mockResolvedValue(null);
    m.request.mockClear();
    expect(await revokeMastodonGrant('owner', CHANNEL, m.row!)).toBe(false);
    expect(m.request).not.toHaveBeenCalled();
  });
});
