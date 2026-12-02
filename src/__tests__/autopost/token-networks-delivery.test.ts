// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';
import type { GhostSend } from '@/lib/autopost/social/ghost-api';

const m = vi.hoisted(() => ({ findFirst: vi.fn(), file: '', row: null as { access_token: string | null } | null }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.findFirst } } }));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file, probeVideoSeconds: async () => 42.4, publicThumbnail: async () => null }));

const viber = await import('@/lib/autopost/social/viber-delivery');
const line = await import('@/lib/autopost/social/line-delivery');
const ghost = await import('@/lib/autopost/social/ghost-delivery');
const { tokenFileProblem, tokenTextProblem } = await import('@/lib/autopost/social/token-limits');
const { SocialApiError } = await import('@/lib/autopost/social/api');
const { ViberApiError } = await import('@/lib/autopost/social/viber-api');
const { GhostApiError } = await import('@/lib/autopost/social/ghost-api');

const VIDEO_URL = 'https://tubeforge.co/api/v1/mobile/media/owner/' + 'f'.repeat(32) + '.mp4?s=sig';
const THUMB = { url: 'https://tubeforge.co/api/v1/mobile/media/owner/' + 'f'.repeat(32) + '.jpg?s=sig2', path: '', size: 20_000 };
const job = (channelId: string, extra: object = {}) =>
  ({ userId: 'owner', channelId, videoUrl: VIDEO_URL, title: 'Morning routine', description: 'Day one', ...extra });
