// @vitest-environment node
import type { UploadJob } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { presentPost } from '@/lib/autopost/present';

const base = {
  id: 'one',
  channelId: 'a-channel',
  title: 'A clip',
  targetPlatform: 'YOUTUBE',
  retryCount: 0,
  youtubeVideoId: 'AbcDef12345',
  privacyStatus: 'private',
  metadata: null,
  createdAt: new Date('2026-11-23T08:00:00Z'),
  completedAt: null,
  scheduledAt: new Date('2026-11-23T12:00:00Z'),
} as UploadJob;

describe('publication links returned to the browser and phone', () => {
  it.each(['QUEUED', 'UPLOADING', 'FAILED', 'CANCELLED'] as const)(
    'withholds a watch link in %s even after an upstream ID arrives',
    (status) => {
      expect(presentPost({ ...base, status })).toMatchObject({
        youtubeUrl: null,
        platformUrl: null,
      });
    },
  );

  it('exposes the watch page only after the worker confirms the result', () => {
    const url = 'https://www.youtube.com/watch?v=AbcDef12345';
    expect(presentPost({ ...base, status: 'COMPLETED' })).toMatchObject({
      youtubeUrl: url,
      platformUrl: url,
    });
  });
});
