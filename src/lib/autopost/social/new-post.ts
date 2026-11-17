import { SocialApi, SocialApiError, validateTikTokPost } from './api';
import { socialToken } from './tokens';
import type { Delivery } from './delivery';

export async function prepareSocialPost(userId: string, channel: { id: string; platform: string }, input: {
  title: string; description: string; visibility: string; durationSec: number | null; tikTokOptions?: unknown;
}): Promise<Delivery | null> {
  if (channel.platform === 'YOUTUBE') return null;
  const caption = [input.title.trim(), input.description.trim()].filter(Boolean).join('\n\n');
  if (caption.length > 2200) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  if (channel.platform === 'INSTAGRAM') {
    if (input.visibility !== 'public') throw new SocialApiError('rejected', false, false, 'instagram_public_only');
    return { platform: 'instagram', stage: 'new' };
  }
  if (channel.platform !== 'TIKTOK') throw new SocialApiError('rejected', false, false, 'unsupported_platform');
  const token = await socialToken(userId, 'tiktok', channel.id);
  const creator = await new SocialApi().creatorInfo(token);
  const options = validateTikTokPost(creator, input.tikTokOptions, input.durationSec);
  return { platform: 'tiktok', stage: 'new', options };
}
