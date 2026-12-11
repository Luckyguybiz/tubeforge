// @vitest-environment node
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const modified = 'Sun, 08 Nov 2026 12:00:00 GMT';
let directory: string;
let available = true;
vi.mock('@/app/autopost/android-build.json', () => ({ default: { fileName: 'fixture.apk', bytes: 6, sha256: 'fixture-digest' } }));
vi.mock('@/app/autopost/android-download-server', () => ({
  openAndroidFile: async () => available ? { file: await open(join(directory, 'fixture.apk'), 'r'), modified } : null,
}));
import { GET, HEAD } from '@/app/downloads/autopost/[file]/route';

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'aps-release-route-'));
  await writeFile(join(directory, 'fixture.apk'), 'abcdef');
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const ctx = (file = 'fixture.apk') => ({ params: Promise.resolve({ file }) });
const request = (headers: Record<string, string> = {}) => new Request('https://example.invalid/downloads/autopost/fixture.apk', { headers });

it('sends attachment headers for the current release and no attachment for a missing release', async () => {
  const complete = await HEAD(request(),ctx());
  expect(complete.status).toBe(200);
  expect(complete.headers.get('Content-Length')).toBe('6');
  expect(complete.headers.get('Content-Disposition')).toContain('fixture.apk');
  expect(await complete.text()).toBe('');
  expect((await GET(request(), ctx('old.apk'))).status).toBe(404);
  available = false;
  try { expect((await GET(request(), ctx())).status).toBe(404); }
  finally { available = true; }
});

it('keeps the published 1.2.3 APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.2.3-17.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"09faac109bfbb56bd3bff358025e14aa198d4df573203e5092855e3cad8a5a1e"');
});

it('keeps the published 1.3.0 (21) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.0-21.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"ea604a5da9ad038069a727af09e382c6c8be570d8ccb9a864c5a1a8e29d6b969"');
});

it('keeps the published 1.3.0 (22) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.0-22.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"ed9d7fcd47dd30bc145f7c0478ee709be2a0f3e79c6de058fab34ead0152f98e"');
});

it('keeps the published 1.3.2 (25) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.2-25.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"addb21158b78fc586f1d7c8f94567ce12ea0c718f26e3bc495bd3d08c06c47e0"');
});

it('keeps the published 1.3.4 (27) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.4-27.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"b828c7c59af1f195ee5c7b09c102184cc494d957883a932cfaa31c9143ea5c1b"');
});

it('keeps the published 1.3.5 (28) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.5-28.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"35a1d8e5718c743c14cf9576e6f2cf19f6755697f393892ccdffbbe4b5be39d2"');
});

it('keeps the published 1.3.3 (26) APK address and digest after an update', async () => {
  const response = await HEAD(request(), ctx('AutoPost-1.3.3-26.apk'));
  expect(response.status).toBe(200);
  expect(response.headers.get('ETag')).toBe('"793fbdf5bf80cb7276390c214619fe1d00d344a96b49d146cb89d385916b7cec"');
});

it('resumes on matching release, restarts on a changed ETag, and supports revalidation', async () => {
  const part = await GET(request({Range:'bytes=2-', 'If-Range':'"fixture-digest"'}),ctx());
  expect(part.status).toBe(206);
  expect(part.headers.get('Content-Range')).toBe('bytes 2-5/6');
  expect(await part.text()).toBe('cdef');
  const suffix = await GET(request({Range:'bytes=-2','If-Range':modified}),ctx());
  expect(await suffix.text()).toBe('ef');
  const whole = await GET(request({Range:'bytes=2-','If-Range':'"old"'}),ctx());
  expect(whole.status).toBe(200);
  expect(await whole.text()).toBe('abcdef');
  expect((await GET(request({'If-None-Match':'W/"fixture-digest"'}),ctx())).status).toBe(304);
});

it.each(['bytes=9-','bytes=3-1','bytes=-0'])('rejects unsatisfiable range %s without offering a download', async range => {
  const result = await GET(request({Range:range}),ctx());
  expect(result.status).toBe(416);
  expect(result.headers.get('Content-Range')).toBe('bytes */6');
  expect(result.headers.has('Content-Disposition')).toBe(false);
});
