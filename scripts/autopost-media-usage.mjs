// Run from the server project with its usual environment. Outputs only aggregates.
import { lstat, opendir, statfs } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const directory = resolve(process.env.AUTOPOST_MEDIA_DIR || '/mnt/storage/tubeforge/autopost-media');
const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co').origin;
const mediaPrefix = origin + '/api/v1/mobile/media/';
const day = 86400000;
const started = Date.now();
const exposureOrder = ['active', 'failed', 'cancelled', 'completed', 'noJobFound'];
const byStatus = { QUEUED: 'active', UPLOADING: 'active', FAILED: 'failed', CANCELLED: 'cancelled', COMPLETED: 'completed' };
const empty = () => ({ files: 0, bytes: 0, allocatedBytes: 0 });
const count = (group, info) => {
  group.files++;
  group.bytes += Number(info.size);
  group.allocatedBytes += Number(info.blocks) * 512;
};

async function measure(db) {
  const files = [];
  const thumbnails = empty();
  const partials = empty();
  let changedDuringScan = 0;
  for await (const owner of await opendir(directory)) {
    if (!owner.isDirectory() || !/^[A-Za-z0-9_-]{8,64}$/.test(owner.name)) continue;
    try {
      for await (const entry of await opendir(join(directory, owner.name))) {
        if (!entry.isFile() || !/^[A-Za-z0-9_-]{32}\.(mp4|mov|m4v|webm|jpg|part)$/.test(entry.name)) continue;
        const path = join(directory, owner.name, entry.name);
        let info;
        try { info = await lstat(path, { bigint: true }); }
        catch (error) {
          if (error.code !== 'ENOENT') throw error;
          changedDuringScan++;
          continue;
        }
        if (!info.isFile()) continue;
        if (entry.name.endsWith('.jpg')) count(thumbnails, info);
        else if (entry.name.endsWith('.part')) count(partials, info);
        else files.push({ url: mediaPrefix + owner.name + '/' + entry.name, info, status: 'noJobFound' });
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      changedDuringScan++;
    }
  }
  // Send one array parameter so the database scans its history at most once for these files.
  // Strip signature query strings before returning rows to the process.
  const usage = await db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    if (files.length) {
      const index = new Map(files.map(file => [file.url, file]));
      const jobs = await tx.$queryRaw`SELECT DISTINCT split_part("videoUrl", '?', 1) AS url, status::text AS status
        FROM "UploadJob" WHERE split_part("videoUrl", '?', 1) = ANY(${[...index.keys()]}::text[])`;
      for (const job of jobs) {
        const file = index.get(job.url);
        const category = byStatus[job.status];
        if (!category) throw Error('Unknown job status');
        if (exposureOrder.indexOf(category) < exposureOrder.indexOf(file.status)) file.status = category;
      }
    }
    const [jobs] = await tx.$queryRaw`SELECT COUNT(*)::int AS submissions,
      COUNT(DISTINCT "userId")::int AS accounts,
      COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
      COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled
      FROM "UploadJob" WHERE "consumerRef" = 'autopost-app' AND "createdAt" >= NOW() - INTERVAL '30 days'`;
    return jobs;
  }, { isolationLevel: 'RepeatableRead', timeout: 60000 });
  const byInode = new Map();
  const allPaths = empty();
  for (const file of files) {
    const key = file.info.dev + ':' + file.info.ino;
    count(allPaths, file.info);
    const current = byInode.get(key);
    if (!current || exposureOrder.indexOf(file.status) < exposureOrder.indexOf(current.status)) byInode.set(key, file);
  }
  const status = Object.fromEntries(exposureOrder.map(name => [name, empty()]));
  const age = { under3d: empty(), from3To7d: empty(), from7To30d: empty(), atLeast30d: empty() };
  const unique = empty();
  for (const { info, status: state } of byInode.values()) {
    count(unique, info);
    count(status[state], info);
    const days = (started - Number(info.mtimeMs)) / day;
    count(age[days < 3 ? 'under3d' : days < 7 ? 'from3To7d' : days < 30 ? 'from7To30d' : 'atLeast30d'], info);
  }
  const volume = await statfs(directory, { bigint: true });
  return { startedAt: new Date(started).toISOString(), finishedAt: new Date().toISOString(),
    availableBytes: Number(volume.bavail * volume.bsize), changedDuringScan, allPaths, unique,
    status, ageBySourceModification: age, thumbnails, partials, jobCohortLast30Days: usage };
}

const db = new PrismaClient({ log: [] });
try {
  console.log(JSON.stringify(await measure(db), null, 2));
} catch {
  console.error('Could not finish the media inventory. Check the media directory, database connection and read permissions.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
