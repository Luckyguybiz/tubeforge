// @vitest-environment node
/**
 * One uploaded file to several channels on PostgreSQL with real media storage: the replay key is file plus channel,
 * the stored file lives until its last post no longer needs it, and the batch route answers per post.
 * Run through scripts/test-autopost-dispatch.sh.
 */
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { ChannelPlatform } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => {
  // Hoisted above the imports: node built-ins are loaded here directly. MEDIA_DIR is read when media.ts loads.
  const { mkdtempSync } = require('node:fs') as typeof import('node:fs');
  const { tmpdir } = require('node:os') as typeof import('node:os');
  const { join } = require('node:path') as typeof import('node:path');
  const root = mkdtempSync(join(tmpdir(), 'autopost-multipost-'));
  process.env.AUTOPOST_MEDIA_DIR = root;
  process.env.AUTH_SECRET = 'multipost-secret';
  process.env.NEXT_PUBLIC_APP_URL = 'https://fixture.invalid';
  return { root, userId: '' };
});

vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => ({ userId: env.userId, apiKeyId: null }) }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('one file to several channels on PostgreSQL', () => {
  let db: typeof import('@/server/db').db;
  let media: typeof import('@/lib/autopost/media');
  const fixture = Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 1, 2, 3, 4]);

  beforeAll(async () => {
    db = (await import('@/server/db')).db;
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
    media = await import('@/lib/autopost/media');
  });
  afterAll(async () => {
    await db?.$disconnect();
    rmSync(env.root, { recursive: true, force: true });
  });
  beforeEach(async () => {
    vi.unstubAllEnvs();
    env.userId = (await db.user.create({ data: { email: randomUUID() + '@example.invalid' } })).id;
  });

  const upload = () => media.storeVideo(env.userId, new ReadableStream({
    start(controller) { controller.enqueue(fixture); controller.close(); },
  }));
  const channel = async (platform: ChannelPlatform = 'YOUTUBE') =>
    (await db.channel.create({ data: { id: randomUUID(), userId: env.userId, title: 'Fixture ' + platform, platform } })).id;
  const call = async (path: string, body: unknown) => {
    const route = path === '/batch'
      ? await import('@/app/api/v1/mobile/posts/batch/route')
      : await import('@/app/api/v1/mobile/posts/route');
    const res = await route.POST(new Request('https://fixture.invalid/api/v1/mobile/posts' + (path === '/batch' ? '/batch' : ''), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json() };
  };
  const single = (channelId: string, fileId: string, extra: Record<string, unknown> = {}) => call('', {
    channelId, fileId, title: 'Clip', publishAt: 'auto', visibility: 'private', madeForKids: false, ...extra,
  });
  const stored = async (fileId: string) => (await media.findVideo(env.userId, fileId)) !== null;

  it('creates one post per channel for the same file and replays the same channel', async () => {
    const [first, second] = [await channel(), await channel()];
    const { fileId } = await upload();

    const a = await single(first, fileId);
    expect(a.status).toBe(201);
    const again = await single(first, fileId);
    expect(again.status).toBe(200);
    expect(again.body.post.id).toBe(a.body.post.id);

    const b = await single(second, fileId);
    expect(b.status).toBe(201);
    expect(b.body.post.id).not.toBe(a.body.post.id);
    expect(b.body.post.channelId).toBe(second);

    const changed = await single(first, fileId, { title: 'Changed' });
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('post_already_created');

    const jobs = await db.uploadJob.findMany({ where: { userId: env.userId }, orderBy: { createdAt: 'asc' } });
    expect(jobs.map(job => job.channelId)).toEqual([first, second]);
    expect(new Set(jobs.map(job => job.videoUrl)).size).toBe(1);
    expect(jobs.every(job => job.idempotencyKey === fileId)).toBe(true);
  });

  it('keeps the file until the last post of it is published, then refuses a new post for it', async () => {
    const { releaseCompletedMedia } = await import('@/lib/autopost/release-media');
    const [first, second, third] = [await channel(), await channel(), await channel()];
    const { fileId } = await upload();
    const a = (await single(first, fileId)).body.post.id as string;
    const b = (await single(second, fileId)).body.post.id as string;

    // The first network publishes: the second still reads the same stored file.
    const done = await db.uploadJob.update({ where: { id: a }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await releaseCompletedMedia(done);
    expect(await stored(fileId)).toBe(true);
    const second2 = await db.uploadJob.findUniqueOrThrow({ where: { id: b } });
    const opened = await media.openLocalMedia(second2.videoUrl);
    expect(opened && opened !== 'missing' && Buffer.from(await new Response(opened.open()).arrayBuffer())).toEqual(fixture);

    // A cancelled or failed post can come back, so it keeps the file too.
    for (const status of ['CANCELLED', 'FAILED'] as const) {
      await db.uploadJob.update({ where: { id: b }, data: { status } });
      await releaseCompletedMedia(done);
      expect(await stored(fileId)).toBe(true);
    }

    const last = await db.uploadJob.update({ where: { id: b }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await releaseCompletedMedia(last);
    expect(await stored(fileId)).toBe(false);

    const late = await single(third, fileId);
    expect(late.status).toBe(404);
    expect(late.body.error.code).toBe('file_missing');
    // The published posts still answer their own replays.
    expect((await single(first, fileId)).body.post.id).toBe(a);
  });

  it('keeps a shared file when one of its channels is disconnected', async () => {
    const { disconnectChannel } = await import('@/lib/autopost/account');
    const [first, second] = [await channel(), await channel()];
    const { fileId } = await upload();
    await single(first, fileId);
    await single(second, fileId);
    const who = { userId: env.userId, apiKeyId: 'fixture', ip: '127.0.0.1', userAgent: null };

    await disconnectChannel(who, first);
    expect(await stored(fileId)).toBe(true);
    expect(await db.uploadJob.count({ where: { userId: env.userId } })).toBe(1);

    await disconnectChannel(who, second);
    expect(await stored(fileId)).toBe(false);
  });

  it('creates batch posts with partial success and replays them on a repeated call', async () => {
    const [youtube, other, instagram, x] = [await channel(), await channel(), await channel('INSTAGRAM'), await channel('X')];
    const { fileId } = await upload();
    const body = { fileId, posts: [
      { channelId: youtube, title: 'Clip', madeForKids: false },
      { channelId: 'not-mine', title: 'Clip' },
      { channelId: instagram, title: 'Clip', visibility: 'private' },
      { channelId: other },
      { channelId: x, title: 'Clip' },
      { channelId: other, title: 'Clip', visibility: 'unlisted', madeForKids: true },
    ] };
    const res = await call('/batch', body);
    expect(res.status).toBe(207);
    const summary = (results: { channelId: string; post?: { id: string }; error?: { code: string } }[]) =>
      results.map(r => [r.channelId, r.post ? 'post' : r.error?.code]);
    expect(summary(res.body.results)).toEqual([
      [youtube, 'post'], ['not-mine', 'channel_not_found'], [instagram, 'social_settings'],
      [other, 'title_empty'], [x, 'plan_limit'], [other, 'post'],
    ]);
    expect(res.body.results[4].error).toMatchObject({ limit: 'x_posts', plan: 'FREE', allowed: 0 });
    const created = await db.uploadJob.findMany({ where: { userId: env.userId } });
    expect(created.map(job => job.channelId).sort()).toEqual([youtube, other].sort());
    expect(created.find(job => job.channelId === other)?.privacyStatus).toBe('unlisted');

    // The empty-title post now meets the post its channel got later in the first call, with other settings.
    const retry = await call('/batch', body);
    expect(summary(retry.body.results)).toEqual([
      [youtube, 'post'], ['not-mine', 'channel_not_found'], [instagram, 'social_settings'],
      [other, 'post_already_created'], [x, 'plan_limit'], [other, 'post'],
    ]);
    expect(retry.body.results[0].post.id).toBe(res.body.results[0].post.id);
    expect(retry.body.results[5].post.id).toBe(res.body.results[5].post.id);
    expect(await db.uploadJob.count({ where: { userId: env.userId } })).toBe(2);
  });

  it('holds the plan batch size per call when plan limits are on', async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'true');
    const channels = [];
    for (let i = 0; i < 6; i++) channels.push(await channel());
    const { fileId } = await upload();
    const body = { fileId, posts: channels.map(channelId => ({ channelId, title: 'Clip', madeForKids: false })) };

    const res = await call('/batch', body);
    expect(res.status).toBe(207);
    expect(res.body.results.slice(0, 5).every((r: { post?: unknown }) => r.post)).toBe(true);
    expect(res.body.results[5]).toEqual({ channelId: channels[5], error: {
      code: 'plan_limit', message: 'The Free plan allows 5 posts in one batch. Upgrade to add more.', limit: 'batch', plan: 'FREE', allowed: 5,
    } });
    expect(await db.uploadJob.count({ where: { userId: env.userId } })).toBe(5);

    const retry = await call('/batch', body);
    expect(retry.body.results.map((r: { post?: unknown }) => Boolean(r.post))).toEqual([true, true, true, true, true, false]);
    expect(await db.uploadJob.count({ where: { userId: env.userId } })).toBe(5);

    // The single route has no batch limit; the queue limit (10 on Free) still applies to every post.
    expect((await single(channels[5], fileId, { visibility: 'public' })).status).toBe(201);
    expect(await readFile(media.localPathFromUrl(media.mediaUrl(env.userId, fileId, 'video', 'mp4'))!)).toEqual(fixture);
  });
});
