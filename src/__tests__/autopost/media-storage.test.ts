// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createServer, request as openRequest } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/db', async importOriginal => {
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) return importOriginal();
  return { db: { $transaction: async (work: (tx: unknown) => unknown) => work({ $queryRaw: async () => [{ locked: 1 }] }) } };
});

let browserUserId: string;
vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: browserUserId } }) }));

let root: string;
let media: typeof import('@/lib/autopost/media');
let http: typeof import('@/app/api/v1/mobile/media/[user]/[file]/route');
let fixture: Buffer;

beforeAll(async () => {
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) {
    const { db } = await import('@/server/db');
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  }
  root = await mkdtemp(join(tmpdir(), 'autopost-storage-test-'));
  vi.stubEnv('AUTOPOST_MEDIA_DIR', root);
  vi.stubEnv('AUTH_SECRET', 'test-media-secret');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://fixture.invalid');
  fixture = process.env.AUTOPOST_MEDIA_TEST_VIDEO
    ? await readFile(process.env.AUTOPOST_MEDIA_TEST_VIDEO)
    : Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 1, 2, 3, 4]);
  media = await import('@/lib/autopost/media');
  http = await import('@/app/api/v1/mobile/media/[user]/[file]/route');
});

afterAll(async () => {
  if (process.env.AUTOPOST_DISPATCH_TEST_DIR) {
    await (await import('@/server/db')).db.$disconnect();
  }
  if (root) await rm(root, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

function upload(user: string, bytes = fixture) {
  return media.storeVideo(user, new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0, 7));
      controller.enqueue(bytes.subarray(7));
      controller.close();
    },
  }));
}

function source(user: string, file: { fileId: string; ext: string }) {
  const url = media.mediaUrl(user, file.fileId, 'video', file.ext);
  return { path: media.localPathFromUrl(url)!, url };
}

