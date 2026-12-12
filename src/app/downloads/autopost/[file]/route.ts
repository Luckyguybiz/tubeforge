import { Readable } from 'node:stream';
import { openAndroidFile } from '@/app/autopost/android-download-server';
import { join } from 'node:path';
import build12 from '@/app/autopost/android-build-12.json';
import build13 from '@/app/autopost/android-build-13.json';
import build15 from '@/app/autopost/android-build-15.json';
import build16 from '@/app/autopost/android-build-16.json';
import build17 from '@/app/autopost/android-build-17.json';
import build21 from '@/app/autopost/android-build-21.json';
import build22 from '@/app/autopost/android-build-22.json';
import build25 from '@/app/autopost/android-build-25.json';
import build26 from '@/app/autopost/android-build-26.json';
import build27 from '@/app/autopost/android-build-27.json';
import build28 from '@/app/autopost/android-build-28.json';
import current from '@/app/autopost/android-build.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ file: string }> };

async function download(request: Request, context: Context, head: boolean) {
  const { file: name } = await context.params;
  const release = [current, build28, build27, build26, build25, build22, build21, build17, build16, build15, build13, build12].find(build => build.fileName === name);
  if (!release) return new Response(null, { status: 404 });
  const verified = await openAndroidFile(join(process.cwd(), 'release-files', 'autopost', release.fileName), release);
  if (!verified) return new Response(null, { status: 404 });
  const { file, modified } = verified;
  let streaming = false;
  try {
    const etag = '"' + release.sha256 + '"';
    const headers = new Headers({
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="' + name + '"',
      'Cache-Control': 'public, max-age=31536000, immutable', 'X-Robots-Tag': 'noindex',
      'Accept-Ranges': 'bytes', ETag: etag, 'Last-Modified': modified,
    });
    const validators = request.headers.get('if-none-match')?.split(',').map(v => v.trim().replace(/^W\//, ''));
    if (validators?.includes(etag) || validators?.includes('*')) return new Response(null, { status: 304, headers });
    const ifRange = request.headers.get('if-range');
    const range = !head && (!ifRange || ifRange === etag || ifRange === modified)
      ? /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '') : null;
    const partial = !!range && !!(range[1] || range[2]);
    const size = release.bytes;
    let start = 0;
    let end = size - 1;
    if (partial) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size, 'Cache-Control': 'no-store' } });
      headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
    }
    headers.set('Content-Length', String(end - start + 1));
    if (head) return new Response(null, { status: 200, headers });
    const stream = file.createReadStream({ start, end, autoClose: true });
    const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
    streaming = true;
    return new Response(body, { status: partial ? 206 : 200, headers });
  } finally {
    if (!streaming) await file.close();
  }
}

export const GET = (request: Request, context: Context) => download(request, context, false);
export const HEAD = (request: Request, context: Context) => download(request, context, true);
