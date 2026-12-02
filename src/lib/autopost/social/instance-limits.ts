/**
 * Limits that depend on the channel, not only on the network: each Misskey or Pixelfed server announces its own text
 * and upload limits, and a WordPress.com site its upload limit. They were stored when the channel was connected.
 */
import { channelAccount } from './instance-profile';
import { MISSKEY_TEXT_DEFAULT, MisskeyProfile } from './misskey-auth';
import { PIXELFED_TEXT_DEFAULT, PixelfedProfile } from './pixelfed-auth';
import { WordpressProfile } from './wordpress-oauth';

export interface ChannelLimits {
  network: 'misskey' | 'pixelfed' | 'wordpress';
  /** Characters of the title and description together; null when the network has no such limit. */
  textMax: number | null;
  fileBytes: number | null;
}

/** null for networks without per-channel limits. A channel without a readable profile gets the network defaults. */
export async function channelLimits(userId: string, channelId: string, platform: string): Promise<ChannelLimits | null> {
  if (platform === 'MISSKEY') {
    const found = await channelAccount(MisskeyProfile, userId, 'misskey', channelId);
    return { network: 'misskey', textMax: found?.profile.textMax ?? MISSKEY_TEXT_DEFAULT, fileBytes: found?.profile.fileBytes ?? null };
  }
  if (platform === 'PIXELFED') {
    const found = await channelAccount(PixelfedProfile, userId, 'pixelfed', channelId);
    return { network: 'pixelfed', textMax: found?.profile.textMax ?? PIXELFED_TEXT_DEFAULT, fileBytes: found?.profile.videoBytes ?? null };
  }
  if (platform === 'WORDPRESS') {
    const found = await channelAccount(WordpressProfile, userId, 'wordpress', channelId);
    return { network: 'wordpress', textMax: null, fileBytes: found?.profile.maxBytes ?? null };
  }
  return null;
}