describe('Autopost video storage', () => {
  it('cleans a partially written HTTP upload after disconnect and accepts the complete retry', async () => {
    const { uploadVideoRequest } = await import('@/lib/autopost/upload-request');
    const user = 'interrupted_http';
    const receipts: {status: number; body: {error?: {code: string}; fileId?: string}}[] = [];
    const server = createServer(async (incoming, outgoing) => {
      try {
        const req = new Request('http://localhost/uploads', {
          method: 'POST', headers: {'content-length': String(incoming.headers['content-length'])},
          body: Readable.toWeb(incoming), duplex: 'half',
        } as RequestInit);
        const response = await uploadVideoRequest(req, user);
        const body = await response.json();
        receipts.push({status: response.status, body});
        if (!outgoing.destroyed) outgoing.writeHead(response.status).end(JSON.stringify(body));
      } catch {
        outgoing.destroy();
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const url = 'http://127.0.0.1:' + address.port + '/uploads';
    const partial = openRequest(url, {method:'POST', headers: {'content-length': fixture.length}});
    partial.on('error', () => { /* An intentional socket reset may emit ECONNRESET. */ });
    try {
      const prefix = fixture.subarray(0, Math.min(4096, fixture.length - 1));
      partial.write(prefix);
      await vi.waitFor(async () => {
        const file = (await readdir(join(root,user))).find(name => name.endsWith('.part'));
        expect(file).toBeTruthy();
        expect((await stat(join(root,user,file!))).size).toBe(prefix.length);
      });
      partial.destroy();
      await vi.waitFor(() => expect(receipts[0]).toMatchObject({status:400,body:{error:{code:'aborted'}}}));
      expect((await readdir(join(root,user))).filter(name => name !== '.source-index')).toEqual([]);
      expect((await readdir(join(root,'.incoming'))).filter(name => name.startsWith(user+'.'))).toEqual([]);
      const retry = await fetch(url, {method:'POST',body:new Uint8Array(fixture)});
      expect(retry.status).toBe(201);
      const saved = await retry.json();
      const persisted = await readFile(source(user,{fileId:saved.fileId, ext:'mp4'}).path);
      expect(persisted.equals(fixture)).toBe(true);
      expect((await readdir(join(root,user))).filter(name => name.endsWith('.mp4'))).toHaveLength(1);
    } finally {
      partial.destroy();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('discards a source that ended early and accepts a complete retry', async () => {
    const user = 'incomplete_upload';
    const stream = () => new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(fixture); controller.close(); },
    });
    await expect(media.storeVideo(user,stream(),fixture.length + 1024)).rejects.toMatchObject({code:'aborted'});
    const stored = await media.storeVideo(user,stream(),fixture.length);
    const path = source(user,stored).path;
    const names = await readdir(join(path,'..'));
    expect(names.filter(name=>name.endsWith('.mp4'))).toEqual([basename(path)]);
    expect(names.some(name=>name.endsWith('.part'))).toBe(false);
    expect(stored.size).toBe(fixture.length);
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('retains one shared URL until both channel deliveries complete', async () => {
    const { db } = await import('@/server/db');
    const { releaseCompletedMedia } = await import('@/lib/autopost/release-media');
    const userId = randomUUID();
    await db.user.create({ data: { id: userId, email: userId + '@example.invalid' } });
    const video = source(userId, await upload(userId));
    const makeJob = async (platform: 'YOUTUBE' | 'INSTAGRAM') => {
      const channel = await db.channel.create({ data: { id: randomUUID(), userId, title: 'Fixture', platform } });
      return db.uploadJob.create({ data: { userId, channelId: channel.id, title: 'Fixture', videoUrl: video.url,
        targetPlatform: platform, consumerRef: 'autopost-app', status: platform === 'YOUTUBE' ? 'COMPLETED' : 'QUEUED' } });
    };
    const first = await makeJob('YOUTUBE');
    const second = await makeJob('INSTAGRAM');
    for (const status of ['QUEUED','UPLOADING','FAILED','CANCELLED'] as const) {
      await db.uploadJob.update({ where: { id: second.id }, data: { status } });
      await releaseCompletedMedia(first);
      expect((await readFile(video.path)).equals(fixture)).toBe(true);
    }
    await db.uploadJob.update({ where: { id: second.id }, data: { status: 'COMPLETED' } });
    await releaseCompletedMedia(second);
    expect(await media.openLocalMedia(video.url)).toBe('missing');
  });

  it('gives identical uploads independent IDs, ranges and release lifetimes', async () => {
    const user = 'storage_reader';
    const first = await upload(user);
    const second = await upload(user);
    expect(media.isFileId(first.fileId)).toBe(true);
    expect(second.fileId).not.toBe(first.fileId);
    const a = source(user, first);
    const b = source(user, second);
    expect((await stat(a.path)).ino).toBe((await stat(b.path)).ino);
    expect((await stat(a.path)).nlink).toBe(2);

    await media.removeMediaByUrl(a.url, { thumbUrl: media.mediaUrl(user, first.fileId, 'thumb') });
    expect(await media.findVideo(user, first.fileId)).toBeNull();
    expect(await media.findVideo(user, second.fileId)).toEqual({ ext: 'mp4', size: fixture.length });
    const response = await http.GET(new Request(b.url, { headers: { Range: 'bytes=0-11' } }),
      { params: Promise.resolve({ user, file: basename(b.path) }) });
    expect(response.status).toBe(206);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(fixture.subarray(0, 12));

    const opened = await media.openLocalMedia(b.url);
    expect(opened && opened !== 'missing' && Buffer.from(await new Response(opened.open()).arrayBuffer())).toEqual(fixture);
    await media.removeMediaByUrl(b.url, { thumbUrl: media.mediaUrl(user, second.fileId, 'thumb') });
    await media.removeMediaByUrl(b.url);
    expect(await media.openLocalMedia(b.url)).toBe('missing');
    expect(await readdir(join(root, user, '.source-index'))).toEqual([]);
    expect((await readdir(join(root, user))).filter(n => n !== '.source-index')).toEqual([]);
  });

  it('keeps different bytes and owners separate, including during account cleanup', async () => {
    const bytes = Buffer.from(fixture);
    bytes[bytes.length - 1] ^= 1;
    const user = 'storage_author_a';
    const other = 'storage_author_b';
    const a = source(user, await upload(user));
    const b = source(user, await upload(user, bytes));
    const c = source(other, await upload(other));
    expect(new Set((await Promise.all([a, b, c].map(x => stat(x.path)))).map(s => s.ino)).size).toBe(3);
    await media.removeUserMedia(user);
    expect(await readFile(c.path)).toEqual(fixture);
  });

  it('handles old flat files and repairs an index entry left by an old worker', async () => {
    const user = 'storage_legacy';
    const a = source(user, await upload(user));
    await unlink(a.path);
    const b = source(user, await upload(user));
    expect(await readFile(b.path)).toEqual(fixture);
    const oldId = 'aa' + 'Z'.repeat(30);
    const old = source(user, { fileId: oldId, ext: 'mp4' });
    await writeFile(old.path, fixture);
    expect(await media.findVideo(user, oldId)).toEqual({ ext: 'mp4', size: fixture.length });
    await media.removeMediaByUrl(old.url);
    expect(await media.findVideo(user, oldId)).toBeNull();
    expect(await readFile(b.path)).toEqual(fixture);
  });

  it('releases temporary storage for empty files and invalid containers', async () => {
    const user = 'storage_invalid';
    await expect(upload(user, Buffer.alloc(0))).rejects.toMatchObject({ code: 'empty' });
    await expect(upload(user, Buffer.alloc(64))).rejects.toMatchObject({ code: 'not_video' });
    expect(await readdir(join(root, user))).toEqual(['.source-index']);
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('shares one inode across concurrent transactions and releases the last link', async () => {
    const user = 'storage_parallel';
    const files = await Promise.all(Array.from({ length: 5 }, () => upload(user)));
    const sources = files.map(f => source(user, f));
    expect(new Set(files.map(f => f.fileId)).size).toBe(5);
    const stats = await Promise.all(sources.map(s => stat(s.path)));
    expect(new Set(stats.map(s => s.ino)).size).toBe(1);
    expect(stats[0].nlink).toBe(5);
    await Promise.all(sources.slice(0, 4).map(s => media.removeMediaByUrl(s.url)));
    expect((await stat(sources[4].path)).nlink).toBe(1);
    expect(await readFile(sources[4].path)).toEqual(fixture);
    const [, replacement] = await Promise.all([media.removeMediaByUrl(sources[4].url), upload(user)]);
    const newest = source(user, replacement);
    expect((await stat(newest.path)).nlink).toBe(1);
    expect(await readFile(newest.path)).toEqual(fixture);
    await media.removeMediaByUrl(newest.url);
    expect(await readdir(join(root, user, '.source-index'))).toEqual([]);
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('schedules independent mobile and web posts from identical uploads', async () => {
    const { db } = await import('@/server/db');
    const { generateApiKey } = await import('@/lib/api-keys');
    const { AGE_COOKIE, onlineReceipt } = await import('@/lib/autopost/eligibility-server');
    const nativeUpload = await import('@/app/api/v1/mobile/uploads/route');
    const webUpload = await import('@/app/api/v1/autopost-web/uploads/route');
    const nativePosts = await import('@/app/api/v1/mobile/posts/route');
    const webPosts = await import('@/app/api/v1/autopost-web/route');

    const owner = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
    browserUserId = owner.id;
    const apiKey = await generateApiKey(owner.id, 'integration fixture');
    const origin = 'https://fixture.invalid';
    const nativeHeaders = { 'X-Forge-Key': apiKey.fullKey };
    const webHeaders = { origin, cookie: AGE_COOKIE + '=' + onlineReceipt() };
    const targets = [
      { prefix: '/api/v1/mobile', createPath: '/api/v1/mobile/posts', headers: nativeHeaders, upload: nativeUpload.POST, create: nativePosts.POST },
      { prefix: '/api/v1/autopost-web', createPath: '/api/v1/autopost-web', headers: webHeaders, upload: webUpload.POST, create: webPosts.POST },
    ];
    const results = await Promise.all(targets.map(async (target, index) => {
      const channel = await db.channel.create({ data: { id: randomUUID(), userId: owner.id, title: 'Fixture ' + index } });
      const upload = await target.upload(new Request(origin + target.prefix + '/uploads', {
        method: 'POST', headers: target.headers, body: new Uint8Array(fixture),
      }));
      expect(upload.status).toBe(201);
      const stored = await upload.json();
      expect(stored.size).toBe(fixture.length);
      const visibility = index === 0 ? 'private' : 'unlisted';
      const body = JSON.stringify({
        fileId: stored.fileId, channelId: channel.id, title: channel.title, publishAt: 'auto',
        visibility, madeForKids: false, confirmPublication: true,
      });
      const submit = () => target.create(new Request(origin + target.createPath, {
        method: 'POST', headers: { ...target.headers, 'Content-Type': 'application/json' }, body,
      }));
      const created = await submit();
      expect(created.status).toBe(201);
      const { post } = await created.json();
      expect(post).toMatchObject({ channelId: channel.id, visibility });
      const replay = await submit();
      expect(replay.status).toBe(200);
      expect((await replay.json()).post.id).toBe(post.id);
      return { postId: post.id, source: source(owner.id, { fileId: stored.fileId, ext: 'mp4' }) };
    }));
    expect(results[0].postId).not.toBe(results[1].postId);
    expect(results[0].source.path).not.toBe(results[1].source.path);
    expect((await stat(results[0].source.path)).ino).toBe((await stat(results[1].source.path)).ino);
    expect(await db.uploadJob.count({ where: { userId: owner.id } })).toBe(2);
    await media.removeMediaByUrl(results[0].source.url);
    expect(await readFile(results[1].source.path)).toEqual(fixture);
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR || !process.env.AUTOPOST_MEDIA_TEST_VIDEO)(
    'schedules the same MP4 through the client routes for all three networks and isolates rejected options', async () => {
      const { db } = await import('@/server/db');
      const { generateApiKey } = await import('@/lib/api-keys');
      const { AGE_COOKIE, onlineReceipt } = await import('@/lib/autopost/eligibility-server');
      const { sealToken } = await import('@/lib/autopost/social/security');
      const { SocialApi } = await import('@/lib/autopost/social/api');
      const mobileUploads = await import('@/app/api/v1/mobile/uploads/route');
      const webUploads = await import('@/app/api/v1/autopost-web/uploads/route');
      const mobilePosts = await import('@/app/api/v1/mobile/posts/route');
      const webPosts = await import('@/app/api/v1/autopost-web/route');
      const owner = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
      browserUserId = owner.id;
      vi.stubEnv('AUTH_SECRET', 'local-test-only-media-posts-three-networks');
      vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', owner.id);
      vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'fixture-ig');
      vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'fixture-ig-secret');
      vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_KEY', 'fixture-tt');
      vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_SECRET', 'fixture-tt-secret');
      const origin = 'https://fixture.invalid';
      const key = await generateApiKey(owner.id, 'iPhone fixture');
      const web = { headers: { origin, cookie: AGE_COOKIE + '=' + onlineReceipt() }, upload: webUploads.POST, create: webPosts.POST,
        path: '/api/v1/autopost-web', posts: '/api/v1/autopost-web' };
      const mobile = { headers: { 'X-Forge-Key': key.fullKey }, upload: mobileUploads.POST, create: mobilePosts.POST,
        path: '/api/v1/mobile', posts: '/api/v1/mobile/posts' };
      const settings = { privacyLevel: 'SELF_ONLY', consent: true, allowComments: false, allowDuet: false, allowStitch: false,
        brandOrganic: false, brandedContent: false };
      const creator = vi.spyOn(SocialApi.prototype, 'creatorInfo').mockResolvedValue({
        creator_username: 'fixture', creator_nickname: 'Demo', privacy_level_options: ['SELF_ONLY'],
        duet_disabled: true, stitch_disabled: true, comment_disabled: true, max_video_post_duration_sec: 600,
      });
      try {
        const times = [1, 2, 3].map(hours => new Date(Date.now() + hours * 3_600_000).toISOString());
        const destinations = [
          { platform: 'YOUTUBE', client: mobile, visibility: 'unlisted', channelId: randomUUID() },
          { platform: 'INSTAGRAM', client: web, visibility: 'public', channelId: 'ig:' + randomUUID() },
          { platform: 'TIKTOK', client: mobile, visibility: 'private', channelId: 'tt:' + randomUUID() },
        ] as const;
        const sourceInodes = new Set<number>();
        for (const [index, dest] of destinations.entries()) {
          const { client, channelId, platform, visibility } = dest;
          await db.channel.create({ data: { id: channelId, userId: owner.id, platform, title: platform } });
          const upload = await client.upload(new Request(origin + client.path + '/uploads', {
            method: 'POST', headers: client.headers, body: new Uint8Array(fixture),
          }));
          expect(upload.status).toBe(201);
          const stored = await upload.json();
          expect(stored.durationSec).toBeGreaterThan(0);
          sourceInodes.add((await stat(source(owner.id, { fileId: stored.fileId, ext: 'mp4' }).path)).ino);
          const submit = (extra: object) => client.create(new Request(origin + client.posts, {
            method: 'POST', headers: { ...client.headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: stored.fileId, title: platform, channelId, publishAt: times[index],
              visibility, confirmPublication: true, ...extra }),
          }));
          const options = platform === 'TIKTOK' ? { tikTokOptions: settings } : platform === 'YOUTUBE' ? { madeForKids: false } : {};
          if (platform === 'TIKTOK') {
            await db.account.create({ data: { userId: owner.id, type: 'oauth', provider: 'autopost_tiktok',
              providerAccountId: channelId, session_state: 'fixture-tt', expires_at: Math.floor(Date.now() / 1000) + 3600,
              access_token: sealToken('fixture-token', owner.id + ':tiktok:' + channelId + ':access') } });
            const refused = await submit({ tikTokOptions: { ...settings, privacyLevel: 'PUBLIC_TO_EVERYONE' } });
            expect(refused.status).toBe(400);
            // Before the TikTok Direct Post audit only Only me is accepted, with a reason the person can act on.
            expect(await refused.json()).toMatchObject({ error: { code: 'tiktok_private_only',
              message: 'Until TikTok finishes its review, videos can only be posted as private' } });
            expect(await db.uploadJob.count({ where: { userId: owner.id } })).toBe(2);
          }
          const created = await submit(options);
          expect(created.status).toBe(201);
          const { post } = await created.json();
          expect(post).toMatchObject({ channelId, visibility, publishAt: times[index], platformUrl: null, status: 'scheduled' });
          const replay = await submit(options);
          expect(replay.status).toBe(200);
          expect((await replay.json()).post.id).toBe(post.id);
        }
        expect(sourceInodes.size).toBe(1);
        const queued = await db.uploadJob.findMany({ where: { userId: owner.id }, orderBy: { scheduledAt: 'asc' } });
        expect(queued.map(job => [job.targetPlatform, job.privacyStatus, job.scheduledAt?.toISOString()]))
          .toEqual(destinations.map((dest, i) => [dest.platform, dest.visibility, times[i]]));
        expect(creator).toHaveBeenCalledTimes(2);
      } finally {
        creator.mockRestore();
      }
    },
  );
});
