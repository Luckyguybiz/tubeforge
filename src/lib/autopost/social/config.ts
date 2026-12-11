export type SocialPlatform = 'instagram' | 'tiktok' | 'facebook';
export function socialPlatform(value: string): value is SocialPlatform {
  return value === 'instagram' || value === 'tiktok' || value === 'facebook';
}
/** Channel networks the web studio composer publishes to; the rest are managed from the phone app. */
export type StudioChannelNetwork = 'instagram' | 'tiktok' | 'facebook' | 'bluesky' | 'threads' | 'linkedin' | 'pinterest';
export function studioChannelNetwork(value: string): value is StudioChannelNetwork {
  return value === 'instagram' || value === 'tiktok' || value === 'facebook' || value === 'bluesky' || value === 'threads' || value === 'linkedin' || value === 'pinterest';
}
/** Studio grants that become studio channels at connect time (one Account row serves the channel and the phone app). */
export type StudioChannelGrant = 'threads' | 'linkedin' | 'pinterest';
export function studioChannelGrant(value: string | null | undefined): value is StudioChannelGrant {
  return value === 'threads' || value === 'linkedin' || value === 'pinterest';
}
/** Networks whose app channel reuses the studio OAuth grant: one Account row serves both. */
export type GrantChannelPlatform = 'threads' | 'linkedin' | 'pinterest';
export function grantChannelPlatform(value: string): value is GrantChannelPlatform {
  return value === 'threads' || value === 'linkedin' || value === 'pinterest';
}
/** Every network a phone can connect through the OAuth start and callback pair. */
export type ConnectPlatform = SocialPlatform | GrantChannelPlatform | 'bluesky' | 'tumblr' | 'vk' | 'ok' | 'x' | 'misskey' | 'pixelfed' | 'wordpress'
  | 'blogger' | 'mastodon' | 'smugmug';