function run(platform: Delivery['platform'], initial: Partial<Delivery> = {}) {
  let state = { platform, stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = JSON.parse(JSON.stringify(next)); stages.push(next.stage); });
  return { stages, save, get state() { return state; }, set state(value: Delivery) { state = value; } };
}
let fetcher: Mock<typeof fetch>;
let dir: string;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  dir = mkdtempSync(join(tmpdir(), 'token-nets-'));
  m.file = join(dir, 'f.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  fetcher = vi.fn<typeof fetch>();
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('limits checked when a post is created', () => {
  it('knows each network\'s format, size, length and caption rules', () => {
    expect(tokenFileProblem('VIBER', 'mov', 1, 1)?.code).toBe('video_format');
    expect(tokenFileProblem('VIBER', 'mp4', 50_000_001, 10)?.code).toBe('viber_video_too_large');
    expect(tokenFileProblem('VIBER', 'mp4', 50_000_000, 181)?.code).toBe('video_duration');
    expect(tokenFileProblem('VIBER', 'mp4', 50_000_000, 180)).toBeNull();
    expect(tokenFileProblem('LINE', 'webm', 1, 1)?.code).toBe('video_format');
    expect(tokenFileProblem('LINE', 'mp4', 200_000_001, null)?.code).toBe('line_video_too_large');
    expect(tokenFileProblem('LINE', 'mp4', 200_000_000, 3600)).toBeNull();
    expect(tokenFileProblem('GHOST', 'mov', 1, 1)?.code).toBe('video_format');
    expect(tokenFileProblem('GHOST', 'webm', 3e9, 1)).toBeNull();
    expect(tokenFileProblem('DISCORD', 'mov', 1, 1)).toBeNull();
    // LINE counts UTF-16 units: 2499 emoji + "\n\n" + 1 letter is 5001 units.
    expect(tokenTextProblem('LINE', 'a', '😀'.repeat(2499))).toMatchObject({ code: 'caption_too_long', extra: { platform: 'line', max: 5000 } });
    expect(tokenTextProblem('LINE', 'a', '😀'.repeat(2498) + 'b')).toBeNull();
    // 'a' + blank line + 6998 letters is 7001 characters.
    expect(tokenTextProblem('VIBER', 'a', 'b'.repeat(6998))).toMatchObject({ extra: { platform: 'viber', max: 7000 } });
    expect(tokenTextProblem('VIBER', 'a', 'b'.repeat(6997))).toBeNull();
  });
});

describe('Viber channel delivery', () => {
  const TOKEN = '4453b6ac12345678-e02c5f12174805f9-daec9cbb5448c51f';
  const CHANNEL = 'viber:75346594275468546724';
  const account = (members = [{ id: 'superBBBB=', role: 'superadmin' }]) =>
    new Response(JSON.stringify({ status: 0, Id: 'pa:75346594275468546724', chat_hostname: 'Clips', members }));
  const ok = (token = '5741311803571721087') => new Response(`{"status":0,"status_message":"ok","message_token":${token}}`);
  const tools = (codec: string | null = 'h264', thumb: typeof THUMB | null = THUMB) =>
    ({ probe: async () => 42.4, codec: async () => codec, thumbnail: async () => thumb });
  beforeEach(() => { m.row = { access_token: viber.sealViberToken('owner', CHANNEL, { token: TOKEN, from: 'superBBBB=' }) }; });
  const bodies = () => (fetcher.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(init.body as string)]);

  it('posts the video from our signed link, then the caption, each step saved first', async () => {
    fetcher.mockResolvedValueOnce(account()).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok('5741311803571721099'));
    const d = run('viber');
    const result = await viber.advanceViberDelivery(d.state, job(CHANNEL), d.save, tools(), fetcher);
    expect(d.stages).toEqual(['initializing', 'processing', 'publishing', 'published']);
    // The 64-bit message token keeps every digit.
    expect(result).toMatchObject({ stage: 'published', remoteId: '5741311803571721087', externalUrl: null, target: 'superBBBB=' });
    expect(bodies()).toEqual([
      ['https://chatapi.viber.com/pa/get_account_info', { auth_token: TOKEN }],
      ['https://chatapi.viber.com/pa/post', { auth_token: TOKEN, from: 'superBBBB=', type: 'video', media: VIDEO_URL, size: 11, duration: 42,
        thumbnail: THUMB.url }],
      ['https://chatapi.viber.com/pa/post', { auth_token: TOKEN, from: 'superBBBB=', type: 'text', text: 'Morning routine\n\nDay one' }],
    ]);
  });

  it('picks a current super admin, drops an oversized frame and refuses HEVC before posting', async () => {
    fetcher.mockResolvedValueOnce(account([{ id: 'otherCCCC=', role: 'superadmin' }])).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok());
    const d = run('viber');
    await viber.advanceViberDelivery(d.state, job(CHANNEL), d.save, tools('h264', { ...THUMB, size: 150_000 }), fetcher);
    expect(bodies()[1][1]).toMatchObject({ from: 'otherCCCC=' });
    expect(bodies()[1][1]).not.toHaveProperty('thumbnail');
    expect(bodies()[2][1]).toMatchObject({ from: 'otherCCCC=' });

    fetcher.mockClear();
    const e = run('viber');
    await expect(viber.advanceViberDelivery(e.state, job(CHANNEL), e.save, tools('hevc'), fetcher)).rejects.toMatchObject({ providerCode: 'viber_video_codec' });
    expect(fetcher).not.toHaveBeenCalled();
    m.file = join(dir, 'f.mov');
    writeFileSync(m.file, 'x');
    await expect(viber.advanceViberDelivery(e.state, job(CHANNEL), e.save, tools(), fetcher)).rejects.toMatchObject({ providerCode: 'video_format' });
  });

  it('starts a refused video over, repeats only a refused caption and never resends a lost post', async () => {
    fetcher.mockResolvedValueOnce(account()).mockResolvedValueOnce(Response.json({ status: 12, status_message: 'tooManyRequests' }));
    const d = run('viber');
    await expect(viber.advanceViberDelivery(d.state, job(CHANNEL), d.save, tools(), fetcher)).rejects.toMatchObject({ code: 'quota', retryable: true });
    expect(d.state.stage).toBe('new');

    fetcher.mockResolvedValueOnce(Response.json({ status: 3, status_message: 'badData' }));
    const caption = run('viber', { stage: 'processing', providerId: '1', target: 'superBBBB=' });
    await expect(viber.advanceViberDelivery(caption.state, job(CHANNEL), caption.save, tools(), fetcher))
      .rejects.toMatchObject({ code: 'rejected', providerCode: 'viber_status_3' });
    expect(caption.state.stage).toBe('processing');

    fetcher.mockReset();
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    const lost = run('viber', { stage: 'processing', providerId: '1', target: 'superBBBB=' });
    await expect(viber.advanceViberDelivery(lost.state, job(CHANNEL), lost.save, tools(), fetcher)).rejects.toMatchObject({ uncertain: true });
    expect(lost.state.stage).toBe('publishing');
    await expect(viber.advanceViberDelivery(lost.state, job(CHANNEL), lost.save, tools(), fetcher)).rejects.toMatchObject({ providerCode: 'unknown_delivery' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('Viber error mapping', () => {
  it('separates the token, webhook, rate limit, blocked channel and lost answers', () => {
    const code = (error: unknown, mutating = true) => {
      const e = viber.viberDeliveryError(error, mutating);
      return [e.code, e.providerCode, e.retryable, e.uncertain];
    };
    expect(code(new ViberApiError('post', 2, 200))).toEqual(['auth', 'viber_token_invalid', false, false]);
    expect(code(new ViberApiError('post', 10, 200))).toEqual(['auth', 'viber_webhook_missing', false, false]);
    expect(code(new ViberApiError('post', 12, 200))).toEqual(['quota', 'viber_rate_limit', true, false]);
    expect(code(new ViberApiError('post', 7, 200))).toEqual(['rejected', 'viber_channel_blocked', false, false]);
    expect(code(new ViberApiError('post', null, 502))).toEqual(['network', 'unknown_delivery', false, true]);
    expect(code(new ViberApiError('get_account_info', null, 502), false)).toEqual(['network', 'viber_unreachable', true, false]);
    expect(code(new TypeError('fetch failed'))).toEqual(['network', 'unknown_delivery', false, true]);
    expect(new ViberApiError('post', 2, 200).message).toBe('Viber post returned status 2');
  });
});

describe('LINE broadcast delivery', () => {
  const TOKEN = 'Abc+def/ghi=' + 'k'.repeat(160);
  const CHANNEL = 'line:U' + 'a1'.repeat(16);
  const preview = async () => THUMB;
  beforeEach(() => { m.row = { access_token: line.sealLineToken('owner', CHANNEL, TOKEN) }; });
  const accepted = (id = 'req-123') => new Response('{}', { status: 200, headers: { 'x-line-request-id': id } });

  it('broadcasts the video and the caption in one request under a saved retry key', async () => {
    fetcher.mockResolvedValueOnce(accepted());
    const d = run('line');
    const result = await line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher);
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(result).toMatchObject({ stage: 'published', remoteId: 'req-123', externalUrl: null });
    const [[url, init]] = fetcher.mock.calls as unknown as [string, RequestInit][];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe('https://api.line.me/v2/bot/message/broadcast');
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers['X-Line-Retry-Key']).toBe(d.save.mock.calls[0][0].retryKey);
    expect(headers['X-Line-Retry-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(init.body as string)).toEqual({ notificationDisabled: false, messages: [
      { type: 'video', originalContentUrl: VIDEO_URL, previewImageUrl: THUMB.url },
      { type: 'text', text: 'Morning routine\n\nDay one' },
    ] });
  });

  it('asks again with the same key after a lost answer and takes 409 as already sent', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run('line');
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher))
      .rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(d.state.stage).toBe('publishing');
    const key = d.state.retryKey;
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'The retry key is already accepted' }),
      { status: 409, headers: { 'x-line-accepted-request-id': 'req-first' } }));
    const result = await line.advanceLineDelivery(d.state, job(CHANNEL, { retryCount: 1 }), d.save, preview, fetcher);
    expect(result).toMatchObject({ stage: 'published', remoteId: 'req-first' });
    const second = (fetcher.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(second['X-Line-Retry-Key']).toBe(key);
  });

  it('reports a lost answer as unknown after the last attempt or once the key has expired', async () => {
    fetcher.mockRejectedValue(new TypeError('fetch failed'));
    const d = run('line');
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL, { retryCount: 3 }), d.save, preview, fetcher))
      .rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    const old = run('line', { stage: 'publishing', retryKey: '0b7e2c1e-1111-4222-8333-944455556666', startedAt: '2026-12-01T00:00:00.000Z' });
    fetcher.mockClear();
    await expect(line.advanceLineDelivery(old.state, job(CHANNEL), old.save, preview, fetcher, Date.parse('2026-12-02T00:00:01Z')))
      .rejects.toMatchObject({ uncertain: true });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('maps the monthly quota, the rate limit and a revoked token, and starts a refused broadcast over', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ message: 'You have reached your monthly limit.' }, { status: 429 }));
    const d = run('line');
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher))
      .rejects.toMatchObject({ code: 'quota', retryable: false, providerCode: 'line_quota_exhausted' });
    expect(d.state.stage).toBe('new');
    expect(d.state.retryKey).toBeUndefined();
    fetcher.mockResolvedValueOnce(Response.json({ message: 'The API rate limit has been exceeded. Try again later.' }, { status: 429 }));
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher))
      .rejects.toMatchObject({ code: 'quota', retryable: true, providerCode: 'line_rate_limit' });
    fetcher.mockResolvedValueOnce(Response.json({ message: 'Authentication failed' }, { status: 401 }));
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher))
      .rejects.toMatchObject({ code: 'auth', providerCode: 'line_token_invalid' });
    fetcher.mockResolvedValueOnce(Response.json({ message: 'The request body has 1 error(s)' }, { status: 400 }));
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, preview, fetcher))
      .rejects.toMatchObject({ code: 'rejected', providerCode: 'line_http_400' });
    expect(d.state.stage).toBe('new');
  });

  it('needs an https link, an mp4 file and a preview frame', async () => {
    const d = run('line');
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL), d.save, async () => null, fetcher))
      .rejects.toMatchObject({ providerCode: 'line_preview_missing' });
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL, { videoUrl: VIDEO_URL.replace('https', 'http') }), d.save, preview, fetcher))
      .rejects.toMatchObject({ providerCode: 'file_missing' });
    await expect(line.advanceLineDelivery(d.state, job(CHANNEL, { description: '😀'.repeat(2500) }), d.save, preview, fetcher))
      .rejects.toMatchObject({ providerCode: 'caption_too_long' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
  });
});

