// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), update: vi.fn(), lock: vi.fn(), file: '' }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));

const { advanceOkDelivery, okError } = await import('@/lib/autopost/social/ok-delivery');
const { OkApiError } = await import('@/lib/autopost/social/ok-oauth');
const { okUploadUrlAllowed } = await import('@/lib/autopost/social/ok-video');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const CHANNEL = 'ok:577777777777';
const CONTEXT = 'owner:ok:' + CHANNEL;
const API = 'https://api.ok.ru/fb.do';
const TOKEN = 'https://api.ok.ru/oauth/token.do';
const UPLOAD = 'https://vu.mycdn.me/upload.do?sig=abc&expires=1&id=8812345';
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
const apiError = (code: number) => Response.json({ error_code: code, error_msg: 'secret at-0 echo' });

const job = (title = 'Morning routine', description: string | null = 'Day one') =>
  ({ userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'ok', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceOkDelivery(state, j, save) };
}

let fetcher: ReturnType<typeof vi.fn>;
let answers: Record<string, (init: RequestInit) => Response | Promise<Response>>;
const methods = () => (fetcher.mock.calls as [string, RequestInit][]).map(([url, init]) => url === API ? form(init).method : url === TOKEN ? 'token' : 'upload');
const call = (method: string) => (fetcher.mock.calls as [string, RequestInit][]).find(([url, init]) => url === API && form(init).method === method);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_OK_CLIENT_ID', '512005764106');
  vi.stubEnv('AUTOPOST_OK_PUBLIC_KEY', 'CBAPUBLICKEY1');
  vi.stubEnv('AUTOPOST_OK_CLIENT_SECRET', 'SECRETKEY0123456789');
  const dir = mkdtempSync(join(tmpdir(), 'ok-'));
  m.file = join(dir, 'v.mp4');
  // OK takes files from 16 KB.
  writeFileSync(m.file, Buffer.alloc(20 * 1024, 1));
  m.row = { id: 'acc', access_token: sealToken('at-0', CONTEXT + ':access'), refresh_token: sealToken('rt-0', CONTEXT + ':refresh'),
    expires_at: Math.floor(Date.now() / 1000) + 20 * 86400 };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  answers = {
    'video.getUploadUrl': () => Response.json({ upload_url: UPLOAD, video_id: 8812345 }),
    'video.update': () => new Response(''),
    'video.delete': () => new Response(''),
    upload: () => new Response('', { status: 200 }),
    token: () => Response.json({ access_token: 'at-1', expires_in: 2592000 }),
  };
  fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const key = url === API ? form(init).method : url === TOKEN ? 'token' : 'upload';
    const answer = answers[key];
    if (!answer) throw new Error('unexpected ' + key);
    return answer(init);
  });
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('OK delivery', () => {
  it('reserves the video, uploads the file as data, then publishes it to everyone with its title and description', async () => {
    const r = run();
    const result = await r.step();
    expect(result).toMatchObject({ stage: 'published', remoteId: '8812345', externalUrl: 'https://ok.ru/video/8812345' });
    expect(r.stages).toEqual(['publishing', 'processing', 'published']);
    expect(methods()).toEqual(['video.getUploadUrl', 'upload', 'video.update']);
    expect(form(call('video.getUploadUrl')![1])).toMatchObject({ file_name: 'video.mp4', file_size: String(20 * 1024) });
    const upload = (fetcher.mock.calls as [string, RequestInit][]).find(([url]) => url === UPLOAD)!;
    expect((upload[1].body as FormData).get('data')).toBeInstanceOf(Blob);
    expect(form(call('video.update')![1])).toMatchObject({ vid: '8812345', title: 'Morning routine', description: 'Day one', privacy: 'PUBLIC' });
  });

  it('only repeats video.update once the file is stored', async () => {
    const r = run({ stage: 'processing', remoteId: '8812345' });
    await expect(r.step()).resolves.toMatchObject({ stage: 'published', externalUrl: 'https://ok.ru/video/8812345' });
    expect(methods()).toEqual(['video.update']);
  });

  it('removes the private video of an interrupted upload and starts over', async () => {
    const r = run({ stage: 'publishing', remoteId: '7700001' });
    await r.step();
    expect(methods()).toEqual(['video.delete', 'video.getUploadUrl', 'upload', 'video.update']);
    expect(form(call('video.delete')![1]).vid).toBe('7700001');
  });

  it('never sends the file to a host OK does not use, and removes the reserved video', async () => {
    answers['video.getUploadUrl'] = () => Response.json({ upload_url: 'https://evil.example/upload', video_id: 8812345 });
    await expect(run().step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'ok_upload_host' });
    expect(methods()).toEqual(['video.getUploadUrl', 'video.delete']);
    expect(okUploadUrlAllowed('https://vu.mycdn.me/upload.do')).toBe(true);
    expect(okUploadUrlAllowed('http://vu.mycdn.me/upload.do')).toBe(false);
    expect(okUploadUrlAllowed('https://mycdn.me.evil.example/')).toBe(false);
  });

  it('starts over after a refused or lost upload: nothing is public before video.update', async () => {
    answers.upload = () => new Response('', { status: 403 });
    const refused = run();
    await expect(refused.step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'ok_upload_403', uncertain: false });
    expect(refused.state).toMatchObject({ stage: 'new', remoteId: null });

    vi.clearAllMocks();
    answers.upload = () => { throw new TypeError('socket hang up'); };
    const lost = run();
    await expect(lost.step()).rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
    expect(lost.state).toMatchObject({ stage: 'new', remoteId: null });
    expect(methods()).toContain('video.delete');

    // OK's upload guide asks to repeat after 416, so it is retried, not refused.
    vi.clearAllMocks();
    answers.upload = () => new Response('', { status: 416 });
    const range = run();
    await expect(range.step()).rejects.toMatchObject({ code: 'network', retryable: true });
    expect(range.state).toMatchObject({ stage: 'new', remoteId: null });
  });

  it('renews a refused token once with the stored refresh token and keeps it', async () => {
    let first = true;
    answers['video.getUploadUrl'] = (init) => {
      if (first) { first = false; return apiError(102); }
      expect(form(init).access_token).toBe('at-1');
      return Response.json({ upload_url: UPLOAD, video_id: 8812345 });
    };
    await expect(run().step()).resolves.toMatchObject({ stage: 'published' });
    expect(methods()).toEqual(['video.getUploadUrl', 'token', 'video.getUploadUrl', 'upload', 'video.update']);
    expect(openToken(m.row!.access_token!, CONTEXT + ':access')).toBe('at-1');
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('rt-0');
  });

  it('checks the text and the file before any request', async () => {
    await expect(run().step(job('t', 'x'.repeat(5001)))).rejects.toMatchObject({ providerCode: 'caption_too_long' });
    writeFileSync(m.file, 'tiny');
    await expect(run().step()).rejects.toMatchObject({ providerCode: 'ok_too_small' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('maps OK error codes to what the person or the queue can do', () => {
    const map = (code: number) => { const e = okError(new OkApiError(200, code, 'video.update')); return [e.code, e.providerCode, e.retryable]; };
    expect(map(102)).toEqual(['auth', '', false]);
    expect(map(453)).toEqual(['auth', '', false]);
    expect(map(10)).toEqual(['auth', 'ok_scope_missing', false]);
    expect(map(200)).toEqual(['auth', 'ok_scope_missing', false]);
    expect(map(8)).toEqual(['quota', 'ok_rate_limit', true]);
    expect(map(9)).toEqual(['quota', 'ok_rate_limit', true]);
    expect(map(514)).toEqual(['rejected', 'ok_user_action', false]);
    expect(map(511)).toEqual(['rejected', 'ok_user_action', false]);
    expect(map(454)).toEqual(['rejected', 'ok_text_refused', false]);
    expect(map(104)).toEqual(['rejected', 'ok_app_refused', false]);
    expect(map(2)).toEqual(['network', '', true]);
    expect(map(100)).toEqual(['rejected', 'ok_100', false]);
  });
});
