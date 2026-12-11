import { SocialApi, SocialApiError, validateTikTokPost } from './api';
import { socialToken } from './tokens';
import type { Delivery } from './delivery';

export async function prepareSocialPost(userId: string, channel: { id: string; platform: string }, input: {
  title: string; description: string; visibility: string; durationSec: number | null; tikTokOptions?: unknown; pinterestBoardId?: string;
}): Promise<Delivery | null> {
  if (channel.platform === 'YOUTUBE') return null;
  if (channel.platform === 'INSTAGRAM') {
    if (input.visibility !== 'public') throw new SocialApiError('rejected', false, false, 'instagram_public_only');
    return { platform: 'instagram', stage: 'new' };
  }
  if (channel.platform === 'TELEGRAM') return { platform: 'telegram', stage: 'new' };
  const open = { FACEBOOK: 'facebook', THREADS: 'threads', LINKEDIN: 'linkedin', PINTEREST: 'pinterest', BLUESKY: 'bluesky',
    TUMBLR: 'tumblr', VK: 'vk', OK: 'ok', DISCORD: 'discord', X: 'x', MISSKEY: 'misskey', PIXELFED: 'pixelfed', WORDPRESS: 'wordpress',
    VIBER: 'viber', GHOST: 'ghost', LINE: 'line', BLOGGER: 'blogger',
    NOSTR: 'nostr', PEERTUBE: 'peertube', LEMMY: 'lemmy', MASTODON: 'mastodon', SMUGMUG: 'smugmug' } as const;
  if (channel.platform in open) {
    // These APIs publish publicly; a private choice would silently become public, so refuse it.
    if (input.visibility !== 'public') throw new SocialApiError('rejected', false, false, 'public_only');
    // The chosen Pinterest board is kept as the delivery target; grant-delivery.ts checks it is still a public board.
    if (channel.platform === 'PINTEREST' && input.pinterestBoardId) return { platform: 'pinterest', stage: 'new', target: input.pinterestBoardId };
    return { platform: open[channel.platform as keyof typeof open], stage: 'new' };
  }
  if (channel.platform !== 'TIKTOK') throw new SocialApiError('rejected', false, false, 'unsupported_platform');
  const token = await socialToken(userId, 'tiktok', channel.id);
  const creator = await new SocialApi().creatorInfo(token);
  const options = validateTikTokPost(creator, input.tikTokOptions, input.durationSec);
  return { platform: 'tiktok', stage: 'new', options };
}
