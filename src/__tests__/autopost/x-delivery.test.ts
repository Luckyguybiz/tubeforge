// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), channel: vi.fn(), file: '', info: vi.fn() }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, channel: { findUnique: m.channel }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ info: m.info, warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }));

const { advanceXDelivery, xError, XRetryLater } = await import('@/lib/autopost/social/x-delivery');
const { XApiError } = await import('@/lib/autopost/social/x-post');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const CHANNEL = 'x:1234567890';
const CONTEXT = 'owner:x:' + CHANNEL;
const MEDIA = '1880028106020515840';
const POST = '1445880548472328192';
const SCOPE = 'tweet.read tweet.write users.read media.write offline.access';
const INIT = 'https://api.x.com/2/media/upload/initialize';
const APPEND = `https://api.x.com/2/media/upload/${MEDIA}/append`;
const FINALIZE = `https://api.x.com/2/media/upload/${MEDIA}/finalize`;
const STATUS = `https://api.x.com/2/media/upload?command=STATUS&media_id=${MEDIA}`;
const TWEETS = 'https://api.x.com/2/tweets';
const TOKEN = 'https://api.x.com/2/oauth2/token';

const initialized = () => Response.json({ data: { id: MEDIA, media_key: '13_' + MEDIA, expires_after_secs: 86400 } });
const appended = () => new Response(null, { status: 204 });
const finalized = (processing?: object) => Response.json({ data: { id: MEDIA, size: 11, expires_after_secs: 86400,
  ...(processing ? { processing_info: processing } : {}) } });
const status = (state: string, check = 5) => Response.json({ data: { id: MEDIA, processing_info: { state, check_after_secs: check } } });
const created = () => Response.json({ data: { id: POST, text: 'Morning routine\n\nDay one' } }, { status: 201 });
const problem = (code: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: code, headers });
const renewed = (n: number) => Response.json({ token_type: 'bearer', expires_in: 7200, access_token: 'at-' + n, refresh_token: 'rt-' + n, scope: SCOPE });

