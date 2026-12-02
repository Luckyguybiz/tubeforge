// @vitest-environment node
/**
 * The plan queue limit also holds when a post comes back into the queue: retry of a failed post, moving a failed post
 * and restoring a cancelled one. Failed and cancelled posts do not count, so without the check a person could cancel,
 * fill the queue again and restore. Run through scripts/test-autopost-dispatch.sh.
 */
import { randomUUID } from 'node:crypto';
import type { UploadJobStatus } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env', () => ({ env: {} }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('plan queue limit when a post returns to the queue', () => {
  let db: typeof import('@/server/db').db;
  let service: typeof import('@/lib/autopost/service');
  let userId = '', channelId = '';

  beforeAll(async () => {
    db = (await import('@/server/db')).db;
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
    service = await import('@/lib/autopost/service');
  });
  afterAll(async () => { vi.unstubAllEnvs(); await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'true');
    userId = (await db.user.create({ data: { email: randomUUID() + '@example.invalid' } })).id;
    channelId = (await db.channel.create({ data: { id: randomUUID(), userId, title: 'Fixture', platform: 'YOUTUBE' } })).id;
  });

  const job = (status: UploadJobStatus, extra: Record<string, unknown> = {}) => db.uploadJob.create({ data: {
    userId, channelId, consumerRef: service.AUTOPOST_REF, videoUrl: 'autopost-media:fixture', title: 'Fixture ' + status,
    status, ...(status === 'CANCELLED' ? { completedAt: new Date() } : {}), ...extra,
  } });
  const fillQueue = async (count: number) => { for (let i = 0; i < count; i++) await job('QUEUED'); };
  const queued = () => db.uploadJob.count({ where: { userId, status: { in: ['QUEUED', 'UPLOADING'] } } });
  const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: { status?: number; code?: string }) => ({ status: error.status, code: error.code }));

  it('refuses to restore, retry or move a post into a full Free queue and changes nothing', async () => {
    await fillQueue(10);
    const cancelled = await job('CANCELLED');
    const failed = await job('FAILED', { errorMessage: 'Social API rejected (fixture)' });
    expect(await refusal(service.restoreVideo(cancelled, true))).toEqual({ status: 402, code: 'plan_limit' });
    expect(await refusal(service.retryVideo(failed))).toEqual({ status: 402, code: 'plan_limit' });
    expect(await refusal(service.rescheduleVideo(failed, 'auto'))).toEqual({ status: 402, code: 'plan_limit' });
    expect(await queued()).toBe(10);
    expect((await db.uploadJob.findUniqueOrThrow({ where: { id: cancelled.id } })).status).toBe('CANCELLED');
    expect((await db.uploadJob.findUniqueOrThrow({ where: { id: failed.id } })).status).toBe('FAILED');
  });

  it('restores and retries while there is room, and restores a cancelled post only once', async () => {
    await fillQueue(8);
    const cancelled = await job('CANCELLED');
    const failed = await job('FAILED', { errorMessage: 'Social API rejected (fixture)' });
    expect((await service.restoreVideo(cancelled, true)).status).toBe('QUEUED');
    expect((await service.retryVideo(failed)).status).toBe('QUEUED');
    expect(await queued()).toBe(10);
    // A second restore of the same (stale) cancelled post is refused by its state once there is room again.
    await db.uploadJob.updateMany({ where: { userId, status: 'QUEUED', id: { notIn: [cancelled.id, failed.id] } }, data: { status: 'CANCELLED' } });
    expect(await refusal(service.restoreVideo(cancelled, true))).toEqual({ status: 409, code: 'invalid_state' });
    expect(await queued()).toBe(2);
  });

  describe('X monthly quota under concurrent requests', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    const link = (n: number) => 'Clip ' + n + ' https://example.invalid/' + n;
    let x = '';
    beforeEach(async () => {
      vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', '');
      await db.autopostSubscription.create({ data: { userId, plan: 'SOLO', source: 'STRIPE', externalId: randomUUID(), productId: 'solo',
        status: 'active', periodEnd: new Date('2027-06-01T00:00:00Z') } });
      x = (await db.channel.create({ data: { id: randomUUID(), userId, title: 'X fixture', platform: 'X' } })).id;
      // 135 of the 150 Solo units are already used in December: 13 posts with a link (10 each) and 5 without.
      const done = new Date('2026-12-02T09:00:00Z');
      for (let i = 0; i < 18; i++) {
        await job('COMPLETED', { channelId: x, targetPlatform: 'X', title: i < 13 ? link(i) : 'Clip ' + i, completedAt: done, scheduledAt: done });
      }
    });
    const units = async () => {
      const { xUnitsInMonth } = await import('@/lib/autopost/billing/x-quota');
      return xUnitsInMonth(userId, now, now);
    };

    it('lets only one of two concurrent "publish now" requests move a January post into December', async () => {
      const january = new Date('2027-01-10T12:00:00Z');
      const channels = [x, (await db.channel.create({ data: { id: randomUUID(), userId, title: 'X second', platform: 'X' } })).id];
      const posts = await Promise.all(channels.map((channel, i) =>
        job('QUEUED', { channelId: channel, targetPlatform: 'X', title: link(100 + i), scheduledAt: january })));
      const results = await Promise.allSettled(posts.map(post => service.publishVideoNow(post, now)));
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { status: 402, code: 'plan_limit' } });
      expect(await units()).toBe(145);
    });

    it('lets only one of two concurrent edits add a link to a waiting post', async () => {
      const posts = await Promise.all([0, 1].map(i => job('QUEUED', { channelId: x, targetPlatform: 'X', title: 'Plain ' + i, scheduledAt: null })));
      expect(await units()).toBe(137);
      const results = await Promise.allSettled(posts.map((post, i) => service.editVideo(post, { title: link(200 + i) })));
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { status: 402, code: 'plan_limit' } });
      expect(await units()).toBe(146);
    });
  });

  it('keeps restore open without a plan limit', async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'false');
    await fillQueue(10);
    const cancelled = await job('CANCELLED');
    expect((await service.restoreVideo(cancelled, true)).status).toBe('QUEUED');
    expect(await queued()).toBe(11);
  });
});
