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

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('YouTube API retention command', () => {
  let owner: string;
  let oldYouTube: string;
  let currentYouTube: string;
  let instagram: string;
  let tiktok: string;

  const launch = (...args: string[]) => run(process.execPath, [entry, ...args]);
  async function channel(platform: ChannelPlatform, daysOld: number) {
    const id = randomUUID();
    const updatedAt = new Date(Date.now() - day * daysOld);
    await db.channel.create({ data: {
      id, userId: owner, platform, title: 'Synthetic channel', updatedAt,
      autopost: { create: { slotTimes: ['10:15', '14:50'] } },
      uploadJobs: { create: {
        userId: owner, title: 'Synthetic planned post', videoUrl: 'https://example.invalid/video.mp4',
        targetPlatform: platform, consumerRef: 'autopost-app', scheduledAt: new Date(Date.now() + day),
      } },
    } });
    return id;
  }
  async function expectIntact(id: string) {
    const record = await db.channel.findUnique({ where: { id }, include: { autopost: true, uploadJobs: true } });
    expect(record?.autopost?.slotTimes).toEqual(['10:15', '14:50']);
    expect(record?.uploadJobs).toHaveLength(1);
    expect(record?.uploadJobs[0].status).toBe('QUEUED');
    expect(record?.uploadJobs[0].scheduledAt).toBeInstanceOf(Date);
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
    oldYouTube = await channel('YOUTUBE', 31);
    currentYouTube = await channel('YOUTUBE', 29);
    instagram = await channel('INSTAGRAM', 45);
    tiktok = await channel('TIKTOK', 60);
  });
  afterEach(async () => {
    if (owner) await db.user.delete({ where: { id: owner } });
  });
  afterAll(() => db.$disconnect());

  it('counts only stale YouTube rows in a dry run, preserving every schedule', async () => {
    expect((await launch('--dry-run')).stdout).toContain('would delete 1');
    for (const id of [oldYouTube, currentYouTube, instagram, tiktok]) await expectIntact(id);
  });
  it('preserves other platforms and fresh YouTube rows during the scheduled cleanup', async () => {
    expect((await launch()).stdout).toContain('deleted 1');
    expect(await db.channel.count({ where: { id: oldYouTube } })).toBe(0);
    for (const id of [currentYouTube, instagram, tiktok]) await expectIntact(id);
    expect((await launch()).stdout).toContain('deleted 0');
  });
  it('rejects an unknown mode before deleting anything', async () => {
    await expect(launch('--dryrun')).rejects.toMatchObject({ code: 1 });
    for (const id of [oldYouTube, currentYouTube, instagram, tiktok]) await expectIntact(id);
  });
});
