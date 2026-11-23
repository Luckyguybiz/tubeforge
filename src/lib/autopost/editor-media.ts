import { MAX_VIDEO_BYTES, sniffVideo } from './media';
import { editorMediaUrl } from './editor-source-url';

/** Peek at a rendered source before allocating a YouTube upload. Reuse the same response for the transfer. */
export async function openEditorMedia(source: string) {
  const url = editorMediaUrl(source);
  if (!url) throw new Error('Render source unavailable');
  const abort = new AbortController();
  async function readWithTimeout<T>(read: () => Promise<T>) {
    const timer = setTimeout(() => abort.abort(), 180_000);
    try {
      return await read();
    } finally {
      clearTimeout(timer);
    }
  }
  const response = await readWithTimeout(() =>
    fetch(url, {
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      headers: { 'Accept-Encoding': 'identity' },
      signal: abort.signal,
    }),
  );
  const reader = response.body?.getReader();
  const close = async () => {
    abort.abort();
    if (reader) await reader.cancel().catch(() => undefined);
  };
  try {
    if (!response.ok || !reader)
      throw new Error('Source video fetch failed: HTTP ' + response.status);
    const length = response.headers.get('content-length');
    const encoding = response.headers.get('content-encoding');
    const size =
      length && /^\d+$/.test(length) && (!encoding || encoding === 'identity')
        ? Number(length)
        : null;
    if (size !== null && (!Number.isSafeInteger(size) || size < 1 || size > MAX_VIDEO_BYTES))
      throw new Error('Invalid rendered video size');
    const prefix = new Uint8Array(12);
    let inspected = 0,
      total = 0;
    const buffered: Uint8Array[] = [];
    function count(chunk: Uint8Array) {
      total += chunk.byteLength;
      if (total > MAX_VIDEO_BYTES || (size !== null && total > size))
        throw new Error('Invalid rendered video size');
    }
    while (inspected < prefix.length) {
      const part = await readWithTimeout(() => reader.read());
      if (part.done) break;
      if (part.value.length === 0) continue;
      count(part.value);
      buffered.push(part.value);
      const take = Math.min(part.value.length, prefix.length - inspected);
      prefix.set(part.value.subarray(0, take), inspected);
      inspected += take;
    }
    const ext = sniffVideo(prefix.subarray(0, inspected));
    if (!ext) throw new Error('The render source is not a video');
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const saved = buffered.shift();
        if (saved) {
          controller.enqueue(saved);
          return;
        }
        const part = await readWithTimeout(() => reader.read());
        if (part.done) {
          if (size !== null && total !== size) throw new Error('Incomplete rendered video');
          controller.close();
          return;
        }
        count(part.value);
        controller.enqueue(part.value);
      },
      cancel: close,
    });
    return {
      size,
      contentType: { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }[ext],
      stream,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