const job = (title = 'Morning routine', description: string | null = 'Day one') =>
  ({ id: 'job-1', userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'x', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = JSON.parse(JSON.stringify(next)); stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceXDelivery(state, j, save) };
}
let fetcher: ReturnType<typeof vi.fn>;
const urls = () => (fetcher.mock.calls as [string, RequestInit][]).map(([url]) => url);
const calls = (url: string) => (fetcher.mock.calls as [string, RequestInit][]).filter(([u]) => u === url);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_X_CLIENT_ID', 'client-id');
  vi.stubEnv('AUTOPOST_X_CLIENT_SECRET', 'client-secret');
  const dir = mkdtempSync(join(tmpdir(), 'x-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.row = { id: 'acc', access_token: sealToken('at-0', CONTEXT + ':access'), refresh_token: sealToken('rt-0', CONTEXT + ':refresh'),
    expires_at: Math.floor(Date.now() / 1000) + 7000, scope: SCOPE };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  m.channel.mockResolvedValue({ title: '@tubeforge' });
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('scheduled delivery to X', () => {
  it('uploads, waits check_after_secs before asking for the status, then posts once processing succeeded', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended())
      .mockResolvedValueOnce(finalized({ state: 'pending', check_after_secs: 7 }));
    const d = run();
    const before = Date.now();
    await d.step();
    expect(urls()).toEqual([INIT, APPEND, FINALIZE]);
    expect(d.state).toMatchObject({ stage: 'processing', providerId: MEDIA, mediaReady: false, xCalls: { media: 3, create: 0 } });
    // The worker skips the job until nextCheckAt: no status request before check_after_secs.
    const wait = Date.parse(d.state.nextCheckAt!) - before;
    expect(wait).toBeGreaterThanOrEqual(7000);
    expect(wait).toBeLessThan(9000);

    fetcher.mockResolvedValueOnce(status('in_progress', 12));
    await d.step();
    expect(calls(STATUS)).toHaveLength(1);
    expect(Date.parse(d.state.nextCheckAt!) - Date.now()).toBeGreaterThan(11_000);
    expect(d.state.stage).toBe('processing');

    fetcher.mockResolvedValueOnce(status('succeeded')).mockResolvedValueOnce(created());
    await d.step();
    expect(d.stages.slice(-3)).toEqual(['processing', 'publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: POST, externalUrl: `https://x.com/tubeforge/status/${POST}`,
      xCalls: { media: 5, create: 1, read: 0 } });
    expect(JSON.parse(String(calls(TWEETS)[0][1].body))).toEqual({ text: 'Morning routine\n\nDay one', media: { media_ids: [MEDIA] } });
    // One audit line per step that spent requests.
    expect(m.info).toHaveBeenLastCalledWith('X billable requests', expect.objectContaining({ jobId: 'job-1', media: 1, create: 1,
      deliveryMedia: 5, deliveryCreate: 1, withLink: false }));
    expect(JSON.stringify(m.info.mock.calls)).not.toMatch(/at-0|rt-0/);
  });

  it('posts in the same step when finalize needs no processing', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockResolvedValueOnce(created());
    const d = run();
    await d.step();
    expect(urls()).toEqual([INIT, APPEND, FINALIZE, TWEETS]);
    expect(d.state.stage).toBe('published');
  });

  it('refuses a text over 280 weighted characters before anything is saved or sent', async () => {
    const d = run();
    await expect(d.step(job('T', '日'.repeat(139)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(d.save).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never resends a post whose answer was lost', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(d.state.stage).toBe('publishing');
    await expect(d.step()).rejects.toMatchObject({ uncertain: true });
    expect(calls(TWEETS)).toHaveLength(1);
    // A 5xx on the post may hide a published post too.
    fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const busy = run({ stage: 'processing', providerId: MEDIA, mediaReady: true, mediaExpiresAt: new Date(Date.now() + 3600_000).toISOString() });
    await expect(busy.step()).rejects.toMatchObject({ uncertain: true });
    expect(busy.state.stage).toBe('publishing');
  });

  it('keeps the uploaded media after a definite refusal, so the next attempt only posts', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockResolvedValueOnce(problem(403, { title: 'Forbidden', detail: 'You are not allowed to create a Tweet with duplicate content.' }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'rejected', uncertain: false, providerCode: 'x_duplicate' });
    expect(d.state).toMatchObject({ stage: 'processing', providerId: MEDIA, mediaReady: true });

    fetcher.mockResolvedValueOnce(created());
    await d.step();
    expect(d.state.stage).toBe('published');
    expect(calls(INIT)).toHaveLength(1);
    expect(calls(STATUS)).toHaveLength(0);
  });

  it('uploads again when the media id has expired', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockResolvedValueOnce(created());
    const d = run({ stage: 'processing', providerId: '1', mediaReady: true, mediaExpiresAt: new Date(Date.now() + 60_000).toISOString() });
    await d.step();
    expect(urls()).toEqual([INIT, APPEND, FINALIZE, TWEETS]);
  });

  it('renews a refused access token once, stores the rotated pair and sends the post again', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(renewed(1)).mockResolvedValueOnce(created());
    const d = run();
    await d.step();
    expect(d.state.stage).toBe('published');
    expect(calls(TWEETS).map(([, init]) => (init.headers as Record<string, string>).Authorization)).toEqual(['Bearer at-0', 'Bearer at-1']);
    expect(m.lock).toHaveBeenCalledTimes(1);
    const [, refresh] = calls(TOKEN)[0];
    expect(refresh.headers).toMatchObject({ Authorization: 'Basic ' + Buffer.from('client-id:client-secret').toString('base64') });
    expect(Object.fromEntries(new URLSearchParams(String(refresh.body)))).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-0' });
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('rt-1');
    expect(openToken(m.row!.access_token!, CONTEXT + ':access')).toBe('at-1');
  });

  it('renews ahead of expiry under the row lock', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 600;
    fetcher.mockResolvedValueOnce(renewed(2)).mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended())
      .mockResolvedValueOnce(finalized()).mockResolvedValueOnce(created());
    await run().step();
    expect(urls()[0]).toBe(TOKEN);
    expect(m.lock).toHaveBeenCalledTimes(1);
    expect((calls(INIT)[0][1].headers as Record<string, string>).Authorization).toBe('Bearer at-2');
  });

  it('asks for a reconnect after a second 401 or a refused refresh token', async () => {
    fetcher.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(renewed(1))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth', uncertain: false });
    expect(d.save).not.toHaveBeenCalled();

    m.row!.expires_at = Math.floor(Date.now() / 1000) + 60;
    fetcher.mockResolvedValueOnce(Response.json({ error: 'invalid_request' }, { status: 400 }));
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
  });

  it('reports exhausted credits without marking the channel broken', async () => {
    fetcher.mockResolvedValueOnce(problem(402, { title: 'CreditsDepleted', detail: 'Your enrolled account does not have any credits' }));
    const error = await run().step().catch(e => e);
    expect(error).toMatchObject({ code: 'quota', retryable: false, uncertain: false, providerCode: 'x_credits_exhausted' });
    expect(error.code).not.toBe('auth');

    fetcher.mockResolvedValueOnce(initialized()).mockResolvedValueOnce(appended()).mockResolvedValueOnce(finalized())
      .mockResolvedValueOnce(problem(403, { title: 'Client Forbidden', reason: 'client-not-enrolled', type: 'https://api.x.com/2/problems/client-forbidden' }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'quota', providerCode: 'x_credits_exhausted' });
    // Refused before posting: the media is kept for a retry after the credits are topped up.
    expect(d.state).toMatchObject({ stage: 'processing', mediaReady: true });
  });

  it('retries a rate limit after x-rate-limit-reset', async () => {
    const reset = Math.floor(Date.now() / 1000) + 900;
    fetcher.mockResolvedValueOnce(problem(429, { title: 'Too Many Requests' }, { 'x-rate-limit-reset': String(reset) }));
    const error = await run().step().catch(e => e);
    expect(error).toBeInstanceOf(XRetryLater);
    expect(error).toMatchObject({ code: 'quota', retryable: true, uncertain: false, providerCode: 'x_rate_limit', retryAt: reset * 1000 });
  });

  it('starts over when X cannot process the file', async () => {
    fetcher.mockResolvedValueOnce(status('failed'));
    const d = run({ stage: 'processing', providerId: MEDIA, mediaReady: false, mediaExpiresAt: new Date(Date.now() + 3600_000).toISOString() });
    await expect(d.step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'x_media_failed' });
    expect(d.state.stage).toBe('new');
    expect(calls(TWEETS)).toHaveLength(0);
  });

  it('retries an upload that failed on the network: no post was sent', async () => {
    fetcher.mockResolvedValueOnce(initialized()).mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(d.state.stage).toBe('new');
  });

  it('maps each phase', () => {
    const e = (status: number, refusal: ConstructorParameters<typeof XApiError>[1] = null) => new XApiError(status, refusal, '/2/tweets');
    expect(xError(e(401), 'create')).toMatchObject({ code: 'auth' });
    expect(xError(e(400), 'create')).toMatchObject({ code: 'rejected', providerCode: 'x_400', uncertain: false });
    expect(xError(e(403, 'video_too_long'), 'create')).toMatchObject({ code: 'rejected', providerCode: 'x_video_too_long' });
    expect(xError(e(500), 'create')).toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(xError(e(500), 'upload')).toMatchObject({ code: 'network', retryable: true, uncertain: false });
    // A 2xx answer without a post id may hide a published post.
    expect(xError(e(201), 'create')).toMatchObject({ uncertain: true });
  });

  it('refuses a lost grant or a closed network before sending', async () => {
    m.row = null;
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    m.row = { id: 'acc', access_token: 'soc1.x', refresh_token: 'soc1.y', expires_at: 0, scope: 'tweet.read users.read offline.access' };
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_X_CLIENT_ID', '');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
