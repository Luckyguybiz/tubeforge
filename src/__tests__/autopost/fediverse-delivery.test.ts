// @vitest-environment node
/** Scheduled delivery to Misskey, Pixelfed and WordPress.com: request shapes, saved steps and error mapping. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; id_token: string | null;
  session_state: string | null };
type Reply = { status: number; body: unknown };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), request: vi.fn(),
  apps: { findUnique: vi.fn() }, file: '' }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, autopostInstanceApp: m.apps, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(), instanceRequest: m.request,
}));

const { advanceMisskeyDelivery, misskeyError } = await import('@/lib/autopost/social/misskey-delivery');
const { advancePixelfedDelivery } = await import('@/lib/autopost/social/pixelfed-delivery');
const { advanceWordpressDelivery } = await import('@/lib/autopost/social/wordpress-delivery');
const { InstanceHttpError } = await import('@/lib/autopost/social/instance-net');
const { sealProfile } = await import('@/lib/autopost/social/instance-profile');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const job = (channelId: string, title = 'Morning routine #shorts', description: string | null = 'Day one\n\nSee you #Tomorrow') =>
  ({ id: 'job-1', userId: 'owner', channelId, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(platform: Delivery['platform'], initial: Partial<Delivery> = {}) {
  let state = { platform, stage: 'new', ...initial } as Delivery;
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
const sent = (path: string) => m.request.mock.calls.filter(([, p]) => p === path).map(([, , init]) => init);
const blobText = async (body: unknown) => (body instanceof Blob ? body.text() : String(body));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  const dir = mkdtempSync(join(tmpdir(), 'fedi-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Misskey delivery', () => {
  const CHANNEL = 'misskey:9abc1234de@misskey.io';
  beforeEach(() => {
    m.row = { id: 'acc', access_token: sealToken('mk-token', `owner:misskey:${CHANNEL}:access`), refresh_token: null, expires_at: null,
      session_state: 'misskey.io', id_token: sealProfile('owner', 'misskey', CHANNEL, { host: 'misskey.io', textMax: 3000, fileBytes: 31_457_280, types: ['video/*'] }) };
  });

  it('uploads to the drive (fields first), saves the file id, then posts a public note with it', async () => {
    server({
      'misskey.io/api/drive/files/create': [{ status: 200, body: { id: 'file9xyz', type: 'video/mp4' } }],
      'misskey.io/api/notes/create': [{ status: 200, body: { createdNote: { id: 'note8abc', visibility: 'public' } } }],
    });
    const r = run('misskey');
    const done = await advanceMisskeyDelivery(r.state, job(CHANNEL), r.save);
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    expect(done).toMatchObject({ remoteId: 'note8abc', externalUrl: 'https://misskey.io/notes/note8abc', providerId: 'file9xyz' });
    const [upload] = sent('/api/drive/files/create');
    expect(upload.headers.Authorization).toBe('Bearer mk-token');
    expect(upload.headers['Content-Type']).toMatch(/^multipart\/form-data; boundary=/);
    const form = await blobText(upload.body);
    expect(form.indexOf('name="name"')).toBeLessThan(form.indexOf('name="file"; filename="video.mp4"'));
    expect(form).toContain('video-bytes');
    const [note] = sent('/api/notes/create');
    expect(JSON.parse(String(note.body))).toEqual({ text: 'Morning routine #shorts\n\nDay one\n\nSee you #Tomorrow', fileIds: ['file9xyz'], visibility: 'public' });
  });

  it('checks the server limits before uploading', async () => {
    const r = run('misskey');
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL, 'x', 'y'.repeat(3000)), r.save)).rejects.toMatchObject({ providerCode: 'caption_too_long' });
    m.row!.id_token = sealProfile('owner', 'misskey', CHANNEL, { host: 'misskey.io', textMax: 3000, fileBytes: 5, types: null });
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'misskey_too_large' });
    m.row!.id_token = sealProfile('owner', 'misskey', CHANNEL, { host: 'misskey.io', textMax: 3000, fileBytes: null, types: ['image/*'] });
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'misskey_file_type' });
    expect(m.request).not.toHaveBeenCalled();
  });

  it('maps refusals: drive full, token, rate limit; a lost note answer is never resent', async () => {
    server({ 'misskey.io/api/drive/files/create': [{ status: 400, body: { error: { code: 'NO_FREE_SPACE', message: 'x' } } }] });
    let r = run('misskey');
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'rejected', providerCode: 'misskey_drive_full' });
    expect(misskeyError(new InstanceHttpError('Misskey', 'i', 401, 'AUTHENTICATION_FAILED'), false).code).toBe('auth');
    expect(misskeyError(new InstanceHttpError('Misskey', 'i', 429, 'RATE_LIMIT_EXCEEDED'), true)).toMatchObject({ code: 'quota', retryable: true });
    expect(misskeyError(new InstanceHttpError('Misskey', 'i', 403, 'PERMISSION_DENIED'), true).code).toBe('auth');

    server({ 'misskey.io/api/notes/create': [{ status: 502, body: {} }] });
    r = run('misskey', { stage: 'processing', providerId: 'file9xyz' });
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(r.state.stage).toBe('publishing');
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true });
    expect(sent('/api/notes/create')).toHaveLength(1);

    // A definite refusal keeps the upload; a file gone from the drive is uploaded again.
    server({ 'misskey.io/api/notes/create': [{ status: 400, body: { error: { code: 'NO_SUCH_FILE' } } }] });
    r = run('misskey', { stage: 'processing', providerId: 'file9xyz' });
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'network', retryable: true });
    expect(r.state).toMatchObject({ stage: 'new' });
    expect(r.state.providerId).toBeUndefined();
  });

  it('stops when the channel row names another server than its id', async () => {
    m.row!.session_state = 'evil.example.com';
    const r = run('misskey');
    await expect(advanceMisskeyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'auth' });
    expect(m.request).not.toHaveBeenCalled();
  });
});

describe('Pixelfed delivery', () => {
  const CHANNEL = 'pixelfed:700123@pixelfed.social';
  const CONTEXT = `owner:pixelfed:${CHANNEL}`;
  beforeEach(() => {
    m.row = { id: 'acc', access_token: sealToken('pf-at', CONTEXT + ':access'), refresh_token: sealToken('pf-rt', CONTEXT + ':refresh'),
      expires_at: Math.floor(Date.now() / 1000) + 300 * 86_400, session_state: '77',
      id_token: sealProfile('owner', 'pixelfed', CHANNEL, { host: 'pixelfed.social', clientId: '77', textMax: 2000, videoBytes: 15_360_000, types: ['video/mp4'] }) };
    m.apps.findUnique.mockResolvedValue({ id: 'app-1', network: 'pixelfed', host: 'pixelfed.social', clientId: '77',
      clientSecret: sealToken('client-secret-1234567890', 'instance-app:pixelfed:pixelfed.social'), redirectUri: 'x' });
  });

  it('uploads the media, then posts a public status with media_ids and an Idempotency-Key', async () => {
    server({
      'pixelfed.social/api/v1/media': [{ status: 200, body: { id: '9001', type: 'video', url: 'https://pixelfed.social/storage/m/v.mp4' } }],
      'pixelfed.social/api/v1/statuses': [{ status: 200, body: { id: '9100', url: 'https://pixelfed.social/p/tubeforge/9100', visibility: 'public' } }],
    });
    const r = run('pixelfed');
    const done = await advancePixelfedDelivery(r.state, job(CHANNEL), r.save);
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    expect(done).toMatchObject({ remoteId: '9100', externalUrl: 'https://pixelfed.social/p/tubeforge/9100' });
    const [upload] = sent('/api/v1/media');
    expect(upload.headers.Authorization).toBe('Bearer pf-at');
    expect(await blobText(upload.body)).toContain('name="file"; filename="video.mp4"\r\nContent-Type: video/mp4');
    const [status] = sent('/api/v1/statuses');
    expect(status.headers['Idempotency-Key']).toBe('autopost-job-1');
    expect(JSON.parse(String(status.body))).toEqual({ status: 'Morning routine #shorts\n\nDay one\n\nSee you #Tomorrow', media_ids: ['9001'], visibility: 'public' });
  });

  it('waits for a file without a URL yet, and keeps a link only to the channel server', async () => {
    server({ 'pixelfed.social/api/v1/media': [{ status: 200, body: { id: '9001', url: null } }] });
    const r = run('pixelfed');
    await advancePixelfedDelivery(r.state, job(CHANNEL), r.save);
    expect(r.state).toMatchObject({ stage: 'processing', providerId: '9001', nextCheckAt: expect.any(String) });
    server({
      'pixelfed.social/api/v1/media/9001': [{ status: 200, body: { id: '9001', url: 'https://pixelfed.social/v.mp4' } }],
      'pixelfed.social/api/v1/statuses': [{ status: 200, body: { id: '9100', url: 'https://evil.example/p/9100' } }],
    });
    const done = await advancePixelfedDelivery(r.state, job(CHANNEL), r.save);
    expect(done).toMatchObject({ stage: 'published', remoteId: '9100', externalUrl: null });
  });

  it('checks the server caption and size limits, and renews the token once after a 401', async () => {
    let r = run('pixelfed');
    await expect(advancePixelfedDelivery(r.state, job(CHANNEL, 't', 'x'.repeat(2000)), r.save)).rejects.toMatchObject({ providerCode: 'caption_too_long' });
    server({
      'pixelfed.social/api/v1/media': [{ status: 401, body: {} }, { status: 200, body: { id: '9001', url: 'https://pixelfed.social/v.mp4' } }],
      'pixelfed.social/oauth/token': [{ status: 200, body: { access_token: 'pf-at-2', refresh_token: 'pf-rt-2', expires_in: 31_536_000 } }],
      'pixelfed.social/api/v1/statuses': [{ status: 200, body: { id: '9100' } }],
    });
    r = run('pixelfed');
    await advancePixelfedDelivery(r.state, job(CHANNEL), r.save);
    expect(sent('/api/v1/media').map(i => i.headers.Authorization)).toEqual(['Bearer pf-at', 'Bearer pf-at-2']);
    expect(Object.fromEntries(new URLSearchParams(String(sent('/oauth/token')[0].body))))
      .toMatchObject({ grant_type: 'refresh_token', refresh_token: 'pf-rt', client_id: '77', client_secret: 'client-secret-1234567890' });
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('pf-rt-2');
  });

  it('maps a lost status answer as uncertain and a refusal as definite', async () => {
    server({ 'pixelfed.social/api/v1/statuses': [{ status: 500, body: {} }] });
    let r = run('pixelfed', { stage: 'processing', providerId: '9001' });
    await expect(advancePixelfedDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true });
    server({ 'pixelfed.social/api/v1/statuses': [{ status: 429, body: {} }] });
    r = run('pixelfed', { stage: 'processing', providerId: '9001' });
    await expect(advancePixelfedDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'quota', retryable: true });
    expect(r.state.stage).toBe('processing');
  });
});

describe('WordPress.com delivery', () => {
  const CHANNEL = 'wordpress:123456789';
  const MEDIA = 'https://public-api.wordpress.com/rest/v1.1/sites/123456789/media/new';
  const POSTS = 'https://public-api.wordpress.com/rest/v1.1/sites/123456789/posts/new';
  let fetcher: ReturnType<typeof vi.fn>;
  const calls = (url: string) => (fetcher.mock.calls as [string, RequestInit][]).filter(([u]) => u === url);
  beforeEach(() => {
    vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_ID', '98765');
    vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_SECRET', 'wp-secret');
    m.row = { id: 'acc', access_token: sealToken('wp-at', `owner:wordpress:${CHANNEL}:access`), refresh_token: null, expires_at: null,
      session_state: '98765', id_token: sealProfile('owner', 'wordpress', CHANNEL, { blogId: '123456789', extensions: null, maxBytes: null }) };
    fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
  });

  it('uploads the video, then publishes a post with the title, the embed and the description', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ media: [{ ID: 55, URL: 'https://dailyclips.files.wordpress.com/2026/12/video.mp4', videopress_guid: 'AbCd1234' }] }))
      .mockResolvedValueOnce(Response.json({ ID: 77, URL: 'https://dailyclips.wordpress.com/2026/12/03/morning/', status: 'publish' }));
    const r = run('wordpress');
    const done = await advanceWordpressDelivery(r.state, job(CHANNEL, 'Tips & <tricks>', 'Line one\nline two\n\n#Tomorrow'), r.save);
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    expect(done).toMatchObject({ remoteId: '77', externalUrl: 'https://dailyclips.wordpress.com/2026/12/03/morning/', providerId: '55' });
    const [, upload] = calls(MEDIA)[0];
    expect((upload.headers as Record<string, string>).Authorization).toBe('Bearer wp-at');
    const form = await (upload.body as Blob).text();
    expect(form).toContain('name="media[]"; filename="video.mp4"');
    expect(form).toContain('name="attrs[0][title]"\r\n\r\nTips & <tricks>');
    const params = Object.fromEntries(new URLSearchParams(String(calls(POSTS)[0][1].body)));
    expect(params).toEqual({ title: 'Tips &#38; &#60;tricks&#62;', status: 'publish', format: 'video', tags: 'Tomorrow',
      content: '[videopress AbCd1234]\n\n<p>Line one<br>line two</p>\n\n<p>#Tomorrow</p>' });
  });

  it('fails with wordpress_video_plan_required when the plan refuses video, in either form', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ media: [], errors: [{ file: 'video.mp4', error: 'upload_error',
      message: 'You need to upgrade to a paid plan to upload videos.' }] }));
    let r = run('wordpress');
    await expect(advanceWordpressDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'rejected', providerCode: 'wordpress_video_plan_required' });
    fetcher.mockResolvedValueOnce(Response.json({ error: 'upload_error', message: 'Sorry, this file type is not permitted for security reasons.' }, { status: 400 }));
    r = run('wordpress');
    await expect(advanceWordpressDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'wordpress_video_plan_required' });
    // A site that lists its file types without mp4 is refused before any upload.
    m.row!.id_token = sealProfile('owner', 'wordpress', CHANNEL, { blogId: '123456789', extensions: ['jpg', 'png'], maxBytes: null });
    fetcher.mockClear();
    await expect(advanceWordpressDelivery(run('wordpress').state, job(CHANNEL), vi.fn())).rejects.toMatchObject({ providerCode: 'wordpress_video_plan_required' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(calls(POSTS)).toHaveLength(0);
  });

  it('asks for a reconnect on 401, and never resends a post whose answer was lost', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ error: 'invalid_token', message: 'The OAuth2 token is invalid.' }, { status: 401 }));
    let r = run('wordpress');
    await expect(advanceWordpressDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'auth' });
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    r = run('wordpress', { stage: 'processing', providerId: '55', embed: '[videopress AbCd1234]' });
    await expect(advanceWordpressDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    await expect(advanceWordpressDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true });
    expect(calls(POSTS)).toHaveLength(1);
  });

  it('stops without the client keys', async () => {
    vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_ID', '');
    await expect(advanceWordpressDelivery(run('wordpress').state, job(CHANNEL), vi.fn())).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
  });
});
