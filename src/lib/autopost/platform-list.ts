import { bloggerConfig, blueskyEnabled, discordEnabled, mastodonAppEnabled, misskeyEnabled, pixelfedEnabled, preferredInstagramLogin, socialEnabled,
  openNetworkEnabled, smugmugConfig, studioGrantConfig, tokenNetworkEnabled, tumblrConfig, vkConfig, okConfig, wordpressConfig, xConfig } from '@/lib/autopost/social/config';
import { telegramStudioConfig } from '@/lib/autopost/social/telegram';

/** The id no account has: networks open to it are open to everyone, testers aside. */
export const PUBLIC_VISITOR = 'public:visitor';

/**
 * Networks the app can connect and whether each one is open to this account.
 * One list for the signed-in answer and for the public one, so they cannot drift apart.
 */
export function platformList(userId: string) {
  const auth = { userId };
  return [
    { platform: 'youtube', available: true },
    { platform: 'instagram', available: socialEnabled('instagram', auth.userId), login: preferredInstagramLogin() },
    { platform: 'tiktok', available: socialEnabled('tiktok', auth.userId) },
    { platform: 'facebook', available: socialEnabled('facebook', auth.userId) },
    { platform: 'threads', available: studioGrantConfig('threads', auth.userId) !== null },
    { platform: 'pinterest', available: studioGrantConfig('pinterest', auth.userId) !== null },
    { platform: 'linkedin', available: studioGrantConfig('linkedin', auth.userId) !== null },
    { platform: 'bluesky', available: blueskyEnabled(auth.userId) },
    { platform: 'tumblr', available: tumblrConfig(auth.userId) !== null },
    { platform: 'vk', available: vkConfig(auth.userId) !== null },
    { platform: 'ok', available: okConfig(auth.userId) !== null },
    { platform: 'discord', available: discordEnabled(auth.userId) },
    { platform: 'x', available: xConfig(auth.userId) !== null },
    // Mastodon, Misskey and Pixelfed start from the server the person types (instance in the start request).
    // Mastodon here is any server; AUTOPOST_MASTODON_MOBILE_PUBLIC opens it, not the studio's AUTOPOST_MASTODON_PUBLIC.
    { platform: 'mastodon', available: mastodonAppEnabled(auth.userId), needs: 'instance' },
    { platform: 'misskey', available: misskeyEnabled(auth.userId), needs: 'instance' },
    { platform: 'pixelfed', available: pixelfedEnabled(auth.userId), needs: 'instance' },
    { platform: 'wordpress', available: wordpressConfig(auth.userId) !== null },
    { platform: 'viber', available: tokenNetworkEnabled('viber', auth.userId) },
    { platform: 'ghost', available: tokenNetworkEnabled('ghost', auth.userId) },
    { platform: 'line', available: tokenNetworkEnabled('line', auth.userId) },
    { platform: 'blogger', available: bloggerConfig(auth.userId) !== null },
    { platform: 'smugmug', available: smugmugConfig(auth.userId) !== null },
    // Nostr connects through a remote signer app, PeerTube and Lemmy with a one-time sign-in on the person's server.
    { platform: 'nostr', available: openNetworkEnabled('nostr', auth.userId) },
    { platform: 'peertube', available: openNetworkEnabled('peertube', auth.userId) },
    { platform: 'lemmy', available: openNetworkEnabled('lemmy', auth.userId) },
    { platform: 'telegram', available: telegramStudioConfig(auth.userId) !== null },
  ];
}
