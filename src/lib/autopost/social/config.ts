export type SocialPlatform = 'instagram' | 'tiktok';
export function socialPlatform(value: string): value is SocialPlatform {
  return value === 'instagram' || value === 'tiktok';
}
export type InstagramLogin = 'facebook' | 'instagram';
export function preferredInstagramLogin(): InstagramLogin {
  return process.env.AUTOPOST_INSTAGRAM_APP_ID || process.env.AUTOPOST_INSTAGRAM_APP_SECRET ? 'instagram' : 'facebook';
}
export function socialConfig(platform: SocialPlatform, login: InstagramLogin = preferredInstagramLogin()) {
  const direct = platform === 'instagram' && login === 'instagram';
  const instagramId = direct ? process.env.AUTOPOST_INSTAGRAM_APP_ID : process.env.AUTOPOST_META_APP_ID;
  const instagramSecret = direct ? process.env.AUTOPOST_INSTAGRAM_APP_SECRET : process.env.AUTOPOST_META_APP_SECRET;
  const clientId = platform === 'instagram' ? instagramId : process.env.AUTOPOST_TIKTOK_CLIENT_KEY;
  const clientSecret = platform === 'instagram' ? instagramSecret : process.env.AUTOPOST_TIKTOK_CLIENT_SECRET;
  if (!clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return {
    clientId, clientSecret, direct,
    callback: `https://tubeforge.co/api/v1/auth/${platform}/callback`,
    graphVersion: 'v27.0',
  };
}
export function accountProvider(platform: SocialPlatform): string { return `autopost_${platform}`; }
function isSocialTester(userId: string): boolean {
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
  const clientId = process.env['AUTOPOST_' + platform.toUpperCase() + '_CLIENT_ID'];
  const clientSecret = process.env['AUTOPOST_' + platform.toUpperCase() + '_CLIENT_SECRET'];
  if (!userId || !isSocialTester(userId) || !clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { clientId, clientSecret };
}
export function studioSocialEnabled(platform: SocialPlatform | StudioGrantPlatform, userId: string): boolean {
  if (platform === 'mastodon' || platform === 'linkedin' || platform === 'pinterest' || platform === 'threads' || platform === 'vimeo') return Boolean(studioGrantConfig(platform,userId));
  return socialEnabled(platform, userId) && (platform !== 'tiktok' || isSocialTester(userId) || process.env.AUTOPOST_TIKTOK_WEB_PUBLIC === 'true');
}
export function channelId(platform: SocialPlatform, remoteId: string): string {
  if (!/^[A-Za-z0-9_-]{1,90}$/.test(remoteId)) throw new Error('Invalid remote account identifier');
  return `${platform === 'instagram' ? 'ig' : 'tt'}:${remoteId}`;
}
