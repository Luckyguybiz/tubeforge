// @vitest-environment node
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { ChannelPlatform, PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const run = promisify(execFile);
const db = new PrismaClient();
const entry = resolve('scripts/youtube-data-cleanup.ts');
const day = 24 * 60 * 60 * 1000;
// No row here has a refresh token, so the command never calls Google.
const env = { ...process.env, AUTH_GOOGLE_ID: 'retention-test-client', AUTH_GOOGLE_SECRET: 'retention-test-secret' };
const ytId = () => ('UC' + randomUUID().replace(/-/g, '') + 'xxxxxxxx').slice(0, 24);

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('YouTube API retention command', { timeout: 60_000 }, () => {
  let owner: string;
  let scheduled: string;
  let published: string;
  let cacheWithEmptyGrant: string;
  let cache: string;
  let fresh: string;
  let instagram: string;
  let tiktok: string;
  const audit: Record<string, string> = {};
  const notices: Record<string, string> = {};

  // The same runner as the scheduled command (npx tsx).
  const launch = (...args: string[]) => run('npx', ['--yes', 'tsx', entry, ...args], { env });
  async function channel(id: string, platform: ChannelPlatform, daysOld: number, parts: { autopost?: boolean; job?: boolean } = {}) {
    await db.channel.create({ data: {
      id, userId: owner, platform, title: 'Synthetic channel', thumbnail: 'https://yt3.example/a.jpg', subscribers: 42,
      updatedAt: new Date(Date.now() - day * daysOld),
      ...(parts.autopost ? { autopost: { create: { slotTimes: ['10:15', '14:50'] } } } : {}),
      ...(parts.job ? { uploadJobs: { create: {
        userId: owner, title: 'Synthetic planned post', videoUrl: 'https://example.invalid/video.mp4',
        targetPlatform: platform, consumerRef: 'autopost-app', scheduledAt: new Date(Date.now() + day),
      } } } : {}),
    } });
    return id;
  }
  async function expectIntact(id: string, parts: { autopost?: boolean; job?: boolean } = { autopost: true, job: true }) {
    const record = await db.channel.findUnique({ where: { id }, include: { autopost: true, uploadJobs: true } });
    expect(record?.title).toBe('Synthetic channel');
    expect(record?.subscribers).toBe(42);
    if (parts.autopost) expect(record?.autopost?.slotTimes).toEqual(['10:15', '14:50']);
    if (parts.job) expect(record?.uploadJobs.map(j => j.status)).toEqual(['QUEUED']);
  }
  async function expectScrubbedKeepingWork(id: string, parts: { autopost?: boolean; job?: boolean }) {
    const record = await db.channel.findUnique({ where: { id }, include: { autopost: true, uploadJobs: true } });
    expect(record).toMatchObject({ title: 'YouTube channel', thumbnail: null, subscribers: 0 });
    if (parts.autopost) {
      expect(record?.autopost?.slotTimes).toEqual(['10:15', '14:50']);
      expect(record?.autopost?.connectionLostAt).toBeInstanceOf(Date);
    }
    if (parts.job) expect(record?.uploadJobs.map(j => j.status)).toEqual(['QUEUED']);
    expect(await db.auditLog.count({ where: { action: 'youtube.data_expired_cleanup', target: id } })).toBe(1);
  }

  beforeAll(async () => {
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity.name).toBe('autopost_dispatch_test');
    expect(identity.dir).toBe(process.env.AUTOPOST_DISPATCH_TEST_DIR);
  });
  beforeEach(async () => {
    owner = randomUUID();
    await db.user.create({ data: { id: owner, email: owner + '@example.invalid' } });
    scheduled = await channel(ytId(), 'YOUTUBE', 28, { autopost: true, job: true });
    published = await channel(ytId(), 'YOUTUBE', 31, { job: true });
    cacheWithEmptyGrant = await channel(ytId(), 'YOUTUBE', 40);
    await db.account.create({ data: { userId: owner, type: 'oauth', provider: 'google', providerAccountId: cacheWithEmptyGrant } });
    cache = await channel(ytId(), 'YOUTUBE', 35);
    fresh = await channel(ytId(), 'YOUTUBE', 20, { autopost: true, job: true });
    instagram = await channel(randomUUID(), 'INSTAGRAM', 45, { autopost: true, job: true });
    tiktok = await channel(randomUUID(), 'TIKTOK', 60, { autopost: true, job: true });

    const old = new Date(Date.now() - 40 * day);
    const recent = new Date(Date.now() - 10 * day);
    const row = (action: string, target: string, metadata: Record<string, string | number | boolean>, createdAt: Date) =>
      db.auditLog.create({ data: { userId: owner, action, target, metadata, createdAt } }).then(r => r.id);
    audit.oldWeb = await row('channel.disconnected', ytId(), { channelTitle: 'Some name', revokedAtGoogle: true }, old);
    audit.recentWeb = await row('channel.disconnected', ytId(), { channelTitle: 'Some name', revokedAtGoogle: true }, recent);
    audit.oldApp = await row('autopost.channel.disconnect', ytId(), { title: 'Some name', jobs: 2 }, old);
    audit.oldOther = await row('autopost.channel.disconnect', 'ig:123', { title: 'Instagram name', jobs: 1 }, old);
    const notice = (message: string, createdAt: Date) =>
      db.notification.create({ data: { userId: owner, type: 'success', title: 'Channel connected', message, createdAt } }).then(n => n.id);
    notices.old = await notice('YouTube channel "Some name" has been connected', old);
    notices.recent = await notice('YouTube channel "Some name" has been connected', recent);
  });
  afterEach(async () => {
    await db.auditLog.deleteMany({ where: { id: { in: Object.values(audit) } } });
    await db.auditLog.deleteMany({ where: { userId: owner } });
    if (owner) await db.user.delete({ where: { id: owner } });
  });
  afterAll(() => db.$disconnect());

  it('a dry run counts the outcomes and changes nothing', async () => {
    const { stdout } = await launch('--dry-run');
    expect(stdout).toContain('stale 4: would be refreshed 0, would be scrubbed 2, would be deleted 2');
    expect(stdout).toContain('would be removed from 2 audit rows and 1 notices, dry run');
    expect(stdout).not.toContain('Some name');
    for (const id of [scheduled, fresh, instagram, tiktok]) await expectIntact(id);
    await expectIntact(published, { job: true });
    await expectIntact(cache, {});
    expect(await db.account.count({ where: { providerAccountId: cacheWithEmptyGrant } })).toBe(1);
    expect((await db.auditLog.findUnique({ where: { id: audit.oldWeb } }))?.metadata).toMatchObject({ channelTitle: 'Some name' });
  });

  it('keeps the person\'s work, removes the YouTube data and deletes only cache rows', async () => {
    const { stdout } = await launch();
    expect(stdout).toContain('stale 4: refreshed 0, scrubbed 2, deleted 2, already clean 0, left for next night 0');
    expect(stdout).toContain('removed from 2 audit rows and 1 notices');

    await expectScrubbedKeepingWork(scheduled, { autopost: true, job: true });
    await expectScrubbedKeepingWork(published, { job: true });
    expect(await db.channel.count({ where: { id: { in: [cache, cacheWithEmptyGrant] } } })).toBe(0);
    expect(await db.account.count({ where: { providerAccountId: cacheWithEmptyGrant } })).toBe(0);
    for (const id of [fresh, instagram, tiktok]) await expectIntact(id);

    expect((await db.auditLog.findUnique({ where: { id: audit.oldWeb } }))?.metadata).toEqual({ revokedAtGoogle: true });
    expect((await db.auditLog.findUnique({ where: { id: audit.oldApp } }))?.metadata).toEqual({ jobs: 2 });
    expect((await db.auditLog.findUnique({ where: { id: audit.recentWeb } }))?.metadata).toMatchObject({ channelTitle: 'Some name' });
    expect((await db.auditLog.findUnique({ where: { id: audit.oldOther } }))?.metadata).toMatchObject({ title: 'Instagram name' });
    expect((await db.notification.findUnique({ where: { id: notices.old } }))?.message).toBe('A YouTube channel has been connected');
    expect((await db.notification.findUnique({ where: { id: notices.recent } }))?.message).toContain('Some name');

    expect((await launch()).stdout).toContain('stale 0: refreshed 0, scrubbed 0, deleted 0');
  });

  it('rejects an unknown mode before changing anything', async () => {
    await expect(launch('--dryrun')).rejects.toMatchObject({ code: 1 });
    for (const id of [scheduled, fresh, instagram, tiktok]) await expectIntact(id);
    await expectIntact(cache, {});
  });
});
