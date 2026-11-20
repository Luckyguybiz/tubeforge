// @vitest-environment node
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { db } from '@/server/db';

const run = promisify(execFile);

it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('counts physical sources once and keeps retryable data separate from unreferenced files', async () => {
  const [identity] = await db.$queryRaw<{ name: string; directory: string }[]>`
    SELECT current_database() AS name, current_setting('data_directory') AS directory`;
  expect(identity).toEqual({ name: 'autopost_dispatch_test', directory: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  const directory = await mkdtemp(join(tmpdir(), 'autopost-usage-'));
  const userId = randomUUID();
  const channelId = 'usage-' + userId;
  const origin = 'https://local.example.invalid';
  const report = async () => {
    const { stdout } = await run(process.execPath, ['scripts/autopost-media-usage.mjs'], {
      env: { ...process.env, AUTOPOST_MEDIA_DIR: directory, NEXT_PUBLIC_APP_URL: origin },
    });
    expect(stdout).not.toContain(userId);
    expect(stdout).not.toContain('private-fixture');
    return JSON.parse(stdout);
  };
  try {
    const empty = await report();
    expect(empty.unique.files).toBe(0);
    const owner = join(directory, userId);
    await mkdir(owner);
    const active = 'a'.repeat(32) + '.mp4';
    const cancelled = 'b'.repeat(32) + '.mp4';
    const orphan = join(owner, 'd'.repeat(32) + '.mp4');
    await writeFile(join(owner, active), '12345');
    await link(join(owner, active), join(owner, cancelled));
    await writeFile(orphan, '123');
    const monthAgo = new Date(Date.now() - 32 * 86400000);
    await utimes(orphan, monthAgo, monthAgo);
    await symlink(orphan, join(owner, 'e'.repeat(32) + '.mp4'));
    await writeFile(join(owner, 'c'.repeat(32) + '.jpg'), 'thumb');
    await writeFile(join(owner, 'c'.repeat(32) + '.part'), 'tmp');

    await db.user.create({ data: { id: userId, email: userId + '@example.invalid' } });
    await db.channel.create({ data: { id: channelId, userId, title: 'Fixture' } });
    for (const [file, status] of [[active, 'FAILED'], [cancelled, 'CANCELLED']] as const) {
      await db.uploadJob.create({ data: { userId, channelId, status, title: 'Fixture',
        videoUrl: origin + '/api/v1/mobile/media/' + userId + '/' + file + '?s=private-fixture',
        consumerRef: 'autopost-app' } });
    }
    const result = await report();
    expect(result.allPaths).toMatchObject({ files: 3, bytes: 13 });
    expect(result.unique).toMatchObject({ files: 2, bytes: 8 });
    expect(result.status.failed.bytes).toBe(5);
    expect(result.status.cancelled.bytes).toBe(0);
    expect(result.status.noJobFound.bytes).toBe(3);
    expect(result.ageBySourceModification.atLeast30d.bytes).toBe(3);
    expect(result.thumbnails.bytes).toBe(5);
    expect(result.partials.bytes).toBe(3);
    expect(result.jobCohortLast30Days.submissions - empty.jobCohortLast30Days.submissions).toBe(2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
