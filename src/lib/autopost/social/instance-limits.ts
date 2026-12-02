/**
 * Limits that depend on the channel, not only on the network: each Misskey, Pixelfed or Mastodon server announces its own
 * text and upload limits, and a WordPress.com site its upload limit. They were stored when the channel was connected.
 */
import { channelAccount } from './instance-profile';
import { MASTODON_TEXT_DEFAULT, MastodonProfile } from './mastodon-instance';
import { MISSKEY_TEXT_DEFAULT, MisskeyProfile } from './misskey-auth';
import { PIXELFED_TEXT_DEFAULT, PixelfedProfile } from './pixelfed-auth';
import { WordpressProfile } from './wordpress-oauth';

export interface ChannelLimits {
  network: 'misskey' | 'pixelfed' | 'mastodon' | 'wordpress';
  /** Characters of the title and description together; null when the network has no such limit. */
  textMax: number | null;
  fileBytes: number | null;
  /** Mastodon: the text is counted in graphemes (an emoji with modifiers or a flag is one character). */
  graphemes?: true;
  /** Mastodon: the video MIME types the server accepts; null when it did not say. */
  types?: string[] | null;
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
  if (platform === 'MASTODON') {
    const found = await channelAccount(MastodonProfile, userId, 'mastodon', channelId);
    return { network: 'mastodon', textMax: found?.profile.textMax ?? MASTODON_TEXT_DEFAULT, fileBytes: found?.profile.videoBytes ?? null,
      graphemes: true, types: found?.profile.types ?? null };
  }
  if (platform === 'WORDPRESS') {
    const found = await channelAccount(WordpressProfile, userId, 'wordpress', channelId);
    return { network: 'wordpress', textMax: null, fileBytes: found?.profile.maxBytes ?? null };
  }
  return null;
}
