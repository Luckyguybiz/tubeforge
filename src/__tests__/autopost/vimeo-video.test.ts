// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { isVimeoUrl, VimeoApiError, VimeoTransferError, VimeoVideo } from '@/lib/autopost/social/vimeo-video';

const api = new VimeoVideo('fixture');
const file = new Blob(['0123456789'], { type: 'video/mp4' });
const meta = { size: 10, name: 'Clip', description: 'Caption', privacy: 'unlisted' as const };
const uploadLink = 'https://us-files.tus.vimeo.com/files/vimeo-prod-src-tus-us/abc';
const created = (over: object = {}) => Response.json({ uri: '/videos/777', link: 'https://vimeo.com/777/hash', upload: { approach: 'tus', upload_link: uploadLink, size: 10 }, ...over }, { status: 201 });
const offset = (value: number) => new Response(null, { status: 200, headers: { 'Upload-Offset': String(value), 'Upload-Length': '10' } });
afterEach(() => vi.unstubAllGlobals());

it('creates a tus upload and streams the file without the member token', async () => {
  const req = vi.fn().mockResolvedValueOnce(created()).mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(offset(10));
  vi.stubGlobal('fetch', req);
  const draft = await api.create(meta);
  expect(draft).toEqual({ videoId: '777', link: 'https://vimeo.com/777/hash', uploadLink, size: 10 });
  const [url, options] = req.mock.calls[0];
  expect(url).toBe('https://api.vimeo.com/me/videos?fields=uri,link,upload');
  expect(options.headers).toMatchObject({ Authorization: 'Bearer fixture', Accept: 'application/vnd.vimeo.*+json;version=3.4' });
  expect(JSON.parse(options.body)).toEqual({ upload: { approach: 'tus', size: 10 }, name: 'Clip', description: 'Caption', privacy: { view: 'unlisted' } });
  await api.transfer(draft, file);
  const [patchUrl, patch] = req.mock.calls[1];
  expect(patchUrl).toBe(uploadLink);
  expect(patch.method).toBe('PATCH');
  expect(patch.headers).toEqual({ 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' });
  expect(await patch.body.text()).toBe('0123456789');
  expect(req.mock.calls[2][1].method).toBe('HEAD');
  expect(req.mock.calls.slice(1).some(([, o]) => 'Authorization' in o.headers)).toBe(false);
});

it('resumes from the confirmed offset and fails when the offset never completes', async () => {
  const req = vi.fn().mockRejectedValueOnce(new Error('socket reset')).mockResolvedValueOnce(offset(4))
    .mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(offset(10));
  vi.stubGlobal('fetch', req);
  const draft = { videoId: '777', link: 'https://vimeo.com/777', uploadLink, size: 10 };
  await api.transfer(draft, file);
  expect(req.mock.calls[2][1].headers['Upload-Offset']).toBe('4');
  expect(await req.mock.calls[2][1].body.text()).toBe('456789');
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (_url, o) => o.method === 'HEAD' ? offset(3) : new Response(null, { status: 204 })));
  await expect(api.transfer(draft, file)).rejects.toBeInstanceOf(VimeoTransferError);
});

it.each([
  { upload: { approach: 'tus', upload_link: 'https://files.tus.vimeo.com.evil.test/x', size: 10 } },
  { upload: { approach: 'tus', upload_link: 'http://files.tus.vimeo.com/x', size: 10 } },
  { link: 'https://example.com/777' },
  { upload: { approach: 'post', upload_link: uploadLink, size: 10 } },
])('rejects an unexpected destination before transferring any media %#', async over => {
  const req = vi.fn().mockResolvedValueOnce(created(over));
  vi.stubGlobal('fetch', req);
  await expect(api.create(meta)).rejects.toThrow();
  expect(req).toHaveBeenCalledTimes(1);
  await expect(api.transfer({ videoId: '1', link: 'https://vimeo.com/1', uploadLink: 'https://evil.test/vimeo.com', size: 10 }, file)).rejects.toThrow('destination');
  expect(req).toHaveBeenCalledTimes(1);
});

it('reports the status and Vimeo error code when upload access is refused', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ error: 'no', error_code: 3400, developer_message: 'x', link: null }, { status: 403 })));
  const error = await api.create(meta).catch(e => e);
  expect(error).toBeInstanceOf(VimeoApiError);
  expect([error.status, error.code]).toEqual([403, 3400]);
});

it('accepts only https vimeo.com hosts', () => {
  expect(['https://vimeo.com/1', 'https://player.vimeo.com/video/1'].every(isVimeoUrl)).toBe(true);
  expect(['https://notvimeo.com/1', 'https://vimeo.com.evil.test/', 'https://user:pw@vimeo.com/', 'https://vimeo.com:8443/', 'javascript:alert(1)'].some(isVimeoUrl)).toBe(false);
});
