// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { openEditorMedia } from '@/lib/autopost/editor-media';
const bytes = new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
const url = 'https://v3b.fal.media/clip.mp4';
afterEach(() => vi.unstubAllGlobals());
it('streams the same checked response, including a signature split between packets', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes.subarray(0, 3));
      c.enqueue(bytes.subarray(3));
      c.close();
    },
  });
  const get = vi.fn().mockResolvedValue(new Response(body));
  vi.stubGlobal('fetch', get);
  const media = await openEditorMedia(url);
  expect(media.contentType).toBe('video/mp4');
  expect(media.size).toBeNull();
  expect([...new Uint8Array(await new Response(media.stream).arrayBuffer())]).toEqual([...bytes]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(
    new URL(url),
    expect.objectContaining({ method: 'GET', redirect: 'error', credentials: 'omit' }),
  );
  await media.close();
});
it.each([
  new Response('<html>Not a clip</html>'),
  new Response(null, { status: 404 }),
  new Response(bytes, { headers: { 'content-length': '9999999999' } }),
])('refuses unavailable and invalid renders during source validation', async (response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  await expect(openEditorMedia(url)).rejects.toThrow();
});
it('rejects a truncated source rather than treating it as the complete clip', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(bytes, { headers: { 'content-length': '900' } })),
  );
  const src = await openEditorMedia(url);
  await expect(new Response(src.stream).arrayBuffer()).rejects.toThrow('Incomplete');
  await src.close();
});
