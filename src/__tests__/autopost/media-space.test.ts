// @vitest-environment node
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const free = vi.hoisted(() => ({ bytes: 0 }));
const browser = vi.hoisted(() => ({ userId: '' }));
vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: browser.userId } }) }));
vi.mock('node:fs/promises', async original => ({
  ...await original<typeof import('node:fs/promises')>(),
  statfs: async () => ({ bsize: 1, bavail: free.bytes }),
}));
vi.mock('@/server/db', async original => {
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) return original();
  let turn = Promise.resolve<unknown>(null);
  return { db: { $transaction: (work: (tx: unknown) => Promise<unknown>) => {
    const result = turn.then(() => work({ $queryRaw: async () => [{ locked: 1 }] }));
    turn = result.catch(() => undefined);
    return result;
  } } };
});

import { MEDIA_HEADROOM, isStorageFull } from '@/lib/autopost/media-space';

let root: string;
const nonce = (n: number) => String(n).padStart(32, '0');
const owner = 'fixture_owner';
const other = 'other_fixture';
async function transfer(n: number, length?: number, user = owner) {
  const directory = join(root, user);
  await mkdir(directory, { recursive: true });
  const part = join(directory, nonce(n) + '.part');
  await writeFile(part, '');
  const { UploadSpace } = await import('@/lib/autopost/media-space');
  return { part, hold: new UploadSpace(root, user, nonce(n), length) };
}
beforeAll(async () => {
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) {
    const { db } = await import('@/server/db');
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  }
  root = await mkdtemp(join(tmpdir(), 'aps-space-'));
  vi.stubEnv('AUTOPOST_MEDIA_DIR', root);
  vi.stubEnv('AUTH_SECRET', 'test-media-only');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://fixture.invalid');
});
beforeEach(() => { free.bytes = MEDIA_HEADROOM + 100; });
afterAll(async () => {
  if (root) await rm(root, {recursive: true, force: true});
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) await (await import('@/server/db')).db.$disconnect();
  vi.unstubAllEnvs();
});

