// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };
const m = vi.hoisted(() => ({
  row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), channel: vi.fn(), file: '',
}));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, channel: { findUnique: m.channel }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/bluesky-video', () => ({ videoAspect: async () => ({ width: 1080, height: 1920 }) }));

const { advanceTumblrDelivery, tumblrError } = await import('@/lib/autopost/social/tumblr-delivery');
const { TumblrApiError } = await import('@/lib/autopost/social/tumblr-oauth');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const UUID = 't:0aY0xL2Fi1OFJg4YxpmegQ';
const CHANNEL = 'tumblr:' + UUID;
const CONTEXT = 'owner:tumblr:' + CHANNEL;
const POSTS = `https://api.tumblr.com/v2/blog/${encodeURIComponent(UUID)}/posts`;
const TOKEN = 'https://api.tumblr.com/v2/oauth2/token';
const created = (id = '1234567891234567') => Response.json({ meta: { status: 201, msg: 'Created' }, response: { id } }, { status: 201 });
const refused = (status: number, code?: number) =>
  Response.json({ meta: { status, msg: 'Error' }, errors: code ? [{ title: 'refused', code }] : [] }, { status });
const renewed = (n: number) => Response.json({ access_token: 'at-' + n, refresh_token: 'rt-' + n, expires_in: 2520,
  scope: 'write offline_access', token_type: 'bearer' });

