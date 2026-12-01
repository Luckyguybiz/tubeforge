import { describe, expect, it, vi } from 'vitest';

vi.mock('@/server/db', () => ({ db: {} }));
vi.mock('@/lib/autopost/social/tokens', () => ({ socialGrant: vi.fn() }));

import { instagramCounts, youtubeSubscribers, youtubeVideoCounts } from '@/lib/autopost/stats';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('youtube counters', () => {
  it('reads public statistics in batches of 50 and skips bad ids', async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: URL | RequestInfo) => {
      calls.push(String(url));
      return json({ items: [{ id: 'abcdefghijk', statistics: { viewCount: '120', likeCount: '7', commentCount: '2' } }] });
    }) as unknown as typeof fetch;
    const ids = ['abcdefghijk', 'bad id!', ...Array.from({ length: 55 }, (_, i) => `vid${String(i).padStart(8, '0')}`)];
    const out = await youtubeVideoCounts(ids, 'KEY', fetcher);
    expect(calls).toHaveLength(2);
    expect(calls[0]).not.toContain('bad');
    expect(out.get('abcdefghijk')).toEqual({ views: 120, likes: 7, comments: 2 });
  });

  it('keeps hidden likes as unknown instead of zero', async () => {
    const fetcher = (async () => json({ items: [{ id: 'abcdefghijk', statistics: { viewCount: '5' } }] })) as unknown as typeof fetch;
    const out = await youtubeVideoCounts(['abcdefghijk'], 'KEY', fetcher);
    expect(out.get('abcdefghijk')).toEqual({ views: 5, likes: null, comments: null });
  });

  it('fails loudly on an API error', async () => {
    const fetcher = (async () => json({}, 403)) as unknown as typeof fetch;
    await expect(youtubeVideoCounts(['abcdefghijk'], 'KEY', fetcher)).rejects.toThrow('403');
  });

  it('skips hidden subscriber counts', async () => {
    const id = 'UC' + 'a'.repeat(22);
    const fetcher = (async () => json({ items: [{ id, statistics: { subscriberCount: '10', hiddenSubscriberCount: true } }] })) as unknown as typeof fetch;
    expect((await youtubeSubscribers([id], 'KEY', fetcher)).size).toBe(0);
  });
});

describe('instagram counters', () => {
  it('reads likes and comments and survives a deleted reel', async () => {
    const fetcher = vi.fn(async (url: URL | RequestInfo) => {
      const u = String(url);
      if (u.includes('/111?')) return json({ like_count: 9, comments_count: 3 });
      if (u.includes('/222?')) return json({ error: {} }, 400);
      return json({ followers_count: 450 });
    }) as unknown as typeof fetch;
    const out = await instagramCounts('T', 'instagram', ['111', '222'], '17000', fetcher);
    expect(out.media.get('111')).toEqual({ views: null, likes: 9, comments: 3 });
    expect(out.media.has('222')).toBe(false);
    expect(out.followers).toBe(450);
  });
});
