// @vitest-environment node
import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { uploadJobsRouter } from '@/server/routers/uploadJobs';

vi.mock('@/server/auth', () => ({ auth: vi.fn() }));
vi.mock('@/server/db', () => ({ db: {} }));

const range = { from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' };

describe('shared publishing calendar', () => {
  it('presents app statuses and networks without returning job metadata', async () => {
    const common = { title: 'Video', scheduledAt: null, youtubeVideoId: null, consumerRef: 'autopost-app' };
    const findMany = vi.fn().mockResolvedValue([
      { ...common, id: 'youtube', status: 'UPLOADING', targetPlatform: 'YOUTUBE', youtubeVideoId: 'safe-id', metadata: null },
      { ...common, id: 'reel', status: 'UPLOADING', targetPlatform: 'INSTAGRAM', metadata: { social: { providerId: 'internal' } } },
      { ...common, id: 'stock', status: 'QUEUED', targetPlatform: 'TIKTOK', metadata: null },
      { ...common, id: 'cancelled', status: 'CANCELLED', targetPlatform: 'YOUTUBE', metadata: null },
    ]);
    const caller = uploadJobsRouter.createCaller({
      db: { uploadJob: { findMany } } as unknown as PrismaClient,
      session: { user: { id: 'viewer', plan: 'FREE', role: 'USER' }, expires: '2026-12-01T00:00:00.000Z' },
    });

    const { items } = await caller.byMonth(range);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: 'viewer' }) }));
    expect(items.map(({ id, targetPlatform, publicationStatus }) => ({ id, targetPlatform, publicationStatus }))).toEqual([
      { id: 'youtube', targetPlatform: 'YOUTUBE', publicationStatus: 'processing' },
      { id: 'reel', targetPlatform: 'INSTAGRAM', publicationStatus: 'processing' },
      { id: 'stock', targetPlatform: 'TIKTOK', publicationStatus: 'ready' },
      { id: 'cancelled', targetPlatform: 'YOUTUBE', publicationStatus: 'cancelled' },
    ]);
    for (const item of items) {
      expect(item).not.toHaveProperty('metadata');
      expect(item).not.toHaveProperty('consumerRef');
    }
  });
});