const job = (title = 'Morning routine #shorts', description: string | null = 'Day one\n\nSee you #Tomorrow') =>
  ({ userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description, tags: ['vlog', 'Shorts'] });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'tumblr', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceTumblrDelivery(state, j, save) };
}
let fetcher: ReturnType<typeof vi.fn>;
const calls = (url: string) => (fetcher.mock.calls as [string, RequestInit][]).filter(([u]) => u === url);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_ID', 'consumer-key');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_SECRET', 'consumer-secret');
  const dir = mkdtempSync(join(tmpdir(), 'tumblr-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.row = { id: 'acc', access_token: sealToken('at-0', CONTEXT + ':access'), refresh_token: sealToken('rt-0', CONTEXT + ':refresh'),
    expires_at: Math.floor(Date.now() / 1000) + 2400, scope: 'write offline_access' };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  m.channel.mockResolvedValue({ title: 'Main-Blog' });
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function multipart(init: RequestInit) {
  const text = await (init.body as Blob).text();
  const json = /name="json"\r\nContent-Type: application\/json\r\n\r\n([\s\S]*?)\r\n--/.exec(text)![1];
  return { text, json: JSON.parse(json) };
}

describe('scheduled delivery to Tumblr', () => {
  it('saves the step, then sends one multipart NPF request with the video and the caption', async () => {
    fetcher.mockResolvedValueOnce(created());
    const d = run();
    await d.step();
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '1234567891234567',
      externalUrl: 'https://www.tumblr.com/main-blog/1234567891234567' });

    const [[url, init]] = calls(POSTS);
    expect(url).toBe(POSTS);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer at-0');
    expect(headers['User-Agent']).toBe('TubeForge-AutoPost/1.0');
    const boundary = /^multipart\/form-data; boundary=(\S+)$/.exec(headers['Content-Type'])![1];
    const { text, json } = await multipart(init);
    expect(json).toEqual({
      content: [
        { type: 'video', media: { type: 'video/mp4', identifier: 'video', width: 1080, height: 1920 } },
        { type: 'text', text: 'Morning routine #shorts' },
        { type: 'text', text: 'Day one' },
        { type: 'text', text: 'See you #Tomorrow' },
      ],
      state: 'published',
      tags: 'shorts,Tomorrow,vlog',
    });
    expect(text).toContain(`Content-Disposition: form-data; name="video"; filename="video.mp4"\r\nContent-Type: video/mp4\r\n\r\nvideo-bytes\r\n--${boundary}--\r\n`);
  });

  it('refuses a paragraph over 4096 characters before anything is saved or sent', async () => {
    const d = run();
    await expect(d.step(job('Title', 'x'.repeat(4097)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(d.save).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never resends a request whose answer was lost', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(d.state.stage).toBe('publishing');
    await expect(d.step()).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('treats a 2xx answer without a readable post id as delivered but unknown', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ meta: { status: 201 }, response: {} }, { status: 201 }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ uncertain: true });
    expect(d.state.stage).toBe('publishing');
  });

  it('renews a refused access token once and posts with the new one', async () => {
    fetcher.mockResolvedValueOnce(refused(401)).mockResolvedValueOnce(renewed(1)).mockResolvedValueOnce(created('42'));
    const d = run();
    await d.step();
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '42' });
    expect(d.stages).toEqual(['publishing', 'new', 'publishing', 'published']);
    const posts = calls(POSTS);
    expect(posts.map(([, init]) => (init.headers as Record<string, string>).Authorization)).toEqual(['Bearer at-0', 'Bearer at-1']);
    expect(m.lock).toHaveBeenCalledTimes(1);
    // The rotated refresh token replaces the used one, sealed to this channel.
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('rt-1');
    expect(openToken(m.row!.access_token!, CONTEXT + ':access')).toBe('at-1');
  });

  it('asks for a reconnect after a second 401, with nothing left in flight', async () => {
    fetcher.mockResolvedValueOnce(refused(401)).mockResolvedValueOnce(renewed(1)).mockResolvedValueOnce(refused(401));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth', uncertain: false });
    expect(d.state.stage).toBe('new');
    expect(calls(POSTS)).toHaveLength(2);
  });

  it('asks for a reconnect when Tumblr refuses the refresh token', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 60;
    fetcher.mockResolvedValueOnce(refused(400));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth' });
    expect(calls(POSTS)).toHaveLength(0);
    expect(d.save).not.toHaveBeenCalled();
  });

  it('renews a token that expires soon before the upload starts', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 120;
    fetcher.mockResolvedValueOnce(renewed(5)).mockResolvedValueOnce(created('7'));
    await run().step();
    expect((calls(POSTS)[0][1].headers as Record<string, string>).Authorization).toBe('Bearer at-5');
    expect(calls(TOKEN)).toHaveLength(1);
  });

  it('maps rate limits and daily limits to log-safe failures and starts over', async () => {
    fetcher.mockResolvedValueOnce(refused(429));
    const limited = run();
    await expect(limited.step()).rejects.toMatchObject({ code: 'quota', retryable: true, uncertain: false, providerCode: 'tumblr_rate_limit' });
    expect(limited.state.stage).toBe('new');

    fetcher.mockResolvedValueOnce(refused(403, 8011));
    const daily = run();
    await expect(daily.step()).rejects.toMatchObject({ code: 'rejected', retryable: false, providerCode: 'tumblr_daily_limit' });
    expect(daily.state.stage).toBe('new');
  });

  it('classifies every documented answer', () => {
    const e = (status: number, sub: number | null = null) => tumblrError(new TumblrApiError(status, sub, '/v2/blog/posts'));
    expect(e(403, 8023)).toMatchObject({ code: 'rejected', providerCode: 'tumblr_daily_limit' });
    expect(e(403, 8004)).toMatchObject({ code: 'rejected', providerCode: 'tumblr_daily_limit' });
    expect(e(403, 8010)).toMatchObject({ code: 'quota', retryable: true, providerCode: 'tumblr_video_busy' });
    expect(e(400, 8005)).toMatchObject({ code: 'rejected', retryable: false, uncertain: false, providerCode: 'tumblr_400_8005' });
    expect(e(404)).toMatchObject({ code: 'rejected', providerCode: 'tumblr_404' });
    expect(e(503)).toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(e(500, 8009)).toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(e(500)).toMatchObject({ code: 'network', retryable: false, uncertain: true });
    expect(e(502)).toMatchObject({ uncertain: true });
    expect(new TumblrApiError(403, 8011, '/v2/blog/posts').message).toBe('Tumblr /v2/blog/posts returned HTTP 403 (8011)');
  });

  it('refuses a video over 500 MB and a lost grant before sending', async () => {
    const big = run();
    const { truncateSync } = await import('node:fs');
    truncateSync(m.file, 500 * 1000 * 1000 + 1);
    await expect(big.step()).rejects.toMatchObject({ providerCode: 'tumblr_too_large' });
    writeFileSync(m.file, 'video-bytes');

    m.row = null;
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_SECRET', '');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
