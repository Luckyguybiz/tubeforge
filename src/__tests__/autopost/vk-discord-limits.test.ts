// @vitest-environment node
/** Caption limits of VK and Discord, checked when a queued post is edited (the same check runs on create). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadJob } from '@prisma/client';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 's', AUTH_GOOGLE_ID: 'c', AUTH_GOOGLE_SECRET: 'g' } }));
const db = { uploadJob: { updateMany: vi.fn(async () => ({ count: 1 })), findUniqueOrThrow: vi.fn(async () => ({ id: 'job1' })) } };
vi.mock('@/server/db', () => ({ db }));

const { editVideo } = await import('@/lib/autopost/service');
const job = (targetPlatform: string) =>
  ({ id: 'job1', status: 'QUEUED', targetPlatform, title: 'Title', description: null } as unknown as UploadJob);

beforeEach(() => vi.clearAllMocks());

describe('VK and Discord caption limits', () => {
  it('limits a Discord message (title and description together) to 2000 characters', async () => {
    await expect(editVideo(job('DISCORD'), { description: 'x'.repeat(1994) })).rejects.toMatchObject({
      status: 400, code: 'caption_too_long', extra: { platform: 'discord', max: 2000 } });
    // "Title" + blank line + 1993 characters = 2000.
    await expect(editVideo(job('DISCORD'), { description: 'x'.repeat(1993) })).resolves.toBeTruthy();
  });

  it('accepts the longest title and description the app allows on VK', async () => {
    await expect(editVideo(job('VK'), { title: 'x'.repeat(100), description: 'y'.repeat(5000) })).resolves.toBeTruthy();
    expect(db.uploadJob.updateMany).toHaveBeenCalledTimes(1);
  });
});
