// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SocialApi } from '@/lib/autopost/social/api';
import { advanceDelivery, type Delivery } from '@/lib/autopost/social/delivery';
const input = { accountId: '123', token: 'token', caption: 'Caption', videoUrl: 'https://tubeforge.co/v.mp4', durationSec: 20 };
describe('durable social delivery', () => {
  it('rejects an oversized legacy caption before asking the provider to start a post', async () => {
    const api = new SocialApi(async () => { throw new Error('Unexpected provider request'); });
    await expect(advanceDelivery({ platform: 'instagram', stage: 'new' }, { ...input, caption: 'a'.repeat(2201) }, async () => {}, api))
      .rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long', uncertain: false });
  });
  it('persists intent before sending and the container before waiting', async () => {
    const saved: Delivery[] = [];
    const api = new SocialApi(async () => {
      expect(saved.at(-1)?.stage).toBe('initializing');
      return Response.json({ id: 'container' });
    });
    const result = await advanceDelivery({ platform: 'instagram', stage: 'new' }, input, async s => { saved.push(s); }, api);
    expect(result).toMatchObject({ stage: 'processing', providerId: 'container' });
    expect(saved.at(-1)?.providerId).toBe('container');
  });
  it('never sends again after a crash with an unknown initialization result', async () => {
    let calls = 0;
    const api = new SocialApi(async () => { calls++; return Response.json({ id: 'duplicate' }); });
    await expect(advanceDelivery({ platform: 'tiktok', stage: 'initializing' }, input, async () => {}, api)).rejects.toMatchObject({ uncertain: true });
    expect(calls).toBe(0);
  });
  it('recovers a confirmed Instagram publication without publishing twice', async () => {
    const api = new SocialApi(async (_url, init) => {
      expect(init?.method).toBe('GET');
      return Response.json({ status_code: 'PUBLISHED' });
    });
    const result = await advanceDelivery({ platform: 'instagram', stage: 'publishing', providerId: 'container' }, input, async () => {}, api);
    expect(result.stage).toBe('published');
  });
  it('keeps TikTok processing until the provider confirms publication', async () => {
    const api = new SocialApi(async () => Response.json({ error: { code: 'ok' }, data: { status: 'PROCESSING_DOWNLOAD' } }));
    const result = await advanceDelivery({ platform: 'tiktok', stage: 'processing', providerId: 'pub-id' }, input, async () => {}, api);
    expect(result.stage).toBe('processing');
  });
});
