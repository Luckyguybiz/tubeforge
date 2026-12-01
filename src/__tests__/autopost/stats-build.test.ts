import { describe, expect, it, vi } from 'vitest';

const now = new Date('2026-12-01T12:00:00Z');
const day = 86_400_000;
const job = (id: string, platform: string, daysAgo: number) => ({
  id, userId: 'u1', channelId: platform === 'YOUTUBE' ? 'UC' + 'a'.repeat(22) : 'tt:1', targetPlatform: platform, title: 'Video ' + id,
  thumbnailUrl: null, youtubeVideoId: platform === 'YOUTUBE' ? 'vid' + id.padStart(8, '0') : null, metadata: {},
  completedAt: new Date(now.getTime() - daysAgo * day),
});

vi.mock('@/server/db', () => ({ db: {
  channel: { findMany: vi.fn(async () => [{ id: 'UC' + 'a'.repeat(22), platform: 'YOUTUBE' }, { id: 'tt:1', platform: 'TIKTOK' }]) },
  uploadJob: { findMany: vi.fn(async () => [job('1', 'YOUTUBE', 1), job('2', 'TIKTOK', 2), job('3', 'YOUTUBE', 10)]) },
} }));
vi.mock('@/lib/autopost/social/tokens', () => ({ socialGrant: vi.fn() }));

import { buildStats } from '@/lib/autopost/stats';

describe('buildStats', () => {
  it('splits days by network and keeps the previous period', async () => {
    vi.stubEnv('YOUTUBE_API_KEY', '');
    const s = await buildStats('u1', 7, now);
    expect(s.daily).toHaveLength(7);
    expect(s.previousDaily).toHaveLength(7);
    expect(s.previousDaily[0].date < s.daily[0].date).toBe(true);
    const yt = s.networks.find(n => n.platform === 'youtube')!;
    const tt = s.networks.find(n => n.platform === 'tiktok')!;
    expect(yt.daily.reduce((a, d) => a + d.published, 0)).toBe(1);
    expect(tt.daily.reduce((a, d) => a + d.published, 0)).toBe(1);
    expect(yt.previousDaily.reduce((a, d) => a + d.published, 0)).toBe(1);
    expect(s.previous.published).toBe(1);
    expect(s.top.map(t => t.platform).sort()).toEqual(['tiktok', 'youtube']);
    vi.unstubAllEnvs();
  });
});
