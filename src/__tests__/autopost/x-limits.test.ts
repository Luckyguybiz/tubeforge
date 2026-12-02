// @vitest-environment node
/** The X text limit, checked when a queued post is edited (the same check runs on create). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadJob } from '@prisma/client';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 's', AUTH_GOOGLE_ID: 'c', AUTH_GOOGLE_SECRET: 'g' } }));
// A Solo plan with no X posts this month, so the X quota (x-quota.test.ts) never stands in the way here.
const db = {
  uploadJob: { updateMany: vi.fn(async () => ({ count: 1 })), findUniqueOrThrow: vi.fn(async () => ({ id: 'job1' })), findMany: vi.fn(async () => []) },
  autopostSubscription: { findMany: vi.fn(async () => [{ plan: 'SOLO', source: 'STRIPE', status: 'active', periodEnd: null }]) },
  // A post that grows (the link) is checked and written under the owner's schedule lock.
  $queryRaw: vi.fn(async () => [{ locked: 1 }]),
  $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(db)),
};
vi.mock('@/server/db', () => ({ db }));

const { editVideo } = await import('@/lib/autopost/service');
const job = { id: 'job1', status: 'QUEUED', targetPlatform: 'X', title: 'Title', description: null } as unknown as UploadJob;

beforeEach(() => vi.clearAllMocks());

describe('X text limit', () => {
  it('weighs the title and description together against 280', async () => {
    // "Title" + blank line + 273 characters = 280.
    await expect(editVideo(job, { description: 'x'.repeat(273) })).resolves.toBeTruthy();
    await expect(editVideo(job, { description: 'x'.repeat(274) })).rejects.toMatchObject({
      status: 400, code: 'caption_too_long', extra: { platform: 'x', max: 280 } });
    // CJK characters count 2 each: 7 + 2 * 137 = 281.
    await expect(editVideo(job, { description: '日'.repeat(137) })).rejects.toMatchObject({ code: 'caption_too_long' });
    // A link counts 23 whatever its length.
    await expect(editVideo(job, { description: 'https://tubeforge.co/' + 'a'.repeat(400) })).resolves.toBeTruthy();
    expect(db.uploadJob.updateMany).toHaveBeenCalledTimes(2);
  });
});
