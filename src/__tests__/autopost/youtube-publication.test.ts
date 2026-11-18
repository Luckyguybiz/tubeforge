// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readYouTubePublication } from '@/lib/autopost/youtube-publication';

const request = { videoId: 'video1', channelId: 'channel1', visibility: 'public', token: 'channel-token' };

describe('YouTube publication confirmation', () => {
  it.each([
    ['processed', 'public', 'channel1', { state: 'published' }],
    ['uploaded', 'public', 'channel1', { state: 'processing' }],
    ['processed', 'private', 'channel1', { state: 'needs_check', reason: 'visibility' }],
    ['processed', 'public', 'other-channel', { state: 'needs_check', reason: 'channel' }],
    ['rejected', 'public', 'channel1', { state: 'needs_check', reason: 'rejected' }],
  ] as const)('checks status %s, visibility %s and channel %s', async (uploadStatus, privacyStatus, channelId, expected) => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [{
      id: 'video1', snippet: { channelId }, status: { uploadStatus, privacyStatus },
    }] }));
    expect(await readYouTubePublication(request, fetcher)).toEqual(expected);
    const [url, options] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).searchParams.get('id')).toBe('video1');
    expect(new URL(String(url)).searchParams.get('part')).toBe('snippet,status');
    expect(new Headers(options?.headers).get('authorization')).toBe('Bearer channel-token');
    expect(options?.method).toBe('GET');
  });

  it('leaves an accepted upload processing when YouTube has not returned it yet', async () => {
    expect(await readYouTubePublication(request, async () => Response.json({ items: [] }))).toEqual({ state: 'processing' });
  });

  it('leaves an accepted upload processing after temporary API errors', async () => {
    expect(await readYouTubePublication(request, async () => new Response(null, { status: 503 }))).toEqual({ state: 'processing' });
  });
});