describe('shared media capacity', () => {
  it('admits only one of two competing reservations and lets the other retry after release', async () => {
    const transfers = await Promise.all([transfer(1, 60), transfer(2, 60, other)]);
    const both = await Promise.allSettled(transfers.map(t => t.hold.ensure(0)));
    expect(both.map(x=>x.status).sort()).toEqual(['fulfilled','rejected']);
    const rejected = both.findIndex(x=>x.status==='rejected');
    expect((both[rejected] as PromiseRejectedResult).reason).toMatchObject({ code: 'storage_full' });
    await transfers[1-rejected].hold.release();
    await transfers[rejected].hold.ensure(0);
    await transfers[rejected].hold.release();
  });

  it('does not charge both the whole reservation and bytes already written', async () => {
    const a = await transfer(3, 70);
    await a.hold.ensure(0);
    await writeFile(a.part, Buffer.alloc(25));
    free.bytes -= 25;
    const b = await transfer(4, 30, other);
    await b.hold.ensure(0);
    const c = await transfer(5, 1);
    await expect(c.hold.ensure(0)).rejects.toMatchObject({ code: 'storage_full' });
    await Promise.all([a.hold.release(), b.hold.release()]);
  });

  it('charges streaming growth and recovers a stale unfinished transfer without removing a finished file', async () => {
    const a = await transfer(6);
    await a.hold.ensure(0);
    await a.hold.ensure(55);
    await expect(a.hold.ensure(101)).rejects.toMatchObject({code:'storage_full'});
    const old = new Date(Date.now()-2*3600000);
    await utimes(a.part, old, old);
    const registry = join(root,'.incoming');
    const marker = (await readdir(registry)).find(x => x.includes(nonce(6)))!;
    await utimes(join(registry,marker),old,old);
    const finished = join(root,owner,nonce(6)+'.mp4');
    await writeFile(finished,'existing video');
    const b = await transfer(7, 100);
    await b.hold.ensure(0);
    await expect(readFile(a.part)).rejects.toMatchObject({code:'ENOENT'});
    expect(await readFile(finished,'utf8')).toBe('existing video');
    await Promise.all([a.hold.release(), b.hold.release()]);
  });

  it('returns a retryable HTTP error before accepting a declared file or while receiving an unbounded stream', async () => {
    const { uploadVideoRequest } = await import('@/lib/autopost/upload-request');
    const bytes = Buffer.from([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]);
    for (const headers of [{ 'content-length':'101' }, {}]) {
      free.bytes = MEDIA_HEADROOM + (Object.keys(headers).length ? 100 : 12);
      let pulls = 0;
      const body = new ReadableStream<Uint8Array>({ pull(controller) { pulls++; controller.enqueue(bytes); controller.close(); } }, { highWaterMark: 0 });
      const req = new Request('https://fixture.invalid/uploads', {method:'POST',headers:headers as HeadersInit,body,duplex:'half'} as RequestInit);
      const res = await uploadVideoRequest(req,'route_fixture');
      expect(res.status).toBe(507);
      expect((await res.json()).error.code).toBe('storage_full');
      expect(pulls).toBe(Object.keys(headers).length ? 0 : 1);
      expect(await readdir(join(root,'route_fixture'))).toEqual(['.source-index']);
      expect(await readdir(join(root,'.incoming'))).toEqual([]);
    }
  });

  it('rechecks space during a known-length transfer if another service fills the volume', async () => {
    const step = 16 * 1024 * 1024;
    free.bytes = MEDIA_HEADROOM + 2 * step;
    const a = await transfer(8, 2 * step);
    await a.hold.ensure(0);
    free.bytes = MEDIA_HEADROOM + 1;
    await expect(a.hold.ensure(step)).rejects.toMatchObject({ code: 'storage_full' });
    await a.hold.release();
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('retries through the authenticated mobile and browser upload routes', async () => {
    const { db } = await import('@/server/db');
    const { generateApiKey } = await import('@/lib/api-keys');
    const { AGE_COOKIE, onlineReceipt } = await import('@/lib/autopost/eligibility-server');
    const mobile = await import('@/app/api/v1/mobile/uploads/route');
    const web = await import('@/app/api/v1/autopost-web/uploads/route');
    const user = await db.user.create({ data: { email: 'upload-space@example.invalid' } });
    browser.userId = user.id;
    const key = await generateApiKey(user.id, 'local storage test');
    const bytes = Buffer.from([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]);
    const targets: Array<{ route: (req: Request) => Promise<Response>; headers: Record<string,string>; path: string }> = [
      { route: mobile.POST, headers: { 'X-Forge-Key': key.fullKey }, path: 'mobile' },
      { route: web.POST, headers: { origin: 'https://fixture.invalid', cookie: AGE_COOKIE + '=' + onlineReceipt() }, path: 'autopost-web' },
    ];
    for (const target of targets) {
      const send = () => target.route(new Request('https://fixture.invalid/api/v1/' + target.path + '/uploads', {
        method: 'POST', body: bytes, headers: { ...target.headers, 'content-length': String(bytes.length) },
      }));
      free.bytes = MEDIA_HEADROOM + 1;
      const denied = await send();
      expect(denied.status).toBe(507);
      expect((await denied.json()).error.code).toBe('storage_full');
      free.bytes = MEDIA_HEADROOM + bytes.length;
      const retry = await send();
      expect(retry.status).toBe(201);
      expect(await retry.json()).toMatchObject({ size: bytes.length, fileId: expect.any(String) });
    }
    expect(await db.uploadJob.count({ where: { userId: user.id } })).toBe(0);
    expect(await readdir(join(root,'.incoming'))).toEqual([]);
  });

  it.each(['ENOSPC', 'EDQUOT'])('preserves the filesystem capacity signal %s during a transfer', async code => {
    const { uploadVideoRequest } = await import('@/lib/autopost/upload-request');
    const error = Object.assign(new Error('simulated filesystem capacity error'), { code });
    const body = new ReadableStream<Uint8Array>({ pull(controller) { controller.error(error); } }, { highWaterMark: 0 });
    const response = await uploadVideoRequest(new Request('https://fixture.invalid/uploads', {
      method: 'POST', body, duplex: 'half',
    } as RequestInit), 'disk_error_fixture');
    expect(isStorageFull(error)).toBe(true);
    expect(response.status).toBe(507);
    expect((await response.json()).error.code).toBe('storage_full');
    expect(await readdir(join(root,'disk_error_fixture'))).toEqual(['.source-index']);
    expect(await readdir(join(root,'.incoming'))).toEqual([]);
  });
});