/** Fediverse networks where the person names their own server. */
export type InstancePlatform = 'misskey' | 'pixelfed' | 'mastodon';
export type InstagramLogin = 'facebook' | 'instagram';
export function preferredInstagramLogin(): InstagramLogin {
  return process.env.AUTOPOST_INSTAGRAM_APP_ID || process.env.AUTOPOST_INSTAGRAM_APP_SECRET ? 'instagram' : 'facebook';
}
export function socialConfig(platform: SocialPlatform, login: InstagramLogin = preferredInstagramLogin()) {
  const direct = platform === 'instagram' && login === 'instagram';
  // Facebook Page Reels use the same Meta app as Instagram through Facebook Login.
  const meta = platform === 'facebook' || (platform === 'instagram' && !direct);
  const clientId = meta ? process.env.AUTOPOST_META_APP_ID
    : platform === 'instagram' ? process.env.AUTOPOST_INSTAGRAM_APP_ID : process.env.AUTOPOST_TIKTOK_CLIENT_KEY;
  const clientSecret = meta ? process.env.AUTOPOST_META_APP_SECRET
    : platform === 'instagram' ? process.env.AUTOPOST_INSTAGRAM_APP_SECRET : process.env.AUTOPOST_TIKTOK_CLIENT_SECRET;
  if (!clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return {
    clientId, clientSecret, direct,
    callback: `https://tubeforge.co/api/v1/auth/${platform}/callback`,
    graphVersion: 'v27.0',
  };
}
export function accountProvider(platform: SocialPlatform): string { return `autopost_${platform}`; }
/** People in AUTOPOST_SOCIAL_TEST_USER_IDS: they see networks before their public launch and have no X quota. */
export function isSocialTester(userId: string): boolean {
  return (process.env.AUTOPOST_SOCIAL_TEST_USER_IDS ?? '').split(',').some(id => id.trim() === userId);
}
export function socialEnabled(platform: SocialPlatform, userId: string): boolean {
  const config = socialConfig(platform);
  if (!config) return false;
  const publicFlag = config.direct ? 'AUTOPOST_INSTAGRAM_DIRECT_PUBLIC' : `AUTOPOST_${platform.toUpperCase()}_PUBLIC`;
  if (process.env[publicFlag] === 'true') return true;
  return isSocialTester(userId);
}
// TikTok approves its web product separately from the native clients.
export function mastodonStudioConfig(userId: string) {
  return studioGrantConfig('mastodon', userId);
}
export type StudioGrantPlatform = 'mastodon' | 'linkedin' | 'pinterest' | 'threads' | 'vimeo';
export function studioGrantConfig(platform: StudioGrantPlatform, userId: string) {
  return oauthClient(platform, userId);
}
/** OAuth client from AUTOPOST_<NETWORK>_CLIENT_ID and _CLIENT_SECRET; null while the network is closed to this person. */
function oauthClient(network: StudioGrantPlatform | 'tumblr' | 'x' | 'wordpress' | 'blogger', userId: string) {
  const clientId = process.env['AUTOPOST_' + network.toUpperCase() + '_CLIENT_ID'];
  const clientSecret = process.env['AUTOPOST_' + network.toUpperCase() + '_CLIENT_SECRET'];
  // Testers until the provider approves the app; then AUTOPOST_<NETWORK>_PUBLIC opens it to everyone.
  const open = isSocialTester(userId) || process.env['AUTOPOST_' + network.toUpperCase() + '_PUBLIC'] === 'true';
  if (!userId || !open || !clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { clientId, clientSecret };
}
/** Tumblr is connected from the phone app only: the client is the Tumblr app's OAuth consumer key and secret. */
export function tumblrConfig(userId: string) {
  return oauthClient('tumblr', userId);
}
/**
 * X is connected from the phone app only: AUTOPOST_X_CLIENT_ID and AUTOPOST_X_CLIENT_SECRET are the OAuth 2.0 client of
 * a confidential (web) app. Testers until AUTOPOST_X_PUBLIC=true; every post is paid from the app's X API credits.
 */
export function xConfig(userId: string) {
  return oauthClient('x', userId);
}
/**
 * Blogger is connected from the phone app only: AUTOPOST_BLOGGER_CLIENT_ID and AUTOPOST_BLOGGER_CLIENT_SECRET are the web
 * client of the separate Auto Post Blogger Google Cloud project, never the YouTube client. Testers until
 * AUTOPOST_BLOGGER_PUBLIC=true.
 */
export function bloggerConfig(userId: string) {
  return oauthClient('blogger', userId);
}
/**
 * SmugMug is connected from the phone app only, with OAuth 1.0a: AUTOPOST_SMUGMUG_API_KEY and AUTOPOST_SMUGMUG_API_SECRET
 * are the consumer key and secret of the SmugMug API application (callback
 * https://tubeforge.co/api/v1/auth/smugmug/callback). Testers until AUTOPOST_SMUGMUG_PUBLIC=true.
 */
export function smugmugConfig(userId: string) {
  const key = process.env.AUTOPOST_SMUGMUG_API_KEY?.trim();
  const secret = process.env.AUTOPOST_SMUGMUG_API_SECRET?.trim();
  const open = isSocialTester(userId) || process.env.AUTOPOST_SMUGMUG_PUBLIC === 'true';
  if (!userId || !open || !key || !secret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { key, secret };
}
/**
 * VK ID (OAuth 2.1 with PKCE). A public web client needs only its id; an app set to the confidential type also sends
 * its service access key (AUTOPOST_VK_SERVICE_TOKEN) with every token request. VK ID has no client_secret parameter,
 * so AUTOPOST_VK_CLIENT_SECRET is not read. Testers until AUTOPOST_VK_PUBLIC=true.
 */
export function vkConfig(userId: string) {
  const clientId = process.env.AUTOPOST_VK_CLIENT_ID?.trim();
  const open = isSocialTester(userId) || process.env.AUTOPOST_VK_PUBLIC === 'true';
  if (!userId || !open || !clientId || !/^\d{1,20}$/.test(clientId) || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { clientId, serviceToken: process.env.AUTOPOST_VK_SERVICE_TOKEN?.trim() || null };
}
/**
 * OK (Odnoklassniki), server OAuth: AUTOPOST_OK_CLIENT_ID (application id), AUTOPOST_OK_PUBLIC_KEY (application key,
 * sent with every API call) and AUTOPOST_OK_CLIENT_SECRET (application secret key, exchanges codes and signs calls).
 * Testers until AUTOPOST_OK_PUBLIC=true.
 */
export function okConfig(userId: string) {
  const clientId = process.env.AUTOPOST_OK_CLIENT_ID?.trim();
  const publicKey = process.env.AUTOPOST_OK_PUBLIC_KEY?.trim();
  const secret = process.env.AUTOPOST_OK_CLIENT_SECRET?.trim();
  const open = isSocialTester(userId) || process.env.AUTOPOST_OK_PUBLIC === 'true';
  if (!userId || !open || !clientId || !/^\d{1,20}$/.test(clientId) || !publicKey || !/^[A-Za-z0-9]{8,64}$/.test(publicKey)
    || !secret || !/^[A-Za-z0-9]{8,128}$/.test(secret) || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { clientId, publicKey, secret };
}
/**
 * WordPress.com is connected from the phone app only: AUTOPOST_WORDPRESS_CLIENT_ID and AUTOPOST_WORDPRESS_CLIENT_SECRET
 * are the OAuth2 client (redirect https://tubeforge.co/api/v1/auth/wordpress/callback). Testers until
 * AUTOPOST_WORDPRESS_PUBLIC=true.
 */
export function wordpressConfig(userId: string) {
  return oauthClient('wordpress', userId);
}
/**
 * Misskey (MiAuth), Pixelfed and Mastodon (an OAuth client registered on each server) need no keys of ours, only the
 * tester gate or AUTOPOST_MISSKEY_PUBLIC / AUTOPOST_PIXELFED_PUBLIC / AUTOPOST_MASTODON_MOBILE_PUBLIC, and the sealing key.
 * Mastodon in the phone app has its own flag: AUTOPOST_MASTODON_PUBLIC already opens the web studio (mastodon.social).
 */
export function instanceEnabled(platform: InstancePlatform, userId: string): boolean {
  const flag = platform === 'mastodon' ? 'AUTOPOST_MASTODON_MOBILE_PUBLIC' : 'AUTOPOST_' + platform.toUpperCase() + '_PUBLIC';
  const open = isSocialTester(userId) || process.env[flag] === 'true';
  return Boolean(userId) && open && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
}
export function misskeyEnabled(userId: string): boolean { return instanceEnabled('misskey', userId); }
export function pixelfedEnabled(userId: string): boolean { return instanceEnabled('pixelfed', userId); }
/** Mastodon channels of the phone app, on any server; the studio's mastodon.social grant is mastodonStudioConfig. */
export function mastodonAppEnabled(userId: string): boolean { return instanceEnabled('mastodon', userId); }
/** Discord channels are connected with a pasted webhook URL: no OAuth app, only the tester gate and the sealing key. */
export function discordEnabled(userId: string): boolean {
  const open = isSocialTester(userId) || process.env.AUTOPOST_DISCORD_PUBLIC === 'true';
  return Boolean(userId) && open && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
}
/**
 * Bluesky uses atproto OAuth: our client is identified by its metadata URL and a private key, not a client secret.
 * No app review exists, but it stays with testers until AUTOPOST_BLUESKY_PUBLIC=true.
 */
export function blueskyEnabled(userId: string): boolean {
  const open = isSocialTester(userId) || process.env.AUTOPOST_BLUESKY_PUBLIC === 'true';
  return Boolean(userId) && open && Boolean(process.env.AUTOPOST_BLUESKY_CLIENT_KEYS?.trim()) && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
}
/**
 * TikTok web sign-in (redirect https://tubeforge.co/api/v1/auth/tiktok/callback) works only once TikTok approves the web
 * configuration of the app. Until AUTOPOST_TIKTOK_WEB=true the studio does not start it; the phone app keeps its own redirect.
 */
/**
 * Pinterest Trial access publishes Pins only the author can see. The studio says so until AUTOPOST_PINTEREST_STANDARD=true
 * (Standard access approved); AUTOPOST_PINTEREST_PUBLIC then opens Pinterest beyond testers.
 */
export function pinterestTrial(): boolean {
  return process.env.AUTOPOST_PINTEREST_STANDARD !== 'true';
}
export function tiktokWebConnectOpen(): boolean {
  return process.env.AUTOPOST_TIKTOK_WEB === 'true';
}
export function studioSocialEnabled(platform: SocialPlatform | StudioGrantPlatform | 'bluesky', userId: string): boolean {
  // Bluesky has no central app review: the studio follows the phone app gate (testers, then AUTOPOST_BLUESKY_PUBLIC).
  if (platform === 'bluesky') return blueskyEnabled(userId);
  if (platform === 'mastodon' || platform === 'linkedin' || platform === 'pinterest' || platform === 'threads' || platform === 'vimeo') return Boolean(studioGrantConfig(platform,userId));
  return socialEnabled(platform, userId) && (platform !== 'tiktok' || isSocialTester(userId) || process.env.AUTOPOST_TIKTOK_WEB_PUBLIC === 'true');
}
export function channelId(platform: SocialPlatform, remoteId: string): string {
  if (!/^[A-Za-z0-9_-]{1,90}$/.test(remoteId)) throw new Error('Invalid remote account identifier');
  return `${{ instagram: 'ig', tiktok: 'tt', facebook: 'fb' }[platform]}:${remoteId}`;
}
/** Same identifiers the studio grant stores, so the app channel and the studio share one grant. */
export function grantChannelId(platform: GrantChannelPlatform, remoteId: string): string {
  if (!/^[A-Za-z0-9_-]{1,90}$/.test(remoteId)) throw new Error('Invalid remote account identifier');
  return { threads: 'threads:', linkedin: 'urn:li:person:', pinterest: 'pinterest:' }[platform] + remoteId;
}

/** A Tumblr channel is the blog's unique identifier (t:...), which survives renames of the blog. */
export function tumblrChannelId(blogUuid: string): string {
  if (!/^t:[A-Za-z0-9_-]{8,64}$/.test(blogUuid)) throw new Error('Invalid Tumblr blog identifier');
  return 'tumblr:' + blogUuid;
}

/** A SmugMug channel is the account: its nickname, as /api/v2!authuser names it. */
export function smugmugChannelId(nickName: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,59}$/.test(nickName)) throw new Error('Invalid SmugMug nickname');
  return 'smugmug:' + nickName;
}

/** A VK channel is the person's own profile: the numeric VK user id. */
export function vkChannelId(userId: string): string {
  if (!/^[1-9]\d{0,19}$/.test(userId)) throw new Error('Invalid VK user identifier');
  return 'vk:' + userId;
}

/** An OK channel is the person's own profile: the numeric OK user id. */
export function okChannelId(userId: string): string {
  if (!/^[1-9]\d{0,19}$/.test(userId)) throw new Error('Invalid OK user identifier');
  return 'ok:' + userId;
}

/** An X channel is the person's account: the numeric X user id. */
export function xChannelId(userId: string): string {
  if (!/^[1-9]\d{0,18}$/.test(userId)) throw new Error('Invalid X user identifier');
  return 'x:' + userId;
}

/** A Blogger channel is one blog: its numeric blog id, which survives renames of the blog and its address. */
export function bloggerChannelId(blogId: string): string {
  if (!/^\d{1,24}$/.test(blogId)) throw new Error('Invalid Blogger blog identifier');
  return 'blogger:' + blogId;
}

/** A Discord channel is the text channel the webhook posts to (a snowflake), so a new webhook for it reconnects it. */
export function discordChannelId(channelId: string): string {
  if (!/^\d{15,22}$/.test(channelId)) throw new Error('Invalid Discord channel identifier');
  return 'discord:' + channelId;
}

/**
 * Networks connected by pasting a credential the owner issues themselves (no OAuth app, no review): a Viber channel
 * token, a Ghost Admin API key and a LINE channel access token. Testers only until AUTOPOST_<NETWORK>_PUBLIC=true;
 * the sealing key is the only other requirement.
 */
export type TokenNetwork = 'viber' | 'ghost' | 'line';
export function tokenNetwork(value: string): value is TokenNetwork {
  return value === 'viber' || value === 'ghost' || value === 'line';
}
export function tokenNetworkEnabled(network: TokenNetwork, userId: string): boolean {
  const open = isSocialTester(userId) || process.env[`AUTOPOST_${network.toUpperCase()}_PUBLIC`] === 'true';
  return Boolean(userId) && open && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
}

/** A Viber channel is its public account id (pa:<digits>), so a new token for the same channel reconnects it. */
export function viberChannelId(accountId: string): string {
  const match = /^pa:(\d{1,40})$/.exec(accountId);
  if (!match) throw new Error('Invalid Viber channel identifier');
  return 'viber:' + match[1];
}

/** A Ghost channel is the site's Admin API address without the scheme: host and optional subdirectory. */
export function ghostChannelId(base: URL): string {
  const key = (base.host + base.pathname).toLowerCase().replace(/\/+$/, '');
  if (!/^[a-z0-9.-]{1,253}(\/[a-z0-9._~-]{1,100}){0,5}$/.test(key)) throw new Error('Invalid Ghost site address');
  return 'ghost:' + key;
}

/** A LINE channel is the Official Account's bot user id (U followed by 32 hex digits). */
export function lineChannelId(botUserId: string): string {
  if (!/^U[0-9a-f]{32}$/.test(botUserId)) throw new Error('Invalid LINE account identifier');
  return 'line:' + botUserId;
}

/**
 * Open networks that need no API application or review of ours: Nostr (a remote signer holds the key, NIP-46), PeerTube
 * and Lemmy (a one-time sign-in on the person's server; the password is never stored). Testers only until
 * AUTOPOST_NOSTR_PUBLIC, AUTOPOST_PEERTUBE_PUBLIC or AUTOPOST_LEMMY_PUBLIC is true; the sealing key is the only other
 * requirement.
 */
export type OpenNetwork = 'nostr' | 'peertube' | 'lemmy';
export function openNetwork(value: string): value is OpenNetwork {
  return value === 'nostr' || value === 'peertube' || value === 'lemmy';
}
export function openNetworkEnabled(network: OpenNetwork, userId: string): boolean {
  const open = isSocialTester(userId) || process.env[`AUTOPOST_${network.toUpperCase()}_PUBLIC`] === 'true';
  return Boolean(userId) && open && (process.env.AUTH_SECRET?.length ?? 0) >= 32;
}

/** A Nostr channel is the person's public key (64 hex digits), whichever signer app holds it. */
export function nostrChannelId(pubkey: string): string {
  if (!/^[0-9a-f]{64}$/.test(pubkey)) throw new Error('Invalid Nostr public key');
  return 'nostr:' + pubkey;
}

/** A PeerTube channel is one video channel on its server: peertube:<channel id>@<host>, within 100 characters. */
export function peertubeChannelId(videoChannelId: number, host: string): string {
  const id = `peertube:${videoChannelId}@${host}`;
  if (!Number.isSafeInteger(videoChannelId) || videoChannelId < 1 || id.length > 100) throw new Error('Invalid PeerTube channel identifier');
  return id;
}

/**
 * A Lemmy channel is one account posting to one community: lemmy:<person id>@<host>/<community id>. The same account
 * can be connected once per community.
 */
export function lemmyChannelId(personId: number, host: string, communityId: number): string {
  const id = `lemmy:${personId}@${host}/${communityId}`;
  if (![personId, communityId].every(n => Number.isSafeInteger(n) && n > 0) || id.length > 100) throw new Error('Invalid Lemmy channel identifier');
  return id;
}

/** True when the web studio must not act on a channel of this network for this person. */
export function studioBlocksNetwork(network: string, userId: string): boolean {
  if (studioChannelNetwork(network)) return !studioSocialEnabled(network, userId);
  // Phone-only networks; YouTube and Telegram keep their existing studio behaviour.
  return socialPlatform(network) || grantChannelPlatform(network) || network === 'bluesky' || network === 'tumblr'
    || network === 'vk' || network === 'ok' || network === 'discord' || network === 'x' || network === 'misskey' || network === 'pixelfed' || network === 'wordpress'
    || tokenNetwork(network) || network === 'blogger' || openNetwork(network) || network === 'mastodon' || network === 'smugmug';
}
