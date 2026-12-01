// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { SocialApi, SocialApiError } from '@/lib/autopost/social/api';
import { advanceDelivery, type Delivery } from '@/lib/autopost/social/delivery';

function api(responses: unknown[]) {
  const fetcher = vi.fn(async () => Response.json(responses.shift()));
  return { fetcher, client: new SocialApi(fetcher as unknown as typeof fetch) };
}
const body = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

describe('Facebook Page Reels', () => {
  it('opens a session, lets Meta fetch the hosted file from the fixed upload host, then publishes', async () => {
    const { fetcher, client } = api([
      { video_id: '777', upload_url: 'https://evil.example/upload' }, { success: true }, { success: true },
    ]);
    expect(await client.startFacebookReel('page-token', '555', 'https://tubeforge.co/media/v.mp4', 'Hello')).toBe('777');
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://graph.facebook.com/v27.0/555/video_reels');
    expect(body(calls[0][1])).toEqual({ upload_phase: 'start' });
    // The upload URL from the response is ignored; only rupload.facebook.com receives the token.
    expect(calls[1][0]).toBe('https://rupload.facebook.com/video-upload/v27.0/777');
    expect(calls[1][1].headers).toEqual({ Authorization: 'OAuth page-token', file_url: 'https://tubeforge.co/media/v.mp4' });
    expect(body(calls[2][1])).toEqual({ video_id: '777', upload_phase: 'finish', video_state: 'PUBLISHED', description: 'Hello' });
  });

  it('refuses a page identifier that is not numeric before any request', async () => {
    const { fetcher, client } = api([]);
    await expect(client.startFacebookReel('t', '../me', 'https://x/v.mp4', 'c')).rejects.toBeInstanceOf(SocialApiError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reads publishing progress and stops on a processing error', async () => {
    const { client } = api([
      { status: { video_status: 'processing', publishing_phase: { status: 'not_started' } } },
      { status: { video_status: 'ready', publishing_phase: { status: 'complete', publish_status: 'published' } } },
      { status: { video_status: 'error', processing_phase: { status: 'error' } } },
    ]);
    expect(await client.pollFacebookReel('t', '777')).toEqual({ published: false });
    expect(await client.pollFacebookReel('t', '777')).toEqual({ published: true });
    await expect(client.pollFacebookReel('t', '777')).rejects.toMatchObject({ code: 'rejected', providerCode: 'facebook_error' });
  });

  it('saves the video before polling and links the published reel', async () => {
    const { client } = api([
      { video_id: '777' }, { success: true }, { success: true },
      { status: { video_status: 'ready', publishing_phase: { status: 'complete' } } },
    ]);
    let state: Delivery = { platform: 'facebook', stage: 'new' };
    const saved: string[] = [];
    const save = vi.fn(async (next: Delivery) => { state = next; saved.push(next.stage); });
    const input = { accountId: '555', token: 'page-token', caption: 'Hello', videoUrl: 'https://tubeforge.co/v.mp4', durationSec: 30 };
    await advanceDelivery(state, input, save, client);
    expect(state).toMatchObject({ stage: 'processing', providerId: '777' });
    await advanceDelivery(state, input, save, client);
    expect(state).toMatchObject({ stage: 'published', remoteId: '777', externalUrl: 'https://www.facebook.com/reel/777' });
    expect(saved).toEqual(['initializing', 'processing', 'published']);
  });
});
