import { z } from 'zod';
import { API_ENDPOINTS } from '@/lib/constants';

const videoList = z.object({
  items: z.array(z.object({
    id: z.string(),
    snippet: z.object({ channelId: z.string() }).optional(),
    status: z.object({ uploadStatus: z.string(), privacyStatus: z.string().optional() }).optional(),
  })),
});

type Publication =
  | { state: 'processing' }
  | { state: 'published' }
  | { state: 'needs_check'; reason: 'channel' | 'visibility' | 'rejected' };

export async function readYouTubePublication(
  expected: { videoId: string; channelId: string; visibility: string; token: string },
  fetcher: typeof fetch = fetch,
): Promise<Publication> {
  const endpoint = new URL(API_ENDPOINTS.YOUTUBE_VIDEOS);
  endpoint.searchParams.set('part', 'snippet,status');
  endpoint.searchParams.set('id', expected.videoId);

  const response = await fetcher(endpoint, {
    method: 'GET',
    headers: { Authorization: `Bearer ${expected.token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  }).catch(() => null);
  if (!response?.ok) return { state: 'processing' };

  const parsed = videoList.safeParse(await response.json().catch(() => null));
  const video = parsed.success ? parsed.data.items.find(item => item.id === expected.videoId) : undefined;
  if (!video?.snippet || !video.status) return { state: 'processing' };
  if (video.snippet.channelId !== expected.channelId) return { state: 'needs_check', reason: 'channel' };
  if (['deleted', 'failed', 'rejected'].includes(video.status.uploadStatus)) {
    return { state: 'needs_check', reason: 'rejected' };
  }
  if (video.status.uploadStatus !== 'processed' || !video.status.privacyStatus) return { state: 'processing' };
  return video.status.privacyStatus === expected.visibility
    ? { state: 'published' }
    : { state: 'needs_check', reason: 'visibility' };
}
