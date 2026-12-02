// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SocialApi, validateTikTokPost } from '@/lib/autopost/social/api';

const creator = {
  creator_nickname: 'Test creator', privacy_level_options: ['SELF_ONLY'],
  comment_disabled: true, duet_disabled: false, stitch_disabled: false,
  max_video_post_duration_sec: 60,
};
const settings = {
  privacyLevel: 'SELF_ONLY', allowComments: false, allowDuet: false, allowStitch: false,
  brandOrganic: false, brandedContent: false, consent: true as const,
};

afterEach(() => vi.unstubAllEnvs());

describe('TikTok publishing', () => {
  it('rejects visibility not offered by the creator and disabled interactions', () => {
    expect(() => validateTikTokPost(creator, { ...settings, privacyLevel: 'PUBLIC_TO_EVERYONE' }, 20)).toThrow();
    expect(() => validateTikTokPost(creator, { ...settings, allowComments: true }, 20)).toThrow();
    expect(() => validateTikTokPost(creator, settings, 61)).toThrow();
    expect(() => validateTikTokPost(creator, { ...settings, consent: false }, 20)).toThrow();
    expect(() => validateTikTokPost(creator, { ...settings, brandedContent: true }, 20)).toThrow();
    expect(() => validateTikTokPost(creator, settings, 20)).not.toThrow();
  });
  it.each([
    ['SELF_ONLY', false], ['FOLLOWER_OF_CREATOR', false], ['MUTUAL_FOLLOW_FRIENDS', true], ['PUBLIC_TO_EVERYONE', true],
  ] as const)('checks paid partnership visibility for %s', (privacyLevel, allowed) => {
    // After the Direct Post audit every level is available (before it, only SELF_ONLY: tiktok-audit.test.ts).
    vi.stubEnv('AUTOPOST_TIKTOK_AUDITED', 'true');
    const validate = () => validateTikTokPost({ ...creator, privacy_level_options: [privacyLevel] },
      { ...settings, privacyLevel, brandedContent: true }, 6);
    if (allowed) expect(validate).not.toThrow();
    else expect(validate).toThrow();
  });
  it('sends only selected controls and the hosted video to TikTok', async () => {
    const api = new SocialApi(async (url, init) => {
      expect(String(url)).toBe('https://open.tiktokapis.com/v2/post/publish/video/init/');
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');
      expect(JSON.parse(String(init?.body))).toMatchObject({
        post_info: { privacy_level: 'SELF_ONLY', disable_comment: true, disable_duet: true },
        source_info: { source: 'PULL_FROM_URL', video_url: 'https://tubeforge.co/video.mp4' },
      });
      return Response.json({ error: { code: 'ok' }, data: { publish_id: 'pub-1' } });
    });
    expect(await api.startTikTok('token', 'A video', 'https://tubeforge.co/video.mp4', settings)).toBe('pub-1');
  });
  it('never reports processing or inbox delivery as published', async () => {
    for (const status of ['PROCESSING_DOWNLOAD', 'SEND_TO_USER_INBOX']) {
      const api = new SocialApi(async () => Response.json({ error: { code: 'ok' }, data: { status } }));
      expect((await api.pollTikTok('token', 'pub-1')).published).toBe(false);
    }
    const api = new SocialApi(async () => Response.json({ error: { code: 'ok' }, data: { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: ['123'] } }));
    expect(await api.pollTikTok('token', 'pub-1')).toMatchObject({ published: true, remoteId: '123' });
  });
  it('preserves an explicit provider rejection and treats a lost POST response as uncertain', async () => {
    const denied = new SocialApi(async () => Response.json({ error: { code: 'access_token_invalid' } }, { status: 401 }));
    await expect(denied.creatorInfo('token')).rejects.toMatchObject({ code: 'auth' });
    const dropped = new SocialApi(async () => { throw new TypeError('network'); });
    await expect(dropped.startTikTok('token', 'Title', 'https://tubeforge.co/v.mp4', settings)).rejects.toMatchObject({ uncertain: true });
  });
  it('does not retry a successful POST whose acknowledgement is malformed', async () => {
    const api = new SocialApi(async () => Response.json({ error: { code: 'ok' } }));
    await expect(api.startTikTok('token', 'Title', 'https://tubeforge.co/v.mp4', settings)).rejects.toMatchObject({ uncertain: true });
  });
});

describe('Instagram publishing', () => {
  it('creates a Reel container without immediately publishing it', async () => {
    const api = new SocialApi(async (url, init) => {
      expect(String(url)).toBe('https://graph.facebook.com/v27.0/123/media');
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('media_type')).toBe('REELS');
      expect(body.get('video_url')).toBe('https://tubeforge.co/v.mp4');
      return Response.json({ id: 'container-1' });
    });
    expect(await api.startInstagram('token', '123', 'Caption', 'https://tubeforge.co/v.mp4')).toBe('container-1');
  });
  it('distinguishes a ready container from a published post', async () => {
    const api = new SocialApi(async () => Response.json({ status_code: 'FINISHED' }));
    expect(await api.pollInstagram('token', 'container-1')).toEqual({ ready: true, published: false });
    const published = new SocialApi(async () => Response.json({ status_code: 'PUBLISHED' }));
    expect(await published.pollInstagram('token', 'container-1')).toEqual({ ready: false, published: true });
  });
});

it.each([
  ['[7512345678901234567]', '7512345678901234567'],
  ['[123]', '123'],
  ['[]', null],
  ['[-1]', null],
])('preserves the exact TikTok post ID from the JSON token %s', async (wire, remoteId) => {
  const api = new SocialApi(async () => new Response(
    '{"error":{"code":"ok"},"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":' + wire + '}}'
  ));
  expect(await api.pollTikTok('token', 'publication')).toEqual({ published: true, remoteId });
});

it('uses only the Instagram host for every step of a direct-login Reel', async () => {
  const seen: string[] = [];
  const receipts = [{ id: '31' }, { status_code: 'FINISHED' }, { id: '41' }, { permalink: 'https://www.instagram.com/reel/demo/' }];
  const api = new SocialApi(async (input, init) => {
    const url = new URL(String(input));
    expect(url.origin).toBe('https://graph.instagram.com');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer direct');
    seen.push(url.pathname);
    return Response.json(receipts.shift());
  }, 'v27.0', 'instagram');
  const container = await api.startInstagram('direct', '21', 'Caption', 'https://tubeforge.co/v.mp4');
  expect(await api.pollInstagram('direct', container)).toEqual({ ready: true, published: false });
  const post = await api.publishInstagram('direct', '21', container);
  expect(await api.instagramPermalink('direct', post)).toBe('https://www.instagram.com/reel/demo/');
  expect(seen).toEqual(['/v27.0/21/media', '/v27.0/31', '/v27.0/21/media_publish', '/v27.0/41']);
});