describe('Ghost site delivery', () => {
  const CHANNEL = 'ghost:notes.ghost.io';
  const KEY = { base: 'https://notes.ghost.io/', id: '6489f2b1c0ffee0012345678', secret: 'ab'.repeat(32) };
  beforeEach(() => { m.row = { access_token: ghost.sealGhostKey('owner', CHANNEL, KEY) }; });
  const answer = (status: number, body: unknown) => ({ status, headers: {} as Record<string, string>, body: Buffer.from(JSON.stringify(body)) });
  const uploaded = answer(201, { media: [{ url: 'https://notes.ghost.io/content/media/v.mp4', thumbnail_url: null }] });
  const created = answer(201, { posts: [{ id: '6489f2b1c0ffee00aaaaaaaa', url: 'https://notes.ghost.io/morning-routine/' }] });

  it('uploads the video, saves its address, then creates the published post', async () => {
    const send = vi.fn<GhostSend>().mockResolvedValueOnce(uploaded).mockResolvedValueOnce(created);
    const d = run('ghost');
    const result = await ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, send, async () => null);
    expect(d.stages).toEqual(['processing', 'publishing', 'published']);
    expect(d.save.mock.calls[0][0].uploaded).toEqual({ url: 'https://notes.ghost.io/content/media/v.mp4', thumbnail: null });
    expect(result).toMatchObject({ stage: 'published', remoteId: '6489f2b1c0ffee00aaaaaaaa', externalUrl: 'https://notes.ghost.io/morning-routine/' });
    expect((send.mock.calls as unknown as [URL][]).map(([url]) => url.href)).toEqual(['https://notes.ghost.io/ghost/api/admin/media/upload/',
      'https://notes.ghost.io/ghost/api/admin/posts/?source=html']);
    const body = JSON.parse((send.mock.calls[1][1] as unknown as { body: { parts: Buffer[] } }).body.parts[0].toString());
    expect(body.posts[0]).toMatchObject({ title: 'Morning routine', status: 'published' });
    expect(body.posts[0].html).toContain('<p>Day one</p>');
    expect(body.posts[0].html).toContain('<video src="https://notes.ghost.io/content/media/v.mp4"');
  });

  it('repeats a failed upload, keeps an upload through a passing limit and never resends a lost post', async () => {
    const d = run('ghost');
    const fail = vi.fn<GhostSend>().mockResolvedValueOnce(answer(503, {}));
    await expect(ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, fail, async () => null))
      .rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(d.save).not.toHaveBeenCalled();

    const limited = vi.fn<GhostSend>().mockResolvedValueOnce(uploaded).mockResolvedValueOnce(answer(429, { errors: [{ type: 'TooManyRequestsError' }] }));
    await expect(ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, limited, async () => null)).rejects.toMatchObject({ retryable: true });
    expect(d.state).toMatchObject({ stage: 'processing', uploaded: { url: 'https://notes.ghost.io/content/media/v.mp4' } });

    const lost = vi.fn<GhostSend>().mockRejectedValueOnce(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
    await expect(ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, lost, async () => null)).rejects.toMatchObject({ uncertain: true });
    expect(lost.mock.calls[0][0].href).toContain('/posts/');
    expect(d.state.stage).toBe('publishing');
    await expect(ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, lost, async () => null)).rejects.toMatchObject({ providerCode: 'unknown_delivery' });
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('maps a revoked key, the upload size limit, the format and a private address', async () => {
    const code = (error: unknown, creating = false) => ghost.ghostDeliveryError(error, creating).providerCode;
    expect(code(new GhostApiError('POST /media/upload', 401, 'UnauthorizedError'))).toBe('ghost_key_invalid');
    expect(code(new GhostApiError('POST /media/upload', 413))).toBe('ghost_file_too_large');
    expect(code(new GhostApiError('POST /media/upload', 415, 'UnsupportedMediaTypeError'))).toBe('ghost_video_format');
    expect(code(Object.assign(new Error('Address is not public'), { code: 'EBLOCKED' }))).toBe('ghost_address_blocked');
    expect(code(new GhostApiError('POST /posts', 422, 'ValidationError'), true)).toBe('ghost_http_422');
    expect(code(new GhostApiError('POST /posts', 500), true)).toBe('unknown_delivery');
    expect(new GhostApiError('POST /posts', 401, 'UnauthorizedError').message).toBe('Ghost POST /posts returned HTTP 401 (UnauthorizedError)');

    const refused = vi.fn<GhostSend>().mockResolvedValueOnce(answer(401, { errors: [{ type: 'UnauthorizedError' }] }));
    const d = run('ghost');
    await expect(ghost.advanceGhostDelivery(d.state, job(CHANNEL), d.save, refused, async () => null))
      .rejects.toMatchObject({ code: 'auth', providerCode: 'ghost_key_invalid' });
    expect(d.save).not.toHaveBeenCalled();
    expect(new SocialApiError('auth').message).toBe('Social API auth');
  });
});
