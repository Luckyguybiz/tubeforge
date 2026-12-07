// @vitest-environment node
/** AUTOPOST_TIKTOK_AUDITED: until TikTok approves the Direct Post audit, posts go out as SELF_ONLY only. */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => ({ userId: 'owner', apiKeyId: 'key', monthlyQuota: 1000, monthlyUsage: 0 }) }));
vi.mock('@/lib/autopost/social/tokens', () => ({ socialToken: async () => 'tiktok-token' }));
vi.mock('@/lib/autopost/service', () => ({
  AutopostError: class AutopostError extends Error { status = 400; code = 'x'; extra = undefined; },
  ownedChannel: async () => ({ id: 'tiktok-channel', platform: 'TIKTOK' }),
}));

import { SocialApi, TIKTOK_PRIVATE_ONLY, TIKTOK_UNAUDITED, tikTokAudited, validateTikTokPost } from '@/lib/autopost/social/api';
import { advanceDelivery, type Delivery } from '@/lib/autopost/social/delivery';
import { GET as publishOptions } from '@/app/api/v1/mobile/channels/[id]/publish-options/route';

const ALL = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];
const creatorData = {
  creator_nickname: 'Creator', creator_username: 'creator', privacy_level_options: ALL,
  comment_disabled: false, duet_disabled: false, stitch_disabled: false, max_video_post_duration_sec: 600,
};
const settings = (privacyLevel: string) => ({
  privacyLevel, allowComments: true, allowDuet: false, allowStitch: false, brandOrganic: false, brandedContent: false, consent: true as const,
});
const creatorApi = () => new SocialApi(async () => Response.json({ error: { code: 'ok' }, data: creatorData }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('TikTok before the Direct Post audit', () => {
  it('is unaudited unless the flag is "true"', () => {
    expect(tikTokAudited()).toBe(false);
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'false');
    expect(tikTokAudited()).toBe(false);
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    expect(tikTokAudited()).toBe(true);
  });

  it('shows every TikTok option to the creator, audited or not', async () => {
    expect((await creatorApi().creatorInfo('token')).privacy_level_options).toEqual(ALL);
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    expect((await creatorApi().creatorInfo('token')).privacy_level_options).toEqual(ALL);
  });

  it('gives the phone every TikTok option while unaudited', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'ok' }, data: creatorData }));
    const request = () => publishOptions(new Request('https://tubeforge.co/api/v1/mobile/channels/tiktok-channel/publish-options', {
      headers: { 'x-forge-key': 'tf_fixture' } }), { params: Promise.resolve({ id: 'tiktok-channel' }) });
    const unaudited = await request();
    expect(unaudited.status).toBe(200);
    expect((await unaudited.json()).creator.privacy_level_options).toEqual(ALL);
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    expect((await (await request()).json()).creator.privacy_level_options).toEqual(ALL);
  });

  it('refuses another level with tiktok_private_only instead of posting it privately', () => {
    // Even when TikTok itself still lists the level, the unaudited client cannot use it.
    for (const level of ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR']) {
      let error: unknown;
      try { validateTikTokPost(creatorData, settings(level), 30); } catch (e) { error = e; }
      expect(error).toMatchObject({ code: 'rejected', retryable: false, uncertain: false, providerCode: TIKTOK_PRIVATE_ONLY });
    }
    expect(validateTikTokPost(creatorData, settings('SELF_ONLY'), 30).privacyLevel).toBe('SELF_ONLY');
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    expect(validateTikTokPost(creatorData, settings('PUBLIC_TO_EVERYONE'), 30).privacyLevel).toBe('PUBLIC_TO_EVERYONE');
  });

  it('treats TikTok’s unaudited answer as a final refusal under its own code', async () => {
    for (const status of [403, 429, 503]) {
      const api = new SocialApi(async () => Response.json({ error: { code: TIKTOK_UNAUDITED, message: 'Please review our integration guidelines' } }, { status }));
      const error = await api.startTikTok('token', 'Caption', 'https://tubeforge.co/v.mp4', settings('SELF_ONLY')).catch(e => e);
      expect(error).toMatchObject({ code: 'rejected', retryable: false, uncertain: false, providerCode: TIKTOK_UNAUDITED });
      // The phone app recognises this exact message.
      expect(error.message).toBe('Social API rejected (unaudited_client_can_only_post_to_private_accounts)');
    }
  });

  it('stops a queued public TikTok post before it reaches TikTok while unaudited', async () => {
    const calls: string[] = [];
    const api = new SocialApi(async url => {
      calls.push(String(url));
      if (String(url).endsWith('/creator_info/query/')) return Response.json({ error: { code: 'ok' }, data: creatorData });
      return Response.json({ error: { code: 'ok' }, data: { publish_id: 'pub-1' } });
    });
    const saved: Delivery[] = [];
    const state: Delivery = { platform: 'tiktok', stage: 'new', options: settings('PUBLIC_TO_EVERYONE') };
    const input = { accountId: 'tiktok-channel', token: 'token', caption: 'Caption', videoUrl: 'https://tubeforge.co/v.mp4', durationSec: 30 };
    await expect(advanceDelivery(state, input, async s => { saved.push(s); }, api)).rejects.toMatchObject({ providerCode: TIKTOK_PRIVATE_ONLY, retryable: false });
    expect(calls.some(url => url.endsWith('/video/init/'))).toBe(false);
    expect(saved).toHaveLength(0);
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    expect((await advanceDelivery(state, input, async s => { saved.push(s); }, api)).stage).toBe('processing');
    expect(calls.some(url => url.endsWith('/video/init/'))).toBe(true);
  });
});

describe('TikTok creator who cannot post', () => {
  it.each(['spam_risk_too_many_posts', 'spam_risk_user_banned_from_posting', 'reached_active_user_cap'])('answers %s with tiktok_cannot_post', async code => {
    vi.stubGlobal('fetch', async () => Response.json({ error: { code, message: 'blocked' } }, { status: 403 }));
    const response = await publishOptions(new Request('https://tubeforge.co/api/v1/mobile/channels/tiktok-channel/publish-options', {
      headers: { 'x-forge-key': 'tf_fixture' } }), { params: Promise.resolve({ id: 'tiktok-channel' }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'tiktok_cannot_post' } });
  });
});
