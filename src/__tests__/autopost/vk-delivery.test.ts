// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; id_token: string | null };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), file: '' }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));

const { advanceVkDelivery, vkError } = await import('@/lib/autopost/social/vk-delivery');
const { VkApiError, vkUploadUrlAllowed } = await import('@/lib/autopost/social/vk-video');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const CHANNEL = 'vk:1234567';
const CONTEXT = 'owner:vk:' + CHANNEL;
const SAVE = 'https://api.vk.ru/method/video.save';
const DELETE = 'https://api.vk.ru/method/video.delete';
const UPLOAD = 'https://ovu.mycdn.me/upload.do?sig=abc&expires=1&vkVideoId=456239017';
const TOKEN = 'https://id.vk.ru/oauth2/auth';
const saved = (owner = 1234567, uploadUrl = UPLOAD) => Response.json({ response: { owner_id: owner, video_id: 456239017,
  upload_url: uploadUrl, access_key: 'k', title: 't', description: 'd' } });
const uploaded = (videoId = 456239017) => Response.json({ video_hash: 'h', size: 11, owner_id: 1234567, video_id: videoId });
const apiError = (code: number) => Response.json({ error: { error_code: code, error_msg: 'secret at-0 echo', request_params: [] } });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
const renewed = (n: number) => async (_url: string, init: RequestInit) => Response.json({ access_token: 'at-' + n,
  refresh_token: 'rt-' + n, expires_in: 3600, user_id: 1234567, state: form(init).state, scope: 'vkid.personal_info video' });

const job = (title = 'Morning routine', description: string | null = 'Day one') =>
  ({ userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'vk', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceVkDelivery(state, j, save) };
}
let fetcher: ReturnType<typeof vi.fn>;
const calls = (url: string) => (fetcher.mock.calls as [string, RequestInit][]).filter(([u]) => u === url);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_VK_CLIENT_ID', '54933861');
  const dir = mkdtempSync(join(tmpdir(), 'vk-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.row = { id: 'acc', access_token: sealToken('at-0', CONTEXT + ':access'), refresh_token: sealToken('rt-0', CONTEXT + ':refresh'),
    expires_at: Math.floor(Date.now() / 1000) + 3000, id_token: sealToken('dev-1', CONTEXT + ':device') };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('scheduled delivery to VK', () => {
  it('creates the video with video.save, saves the step, then uploads the file to the given address', async () => {
    fetcher.mockResolvedValueOnce(saved()).mockResolvedValueOnce(uploaded());
    const d = run();
    await d.step();
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '1234567_456239017',
      externalUrl: 'https://vk.com/video1234567_456239017' });

    const [[url, init]] = calls(SAVE);
    expect(url).toBe(SAVE);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-0', 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(form(init)).toEqual({ name: 'Morning routine', description: 'Day one', privacy_view: 'all', wallpost: '0',
      is_private: '0', v: '5.199' });
    expect(String(init.body)).not.toContain('access_token');

    const [[uploadUrl, uploadInit]] = calls(UPLOAD);
    expect(uploadUrl).toBe(UPLOAD);
    expect(uploadInit.method).toBe('POST');
    // The upload server is not given the token.
    expect(uploadInit.headers).toBeUndefined();
    const body = uploadInit.body as FormData;
    expect([...body.keys()]).toEqual(['video_file']);
    const file = body.get('video_file') as File;
    expect(file.name).toBe('video.mp4');
    expect(await file.text()).toBe('video-bytes');
  });

  it('refuses a title over 128 characters before anything is saved or sent', async () => {
    const d = run();
    await expect(d.step(job('x'.repeat(129)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(d.save).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never resends a file whose answer was lost', async () => {
    fetcher.mockResolvedValueOnce(saved()).mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(d.state.stage).toBe('publishing');
    await expect(d.step()).rejects.toMatchObject({ uncertain: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('starts over and removes the empty video when the upload server refuses the file', async () => {
    fetcher.mockResolvedValueOnce(saved()).mockResolvedValueOnce(new Response('bad', { status: 400 }))
      .mockResolvedValueOnce(Response.json({ response: 1 }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'rejected', uncertain: false, providerCode: 'vk_upload_400' });
    expect(d.state).toMatchObject({ stage: 'new', remoteId: null });
    expect(form(calls(DELETE)[0][1])).toMatchObject({ owner_id: '1234567', video_id: '456239017' });
  });

  it('renews a refused access token once and retries video.save with the new one', async () => {
    fetcher.mockResolvedValueOnce(apiError(5)).mockImplementationOnce(renewed(1))
      .mockResolvedValueOnce(saved()).mockResolvedValueOnce(uploaded());
    const d = run();
    await d.step();
    expect(d.state.stage).toBe('published');
    expect(calls(SAVE).map(([, init]) => (init.headers as Record<string, string>).Authorization)).toEqual(['Bearer at-0', 'Bearer at-1']);
    expect(m.lock).toHaveBeenCalledTimes(1);
    expect(form(calls(TOKEN)[0][1])).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'rt-0', device_id: 'dev-1' });
    // The new pair replaces the old one, sealed to this channel.
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('rt-1');
    expect(openToken(m.row!.access_token!, CONTEXT + ':access')).toBe('at-1');
  });

  it('asks for a reconnect after a second refusal, with nothing in flight', async () => {
    fetcher.mockResolvedValueOnce(apiError(5)).mockImplementationOnce(renewed(1)).mockResolvedValueOnce(apiError(5));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth', uncertain: false });
    expect(d.save).not.toHaveBeenCalled();
    expect(calls(SAVE)).toHaveLength(2);
  });

  it('asks for a reconnect when VK ID refuses the refresh token', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 60;
    fetcher.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    expect(calls(SAVE)).toHaveLength(0);
  });

  it('maps rate limits and missing access to log-safe failures before anything is published', async () => {
    fetcher.mockResolvedValueOnce(apiError(9));
    const limited = run();
    await expect(limited.step()).rejects.toMatchObject({ code: 'quota', retryable: true, uncertain: false, providerCode: 'vk_rate_limit' });
    expect(limited.save).not.toHaveBeenCalled();

    fetcher.mockResolvedValueOnce(apiError(15));
    const denied = run();
    const error = await denied.step().catch(e => e);
    expect(error).toMatchObject({ code: 'auth', providerCode: 'vk_scope_missing' });
    expect(error.message).not.toContain('at-0');
    expect(calls(TOKEN)).toHaveLength(0);
  });

  it('classifies every documented error code', () => {
    const e = (code: number) => vkError(new VkApiError(200, code, 'video.save'));
    expect(e(5)).toMatchObject({ code: 'auth', providerCode: '' });
    for (const code of [6, 9, 29]) expect(e(code)).toMatchObject({ code: 'quota', retryable: true, providerCode: 'vk_rate_limit' });
    for (const code of [7, 15, 204]) expect(e(code)).toMatchObject({ code: 'auth', providerCode: 'vk_scope_missing' });
    for (const code of [14, 17, 24, 704]) expect(e(code)).toMatchObject({ code: 'rejected', providerCode: 'vk_user_action' });
    expect(e(13000)).toMatchObject({ code: 'rejected', providerCode: 'vk_strikes' });
    expect(e(807)).toMatchObject({ code: 'quota', retryable: true, providerCode: 'vk_rate_limit' });
    for (const code of [1, 10, 22]) expect(e(code)).toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(e(100)).toMatchObject({ code: 'rejected', providerCode: 'vk_100' });
    expect(new VkApiError(200, 9, 'video.save').message).toBe('VK video.save returned error 9');
  });

  it('only sends files to VK upload hosts', () => {
    expect(vkUploadUrlAllowed(UPLOAD)).toBe(true);
    expect(vkUploadUrlAllowed('https://vu.vk.com/c123/upload.php?x=1')).toBe(true);
    for (const url of ['http://ovu.mycdn.me/upload', 'https://evil.example/upload', 'https://mycdn.me.evil.example/u',
      'https://ovu.mycdn.me:8443/u', 'https://user:pw@ovu.mycdn.me/u', 'not a url']) expect(vkUploadUrlAllowed(url)).toBe(false);
  });

  it('refuses another upload host and another profile without sending the file', async () => {
    fetcher.mockResolvedValueOnce(saved(1234567, 'https://evil.example/upload'));
    await expect(run().step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'vk_upload_host' });
    fetcher.mockResolvedValueOnce(saved(7654321)).mockResolvedValueOnce(Response.json({ response: 1 }));
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'vk_other_account' });
    expect(fetcher.mock.calls.map(([url]) => url)).not.toContain('https://evil.example/upload');
    expect(calls(UPLOAD)).toHaveLength(0);
  });

  it('refuses a lost grant or a closed network before sending', async () => {
    m.row = null;
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_VK_CLIENT_ID', '');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
